// Pure formatting, date, storage, DOM, and SVG icon helpers.

(function (Gainz) {
  const { SVG_NS } = Gainz;

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function toDateKey(date = new Date()) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function formatDuration(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  function formatShortTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }

  function formatUkDate(dateKey) {
    if (!dateKey || typeof dateKey !== 'string') return dateKey;
    const parts = dateKey.split('-');
    if (parts.length !== 3) return dateKey;
    const [y, m, d] = parts;
    return `${d}/${m}/${y}`;
  }

  function getStartOfWeek(now = new Date()) {
    const monday = new Date(now);
    monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    monday.setHours(0, 0, 0, 0);
    return monday;
  }

  function emptyExercise() {
    return {
      id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: '',
      sets: 3,
      reps: '8-12',
      type: 'Hypertrophy',
      defaultTimerSec: 90,
      note: '',
    };
  }

  function emptyDay(num = 1) {
    return {
      id: `day_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: `Day ${num}: Workout`,
      exercises: [emptyExercise()],
    };
  }

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'className') node.className = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (v === false || v === null || v === undefined) {
        continue;
      } else if (k === 'textContent') {
        node.textContent = v;
      } else {
        node.setAttribute(k, String(v));
      }
    }
    for (const child of Array.isArray(children) ? children : [children]) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
    }
    return node;
  }

  function svgIcon(paths, { size = 18, strokeWidth = 2.2, fill = 'none', color = '' } = {}) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', fill);
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', String(strokeWidth));
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.style.flexShrink = '0';
    if (color) svg.style.color = color;

    for (const p of paths) {
      const shape = document.createElementNS(SVG_NS, p.tag || 'path');
      for (const [k, v] of Object.entries(p)) {
        if (k !== 'tag') shape.setAttribute(k, String(v));
      }
      svg.appendChild(shape);
    }
    return svg;
  }

  const ICONS = {
    dumbbell: () => svgIcon([{ d: 'M6 5a1 1 0 011 1v3h10V6a1 1 0 112 0v12a1 1 0 11-2 0v-3H7v3a1 1 0 11-2 0V6a1 1 0 011-1zM3 8a1 1 0 011-1h1v10H4a1 1 0 01-1-1V8zm17-1a1 1 0 011 1v8a1 1 0 01-1 1h-1V7h1z' }], { size: 20, fill: 'currentColor', strokeWidth: 0 }),
    trendUp: () => svgIcon([{ d: 'M13 7h8m0 0v8m0-8l-8 8-4-4-6 6' }], { size: 20 }),
    plus: () => svgIcon([{ d: 'M12 4v16m8-8H4' }], { size: 20, strokeWidth: 2.75 }),
    minus: () => svgIcon([{ d: 'M20 12H4' }], { size: 20, strokeWidth: 2.75 }),
    check: () => svgIcon([{ d: 'M5 13l4 4L19 7' }], { size: 20, strokeWidth: 3 }),
    close: () => svgIcon([{ d: 'M6 18L18 6M6 6l12 12' }], { size: 20 }),
    clock: () => svgIcon([{ tag: 'circle', cx: 12, cy: 12, r: 9 }, { d: 'M12 7v5l3 2' }], { size: 18 }),
    play: () => svgIcon([{ d: 'M8 5v14l11-7z' }], { size: 18, fill: 'currentColor', strokeWidth: 0 }),
    pause: () => svgIcon([{ d: 'M6 5h4v14H6zm8 0h4v14h-4z' }], { size: 18, fill: 'currentColor', strokeWidth: 0 }),
    edit: () => svgIcon([{ d: 'M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z' }], { size: 18 }),
    trash: () => svgIcon([{ d: 'M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' }], { size: 18 }),
    duplicate: () => svgIcon([{ d: 'M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2' }], { size: 18 }),
    fire: () => svgIcon([{ d: 'M17.657 18.657A8 8 0 016.343 7.343S7 9 9 10c0-2 .5-5 2.986-7C14 5 16.09 5.777 17.656 7.343A7.975 7.975 0 0120 13a7.975 7.975 0 01-2.343 5.657z' }], { size: 20, color: '#fb923c' }),
    activity: () => svgIcon([{ d: 'M13 10V3L4 14h7v7l9-11h-7z' }], { size: 20, color: '#fb7185' }),
    trophy: () => svgIcon([{ d: 'M5 3v4a5 5 0 005 5h4a5 5 0 005-5V3M5 3h14M12 12v9m-4 0h8' }], { size: 20, color: '#fbbf24' }),
    checkCircle: () => svgIcon([{ d: 'M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z' }], { size: 20, color: '#34d399' }),
    chevLeft: () => svgIcon([{ d: 'M15 19l-7-7 7-7' }], { size: 20 }),
    chevRight: () => svgIcon([{ d: 'M9 5l7 7-7 7' }], { size: 20 }),
    moreVert: () => svgIcon([{ tag: 'circle', cx: 12, cy: 5, r: 2 }, { tag: 'circle', cx: 12, cy: 12, r: 2 }, { tag: 'circle', cx: 12, cy: 19, r: 2 }], { size: 20, fill: 'currentColor', strokeWidth: 0 }),
    calendar: () => svgIcon([{ tag: 'rect', x: 3, y: 4, width: 18, height: 18, rx: 2 }, { d: 'M16 2v4M8 2v4M3 10h18' }], { size: 20 }),
    sparkles: () => svgIcon([{ d: 'M12 3l1.912 5.813a2 2 0 001.275 1.275L21 12l-5.813 1.912a2 2 0 00-1.275 1.275L12 21l-1.912-5.813a2 2 0 00-1.275-1.275L3 12l5.813-1.912a2 2 0 001.275-1.275L12 3z' }], { size: 20 }),
    settings: () => svgIcon([{ tag: 'circle', cx: 12, cy: 12, r: 3 }, { d: 'M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z' }], { size: 20 }),
    download: () => svgIcon([{ d: 'M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2' }], { size: 18 }),
    copy: () => svgIcon([{ tag: 'rect', x: 9, y: 9, width: 13, height: 13, rx: 2 }, { d: 'M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1' }], { size: 16 }),
    eye: () => svgIcon([{ d: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' }, { tag: 'circle', cx: 12, cy: 12, r: 3 }], { size: 16 }),
    eyeOff: () => svgIcon([{ d: 'M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22' }], { size: 16 }),
    mic: () => svgIcon([{ tag: 'rect', x: 9, y: 3, width: 6, height: 11, rx: 3 }, { d: 'M5 10v1a7 7 0 0014 0v-1M12 18v3M8 21h8' }], { size: 20 }),
    stop: () => svgIcon([{ tag: 'rect', x: 6, y: 6, width: 12, height: 12, rx: 2 }], { size: 18, fill: 'currentColor', strokeWidth: 0 }),
  };

  function estimate1RM(weight, reps) {
    const w = parseFloat(weight) || 0;
    const r = parseInt(reps, 10) || 0;
    if (w <= 0 || r <= 0) return 0;
    if (r === 1) return Math.round(w * 10) / 10;
    return Math.round(w * (1 + r / 30) * 10) / 10;
  }

  function parseTopRepTarget(repsStr) {
    const nums = String(repsStr || '').match(/\d+/g);
    if (!nums || !nums.length) return 0;
    return Math.max(...nums.map((n) => parseInt(n, 10) || 0));
  }

  function getAllWorkoutLogs(completedWorkoutLogs = {}) {
    return Object.entries(completedWorkoutLogs)
      .flatMap(([dateKey, logs]) => (Array.isArray(logs) ? logs : []).map((l) => ({ ...l, dateKey })))
      .sort((a, b) => Number(b.id) - Number(a.id));
  }

  function getWeightUnit(store) {
    return store?.prefs?.weightUnit === 'lb' ? 'lb' : 'kg';
  }

  function getExerciseHistory(completedWorkoutLogs, exName) {
    const norm = String(exName || '').trim().toLowerCase();
    if (!norm) return [];
    const logs = getAllWorkoutLogs(completedWorkoutLogs).slice().reverse(); // oldest -> newest
    const points = [];
    logs.forEach((log) => {
      if (!Array.isArray(log.exercises)) return;
      const match = log.exercises.find((e) => e && String(e.name || '').trim().toLowerCase() === norm && Array.isArray(e.sets) && e.sets.length > 0);
      if (!match) return;
      const working = match.sets.filter((s) => !s?.warmup && (parseFloat(s?.weight) || 0) > 0);
      if (!working.length) return;
      const maxWeight = Math.max(...working.map((s) => parseFloat(s.weight) || 0));
      const est1RM = Math.max(...working.map((s) => estimate1RM(s.weight, s.reps)));
      const volume = Math.round(working.reduce((sum, s) => sum + ((parseFloat(s.weight) || 0) * (parseInt(s.reps, 10) || 0)), 0));
      points.push({ dateKey: log.dateKey, maxWeight, est1RM, volume, sets: working });
    });
    return points;
  }

  function classifyMuscleGroup(name) {
    const s = String(name || '').toLowerCase();
    if (/\b(curl|curls|tricep|triceps|bicep|biceps|pushdown|pushdowns|skull\s*crusher|skull\s*crushers|dip|dips|kickback|kickbacks)\b/.test(s)) return 'Arms';
    if (/\b(overhead\s+.*extension|triceps\s+extension)\b/.test(s)) return 'Arms';
    if (/\b(crunch|crunches|plank|planks|dead\s*bug|dead\s*bugs|hollow|leg\s*raise|leg\s*raises|ab\s*wheel|russian\s*twist|russian\s*twists|carry|carries|core)\b/.test(s)) return 'Core';
    if (/\b(squat|squats|leg\s*press|lunge|lunges|split\s*squat|rdl|rdls|deadlift|deadlifts|hamstring|hamstrings|leg\s*curl|leg\s*curls|leg\s*ext|leg\s*extension|leg\s*extensions|hip\s*thrust|hip\s*thrusts|glute|glutes|pull-through|pull-throughs|calf|calves|step-up|step-ups|good\s*morning|good\s*mornings|frog\s*pump|frog\s*pumps|wall\s*sit|nordic)\b/.test(s)) return 'Legs';
    if (/\b(shoulder|shoulders|overhead|ohp|lateral\s*raise|lateral\s*raises|rear\s*delt|face\s*pull|face\s*pulls|arnold|pike|handstand|upright\s*row|upright\s*rows|pec\s*deck|reverse)\b/.test(s)) return 'Shoulders';
    if (/\b(pull-up|pull-ups|chin-up|chin-ups|pulldown|pulldowns|row|rows|lat|lats|back)\b/.test(s)) return 'Back';
    if (/\b(bench|press|chest|fly|flye|flyes|crossover|crossovers|push-up|push-ups)\b/.test(s)) return 'Chest';
    return 'Other';
  }

  function getWeeklyMuscleSets(completedWorkoutLogs, monday, now = new Date()) {
    const counts = { Chest: 0, Back: 0, Legs: 0, Shoulders: 0, Arms: 0, Core: 0 };
    Object.entries(completedWorkoutLogs || {}).forEach(([dateKey, logs]) => {
      const [y, m, d] = dateKey.split('-').map(Number);
      const logDate = new Date(y, m - 1, d);
      if (logDate < monday || logDate > now) return;
      (Array.isArray(logs) ? logs : []).forEach((log) => {
        if (!Array.isArray(log.exercises)) return;
        log.exercises.forEach((ex) => {
          const workingCount = (ex.sets || []).filter((s) => !s?.warmup).length;
          if (!workingCount) return;
          const grp = classifyMuscleGroup(ex.name);
          if (grp in counts) counts[grp] += workingCount;
        });
      });
    });
    return counts;
  }

  function getWeeklyStreak(completedWorkoutLogs, weeklyGoal, now = new Date()) {
    const goal = Math.max(1, parseInt(weeklyGoal, 10) || 1);
    const weekCounts = new Map();
    Object.entries(completedWorkoutLogs || {}).forEach(([dateKey, logs]) => {
      if (!Array.isArray(logs) || !logs.length) return;
      const [y, m, d] = dateKey.split('-').map(Number);
      const logDate = new Date(y, m - 1, d);
      const wkKey = toDateKey(getStartOfWeek(logDate));
      weekCounts.set(wkKey, (weekCounts.get(wkKey) || 0) + logs.length);
    });
    let streak = 0;
    const cursor = getStartOfWeek(now);
    const currentKey = toDateKey(cursor);
    if ((weekCounts.get(currentKey) || 0) >= goal) {
      streak = 1;
      cursor.setDate(cursor.getDate() - 7);
    } else {
      cursor.setDate(cursor.getDate() - 7);
    }
    for (let i = 0; i < 104; i++) {
      const k = toDateKey(cursor);
      if ((weekCounts.get(k) || 0) >= goal) {
        streak++;
        cursor.setDate(cursor.getDate() - 7);
      } else {
        break;
      }
    }
    return streak;
  }

  function getLastExerciseRecord(completedWorkoutLogs, exId, exName) {
    const normName = String(exName || '').trim().toLowerCase();
    const logs = getAllWorkoutLogs(completedWorkoutLogs);
    for (const log of logs) {
      if (!Array.isArray(log.exercises)) continue;
      let match = log.exercises.find((item) => item && item.id === exId && Array.isArray(item.sets) && item.sets.length > 0);
      if (!match && normName) {
        match = log.exercises.find((item) => item && String(item.name || '').trim().toLowerCase() === normName && Array.isArray(item.sets) && item.sets.length > 0);
      }
      if (match) {
        const workingSets = match.sets.filter((s) => !s?.warmup);
        return { dateKey: log.dateKey, sets: workingSets.length ? workingSets : match.sets };
      }
    }
    return null;
  }

  function getExercisePRs(completedWorkoutLogs) {
    const byName = new Map();
    const logs = getAllWorkoutLogs(completedWorkoutLogs);
    logs.forEach((log) => {
      if (Array.isArray(log.exercises) && log.exercises.length > 0) {
        log.exercises.forEach((ex) => {
          const name = String(ex?.name || '').trim();
          if (!name || !Array.isArray(ex.sets)) return;
          const key = name.toLowerCase();
          ex.sets.forEach((s) => {
            if (s?.warmup) return;
            const w = parseFloat(s?.weight) || 0;
            const r = parseInt(s?.reps, 10) || 0;
            if (w <= 0) return;
            const e1rm = estimate1RM(w, r);
            const cur = byName.get(key) || {
              name,
              maxWeight: 0,
              maxWeightReps: 0,
              maxWeightDate: log.dateKey,
              est1RM: 0,
              est1RMDate: log.dateKey,
            };
            if (w > cur.maxWeight || (w === cur.maxWeight && r > cur.maxWeightReps)) {
              cur.maxWeight = w;
              cur.maxWeightReps = r;
              cur.maxWeightDate = log.dateKey;
            }
            if (e1rm > cur.est1RM) {
              cur.est1RM = e1rm;
              cur.est1RMDate = log.dateKey;
            }
            byName.set(key, cur);
          });
        });
      } else if ((log.sessionMaxWeight || 0) > 0 && log.sessionMaxWeightExercise) {
        const name = String(log.sessionMaxWeightExercise).trim();
        const key = name.toLowerCase();
        const cur = byName.get(key) || {
          name,
          maxWeight: 0,
          maxWeightReps: 0,
          maxWeightDate: log.dateKey,
          est1RM: 0,
          est1RMDate: log.dateKey,
        };
        if (log.sessionMaxWeight > cur.maxWeight) {
          cur.maxWeight = log.sessionMaxWeight;
          cur.maxWeightReps = 0;
          cur.maxWeightDate = log.dateKey;
        }
        byName.set(key, cur);
      }
    });
    return Array.from(byName.values()).sort((a, b) => (b.est1RM || b.maxWeight) - (a.est1RM || a.maxWeight) || b.maxWeight - a.maxWeight);
  }

  Object.assign(Gainz, {
    loadJson, toDateKey, formatDuration, formatShortTimer, formatUkDate, getStartOfWeek,
    emptyExercise, emptyDay, el, svgIcon, ICONS,
    estimate1RM, parseTopRepTarget, getAllWorkoutLogs, getLastExerciseRecord, getExercisePRs,
    getWeightUnit, getExerciseHistory, classifyMuscleGroup, getWeeklyMuscleSets, getWeeklyStreak,
  });
})(window.Gainz = window.Gainz || {});
