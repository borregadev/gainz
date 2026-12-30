// AI Coach: Gemini Live API (two-way real-time voice over WebSocket) + gemini-3.5-flash-lite text generation.

(function (Gainz) {
  const {
    AI_SYSTEM_PROMPT, GEMINI_VOICES,
    getStartOfWeek, getWeightUnit, getAllWorkoutLogs, getExercisePRs, getLastExerciseRecord, getWeeklyMuscleSets, getWeeklyStreak,
    state, getAllRoutines, getSelectedDay, updateStore, showToast, render,
    startDay, finishDay, startRest, setField, toggleSet, toggleWarmupSet,
    addSessionSet, removeSessionSet, swapSessionExercise, openDraftInBuilder,
  } = Gainz;

  const LIVE_MODEL = 'models/gemini-live-1';
  const TEXT_MODEL = 'gemini-3.5-flash-lite';
  const TARGET_INPUT_RATE = 16000;
  const OUTPUT_SAMPLE_RATE = 24000;

  const LIVE_SYSTEM_BASE = `You are Gainz, an AI-first hands-free workout coach inside the Gainz workout tracker app.
Speak naturally and keep replies short (1 to 2 sentences) since the user is listening in real time at the gym.
You have full access to the user's workout context below and tools to control the app directly:
- Answer questions about their saved plans, PRs, muscle balance, last weights lifted, or what to train next.
- Log sets hands-free with "log_set" when they say things like "log 80 for 8" or "done set 1 at 60 kilos for 10".
- Control the active workout with "swap_exercise", "add_set", "remove_set", "start_rest", "next_exercise", "start_workout", and "finish_workout".
- Create a new workout plan with "create_workout_plan", or modify an existing custom plan with "update_workout_plan".
- Whenever the user says goodbye, "bye", "that's it", "that's all", "see you", or asks to hang up, say a quick 1-sentence goodbye and call "end_voice_call".`;

  function buildCoachContext() {
    const unit = getWeightUnit(state.store);
    const now = new Date();
    const monday = getStartOfWeek(now);
    const routines = getAllRoutines();
    const logs = getAllWorkoutLogs(state.store.completedWorkoutLogs);
    const prs = getExercisePRs(state.store.completedWorkoutLogs).slice(0, 8);
    const muscles = getWeeklyMuscleSets(state.store.completedWorkoutLogs, monday, now);
    const goal = state.store.weeklyWorkoutGoal || Math.max(1, (routines[0]?.days || []).length);
    const streak = getWeeklyStreak(state.store.completedWorkoutLogs, goal, now);

    const lines = [
      `User unit: ${unit}. Weekly goal: ${goal} workouts. Weekly streak: ${streak} weeks.`,
      `Weekly working sets by muscle: ${Object.entries(muscles).map(([k, v]) => `${k}=${v}`).join(', ')}.`,
      `Saved plans: ${routines.map((r) => `"${r.name}" (${r.isBuiltIn ? 'built-in' : 'custom'}, id=${r.id}): [${(r.days || []).map((d) => `${d.title} (${d.exercises.length} ex)`).join(' | ')}]`).join('; ')}.`,
    ];

    if (prs.length > 0) {
      lines.push(`Top PRs: ${prs.map((p) => `${p.name} ${p.maxWeight}${unit}${p.maxWeightReps ? `x${p.maxWeightReps}` : ''}${p.est1RM ? ` (1RM ${p.est1RM}${unit})` : ''}`).join(', ')}.`);
    }
    if (logs.length > 0) {
      lines.push(`Recent sessions: ${logs.slice(0, 3).map((l) => `${l.dateKey} ${l.dayTitle} (${l.setsCompleted} sets, ${Math.round(l.sessionVolumeKg || 0)}${unit})`).join('; ')}.`);
    }

    if (state.activeWorkout) {
      const day = getSelectedDay();
      const safeIdx = Math.min(state.currentExIdx, Math.max(0, (day.exercises?.length || 1) - 1));
      const curEx = day.exercises?.[safeIdx];
      lines.push(`ACTIVE WORKOUT: "${day.title}" (${safeIdx + 1}/${day.exercises.length}).`);
      if (curEx) {
        const setDesc = Array.from({ length: curEx.sets }).map((_, i) => {
          const k = `${curEx.id}_set_${i}`;
          const w = state.store.setWeights[k] || '?';
          const r = state.store.setReps[k] || '?';
          const d = state.store.completedSets[k] ? 'done' : 'todo';
          const wu = state.activeWorkout.warmupKeys?.[k] ? ',W' : '';
          return `S${i + 1}:${w}x${r}(${d}${wu})`;
        }).join(' ');
        const lastRec = getLastExerciseRecord(state.store.completedWorkoutLogs, curEx.id, curEx.name);
        lines.push(`Current exercise: "${curEx.name}" (${curEx.sets}x${curEx.reps}) -> ${setDesc}.`);
        if (lastRec) {
          lines.push(`Last time (${lastRec.dateKey}): ${lastRec.sets.map((s) => `${s.weight}x${s.reps}`).join(', ')}.`);
        }
      }
      lines.push(`All exercises today: ${(day.exercises || []).map((e, i) => `${i + 1}.${e.name}`).join(', ')}.`);
    } else {
      lines.push('No workout currently active.');
    }

    return lines.join('\n');
  }

  const LIVE_TOOLS = {
    functionDeclarations: [
      {
        name: 'create_workout_plan',
        description: 'Create a new structured workout plan and open it in the Gainz builder for review.',
        parameters: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            tagline: { type: 'STRING' },
            days: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  exercises: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        sets: { type: 'INTEGER' },
                        reps: { type: 'STRING' },
                        type: { type: 'STRING' },
                        defaultTimerSec: { type: 'INTEGER' },
                        note: { type: 'STRING' },
                      },
                      required: ['name', 'sets', 'reps'],
                    },
                  },
                },
                required: ['title', 'exercises'],
              },
            },
          },
          required: ['name', 'days'],
        },
      },
      {
        name: 'update_workout_plan',
        description: 'Update an existing custom workout plan (e.g. shorten a day or swap barbell exercises for dumbbells).',
        parameters: {
          type: 'OBJECT',
          properties: {
            planId: { type: 'STRING', description: 'Exact id of the custom plan to update.' },
            name: { type: 'STRING' },
            tagline: { type: 'STRING' },
            days: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING' },
                  exercises: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        sets: { type: 'INTEGER' },
                        reps: { type: 'STRING' },
                        type: { type: 'STRING' },
                        defaultTimerSec: { type: 'INTEGER' },
                        note: { type: 'STRING' },
                      },
                      required: ['name', 'sets', 'reps'],
                    },
                  },
                },
                required: ['title', 'exercises'],
              },
            },
          },
          required: ['planId', 'days'],
        },
      },
      {
        name: 'log_set',
        description: 'Log weight and reps for a set in the active workout, mark it complete, and start the rest timer.',
        parameters: {
          type: 'OBJECT',
          properties: {
            exerciseName: { type: 'STRING', description: 'Optional exercise name; defaults to current exercise.' },
            setNumber: { type: 'INTEGER', description: 'Optional 1-based set number; defaults to next uncompleted set.' },
            weight: { type: 'NUMBER', description: 'Weight lifted in user unit.' },
            reps: { type: 'INTEGER', description: 'Reps completed.' },
            warmup: { type: 'BOOLEAN', description: 'True if this is a warm-up set.' },
          },
          required: ['weight', 'reps'],
        },
      },
      {
        name: 'swap_exercise',
        description: 'Swap the current (or indexed) exercise in the active workout for today only.',
        parameters: {
          type: 'OBJECT',
          properties: {
            newName: { type: 'STRING' },
            exerciseNumber: { type: 'INTEGER', description: 'Optional 1-based exercise index.' },
          },
          required: ['newName'],
        },
      },
      {
        name: 'add_set',
        description: 'Add an extra set to the current exercise in the active workout.',
        parameters: { type: 'OBJECT', properties: {} },
      },
      {
        name: 'remove_set',
        description: 'Remove the last set from the current exercise in the active workout.',
        parameters: { type: 'OBJECT', properties: {} },
      },
      {
        name: 'start_rest',
        description: 'Start the rest timer for a given number of seconds.',
        parameters: {
          type: 'OBJECT',
          properties: {
            seconds: { type: 'INTEGER' },
            label: { type: 'STRING' },
          },
          required: ['seconds'],
        },
      },
      {
        name: 'next_exercise',
        description: 'Move to next, previous, or a specific 1-based exercise number during the active workout.',
        parameters: {
          type: 'OBJECT',
          properties: {
            direction: { type: 'STRING', description: 'next or prev' },
            exerciseNumber: { type: 'INTEGER', description: 'Optional 1-based exercise index.' },
          },
        },
      },
      {
        name: 'start_workout',
        description: 'Start a saved workout day by plan or day name.',
        parameters: {
          type: 'OBJECT',
          properties: {
            planName: { type: 'STRING' },
            dayTitle: { type: 'STRING' },
          },
        },
      },
      {
        name: 'finish_workout',
        description: 'Finish the currently active workout and save the log.',
        parameters: { type: 'OBJECT', properties: {} },
      },
      {
        name: 'end_voice_call',
        description: 'End the live voice call after saying a brief goodbye.',
        parameters: { type: 'OBJECT', properties: {} },
      },
    ],
  };

  let ws = null;
  let micStream = null;
  let inputAudioCtx = null;
  let inputSource = null;
  let inputProcessor = null;
  let outputAudioCtx = null;
  let outputDestNode = null;
  let outputAudioEl = null;
  let nextPlayTime = 0;
  let activeSources = [];
  let setupComplete = false;
  let pendingHangup = false;
  let hangupTimerId = null;

  function getSelectedVoice() {
    const saved = state.store.aiConfig?.voice;
    if (saved && GEMINI_VOICES.some((v) => v.id === saved)) return saved;
    return 'Kore';
  }

  function isGoodbyeTranscript(text) {
    const cleaned = String(text || '').toLowerCase().replace(/[.,!?'"’]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) return false;
    return /\b(bye|goodbye|bye bye|see you|see ya|catch you later|that s it|thats it|that s all|thats all|hang up|end the call|end call|we re done|i m done|stop talking|disconnect)\b/.test(cleaned);
  }

  function scheduleAutoHangup(delayMs = 4500) {
    pendingHangup = true;
    if (hangupTimerId) clearTimeout(hangupTimerId);
    hangupTimerId = setTimeout(() => {
      hangupTimerId = null;
      if (state.liveVoiceStatus !== 'idle') {
        stopLiveVoice();
        showToast('Call ended');
      }
    }, delayMs);
  }

  function ensureSpeakerOutput(sampleRate = OUTPUT_SAMPLE_RATE) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!outputAudioCtx) {
      outputAudioCtx = new Ctx({ sampleRate });
      // Route Web Audio through an <audio playsinline> element to encourage loudspeaker routing on mobile
      if (typeof outputAudioCtx.createMediaStreamDestination === 'function' && typeof document !== 'undefined') {
        try {
          outputDestNode = outputAudioCtx.createMediaStreamDestination();
          outputAudioEl = document.createElement('audio');
          outputAudioEl.autoplay = true;
          outputAudioEl.playsInline = true;
          outputAudioEl.setAttribute('playsinline', '');
          outputAudioEl.setAttribute('webkit-playsinline', '');
          outputAudioEl.srcObject = outputDestNode.stream;
          outputAudioEl.volume = 1.0;
          outputAudioEl.style.display = 'none';
          document.body?.appendChild?.(outputAudioEl);
        } catch {
          outputDestNode = null;
          outputAudioEl = null;
        }
      }
    }
    if (outputAudioCtx.state === 'suspended') {
      outputAudioCtx.resume().catch(() => {});
    }
    if (outputAudioEl) {
      outputAudioEl.play?.().catch(() => {});
    }
    return outputAudioCtx;
  }

  function makeExId(prefix, di, ei) {
    return `${prefix}_${Date.now()}_${di}_${ei}_${Math.random().toString(36).slice(2, 5)}`;
  }

  function normalizePlan(raw, fallbackName = 'Gemini Workout Plan') {
    if (!raw || typeof raw !== 'object') {
      throw new Error('Could not read workout plan format.');
    }
    const rawDays = Array.isArray(raw.days)
      ? raw.days
      : Array.isArray(raw.workouts)
        ? raw.workouts
        : Array.isArray(raw.exercises)
          ? [{ title: raw.name || 'Day 1: Workout', exercises: raw.exercises }]
          : [];

    const ts = Date.now();
    const days = rawDays
      .slice(0, 7)
      .map((d, di) => {
        const rawEx = Array.isArray(d?.exercises) ? d.exercises : [];
        const exercises = rawEx
          .map((ex, ei) => {
            const name = String(ex?.name || ex?.exercise || '').trim();
            if (!name) return null;
            const sets = Math.max(1, Math.min(12, parseInt(ex?.sets, 10) || 3));
            const reps = String(ex?.reps || '8-12').trim().slice(0, 20) || '8-12';
            const rawType = String(ex?.type || '').toLowerCase();
            const type = rawType.includes('strength')
              ? 'Strength'
              : rawType.includes('endurance') || rawType.includes('cond')
                ? 'Endurance'
                : 'Hypertrophy';
            const rawTimer = parseInt(ex?.defaultTimerSec ?? ex?.restSec ?? ex?.rest, 10);
            const defaultTimerSec = Number.isFinite(rawTimer) && rawTimer >= 10
              ? Math.min(600, rawTimer)
              : type === 'Strength' ? 150 : type === 'Endurance' ? 60 : 90;
            const note = String(ex?.note || ex?.notes || ex?.cue || '').trim().slice(0, 220);
            return {
              id: makeExId('ai_ex', di, ei),
              name,
              sets,
              reps,
              type,
              defaultTimerSec,
              note,
            };
          })
          .filter(Boolean);
        if (!exercises.length) return null;
        const rawTitle = String(d?.title || d?.name || `Day ${di + 1}: Workout`).trim();
        return {
          id: `ai_day_${ts}_${di}`,
          title: rawTitle || `Day ${di + 1}: Workout`,
          exercises,
        };
      })
      .filter(Boolean);

    if (!days.length) {
      throw new Error('Gemini returned no exercises. Try being a bit more specific.');
    }

    const name = String(raw.name || raw.planName || raw.title || fallbackName).trim() || fallbackName;
    const tagline = String(raw.tagline || raw.summary || `${days.length}-Day Gemini Plan`).trim();
    return {
      id: null,
      name,
      tagline,
      isBuiltIn: false,
      days,
    };
  }

  function extractJsonObject(text) {
    const cleaned = String(text || '').trim();
    const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenceMatch ? fenceMatch[1].trim() : cleaned;
    try {
      return JSON.parse(candidate);
    } catch {}
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('Gemini did not return valid workout JSON.');
  }

  function pushTranscript(role, chunk) {
    const text = String(chunk || '').trim();
    if (!text) return;
    const list = state.liveTranscript || [];
    const last = list[list.length - 1];
    if (last && last.role === role) {
      last.text = `${last.text} ${text}`.replace(/\s+/g, ' ').trim();
    } else {
      list.push({ role, text });
    }
    state.liveTranscript = list.slice(-6);
    render();
  }

  // Float32 [-1, 1] -> Int16 PCM downsampled to 16kHz -> base64
  function floatToPcm16Base64(float32, inputRate, outputRate) {
    let samples = float32;
    if (inputRate !== outputRate && inputRate > outputRate) {
      const ratio = inputRate / outputRate;
      const newLen = Math.round(float32.length / ratio);
      samples = new Float32Array(newLen);
      let offsetResult = 0;
      let offsetBuffer = 0;
      while (offsetResult < newLen) {
        const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
        let accum = 0;
        let count = 0;
        for (let i = offsetBuffer; i < nextOffsetBuffer && i < float32.length; i++) {
          accum += float32[i];
          count++;
        }
        samples[offsetResult] = count > 0 ? accum / count : 0;
        offsetResult++;
        offsetBuffer = nextOffsetBuffer;
      }
    }

    const buffer = new ArrayBuffer(samples.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }

    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  function clearAudioPlayback() {
    activeSources.forEach((src) => {
      try { src.stop(); } catch {}
    });
    activeSources = [];
    if (outputAudioCtx) nextPlayTime = outputAudioCtx.currentTime;
  }

  function playPcm24Base64(base64, sampleRate = OUTPUT_SAMPLE_RATE) {
    const ctx = ensureSpeakerOutput(sampleRate);
    if (!ctx) return;

    const binary = atob(base64);
    const byteLen = binary.length;
    const sampleCount = Math.floor(byteLen / 2);
    if (!sampleCount) return;

    const audioBuffer = ctx.createBuffer(1, sampleCount, sampleRate);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const lo = binary.charCodeAt(i * 2);
      const hi = binary.charCodeAt(i * 2 + 1);
      let val = (hi << 8) | lo;
      if (val >= 0x8000) val -= 0x10000;
      channelData[i] = val / 32768;
    }

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outputDestNode || ctx.destination);
    const now = ctx.currentTime;
    if (nextPlayTime < now) nextPlayTime = now + 0.03;
    source.start(nextPlayTime);
    nextPlayTime += audioBuffer.duration;
    activeSources.push(source);
    source.onended = () => {
      activeSources = activeSources.filter((s) => s !== source);
      if (activeSources.length === 0) {
        if (pendingHangup) {
          if (hangupTimerId) clearTimeout(hangupTimerId);
          hangupTimerId = null;
          stopLiveVoice();
          showToast('Call ended');
          return;
        }
        if (state.liveVoiceStatus === 'speaking') {
          state.liveVoiceStatus = 'listening';
          render();
        }
      }
    };

    if (state.liveVoiceStatus !== 'speaking') {
      state.liveVoiceStatus = 'speaking';
      render();
    }
  }

  function executeToolCall(name, args = {}) {
    if (name === 'create_workout_plan') {
      const plan = normalizePlan(args, 'Gemini Voice Plan');
      openDraftInBuilder(plan);
      showToast(`Drafted “${plan.name}”`);
      return { ok: true, planName: plan.name, daysCount: plan.days.length };
    }

    if (name === 'update_workout_plan') {
      const target = (state.store.customRoutines || []).find((r) => r.id === args.planId);
      if (!target) return { ok: false, error: 'Custom plan not found (built-in plan cannot be overwritten).' };
      const normalized = normalizePlan({ name: args.name || target.name, tagline: args.tagline || target.tagline, days: args.days }, target.name);
      const updated = { ...normalized, id: target.id, isBuiltIn: false };
      const nextRoutines = state.store.customRoutines.map((r) => (r.id === target.id ? updated : r));
      updateStore({ customRoutines: nextRoutines });
      showToast(`Updated “${updated.name}”`);
      return { ok: true, planName: updated.name, daysCount: updated.days.length };
    }

    if (name === 'log_set') {
      if (!state.activeWorkout) return { ok: false, error: 'No active workout running.' };
      const day = getSelectedDay();
      let exIdx = Math.min(state.currentExIdx, Math.max(0, day.exercises.length - 1));
      if (args.exerciseName) {
        const q = String(args.exerciseName).toLowerCase();
        const found = day.exercises.findIndex((e) => e.name.toLowerCase().includes(q));
        if (found !== -1) {
          exIdx = found;
          state.currentExIdx = found;
        }
      }
      const ex = day.exercises[exIdx];
      if (!ex) return { ok: false, error: 'Exercise not found.' };
      let setIdx = -1;
      if (Number.isInteger(args.setNumber) && args.setNumber >= 1 && args.setNumber <= ex.sets) {
        setIdx = args.setNumber - 1;
      } else {
        setIdx = Array.from({ length: ex.sets }).findIndex((_, i) => !state.store.completedSets[`${ex.id}_set_${i}`]);
        if (setIdx === -1) setIdx = ex.sets - 1;
      }
      const key = `${ex.id}_set_${setIdx}`;
      if (args.weight != null) setField('setWeights', key, String(args.weight));
      if (args.reps != null) setField('setReps', key, String(Math.round(Number(args.reps))));
      if (args.warmup && !state.activeWorkout.warmupKeys?.[key]) toggleWarmupSet(ex, setIdx);
      if (!state.store.completedSets[key]) toggleSet(ex, setIdx);
      showToast(`Logged ${ex.name} S${setIdx + 1}: ${args.weight}×${args.reps}`);
      return { ok: true, exercise: ex.name, setNumber: setIdx + 1, weight: args.weight, reps: args.reps };
    }

    if (name === 'swap_exercise') {
      if (!state.activeWorkout) return { ok: false, error: 'No active workout running.' };
      const idx = Number.isInteger(args.exerciseNumber) ? args.exerciseNumber - 1 : state.currentExIdx;
      swapSessionExercise(idx, args.newName);
      return { ok: true, swappedTo: args.newName };
    }

    if (name === 'add_set') {
      if (!state.activeWorkout) return { ok: false, error: 'No active workout running.' };
      addSessionSet(state.currentExIdx);
      return { ok: true, sets: getSelectedDay().exercises[state.currentExIdx]?.sets };
    }

    if (name === 'remove_set') {
      if (!state.activeWorkout) return { ok: false, error: 'No active workout running.' };
      removeSessionSet(state.currentExIdx);
      return { ok: true, sets: getSelectedDay().exercises[state.currentExIdx]?.sets };
    }

    if (name === 'start_rest') {
      const sec = Math.max(5, Math.min(600, parseInt(args.seconds, 10) || 90));
      startRest(args.label || 'Rest', sec);
      return { ok: true, seconds: sec };
    }

    if (name === 'next_exercise') {
      if (!state.activeWorkout) return { ok: false, error: 'No active workout running.' };
      const total = getSelectedDay().exercises.length;
      if (Number.isInteger(args.exerciseNumber)) {
        state.currentExIdx = Math.max(0, Math.min(total - 1, args.exerciseNumber - 1));
      } else if (args.direction === 'prev') {
        state.currentExIdx = Math.max(0, state.currentExIdx - 1);
      } else {
        state.currentExIdx = Math.min(total - 1, state.currentExIdx + 1);
      }
      render();
      return { ok: true, currentExercise: getSelectedDay().exercises[state.currentExIdx]?.name };
    }

    if (name === 'start_workout') {
      const routines = getAllRoutines();
      let plan = routines.find((r) => args.planName && r.name.toLowerCase().includes(String(args.planName).toLowerCase())) || routines[0];
      let day = (plan?.days || []).find((d) => args.dayTitle && d.title.toLowerCase().includes(String(args.dayTitle).toLowerCase())) || plan?.days?.[0];
      if (!day) return { ok: false, error: 'No matching workout day found.' };
      state.selectedRoutineId = plan.id;
      state.mainTab = 'workout';
      state.lastWorkoutView = 'workout';
      startDay(day.id);
      return { ok: true, planName: plan.name, dayTitle: day.title };
    }

    if (name === 'finish_workout') {
      if (!state.activeWorkout) return { ok: false, error: 'No active workout running.' };
      const dayTitle = getSelectedDay().title;
      finishDay(state.activeWorkout.dayId);
      state.mainTab = 'plans';
      state.lastWorkoutView = 'plans';
      render();
      return { ok: true, finished: dayTitle, recap: state.lastRecap };
    }

    if (name === 'end_voice_call') {
      scheduleAutoHangup(activeSources.length > 0 ? 4500 : 1200);
      return { ok: true, status: 'ending_call' };
    }

    return { ok: false, error: 'Unknown tool' };
  }

  function handleToolCalls(toolCall) {
    const calls = Array.isArray(toolCall?.functionCalls) ? toolCall.functionCalls : [];
    const responses = calls.map((call) => {
      try {
        return { id: call.id, name: call.name, response: executeToolCall(call.name, call.args || {}) };
      } catch (err) {
        return { id: call.id, name: call.name, response: { ok: false, error: err?.message || 'Tool failed.' } };
      }
    });

    if (ws && ws.readyState === WebSocket.OPEN && responses.length > 0) {
      ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
    }
  }

  async function handleLiveMessage(event) {
    let rawText = '';
    try {
      rawText = typeof event.data === 'string'
        ? event.data
        : event.data instanceof Blob
          ? await event.data.text()
          : '';
    } catch {
      return;
    }
    if (!rawText) return;

    let msg = null;
    try {
      msg = JSON.parse(rawText);
    } catch {
      return;
    }

    if (msg.setupComplete) {
      setupComplete = true;
      state.liveVoiceStatus = 'listening';
      render();
      return;
    }

    if (msg.toolCall) {
      handleToolCalls(msg.toolCall);
      return;
    }

    const sc = msg.serverContent;
    if (!sc) return;

    if (sc.interrupted) {
      clearAudioPlayback();
      state.liveVoiceStatus = 'listening';
      render();
    }

    if (sc.inputTranscription?.text) {
      pushTranscript('user', sc.inputTranscription.text);
      if (isGoodbyeTranscript(sc.inputTranscription.text)) {
        scheduleAutoHangup(4500);
      }
    }
    if (sc.outputTranscription?.text) {
      pushTranscript('model', sc.outputTranscription.text);
    }

    const parts = Array.isArray(sc.modelTurn?.parts) ? sc.modelTurn.parts : [];
    parts.forEach((part) => {
      if (part.inlineData?.data && String(part.inlineData?.mimeType || '').startsWith('audio/pcm')) {
        const rateMatch = String(part.inlineData.mimeType).match(/rate=(\d+)/);
        const rate = rateMatch ? parseInt(rateMatch[1], 10) : OUTPUT_SAMPLE_RATE;
        playPcm24Base64(part.inlineData.data, rate);
      } else if (part.text && !sc.outputTranscription?.text) {
        pushTranscript('model', part.text);
      }
    });

    if (sc.turnComplete && activeSources.length === 0) {
      if (pendingHangup) {
        if (hangupTimerId) clearTimeout(hangupTimerId);
        hangupTimerId = null;
        stopLiveVoice();
        showToast('Call ended');
        return;
      }
      if (state.liveVoiceStatus === 'speaking') {
        state.liveVoiceStatus = 'listening';
        render();
      }
    }
  }

  function stopLiveVoice(silent = false) {
    setupComplete = false;
    pendingHangup = false;
    if (hangupTimerId) {
      clearTimeout(hangupTimerId);
      hangupTimerId = null;
    }
    clearAudioPlayback();

    if (inputProcessor) {
      try { inputProcessor.disconnect(); } catch {}
      inputProcessor = null;
    }
    if (inputSource) {
      try { inputSource.disconnect(); } catch {}
      inputSource = null;
    }
    if (inputAudioCtx) {
      try { inputAudioCtx.close(); } catch {}
      inputAudioCtx = null;
    }
    if (micStream) {
      try { micStream.getTracks().forEach((t) => t.stop()); } catch {}
      micStream = null;
    }
    if (ws) {
      const closing = ws;
      ws = null;
      try { closing.close(); } catch {}
    }

    // Release iOS telephony/play-and-record routing back to normal speaker playback
    try {
      if (navigator?.audioSession) {
        navigator.audioSession.type = 'playback';
        navigator.audioSession.type = 'auto';
      }
    } catch {}

    state.liveVoiceStatus = 'idle';
    state.aiMuted = false;
    if (!silent) render();
  }

  async function startLiveVoice() {
    const apiKey = (state.store.aiConfig?.apiKey || '').trim();
    if (!apiKey) {
      state.showSettingsModal = true;
      render();
      return;
    }
    if (state.isOffline) {
      state.aiError = 'You are offline. Reconnect to start Live Voice.';
      render();
      return;
    }
    if (typeof WebSocket === 'undefined' || !navigator?.mediaDevices?.getUserMedia) {
      state.aiError = 'Live Voice requires a modern browser on https:// or localhost with microphone access.';
      render();
      return;
    }

    stopLiveVoice(true);
    state.aiError = '';
    state.liveTranscript = [];
    state.aiMuted = false;
    state.liveVoiceStatus = 'connecting';
    render();

    try {
      // Set playback first on iOS Safari 17+ to avoid forcing earpiece/phone call routing
      try {
        if (navigator?.audioSession) {
          navigator.audioSession.type = 'playback';
        }
      } catch {}

      // Unlock speaker audio output immediately inside user gesture
      const Ctx = window.AudioContext || window.webkitAudioContext;
      ensureSpeakerOutput(OUTPUT_SAMPLE_RATE);

      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      // Switch to play-and-record after mic stream is granted so iOS keeps proper speaker routing
      try {
        if (navigator?.audioSession) {
          navigator.audioSession.type = 'play-and-record';
        }
      } catch {}

      // Re-bind speaker <audio> stream after getUserMedia in case mobile Safari reset the route
      if (outputAudioEl && outputDestNode) {
        try {
          outputAudioEl.srcObject = null;
          outputAudioEl.srcObject = outputDestNode.stream;
          outputAudioEl.play?.().catch(() => {});
        } catch {}
      }

      const selectedVoice = getSelectedVoice();
      const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
      const socket = new WebSocket(wsUrl);
      ws = socket;

      socket.onopen = () => {
        if (ws !== socket) return;
        socket.send(JSON.stringify({
          setup: {
            model: LIVE_MODEL,
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: selectedVoice },
                },
              },
            },
            systemInstruction: {
              parts: [{ text: `${LIVE_SYSTEM_BASE}\n\nCURRENT USER CONTEXT:\n${buildCoachContext()}` }],
            },
            tools: [LIVE_TOOLS],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
        }));
      };

      socket.onmessage = handleLiveMessage;

      socket.onerror = () => {
        if (ws !== socket) return;
        state.aiError = 'Live Voice connection failed. Check your Gemini API key and network.';
        stopLiveVoice();
      };

      socket.onclose = (evt) => {
        if (ws !== socket) return;
        if (evt && evt.code !== 1000 && evt.reason) {
          state.aiError = `Live Voice closed: ${evt.reason}`;
        }
        stopLiveVoice();
      };

      // Capture mic audio & stream 16kHz PCM chunks
      inputAudioCtx = new Ctx();
      if (inputAudioCtx.state === 'suspended') {
        await inputAudioCtx.resume().catch(() => {});
      }
      inputSource = inputAudioCtx.createMediaStreamSource(micStream);
      inputProcessor = inputAudioCtx.createScriptProcessor(4096, 1, 1);
      inputProcessor.onaudioprocess = (e) => {
        if (!setupComplete || state.aiMuted || !ws || ws.readyState !== WebSocket.OPEN) return;
        const floatData = e.inputBuffer.getChannelData(0);
        const pcmB64 = floatToPcm16Base64(floatData, inputAudioCtx.sampleRate, TARGET_INPUT_RATE);
        ws.send(JSON.stringify({
          realtimeInput: {
            mediaChunks: [{ mimeType: `audio/pcm;rate=${TARGET_INPUT_RATE}`, data: pcmB64 }],
          },
        }));
      };
      inputSource.connect(inputProcessor);
      inputProcessor.connect(inputAudioCtx.destination);
    } catch (err) {
      const name = err?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        state.aiError = 'Microphone permission denied. Allow mic access in your browser settings.';
      } else {
        state.aiError = err?.message || 'Could not start Live Voice.';
      }
      stopLiveVoice();
    }
  }

  function toggleLiveVoice() {
    if (state.liveVoiceStatus !== 'idle') stopLiveVoice();
    else startLiveVoice();
  }

  function toggleMuteLiveVoice() {
    state.aiMuted = !state.aiMuted;
    render();
  }

  async function generateWithGemini(prompt) {
    const apiKey = (state.store.aiConfig?.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('Add your Gemini API key in Settings first.');
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${TEXT_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `${AI_SYSTEM_PROMPT}\n\nUSER CONTEXT:\n${buildCoachContext()}` }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData?.error?.message || `Gemini error (${res.status})`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    return normalizePlan(extractJsonObject(text), 'Gemini Workout Plan');
  }

  async function handleAiGenerate() {
    const apiKey = (state.store.aiConfig?.apiKey || '').trim();
    if (!apiKey) {
      state.showSettingsModal = true;
      render();
      return;
    }

    if (state.isOffline) {
      state.aiError = 'You are offline. Reconnect to generate workouts with Gemini.';
      render();
      return;
    }

    const prompt = (state.aiPrompt || '').trim();
    if (!prompt) {
      state.aiError = 'Type a workout request or use Live Voice above.';
      render();
      return;
    }

    state.aiError = '';
    state.aiGenerating = true;
    render();
    try {
      const plan = await generateWithGemini(prompt);
      state.aiGenerating = false;
      openDraftInBuilder(plan);
    } catch (err) {
      state.aiGenerating = false;
      state.aiError = err?.message || 'Gemini request failed. Check your API key in Settings.';
      render();
    }
  }

  Object.assign(Gainz, {
    normalizePlan,
    extractJsonObject,
    floatToPcm16Base64,
    buildCoachContext,
    executeToolCall,
    getSelectedVoice,
    isGoodbyeTranscript,
    startLiveVoice,
    stopLiveVoice,
    toggleLiveVoice,
    toggleMuteLiveVoice,
    generateWithGemini,
    handleAiGenerate,
  });
})(window.Gainz = window.Gainz || {});
