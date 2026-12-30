// Workout session flow, set tracking, and plan builder actions.

(function (Gainz) {
  const { toDateKey, estimate1RM, getAllWorkoutLogs, getExercisePRs, getWeightUnit, state, getActiveRoutine, getSelectedDay, persistStore, updateStore, setActiveWorkout, showToast, render, unlockAudio, startRest, syncWakeLock } = Gainz;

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
    const sessionExercises = (dayObj?.exercises || []).map((ex) => ({ ...ex }));
    state.store = { ...state.store, completedSets: clearDayChecks({ exercises: sessionExercises }) };
    persistStore(true);
    state.activeTab = dayId;
    state.currentExIdx = 0;
    state.pendingStartDayId = null;
    setActiveWorkout({
      routineId: activeRoutine.id,
      dayId,
      startTime: Date.now(),
      durationSec: 0,
      sessionExercises,
      warmupKeys: {},
    });
    if (typeof syncWakeLock === 'function') syncWakeLock();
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
    const dayObj = getSelectedDay();
    const warmups = state.activeWorkout.warmupKeys || {};

    let setsCompleted = 0;
    let sessionVolumeKg = 0;
    let sessionMaxWeight = 0;
    let sessionMaxWeightExercise = '';
    const exercises = [];

    dayObj?.exercises.forEach((ex) => {
      const exSets = [];
      for (let i = 0; i < ex.sets; i++) {
        const key = `${ex.id}_set_${i}`;
        if (state.store.completedSets[key]) {
          setsCompleted++;
          const w = parseFloat(state.store.setWeights[key]) || 0;
          const r = parseInt(state.store.setReps[key], 10) || 0;
          const isWarmup = !!warmups[key];
          const vol = Math.round(w * r * 10) / 10;
          if (!isWarmup) {
            sessionVolumeKg += w * r;
            if (w > sessionMaxWeight) {
              sessionMaxWeight = w;
              sessionMaxWeightExercise = ex.name;
            }
          }
          exSets.push(isWarmup ? { weight: w, reps: r, volume: vol, warmup: true } : { weight: w, reps: r, volume: vol });
        }
      }
      if (exSets.length > 0) {
        exercises.push({
          id: ex.id,
          name: ex.name,
          targetReps: ex.reps,
          sets: exSets,
        });
      }
    });

    // Compute post-workout recap against previous history before appending this session
    const prevPRs = new Map(getExercisePRs(state.store.completedWorkoutLogs).map((p) => [p.name.toLowerCase(), p]));
    const prevSameDay = getAllWorkoutLogs(state.store.completedWorkoutLogs).find((l) => l.dayId === dayId);
    const newPRs = [];
    exercises.forEach((ex) => {
      const working = ex.sets.filter((s) => !s?.warmup && (parseFloat(s.weight) || 0) > 0);
      if (!working.length) return;
      const bestW = Math.max(...working.map((s) => parseFloat(s.weight) || 0));
      const best1RM = Math.max(...working.map((s) => estimate1RM(s.weight, s.reps)));
      const prev = prevPRs.get(ex.name.toLowerCase());
      if (!prev || bestW > prev.maxWeight || (best1RM > 0 && best1RM > (prev.est1RM || 0))) {
        newPRs.push({ name: ex.name, weight: bestW, est1RM: best1RM });
      }
    });
    const prevVol = prevSameDay?.sessionVolumeKg || 0;
    const volumeDeltaPct = prevVol > 0 ? Math.round(((sessionVolumeKg - prevVol) / prevVol) * 100) : null;

    const logEntry = {
      id: Date.now().toString(),
      dayId,
      dayTitle: dayObj?.title || dayId,
      durationSec: state.activeWorkout.durationSec,
      setsCompleted,
      sessionVolumeKg,
      sessionMaxWeight,
      sessionMaxWeightExercise,
      exercises,
    };

    state.lastRecap = {
      dayTitle: logEntry.dayTitle,
      durationSec: logEntry.durationSec,
      setsCompleted,
      sessionVolumeKg: Math.round(sessionVolumeKg),
      volumeDeltaPct,
      newPRs,
      unit: getWeightUnit(state.store),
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
    if (typeof syncWakeLock === 'function') syncWakeLock();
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
      const autoAdvance = state.store.prefs?.autoAdvance !== false;
      const allSetsDone = Array.from({ length: ex.sets }).every((_, sIdx) => !!nextCompleted[`${ex.id}_set_${sIdx}`]);
      if (autoAdvance && allSetsDone && state.currentExIdx < day.exercises.length - 1) {
        setTimeout(() => {
          state.currentExIdx = Math.min(day.exercises.length - 1, state.currentExIdx + 1);
          render();
        }, 350);
      }
    } else {
      render();
    }
  }

  function ensureSessionExercises() {
    if (!state.activeWorkout) return null;
    if (!Array.isArray(state.activeWorkout.sessionExercises)) {
      const baseDay = (getActiveRoutine().days || []).find((d) => d.id === state.activeWorkout.dayId);
      state.activeWorkout.sessionExercises = (baseDay?.exercises || []).map((ex) => ({ ...ex }));
    }
    return state.activeWorkout.sessionExercises;
  }

  function toggleWarmupSet(ex, idx) {
    if (!state.activeWorkout) return;
    const key = `${ex.id}_set_${idx}`;
    const nextWarmups = { ...(state.activeWorkout.warmupKeys || {}) };
    if (nextWarmups[key]) delete nextWarmups[key];
    else nextWarmups[key] = true;
    setActiveWorkout({ ...state.activeWorkout, warmupKeys: nextWarmups });
  }

  function addSessionSet(exIdx) {
    const list = ensureSessionExercises();
    if (!list?.[exIdx]) return;
    const cur = list[exIdx];
    const nextList = list.map((item, i) => (i === exIdx ? { ...item, sets: Math.min(12, (parseInt(item.sets, 10) || 1) + 1) } : item));
    setActiveWorkout({ ...state.activeWorkout, sessionExercises: nextList });
    showToast(`Added set ${Math.min(12, (parseInt(cur.sets, 10) || 1) + 1)}`);
  }

  function removeSessionSet(exIdx) {
    const list = ensureSessionExercises();
    if (!list?.[exIdx]) return;
    const cur = list[exIdx];
    if ((parseInt(cur.sets, 10) || 1) <= 1) return;
    const lastIdx = cur.sets - 1;
    const key = `${cur.id}_set_${lastIdx}`;
    const nextCompleted = { ...state.store.completedSets };
    delete nextCompleted[key];
    state.store = { ...state.store, completedSets: nextCompleted };
    persistStore(true);
    const nextWarmups = { ...(state.activeWorkout.warmupKeys || {}) };
    delete nextWarmups[key];
    const nextList = list.map((item, i) => (i === exIdx ? { ...item, sets: item.sets - 1 } : item));
    setActiveWorkout({ ...state.activeWorkout, sessionExercises: nextList, warmupKeys: nextWarmups });
  }

  function swapSessionExercise(exIdx, newName) {
    const clean = String(newName || '').trim();
    if (!clean) return;
    const list = ensureSessionExercises();
    if (!list?.[exIdx]) return;
    const oldEx = list[exIdx];
    const swapped = {
      ...oldEx,
      id: `swap_${Date.now()}_${exIdx}`,
      name: clean,
    };
    const nextCompleted = { ...state.store.completedSets };
    for (let i = 0; i < oldEx.sets; i++) delete nextCompleted[`${oldEx.id}_set_${i}`];
    state.store = { ...state.store, completedSets: nextCompleted };
    persistStore(true);
    const nextList = list.map((item, i) => (i === exIdx ? swapped : item));
    state.swapTargetExIdx = null;
    state.swapDraftName = '';
    setActiveWorkout({ ...state.activeWorkout, sessionExercises: nextList });
    showToast(`Swapped to ${clean}`);
  }

  function openDraftInBuilder(plan) {
    state.mainTab = 'plans';
    state.lastWorkoutView = 'plans';
    state.aiError = '';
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

  function deleteWorkoutLog(dateKey, logId) {
    const existing = state.store.completedWorkoutLogs?.[dateKey] || [];
    const remaining = existing.filter((l) => String(l.id) !== String(logId));
    const nextLogs = { ...state.store.completedWorkoutLogs };
    if (remaining.length > 0) nextLogs[dateKey] = remaining;
    else delete nextLogs[dateKey];

    if (String(state.expandedLogId) === String(logId)) state.expandedLogId = null;
    state.logToDelete = null;
    state.store = { ...state.store, completedWorkoutLogs: nextLogs };
    persistStore(true);
    showToast('Workout log deleted');
  }

  function fillSetsFromLast(ex, lastSets) {
    if (!Array.isArray(lastSets) || !lastSets.length) return;
    const nextW = { ...state.store.setWeights };
    const nextR = { ...state.store.setReps };
    for (let i = 0; i < ex.sets; i++) {
      const prev = lastSets[i] || lastSets[lastSets.length - 1];
      if (!prev) continue;
      const key = `${ex.id}_set_${i}`;
      if (!nextW[key] && prev.weight > 0) nextW[key] = String(prev.weight);
      if (!nextR[key] && prev.reps > 0) nextR[key] = String(prev.reps);
    }
    updateStore({ setWeights: nextW, setReps: nextR });
    showToast('Prefilled from last session');
  }

  Object.assign(Gainz, { clearDayChecks, startDay, initiateStart, finishDay, deleteWorkoutLog, fillSetsFromLast, toggleWarmupSet, addSessionSet, removeSessionSet, swapSessionExercise, getTimerSec, setField, adjustField, toggleSet, openDraftInBuilder, openBuilder, saveBuilder, duplicatePlan });
})(window.Gainz = window.Gainz || {});
