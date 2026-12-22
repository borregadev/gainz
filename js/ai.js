// AI Coach: smart offline generator, live Gemini/OpenAI calls, and routine parser.

(function (Gainz) {
  const { AI_SYSTEM_PROMPT, EXERCISE_LIBRARY, state, render, openDraftInBuilder } = Gainz;

  function makeExId(prefix, di, ei) {
    return `${prefix}_${Date.now()}_${di}_${ei}_${Math.random().toString(36).slice(2, 5)}`;
  }

  function normalizePlan(raw, fallbackName = 'AI Workout Plan') {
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
      throw new Error('No exercises found in the plan. Include at least one day with exercises.');
    }

    const name = String(raw.name || raw.planName || raw.title || fallbackName).trim() || fallbackName;
    const tagline = String(raw.tagline || raw.summary || `${days.length}-Day AI Plan`).trim();
    return {
      id: null,
      name,
      tagline,
      isBuiltIn: false,
      days,
    };
  }

  function parseRestSeconds(str) {
    if (!str) return null;
    const s = str.toLowerCase();
    const msMatch = s.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\s*(?:(\d+)\s*(?:s|sec|secs|second|seconds)?)?/);
    if (msMatch) return Math.max(10, Math.min(600, parseInt(msMatch[1], 10) * 60 + (msMatch[2] ? parseInt(msMatch[2], 10) : 0)));
    const colonMatch = s.match(/(?:rest\s*[:\-]?\s*)?(\d+):([0-5]\d)\b/);
    if (colonMatch) return Math.max(10, Math.min(600, parseInt(colonMatch[1], 10) * 60 + parseInt(colonMatch[2], 10)));
    const secMatch = s.match(/(\d{2,3})\s*(?:s|sec|secs|second|seconds)\b/);
    if (secMatch) return Math.max(10, Math.min(600, parseInt(secMatch[1], 10)));
    return null;
  }

  function extractJsonObject(text) {
    const cleaned = text.trim();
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
    throw new Error('Invalid JSON');
  }

  function parseWorkoutText(text) {
    const raw = String(text || '').trim();
    if (!raw) throw new Error('Paste a workout plan or JSON first.');

    // 1. Try JSON (raw or inside markdown code fence)
    if (raw.includes('{') && raw.includes('}')) {
      try {
        const parsed = extractJsonObject(raw);
        return normalizePlan(parsed, 'Imported AI Plan');
      } catch {
        // Fall through to plain-text parser if it wasn't valid JSON
      }
    }

    // 2. Plain text / Markdown workout parser
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    let planName = '';
    const days = [];
    let currentDay = null;

    const isDayHeader = (line) => {
      const clean = line.replace(/^#{1,6}\s*/, '').replace(/\*\*/g, '').replace(/__/g, '').trim();
      if (/^(?:day|workout|session)\s*(?:\d+|[a-g]|[ivx]+)\b/i.test(clean)) return clean.replace(/:\s*$/, '');
      if (/^(?:push|pull|legs|upper|lower|full\s*body|chest|back|shoulders?|arms?|glutes?|core)\b[^0-9]*:?$/i.test(clean) && clean.length <= 42) {
        return clean.replace(/:\s*$/, '');
      }
      if (/^#{2,4}\s+/.test(line) && !/\d+\s*[x×]\s*\d+/i.test(clean) && clean.length <= 50) {
        return clean.replace(/:\s*$/, '');
      }
      return null;
    };

    const parseExerciseLine = (line) => {
      let s = line.replace(/^[-*•●]\s+/, '').replace(/^\d+[.)]\s+/, '').replace(/\*\*/g, '').trim();
      if (!s || s.length < 3) return null;

      // Pull out trailing parenthetical note/rest
      let note = '';
      let restSec = parseRestSeconds(s);
      const parenMatch = s.match(/\(([^)]+)\)\s*$/);
      if (parenMatch) {
        const inside = parenMatch[1].trim();
        if (!/\d+\s*[x×]\s*\d+/i.test(inside)) {
          if (!/^\s*(?:rest\s*)?\d+\s*(?:s|sec|secs|m|min|mins)/i.test(inside)) {
            note = inside;
          }
          s = s.slice(0, parenMatch.index).trim();
        }
      }

      // Remove trailing rest clause like "- 90s rest" or "rest 2m"
      s = s.replace(/[-–—,|]?\s*(?:rest\s*[:\-]?\s*)?\d+\s*(?:m|min|mins|minute|minutes)(?:\s*\d+\s*(?:s|sec|secs)?)?(?:\s*rest)?\s*$/i, '').trim();
      s = s.replace(/[-–—,|]?\s*(?:rest\s*[:\-]?\s*)?\d{2,3}\s*(?:s|sec|secs|second|seconds)(?:\s*rest)?\s*$/i, '').trim();

      // Split optional note after em-dash or " - " if not before sets
      let sets = 3;
      let reps = '8-12';
      let name = s;

      const srPatterns = [
        /[:\-–—]?\s*(\d{1,2})\s*(?:sets?)?\s*[x×]\s*(\d+(?:\s*[-–to]+\s*\d+)?|amrap|max|failure)(?:\s*reps?)?/i,
        /[:\-–—]?\s*(\d{1,2})\s*sets?\s*(?:of|for)\s*(\d+(?:\s*[-–to]+\s*\d+)?|amrap|max|failure)(?:\s*reps?)?/i,
      ];

      let matched = false;
      for (const pat of srPatterns) {
        const m = s.match(pat);
        if (m) {
          sets = Math.max(1, Math.min(12, parseInt(m[1], 10) || 3));
          reps = m[2].replace(/\s*to\s*/i, '-').replace(/\s+/g, '').replace('–', '-');
          const before = s.slice(0, m.index).replace(/[:\-–—,\s]+$/, '').trim();
          const after = s.slice(m.index + m[0].length).replace(/^[:\-–—,\s]+/, '').trim();
          if (before) {
            name = before;
            if (after && !note) note = after;
          } else {
            name = after;
          }
          matched = true;
          break;
        }
      }

      if (!matched) {
        // Skip plain conversational sentences when we aren't clearly looking at a list item
        const isListItem = /^[-*•●]|\d+[.)]\s/.test(line);
        if (!isListItem) return null;
        if (s.split(/\s+/).length > 7 || s.endsWith('.')) return null;
      }

      name = name.replace(/[:\-–—,\s]+$/, '').trim();
      if (!name || name.length < 2) return null;

      const firstRep = parseInt(reps, 10) || 10;
      const type = firstRep <= 6 ? 'Strength' : firstRep >= 13 ? 'Endurance' : 'Hypertrophy';
      const defaultTimerSec = restSec || (type === 'Strength' ? 150 : type === 'Endurance' ? 60 : 90);
      return { name, sets, reps, type, defaultTimerSec, note };
    };

    for (const line of lines) {
      const cleanPlain = line.replace(/^#{1,6}\s*/, '').replace(/\*\*/g, '').trim();
      if (/^(?:here(?:'s| is)|sure|below|notes?:|tips?:|warm[- ]?up:)/i.test(cleanPlain) && !currentDay) {
        continue;
      }

      const header = isDayHeader(line);
      if (header) {
        currentDay = { title: header, exercises: [] };
        days.push(currentDay);
        continue;
      }

      const ex = parseExerciseLine(line);
      if (ex) {
        if (!currentDay) {
          currentDay = { title: 'Day 1: Workout', exercises: [] };
          days.push(currentDay);
        }
        currentDay.exercises.push(ex);
      } else if (!planName && !currentDay && cleanPlain.length <= 60 && !cleanPlain.endsWith('.')) {
        planName = cleanPlain.replace(/:\s*$/, '');
      }
    }

    const nonEmptyDays = days.filter((d) => d.exercises.length > 0);
    if (!nonEmptyDays.length) {
      throw new Error('Could not find any exercises. Try lines like "Bench Press 3x8-10" or paste the JSON format.');
    }

    return normalizePlan({
      name: planName || (nonEmptyDays.length === 1 ? nonEmptyDays[0].title : `${nonEmptyDays.length}-Day Imported Plan`),
      tagline: `Imported · ${nonEmptyDays.length} ${nonEmptyDays.length === 1 ? 'Day' : 'Days'}`,
      days: nonEmptyDays,
    }, 'Imported Plan');
  }

  function generateOfflinePlan(prompt) {
    const text = String(prompt || '').trim();
    const lower = text.toLowerCase();

    // Equipment
    const equip = /\b(bodyweight|calisthenics|no equipment|no weights)\b/.test(lower)
      ? 'bodyweight'
      : /\b(dumbbell|dumbbells|db|home|minimal)\b/.test(lower)
        ? 'dumbbell'
        : 'gym';

    // Goal
    let goal = 'Hypertrophy';
    if (/\b(strength|powerlift|heavy|strong|5x5)\b/.test(lower)) goal = 'Strength';
    else if (/\b(endurance|tone|toning|conditioning|circuit|fat loss|hiit|lean)\b/.test(lower)) goal = 'Endurance';

    // Session length -> exercises per day
    let exPerDay = 5;
    if (/\b(20|25|30|35)\s*m/.test(lower) || /\b(quick|short|express)\b/.test(lower)) exPerDay = 4;
    else if (/\b(40|45)\s*m/.test(lower)) exPerDay = 5;
    else if (/\b(60|70|75|90)\s*m/.test(lower) || /\b(long|high volume)\b/.test(lower)) exPerDay = 6;

    // Days count
    const wordToNum = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
    let daysCount = null;
    const digitMatch = lower.match(/\b([1-6])\s*[- ]?(?:day|days|x|times)\b/);
    if (digitMatch) {
      daysCount = parseInt(digitMatch[1], 10);
    } else {
      for (const [w, n] of Object.entries(wordToNum)) {
        if (new RegExp(`\\b${w}[- ]day\\b`).test(lower)) {
          daysCount = n;
          break;
        }
      }
    }

    // Split detection
    let split = 'auto';
    if (/\b(ppl|push\s*\/?\s*pull\s*\/?\s*legs?)\b/.test(lower)) split = 'ppl';
    else if (/\b(upper\s*\/?\s*lower|u\/l)\b/.test(lower)) split = 'upper_lower';
    else if (/\b(full\s*[- ]?body)\b/.test(lower)) split = 'full_body';
    else if (/\b(bro\s*split|body\s*part)\b/.test(lower)) split = 'bro';
    else if (/\b(glutes?|booty|legs?|lower\s*only)\b/.test(lower) && !daysCount) split = 'lower_focus';
    else if (/\b(arms?|biceps?|triceps?)\b/.test(lower) && !daysCount) split = 'upper_focus';

    if (!daysCount) {
      if (split === 'ppl') daysCount = 3;
      else if (split === 'upper_lower') daysCount = 4;
      else if (split === 'bro') daysCount = 5;
      else if (split === 'full_body') daysCount = 3;
      else if (split === 'lower_focus' || split === 'upper_focus') daysCount = 1;
      else daysCount = 3;
    }
    if (split === 'auto') {
      if (daysCount === 1 || daysCount === 2) split = 'full_body';
      else if (daysCount === 3) split = 'ppl';
      else if (daysCount === 4) split = 'upper_lower';
      else if (daysCount === 5) split = 'bro';
      else split = 'ppl';
    }

    const makePick = (pattern, offset = 0) => {
      const list = EXERCISE_LIBRARY[pattern][equip] || EXERCISE_LIBRARY[pattern].gym;
      return list[offset % list.length];
    };

    const buildEx = (pattern, offset, isCompound) => {
      const base = makePick(pattern, offset);
      let sets = 3;
      let reps = '8-12';
      let timer = 90;
      if (goal === 'Strength') {
        sets = isCompound ? 4 : 3;
        reps = isCompound ? '4-6' : '6-8';
        timer = isCompound ? 165 : 105;
      } else if (goal === 'Endurance') {
        sets = 3;
        reps = isCompound ? '12-15' : '15-20';
        timer = isCompound ? 60 : 45;
      } else {
        sets = isCompound ? 3 : 3;
        reps = isCompound ? '6-10' : '10-15';
        timer = isCompound ? 120 : 75;
      }
      return {
        name: base.name,
        sets,
        reps,
        type: goal,
        defaultTimerSec: timer,
        note: base.note,
      };
    };

    const templates = {
      push: (o) => [
        buildEx('push', o, true),
        buildEx('shoulders', o, true),
        buildEx('push', o + 1, false),
        buildEx('shoulders', o + 1, false),
        buildEx('triceps', o, false),
        buildEx('triceps', o + 1, false),
      ],
      pull: (o) => [
        buildEx('pull', o, true),
        buildEx('pull', o + 1, true),
        buildEx('shoulders', o + 2, false),
        buildEx('pull', o + 2, false),
        buildEx('biceps', o, false),
        buildEx('biceps', o + 1, false),
      ],
      legs: (o) => [
        buildEx('quads', o, true),
        buildEx('posterior', o, true),
        buildEx('quads', o + 1, false),
        buildEx('posterior', o + 1, false),
        buildEx('core', o, false),
        buildEx('posterior', o + 2, false),
      ],
      upper: (o) => [
        buildEx('push', o, true),
        buildEx('pull', o, true),
        buildEx('shoulders', o, false),
        buildEx('push', o + 1, false),
        buildEx('pull', o + 1, false),
        buildEx('biceps', o, false),
      ],
      lower: (o) => [
        buildEx('quads', o, true),
        buildEx('posterior', o, true),
        buildEx('quads', o + 1, false),
        buildEx('posterior', o + 1, false),
        buildEx('core', o, false),
        buildEx('quads', o + 2, false),
      ],
      full: (o) => [
        buildEx('quads', o, true),
        buildEx('push', o, true),
        buildEx('pull', o, true),
        buildEx('posterior', o, false),
        buildEx('shoulders', o, false),
        buildEx('core', o, false),
      ],
      chest_tri: (o) => [
        buildEx('push', o, true),
        buildEx('push', o + 1, true),
        buildEx('push', o + 2, false),
        buildEx('triceps', o, false),
        buildEx('triceps', o + 1, false),
        buildEx('core', o, false),
      ],
      back_bi: (o) => [
        buildEx('pull', o, true),
        buildEx('pull', o + 1, true),
        buildEx('pull', o + 2, false),
        buildEx('biceps', o, false),
        buildEx('biceps', o + 1, false),
        buildEx('core', o + 1, false),
      ],
      shoulders_core: (o) => [
        buildEx('shoulders', o, true),
        buildEx('shoulders', o + 1, false),
        buildEx('shoulders', o + 2, false),
        buildEx('triceps', o, false),
        buildEx('biceps', o, false),
        buildEx('core', o, false),
      ],
      arms: (o) => [
        buildEx('biceps', o, false),
        buildEx('triceps', o, false),
        buildEx('biceps', o + 1, false),
        buildEx('triceps', o + 1, false),
        buildEx('shoulders', o + 1, false),
        buildEx('core', o, false),
      ],
    };

    let schedule = [];
    let planName = '';
    let tagline = '';
    const equipLabel = equip === 'bodyweight' ? 'Bodyweight' : equip === 'dumbbell' ? 'Dumbbell' : 'Gym';

    if (split === 'ppl') {
      const seq = [
        { title: 'Push', fn: templates.push },
        { title: 'Pull', fn: templates.pull },
        { title: 'Legs', fn: templates.legs },
      ];
      for (let i = 0; i < daysCount; i++) {
        const slot = seq[i % 3];
        const cycle = Math.floor(i / 3);
        schedule.push({ title: `Day ${i + 1}: ${slot.title}${cycle > 0 ? ' B' : ''}`, exercises: slot.fn(cycle * 2).slice(0, exPerDay) });
      }
      planName = `${daysCount}-Day Push / Pull / Legs`;
      tagline = `${goal} · ${equipLabel}`;
    } else if (split === 'upper_lower') {
      for (let i = 0; i < daysCount; i++) {
        const isUpper = i % 2 === 0;
        const cycle = Math.floor(i / 2);
        const label = isUpper ? 'Upper Body' : 'Lower Body';
        const fn = isUpper ? templates.upper : templates.lower;
        schedule.push({ title: `Day ${i + 1}: ${label}${cycle > 0 ? ` ${String.fromCharCode(65 + cycle)}` : ''}`, exercises: fn(cycle).slice(0, exPerDay) });
      }
      planName = `${daysCount}-Day Upper / Lower`;
      tagline = `${goal} · ${equipLabel}`;
    } else if (split === 'bro') {
      const seq = [
        { title: 'Chest & Triceps', fn: templates.chest_tri },
        { title: 'Back & Biceps', fn: templates.back_bi },
        { title: 'Legs', fn: templates.legs },
        { title: 'Shoulders & Core', fn: templates.shoulders_core },
        { title: 'Arms & Conditioning', fn: templates.arms },
        { title: 'Full Body Blend', fn: templates.full },
      ];
      schedule = seq.slice(0, daysCount).map((slot, i) => ({
        title: `Day ${i + 1}: ${slot.title}`,
        exercises: slot.fn(i).slice(0, exPerDay),
      }));
      planName = `${daysCount}-Day ${goal} Split`;
      tagline = `Body-Part Focus · ${equipLabel}`;
    } else if (split === 'lower_focus') {
      schedule = [{ title: 'Day 1: Lower Body Focus', exercises: templates.legs(0).slice(0, exPerDay) }];
      planName = `${equipLabel} Lower Body`;
      tagline = `${goal} · Single Session`;
    } else if (split === 'upper_focus') {
      schedule = [{ title: 'Day 1: Upper & Arms Focus', exercises: templates.arms(0).slice(0, exPerDay) }];
      planName = `${equipLabel} Arms & Upper`;
      tagline = `${goal} · Single Session`;
    } else {
      for (let i = 0; i < daysCount; i++) {
        schedule.push({
          title: daysCount === 1 ? `Day 1: ${equipLabel} Full Body` : `Day ${i + 1}: Full Body ${String.fromCharCode(65 + i)}`,
          exercises: templates.full(i).slice(0, exPerDay),
        });
      }
      planName = daysCount === 1 ? `${equipLabel} Full-Body Workout` : `${daysCount}-Day Full Body`;
      tagline = `${goal} · ${equipLabel}`;
    }

    // Deduplicate exercise names within a day
    schedule.forEach((d) => {
      const seen = new Set();
      d.exercises = d.exercises.filter((ex) => {
        if (seen.has(ex.name)) return false;
        seen.add(ex.name);
        return true;
      });
    });

    return normalizePlan({ name: planName, tagline, days: schedule }, planName);
  }

  async function generateWithAI(prompt) {
    const cfg = state.store.aiConfig || {};
    const apiKey = (cfg.apiKey || '').trim();
    const provider = cfg.provider === 'openai' ? 'openai' : 'gemini';
    if (!apiKey) throw new Error('No API key configured.');

    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          temperature: 0.7,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: AI_SYSTEM_PROMPT },
            { role: 'user', content: prompt },
          ],
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error?.message || `OpenAI error (${res.status})`);
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content || '';
      return normalizePlan(extractJsonObject(content), 'AI Workout Plan');
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.7,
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
    return normalizePlan(extractJsonObject(text), 'AI Workout Plan');
  }

  async function handleAiGenerate(forceOffline = false) {
    const prompt = (state.aiPrompt || '').trim();
    if (!prompt) {
      state.aiError = 'Describe the workout you want or tap an example prompt above.';
      state.aiCanFallback = false;
      render();
      return;
    }
    state.aiError = '';
    state.aiCanFallback = false;

    const hasKey = !!(state.store.aiConfig?.apiKey || '').trim();
    if (forceOffline || !hasKey || state.isOffline) {
      try {
        const plan = generateOfflinePlan(prompt);
        openDraftInBuilder(plan);
      } catch (err) {
        state.aiError = err.message || 'Could not generate workout plan.';
        render();
      }
      return;
    }

    state.aiGenerating = true;
    render();
    try {
      const plan = await generateWithAI(prompt);
      state.aiGenerating = false;
      openDraftInBuilder(plan);
    } catch (err) {
      state.aiGenerating = false;
      state.aiError = err.message || 'AI request failed. Check your API key in Settings.';
      state.aiCanFallback = true;
      render();
    }
  }

  function handleAiImport() {
    try {
      const plan = parseWorkoutText(state.aiImportText);
      openDraftInBuilder(plan);
    } catch (err) {
      state.aiError = err.message || 'Could not parse that workout.';
      state.aiCanFallback = false;
      render();
    }
  }

  Object.assign(Gainz, { normalizePlan, parseRestSeconds, extractJsonObject, parseWorkoutText, generateOfflinePlan, generateWithAI, handleAiGenerate, handleAiImport });
})(window.Gainz = window.Gainz || {});
