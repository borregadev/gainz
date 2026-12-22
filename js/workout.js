// Workout session flow, set tracking, and plan builder actions.

(function (Gainz) {
  const { toDateKey, state, getActiveRoutine, getSelectedDay, persistStore, updateStore, setActiveWorkout, showToast, render, unlockAudio, startRest } = Gainz;

  function clearDayChecks(dayObj, current = state.store.completedSets) {
    const next = { ...current };
    dayObj?.exercises.forEach((ex) => {
      for (let i = 0; i < ex.sets; i++) delete next[`${ex.id}_set_${i}`];
    });
    return next;
  }

  function startDay(dayId) {
    const activeRoutine = getActiveRoutine();
    const dayObj = (activeRoutine.days || []).find((d) => d.id === dayId);
    state.store = { ...state.store, completedSets: clearDayChecks(dayObj) };
    persistStore(true);
    state.activeTab = dayId;
    state.currentExIdx = 0;
    state.pendingStartDayId = null;
    setActiveWorkout({ routineId: activeRoutine.id, dayId, startTime: Date.now(), durationSec: 0 });
  }

  function initiateStart(dayId) {
    unlockAudio();
    if (state.activeWorkout && state.activeWorkout.dayId !== dayId) {
      state.pendingStartDayId = dayId;
      render();
      return;
    }
    startDay(dayId);
  }

  function finishDay(dayId) {
    if (!state.activeWorkout || state.activeWorkout.dayId !== dayId) return;
    const dateKey = toDateKey();
    const dayObj = (getActiveRoutine().days || []).find((d) => d.id === dayId);

    let setsCompleted = 0;
    let sessionVolumeKg = 0;
    let sessionMaxWeight = 0;
    let sessionMaxWeightExercise = '';

    dayObj?.exercises.forEach((ex) => {
      for (let i = 0; i < ex.sets; i++) {
        const key = `${ex.id}_set_${i}`;
        if (state.store.completedSets[key]) {
          setsCompleted++;
          const w = parseFloat(state.store.setWeights[key]) || 0;
          const r = parseInt(state.store.setReps[key], 10) || 0;
          sessionVolumeKg += w * r;
          if (w > sessionMaxWeight) {
            sessionMaxWeight = w;
            sessionMaxWeightExercise = ex.name;
          }
        }
      }
    });

    const logEntry = {
      id: Date.now().toString(),
      dayId,
      dayTitle: dayObj?.title || dayId,
      durationSec: state.activeWorkout.durationSec,
      setsCompleted,
      sessionVolumeKg,
      sessionMaxWeight,
      sessionMaxWeightExercise,
    };

    state.store = {
      ...state.store,
      completedWorkoutLogs: {
        ...state.store.completedWorkoutLogs,
        [dateKey]: [...(state.store.completedWorkoutLogs[dateKey] || []), logEntry],
      },
      completedSets: clearDayChecks(dayObj),
    };
    persistStore(true);
    state.selectedCalDay = dateKey;
    setActiveWorkout(null);
  }

  function getTimerSec(ex) {
    return state.store.customExerciseTimers[ex.id] || ex.defaultTimerSec;
  }

  function setField(bucket, key, value) {
    updateStore({ [bucket]: { ...state.store[bucket], [key]: value } });
  }

  function adjustField(bucket, key, delta, isFloat) {
    const cur = isFloat ? parseFloat(state.store[bucket][key]) || 0 : parseInt(state.store[bucket][key], 10) || 0;
    const next = Math.max(0, cur + delta);
    setField(bucket, key, isFloat ? Number(next.toFixed(1)).toString() : next.toString());
  }

  function toggleSet(ex, idx) {
    unlockAudio();
    const key = `${ex.id}_set_${idx}`;
    const done = !state.store.completedSets[key];
    const nextCompleted = { ...state.store.completedSets, [key]: done };
    state.store = { ...state.store, completedSets: nextCompleted };
    persistStore(true);

    if (done) {
      startRest(ex.name, getTimerSec(ex));
      const day = getSelectedDay();
      const allSetsDone = Array.from({ length: ex.sets }).every((_, sIdx) => !!nextCompleted[`${ex.id}_set_${sIdx}`]);
      if (allSetsDone && state.currentExIdx < day.exercises.length - 1) {
        setTimeout(() => {
          state.currentExIdx = Math.min(day.exercises.length - 1, state.currentExIdx + 1);
          render();
        }, 350);
      }
    } else {
      render();
    }
  }

  function openDraftInBuilder(plan) {
    state.mainTab = 'plans';
    state.lastWorkoutView = 'plans';
    state.aiError = '';
    state.aiCanFallback = false;
    state.builder = {
      editingId: null,
      fromAI: true,
      name: plan.name,
      tagline: plan.tagline || '',
      days: plan.days.map((d) => ({ ...d, exercises: d.exercises.map((ex) => ({ ...ex })) })),
      dayIdx: 0,
      error: '',
    };
    state.openMenuPlanId = null;
    render();
  }

  function openBuilder(plan = null) {
    if (plan) {
      state.builder = {
        editingId: plan.isBuiltIn ? null : plan.id,
        fromAI: false,
        name: plan.name,
        tagline: plan.tagline || '',
        days: plan.days.map((d) => ({ ...d, exercises: d.exercises.map((ex) => ({ ...ex })) })),
        dayIdx: 0,
        error: '',
      };
    } else {
      state.builder = {
        editingId: null,
        fromAI: false,
        name: '',
        tagline: '',
        days: [emptyDay(1)],
        dayIdx: 0,
        error: '',
      };
    }
    state.openMenuPlanId = null;
    render();
  }

  function saveBuilder() {
    const b = state.builder;
    if (!b?.name.trim()) {
      b.error = 'Enter a plan name.';
      render();
      return;
    }
    const cleanDays = b.days
      .map((d, di) => ({
        id: d.id,
        title: d.title.trim() || `Day ${di + 1}`,
        exercises: d.exercises
          .filter((ex) => ex.name.trim())
          .map((ex) => ({
            ...ex,
            name: ex.name.trim(),
            sets: Math.max(1, Math.min(12, parseInt(ex.sets, 10) || 3)),
            reps: (ex.reps || '8-12').trim(),
            defaultTimerSec: Math.max(10, parseInt(ex.defaultTimerSec, 10) || 90),
          })),
      }))
      .filter((d) => d.exercises.length > 0);

    if (!cleanDays.length) {
      b.error = 'Add at least one named exercise.';
      render();
      return;
    }

    const planId = b.editingId || `custom_${Date.now()}`;
    const plan = {
      id: planId,
      name: b.name.trim(),
      tagline: b.tagline.trim() || `${cleanDays.length}-Day Split`,
      isBuiltIn: false,
      days: cleanDays,
    };

    const wasFromAI = !!b.fromAI;
    const nextRoutines = b.editingId
      ? state.store.customRoutines.map((r) => (r.id === b.editingId ? plan : r))
      : [...state.store.customRoutines, plan];

    state.selectedRoutineId = planId;
    state.activeTab = cleanDays[0].id;
    state.mainTab = wasFromAI ? 'plans' : 'days';
    state.lastWorkoutView = wasFromAI ? 'plans' : 'days';
    state.builder = null;
    if (wasFromAI) {
      state.store = { ...state.store, customRoutines: nextRoutines };
      persistStore(true);
      showToast(`Added “${plan.name}” to Workouts`);
    } else {
      updateStore({ customRoutines: nextRoutines });
    }
  }

  function duplicatePlan(plan) {
    const ts = Date.now();
    const copy = {
      ...plan,
      id: `custom_${ts}`,
      name: `${plan.name} (Copy)`,
      isBuiltIn: false,
      days: plan.days.map((d, di) => ({
        ...d,
        id: `day_${ts}_${di}`,
        exercises: d.exercises.map((ex, ei) => ({ ...ex, id: `ex_${ts}_${di}_${ei}` })),
      })),
    };
    state.openMenuPlanId = null;
    updateStore({ customRoutines: [...state.store.customRoutines, copy] });
  }

  Object.assign(Gainz, { clearDayChecks, startDay, initiateStart, finishDay, getTimerSec, setField, adjustField, toggleSet, openDraftInBuilder, openBuilder, saveBuilder, duplicatePlan });
})(window.Gainz = window.Gainz || {});
