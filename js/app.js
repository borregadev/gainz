// App entry point: wires rendering, live timers, global events, and service worker.

(function (Gainz) {
  const { el, toDateKey, formatDuration, getStartOfWeek, state, getAllRoutines, getActiveRoutine, getSelectedDay, setRenderer, initFirebase, ensureExerciseDbLoaded, syncWakeLock, renderHeader, renderPlansView, renderDaysView, renderWorkoutView, renderInsightsView, renderCalendarView, renderAiView, renderBottomNav, renderBuilderModal, renderSettingsModal, renderConfirmModals, renderProgressChartModal, renderSwapExerciseModal, renderExerciseDemoModal, renderRestBar, renderToast } = Gainz;

  const rootEl = document.getElementById('app');

  function render() {
    const activeRoutine = getActiveRoutine();
    const activeDays = activeRoutine.days || [];
    const selectedDay = getSelectedDay();
    const isSessionActive = state.activeWorkout?.dayId === selectedDay.id;
    const allRoutines = getAllRoutines();
    
    let totalVolumeKg = 0;
    let maxWeight = 0;
    let maxExercise = 'N/A';
    let totalWorkouts = 0;
    let workoutsThisWeek = 0;
    const doneDayIdsThisWeek = new Set();
    const now = new Date();
    const monday = getStartOfWeek(now);
    const todayKey = toDateKey(now);
    
    Object.entries(state.store.completedWorkoutLogs).forEach(([dateKey, logs]) => {
      const [y, m, d] = dateKey.split('-').map(Number);
      const logDate = new Date(y, m - 1, d);
      const inWeek = logDate >= monday && logDate <= now;
      logs.forEach((log) => {
        totalWorkouts++;
        totalVolumeKg += log.sessionVolumeKg || 0;
        if ((log.sessionMaxWeight || 0) > maxWeight) {
          maxWeight = log.sessionMaxWeight;
          maxExercise = log.sessionMaxWeightExercise || log.dayTitle || 'Lift';
        }
        if (inWeek) {
          workoutsThisWeek++;
          if (log.dayId) doneDayIdsThisWeek.add(log.dayId);
        }
      });
    });
    
    const defaultWeeklyGoal = Math.max(1, activeDays.length);
    const weeklyGoal = state.store.weeklyWorkoutGoal || defaultWeeklyGoal;

    rootEl.className = `app-shell${state.rest.active ? ' has-rest' : ''}`;
    rootEl.innerHTML = '';

    rootEl.appendChild(renderHeader());

    const main = el('main', { className: 'main-container stack-lg' });
    if (state.mainTab === 'plans') {
      renderPlansView(main, { allRoutines, monday, todayKey });
    } else if (state.mainTab === 'days') {
      renderDaysView(main, { activeRoutine, activeDays, doneDayIdsThisWeek });
    } else if (state.mainTab === 'workout') {
      renderWorkoutView(main, { selectedDay, isSessionActive });
    } else if (state.mainTab === 'insights') {
      renderInsightsView(main, { monday, weeklyGoal, totalWorkouts, totalVolumeKg, maxWeight, maxExercise, workoutsThisWeek });
    } else if (state.mainTab === 'calendar') {
      renderCalendarView(main, { todayKey });
    } else if (state.mainTab === 'ai') {
      renderAiView(main);
    }
    rootEl.appendChild(main);

    renderBuilderModal(rootEl);
    renderSettingsModal(rootEl, { weeklyGoal });
    renderConfirmModals(rootEl);
    renderProgressChartModal(rootEl);
    renderSwapExerciseModal(rootEl);
    renderExerciseDemoModal(rootEl);
    renderRestBar(rootEl);
    renderToast(rootEl);
    renderBottomNav(rootEl);
  }

  setRenderer(render);

  setInterval(() => {
    if (!state.activeWorkout) return;
    state.activeWorkout.durationSec = Math.floor((Date.now() - state.activeWorkout.startTime) / 1000);
    const liveEl = document.getElementById('header-live-timer');
    if (liveEl) liveEl.textContent = formatDuration(state.activeWorkout.durationSec);
    const finishEl = document.getElementById('finish-timer-label');
    if (finishEl) finishEl.textContent = `Finish · ${formatDuration(state.activeWorkout.durationSec)}`;
  }, 1000);

  document.addEventListener('click', (e) => {
    if (!state.openMenuPlanId) return;
    if (e.target.closest('.menu-popover') || e.target.closest('[aria-label="Plan options"]')) return;
    state.openMenuPlanId = null;
    render();
  });

  window.addEventListener('online', () => { state.isOffline = false; render(); });
  window.addEventListener('offline', () => { state.isOffline = true; render(); });
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.installPrompt = e; render(); });
  window.addEventListener('appinstalled', () => { state.installPrompt = null; render(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && typeof syncWakeLock === 'function') syncWakeLock();
  });

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker failed:', err));
    });
  }

  render();
  if (typeof initFirebase === 'function') initFirebase();
  if (typeof ensureExerciseDbLoaded === 'function') ensureExerciseDbLoaded();
})(window.Gainz = window.Gainz || {});
