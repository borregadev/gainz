// Shared application state, localStorage persistence, and UI refresh hook.

(function (Gainz) {
  const { STORAGE_KEY, ACTIVE_KEY, DEFAULT_DAYS, BUILT_IN_PLAN, EMPTY_STORE, loadJson } = Gainz;

  let renderFn = () => {};
  let toastTimeoutId = null;

  function setRenderer(fn) {
    renderFn = fn;
  }

  function render() {
    renderFn();
  }

  const savedActive = loadJson(ACTIVE_KEY, null);
  const initialActive = savedActive?.dayId && savedActive?.startTime
    ? { ...savedActive, durationSec: Math.max(savedActive.durationSec || 0, Math.floor((Date.now() - savedActive.startTime) / 1000)) }
    : null;

  const savedStore = loadJson(STORAGE_KEY, {});
  const state = {
    store: {
      ...EMPTY_STORE,
      ...savedStore,
      aiConfig: { ...EMPTY_STORE.aiConfig, ...(savedStore?.aiConfig || {}) },
      prefs: { ...EMPTY_STORE.prefs, ...(savedStore?.prefs || {}) },
    },
    activeWorkout: initialActive,
    mainTab: initialActive ? 'workout' : 'plans',
    lastWorkoutView: initialActive ? 'workout' : 'plans',
    selectedRoutineId: initialActive?.routineId || BUILT_IN_PLAN.id,
    activeTab: initialActive?.dayId || 'day1',
    openMenuPlanId: null,
    expandedNotes: {},
    editingTimerExId: null,
    timerDraft: { m: 1, s: 30 },
    currentExIdx: 0,
    showClearModal: false,
    showSettingsModal: false,
    showAiKey: false,
    pendingStartDayId: null,
    planToDelete: null,
    builder: null,
    aiPrompt: '',
    aiGenerating: false,
    aiListening: false,
    aiInterim: '',
    aiError: '',
    toast: '',
    calDate: new Date(),
    selectedCalDay: null,
    expandedLogId: null,
    logToDelete: null,
    showAllPRs: false,
    chartExerciseName: null,
    swapTargetExIdx: null,
    swapDraftName: '',
    wakeLockActive: false,
    rest: { active: false, name: '', end: null, pausedMs: null, total: 90, running: false, done: false },
    restSec: 0,
    isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    installPrompt: null,
    authUser: null,
    authReady: false,
    authAvailable: false,
    authBusy: false,
    syncStatus: 'idle',
    syncError: '',
  };

  function getAllRoutines() {
    return [BUILT_IN_PLAN, ...(state.store.customRoutines || [])];
  }

  function getActiveRoutine() {
    return getAllRoutines().find((r) => r.id === state.selectedRoutineId) || BUILT_IN_PLAN;
  }

  function getSelectedDay() {
    const days = getActiveRoutine().days || [];
    const base = days.find((d) => d.id === state.activeTab) || days[0] || DEFAULT_DAYS[0];
    if (state.activeWorkout && state.activeWorkout.dayId === base.id && Array.isArray(state.activeWorkout.sessionExercises)) {
      return { ...base, exercises: state.activeWorkout.sessionExercises };
    }
    return base;
  }

  function persistStore(syncCloud = true) {
    if (syncCloud) {
      state.store = { ...state.store, updatedAt: Date.now() };
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.store));
    } catch {}
    if (syncCloud && typeof Gainz.syncStoreToCloud === 'function') {
      Gainz.syncStoreToCloud(state.store);
    }
  }

  function updateStore(patch) {
    const keys = Object.keys(patch || {});
    const isLocalOnly = keys.length > 0 && keys.every((k) => k === 'aiConfig' || k === 'prefs');
    state.store = { ...state.store, ...patch };
    persistStore(!isLocalOnly);
    render();
  }

  function setActiveWorkout(next) {
    state.activeWorkout = next;
    try {
      if (next) localStorage.setItem(ACTIVE_KEY, JSON.stringify(next));
      else localStorage.removeItem(ACTIVE_KEY);
    } catch {}
    render();
  }

  function setMainTab(tab) {
    if (tab !== 'ai' && state.aiListening && typeof Gainz.stopVoiceInput === 'function') {
      Gainz.stopVoiceInput();
    }
    state.mainTab = tab;
    if (tab === 'plans' || tab === 'days' || tab === 'workout') {
      state.lastWorkoutView = tab;
    }
    state.openMenuPlanId = null;
    render();
  }

  function showToast(msg) {
    state.toast = msg;
    if (toastTimeoutId) clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => {
      state.toast = '';
      render();
    }, 2800);
    render();
  }

  Object.assign(Gainz, { setRenderer, render, state, getAllRoutines, getActiveRoutine, getSelectedDay, persistStore, updateStore, setActiveWorkout, setMainTab, showToast });
})(window.Gainz = window.Gainz || {});
