// Firebase Auth (Google Sign-In) and Firestore cloud sync (users/{uid}/data/store).
// Gracefully degrades to offline localStorage if offline, blocked, or opened via file://.

(function (Gainz) {
  const { STORAGE_KEY, EMPTY_STORE, state, showToast, render } = Gainz;

  const FIREBASE_CONFIG = {
    projectId: 'gainz-tracker-app',
    appId: '1:362525057385:web:a4d0774a31472c07b41df8',
    storageBucket: 'gainz-tracker-app.firebasestorage.app',
    apiKey: 'AIzaSyALr4EiNH6unfSn_17fpX5roee6rxJaWU8',
    authDomain: 'gainz-tracker-app.firebaseapp.com',
    messagingSenderId: '362525057385',
  };

  let auth = null;
  let db = null;
  let unsubStore = null;
  let syncTimerId = null;
  let hasHandledInitialSync = false;

  function isFileProtocol() {
    return typeof location !== 'undefined' && location.protocol === 'file:';
  }

  function toCloudPayload(store) {
    return {
      customRoutines: Array.isArray(store.customRoutines) ? store.customRoutines : [],
      setWeights: store.setWeights && typeof store.setWeights === 'object' ? store.setWeights : {},
      setReps: store.setReps && typeof store.setReps === 'object' ? store.setReps : {},
      completedSets: store.completedSets && typeof store.completedSets === 'object' ? store.completedSets : {},
      completedWorkoutLogs: store.completedWorkoutLogs && typeof store.completedWorkoutLogs === 'object' ? store.completedWorkoutLogs : {},
      userNotes: store.userNotes && typeof store.userNotes === 'object' ? store.userNotes : {},
      customExerciseTimers: store.customExerciseTimers && typeof store.customExerciseTimers === 'object' ? store.customExerciseTimers : {},
      weeklyWorkoutGoal: Number.isInteger(store.weeklyWorkoutGoal) && store.weeklyWorkoutGoal >= 1 && store.weeklyWorkoutGoal <= 7
        ? store.weeklyWorkoutGoal
        : null,
      updatedAt: typeof store.updatedAt === 'number' && store.updatedAt > 0 ? store.updatedAt : Date.now(),
    };
  }

  function hasLocalTrainingData(store) {
    return (store.customRoutines?.length || 0) > 0
      || Object.keys(store.completedWorkoutLogs || {}).length > 0
      || Object.keys(store.setWeights || {}).length > 0
      || Object.keys(store.setReps || {}).length > 0
      || Object.keys(store.userNotes || {}).length > 0
      || store.weeklyWorkoutGoal != null;
  }

  function mergeStores(localStore, cloudStore) {
    const routineMap = new Map();
    (cloudStore.customRoutines || []).forEach((r) => { if (r?.id) routineMap.set(r.id, r); });
    (localStore.customRoutines || []).forEach((r) => { if (r?.id && !routineMap.has(r.id)) routineMap.set(r.id, r); });

    const logs = {};
    const allDates = new Set([
      ...Object.keys(localStore.completedWorkoutLogs || {}),
      ...Object.keys(cloudStore.completedWorkoutLogs || {}),
    ]);
    allDates.forEach((dateKey) => {
      const seen = new Set();
      const merged = [];
      [...(cloudStore.completedWorkoutLogs?.[dateKey] || []), ...(localStore.completedWorkoutLogs?.[dateKey] || [])].forEach((entry) => {
        if (!entry?.id || seen.has(entry.id)) return;
        seen.add(entry.id);
        merged.push(entry);
      });
      if (merged.length) logs[dateKey] = merged;
    });

    return {
      ...EMPTY_STORE,
      customRoutines: Array.from(routineMap.values()).slice(0, 100),
      setWeights: { ...(localStore.setWeights || {}), ...(cloudStore.setWeights || {}) },
      setReps: { ...(localStore.setReps || {}), ...(cloudStore.setReps || {}) },
      completedSets: { ...(localStore.completedSets || {}), ...(cloudStore.completedSets || {}) },
      completedWorkoutLogs: logs,
      userNotes: { ...(localStore.userNotes || {}), ...(cloudStore.userNotes || {}) },
      customExerciseTimers: { ...(localStore.customExerciseTimers || {}), ...(cloudStore.customExerciseTimers || {}) },
      weeklyWorkoutGoal: cloudStore.weeklyWorkoutGoal ?? localStore.weeklyWorkoutGoal ?? null,
      updatedAt: Math.max(localStore.updatedAt || 0, cloudStore.updatedAt || 0, Date.now()),
      aiConfig: { ...EMPTY_STORE.aiConfig, ...(localStore.aiConfig || {}) },
      prefs: { ...EMPTY_STORE.prefs, ...(localStore.prefs || {}) },
    };
  }

  function applyLocalOnly(nextStore) {
    state.store = nextStore;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.store)); } catch {}
    render();
  }

  function getUserDocRef(uid) {
    return db.collection('users').doc(uid).collection('data').doc('store');
  }

  function writeCloudNow(store) {
    if (!db || !state.authUser) return Promise.resolve();
    const uid = state.authUser.uid;
    state.syncStatus = state.isOffline ? 'offline' : 'syncing';
    state.syncError = '';
    const payload = toCloudPayload(store);
    return getUserDocRef(uid)
      .set(payload)
      .then(() => {
        if (state.authUser?.uid === uid) {
          state.syncStatus = 'synced';
          render();
        }
      })
      .catch((err) => {
        console.warn('Firestore sync failed:', err);
        if (state.authUser?.uid === uid) {
          state.syncStatus = state.isOffline ? 'offline' : 'error';
          state.syncError = err?.message || 'Could not sync changes.';
          render();
        }
      });
  }

  function syncStoreToCloud(store) {
    if (!db || !state.authUser) return;
    if (syncTimerId) clearTimeout(syncTimerId);
    state.syncStatus = state.isOffline ? 'offline' : 'syncing';
    syncTimerId = setTimeout(() => {
      syncTimerId = null;
      writeCloudNow(store);
    }, 500);
  }

  function deleteCloudStore() {
    if (!db || !state.authUser) return Promise.resolve();
    if (syncTimerId) {
      clearTimeout(syncTimerId);
      syncTimerId = null;
    }
    return getUserDocRef(state.authUser.uid)
      .delete()
      .catch((err) => console.warn('Could not delete cloud store:', err));
  }

  function subscribeToUserStore(uid) {
    if (unsubStore) {
      unsubStore();
      unsubStore = null;
    }
    hasHandledInitialSync = false;
    state.syncStatus = state.isOffline ? 'offline' : 'syncing';
    render();

    unsubStore = getUserDocRef(uid).onSnapshot(
      (snap) => {
        if (snap.metadata?.hasPendingWrites) return;
        const local = state.store;

        if (!snap.exists) {
          hasHandledInitialSync = true;
          if (hasLocalTrainingData(local)) {
            const stamped = { ...local, updatedAt: local.updatedAt || Date.now() };
            applyLocalOnly(stamped);
            writeCloudNow(stamped);
          } else {
            state.syncStatus = 'synced';
            render();
          }
          return;
        }

        const cloud = snap.data() || {};
        if (!hasHandledInitialSync) {
          hasHandledInitialSync = true;
          if (!(local.updatedAt > 0) && hasLocalTrainingData(local)) {
            const merged = mergeStores(local, cloud);
            applyLocalOnly(merged);
            writeCloudNow(merged);
            return;
          }
        }

        const cloudTs = typeof cloud.updatedAt === 'number' ? cloud.updatedAt : 0;
        const localTs = typeof local.updatedAt === 'number' ? local.updatedAt : 0;
        if (localTs > cloudTs) {
          writeCloudNow(local);
          return;
        }

        const next = {
          ...EMPTY_STORE,
          ...toCloudPayload(cloud),
          aiConfig: { ...EMPTY_STORE.aiConfig, ...(local.aiConfig || {}) },
          prefs: { ...EMPTY_STORE.prefs, ...(local.prefs || {}) },
        };
        state.syncStatus = 'synced';
        state.syncError = '';
        applyLocalOnly(next);
      },
      (err) => {
        console.warn('Firestore listener error:', err);
        state.syncStatus = state.isOffline ? 'offline' : 'error';
        state.syncError = err?.message || 'Cloud sync unavailable.';
        render();
      }
    );
  }

  function initFirebase() {
    if (typeof window === 'undefined' || !window.firebase?.initializeApp) {
      state.authReady = true;
      state.authAvailable = false;
      return;
    }

    try {
      const app = window.firebase.apps?.length
        ? window.firebase.app()
        : window.firebase.initializeApp(FIREBASE_CONFIG);
      auth = window.firebase.auth(app);
      db = window.firebase.firestore(app);
      state.authAvailable = true;

      auth.onAuthStateChanged((user) => {
        state.authReady = true;
        if (user) {
          state.authUser = {
            uid: user.uid,
            displayName: user.displayName || 'Gainz User',
            email: user.email || '',
            photoURL: user.photoURL || '',
          };
          subscribeToUserStore(user.uid);
        } else {
          if (unsubStore) {
            unsubStore();
            unsubStore = null;
          }
          if (syncTimerId) {
            clearTimeout(syncTimerId);
            syncTimerId = null;
          }
          state.authUser = null;
          state.syncStatus = 'idle';
          state.syncError = '';
          render();
        }
      });
    } catch (err) {
      console.warn('Firebase init failed:', err);
      state.authReady = true;
      state.authAvailable = false;
    }
  }

  async function signInWithGoogle() {
    if (isFileProtocol()) {
      showToast('Open Gainz via localhost or GitHub Pages to sign in');
      return;
    }
    if (!auth) {
      showToast('Connect to the internet to sign in with Google');
      return;
    }
    state.authBusy = true;
    state.syncError = '';
    render();
    try {
      const provider = new window.firebase.auth.GoogleAuthProvider();
      await auth.signInWithPopup(provider);
      showToast('Signed in with Google');
    } catch (err) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // User dismissed popup — no noisy error
      } else if (code === 'auth/unauthorized-domain') {
        state.syncError = 'This domain is not authorized in Firebase Console → Authentication → Settings.';
      } else {
        state.syncError = err?.message || 'Google Sign-In failed.';
      }
    } finally {
      state.authBusy = false;
      render();
    }
  }

  async function signOutUser() {
    if (!auth) return;
    try {
      await auth.signOut();
      showToast('Signed out');
    } catch (err) {
      showToast('Could not sign out');
      console.warn('Sign out failed:', err);
    }
  }

  Object.assign(Gainz, { initFirebase, signInWithGoogle, signOutUser, syncStoreToCloud, deleteCloudStore });
})(window.Gainz = window.Gainz || {});
