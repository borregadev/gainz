// Real exercise demo photos from free-exercise-db (jsDelivr CDN) with offline SVG fallback.

(function (Gainz) {
  const { SVG_NS, state, render } = Gainz;

  const DB_INDEX_URL = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/dist/exercises.json';
  const IMG_BASE_URL = 'https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/';
  const DB_CACHE_KEY = 'gainz_exercise_db_v1';

  const MOVEMENT_LABELS = {
    press: 'Press',
    squat: 'Squat',
    hinge: 'Hinge',
    lunge: 'Lunge',
    pulldown: 'Pull',
    row: 'Row',
    shoulder_press: 'OHP',
    raise: 'Fly / Raise',
    curl: 'Curl',
    triceps: 'Triceps',
    core: 'Core',
    general: 'Lift',
  };

  let dbEntries = null;
  let dbLoading = false;
  let matchCache = new Map();

  function loadCachedDb() {
    if (dbEntries) return dbEntries;
    try {
      const raw = localStorage.getItem(DB_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 50) {
          dbEntries = parsed;
          return dbEntries;
        }
      }
    } catch {}
    return null;
  }

  function trimEntry(item) {
    return {
      n: String(item.name || ''),
      k: normalizeText(item.name || ''),
      t: tokenize(item.name || ''),
      i: Array.isArray(item.images) ? item.images.slice(0, 2) : [],
      m: Array.isArray(item.primaryMuscles) ? item.primaryMuscles.slice(0, 2) : [],
      s: Array.isArray(item.instructions) ? item.instructions.slice(0, 5) : [],
    };
  }

  function ensureExerciseDbLoaded() {
    if (loadCachedDb() || dbLoading) return;
    if (typeof fetch !== 'function') return;
    if (state.isOffline) return;

    dbLoading = true;
    fetch(DB_INDEX_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((list) => {
        if (!Array.isArray(list)) return;
        dbEntries = list
          .filter((item) => item && item.name && Array.isArray(item.images) && item.images.length > 0)
          .map(trimEntry);
        matchCache.clear();
        try {
          localStorage.setItem(DB_CACHE_KEY, JSON.stringify(dbEntries));
        } catch {}
        render();
      })
      .catch((err) => {
        console.warn('Could not load exercise photo DB:', err);
      })
      .finally(() => {
        dbLoading = false;
      });
  }

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\bdb\b/g, 'dumbbell')
      .replace(/\bbb\b/g, 'barbell')
      .replace(/\brdl(?:s)?\b/g, 'romanian deadlift')
      .replace(/\bohp\b/g, 'overhead press')
      .replace(/\bez[- ]bar\b/g, 'ez barbell')
      .replace(/\bweighted\b/g, ' ')
      .replace(/\bheavy\b/g, ' ')
      .replace(/\bslow tempo\b/g, ' ')
      .replace(/\btempo\b/g, ' ')
      .replace(/\bpush[- ]?ups?\b/g, 'pushup')
      .replace(/\bpull[- ]?ups?\b/g, 'pullup')
      .replace(/\bchin[- ]?ups?\b/g, 'chinup')
      .replace(/\bbicep(s)?\b/g, 'bicep')
      .replace(/\btricep(s)?\b/g, 'triceps')
      .replace(/\babs\b/g, 'ab')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const STOP_WORDS = new Set(['with', 'and', 'the', 'for', 'on', 'to', 'of', 'in', 'or', 'at', 'by', 'from', 'a', 'an']);
  const EQUIP_WORDS = new Set(['barbell', 'dumbbell', 'cable', 'machine', 'kettlebell', 'band', 'smith', 'bodyweight', 'ez']);

  function singularize(word) {
    if (word.length > 4 && word.endsWith('es') && /(ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
    if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') && word !== 'triceps' && word !== 'press') return word.slice(0, -1);
    return word;
  }

  function tokenize(str) {
    const norm = normalizeText(str);
    if (!norm) return [];
    return norm
      .split(' ')
      .map(singularize)
      .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
  }

  function scoreCandidate(queryNorm, queryTokens, entry) {
    if (!entry.k || !entry.t?.length) return 0;
    if (entry.k === queryNorm) return 1000;
    if (entry.k.includes(queryNorm) && queryNorm.length >= 6) return 260 - (entry.k.length - queryNorm.length) * 0.5;
    if (queryNorm.includes(entry.k) && entry.k.length >= 6) return 210 - (queryNorm.length - entry.k.length) * 0.5;

    const entrySet = new Set(entry.t);
    let overlap = 0;
    let equipBonus = 0;
    queryTokens.forEach((tok) => {
      if (entrySet.has(tok)) {
        overlap++;
        if (EQUIP_WORDS.has(tok)) equipBonus += 0.35;
      }
    });
    if (!overlap) return 0;

    const precision = overlap / entry.t.length;
    const recall = overlap / queryTokens.length;
    if (recall < 0.5 && overlap < 2) return 0;
    return overlap * 20 + precision * 30 + recall * 40 + equipBonus * 10;
  }

  function findExercisePhotoInfo(rawName) {
    const list = loadCachedDb();
    if (!list || !rawName) return null;
    const cacheKey = String(rawName).trim().toLowerCase();
    if (matchCache.has(cacheKey)) return matchCache.get(cacheKey);

    // Split composite names like "Flat Barbell or DB Press" into candidates
    const parts = String(rawName)
      .split(/\s+(?:or|\/|\+)\s+/i)
      .map((s) => s.trim())
      .filter(Boolean);
    const candidates = [String(rawName).trim(), ...parts];

    let bestEntry = null;
    let bestScore = 0;

    for (const cand of candidates) {
      const qNorm = normalizeText(cand);
      const qTokens = tokenize(cand);
      if (!qTokens.length) continue;

      for (const entry of list) {
        const sc = scoreCandidate(qNorm, qTokens, entry);
        if (sc > bestScore) {
          bestScore = sc;
          bestEntry = entry;
        }
      }
    }

    const result = bestEntry && bestScore >= 42
      ? {
          name: bestEntry.n,
          images: (bestEntry.i || []).map((rel) => `${IMG_BASE_URL}${rel}`),
          primaryMuscles: bestEntry.m || [],
          instructions: bestEntry.s || [],
        }
      : null;
    matchCache.set(cacheKey, result);
    return result;
  }

  function getExerciseIllustrationKey(name) {
    const s = String(name || '').toLowerCase();
    if (/\b(curl|curls|preacher|zottman)\b/.test(s)) return 'curl';
    if (/\b(tricep|triceps|pushdown|pushdowns|skull\s*crusher|skull\s*crushers|kickback|kickbacks|dip|dips)\b/.test(s)) return 'triceps';
    if (/\b(overhead\s+.*extension|triceps\s+extension)\b/.test(s)) return 'triceps';
    if (/\b(crunch|crunches|plank|planks|dead\s*bug|dead\s*bugs|hollow|leg\s*raise|leg\s*raises|ab\s*wheel|russian\s*twist|russian\s*twists|core|sit-?up)\b/.test(s)) return 'core';
    if (/\b(lunge|lunges|split\s*squat|split\s*squats|step-?up|step-?ups|bulgarian)\b/.test(s)) return 'lunge';
    if (/\b(rdl|rdls|deadlift|deadlifts|romanian|hip\s*thrust|hip\s*thrusts|glute\s*bridge|glute\s*bridges|pull-?through|pull-?throughs|good\s*morning|nordic|frog\s*pump|leg\s*curl|leg\s*curls|hamstring)\b/.test(s)) return 'hinge';
    if (/\b(squat|squats|leg\s*press|hack\s*squat|leg\s*extension|leg\s*extensions|wall\s*sit|calf|calves)\b/.test(s)) return 'squat';
    if (/\b(pull-?up|pull-?ups|chin-?up|chin-?ups|pulldown|pulldowns|lat\s*pull)\b/.test(s)) return 'pulldown';
    if (/\b(row|rows|inverted\s*row)\b/.test(s)) return 'row';
    if (/\b(overhead|ohp|shoulder\s*press|military\s*press|arnold|pike|handstand)\b/.test(s)) return 'shoulder_press';
    if (/\b(lateral|rear\s*delt|face\s*pull|fly|flye|flyes|crossover|crossovers|pec\s*deck|raise|raises|y-t-w|arm\s*circle)\b/.test(s)) return 'raise';
    if (/\b(bench|press|push-?up|push-?ups|chest|floor\s*press)\b/.test(s)) return 'press';
    return 'general';
  }

  // Fallback minimal 64x48 vector scenes (shown offline or if no photo match)
  const SCENES = {
    press: [
      { tag: 'rect', x: 10, y: 31, width: 44, height: 4, rx: 2, fill: '#4b5563' },
      { tag: 'line', x1: 18, y1: 35, x2: 18, y2: 43, stroke: '#4b5563', 'stroke-width': 3 },
      { tag: 'line', x1: 46, y1: 35, x2: 46, y2: 43, stroke: '#4b5563', 'stroke-width': 3 },
      { tag: 'circle', cx: 16, cy: 27, r: 4, fill: '#e5e7eb' },
      { tag: 'line', x1: 20, y1: 28, x2: 42, y2: 28, stroke: '#e5e7eb', 'stroke-width': 4, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 29, y1: 28, x2: 29, y2: 14, stroke: '#e5e7eb', 'stroke-width': 3.5, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 14, y1: 14, x2: 44, y2: 14, stroke: '#ff2e93', 'stroke-width': 3, 'stroke-linecap': 'round' },
      { tag: 'rect', x: 11, y: 9, width: 5, height: 10, rx: 2, fill: '#ff2e93' },
      { tag: 'rect', x: 42, y: 9, width: 5, height: 10, rx: 2, fill: '#ff2e93' },
    ],
    squat: [
      { tag: 'line', x1: 12, y1: 13, x2: 52, y2: 13, stroke: '#ff2e93', 'stroke-width': 3, 'stroke-linecap': 'round' },
      { tag: 'rect', x: 8, y: 8, width: 5, height: 10, rx: 2, fill: '#ff2e93' },
      { tag: 'rect', x: 51, y: 8, width: 5, height: 10, rx: 2, fill: '#ff2e93' },
      { tag: 'circle', cx: 32, cy: 10, r: 4.5, fill: '#e5e7eb' },
      { tag: 'line', x1: 32, y1: 15, x2: 28, y2: 28, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '28,28 38,31 35,43', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'polyline', points: '28,28 22,33 25,43', fill: 'none', stroke: '#9ca3af', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    ],
    hinge: [
      { tag: 'circle', cx: 43, cy: 16, r: 4.2, fill: '#e5e7eb' },
      { tag: 'line', x1: 40, y1: 19, x2: 24, y2: 26, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 24, y1: 26, x2: 27, y2: 42, stroke: '#e5e7eb', 'stroke-width': 4, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 36, y1: 21, x2: 39, y2: 34, stroke: '#e5e7eb', 'stroke-width': 3.2, 'stroke-linecap': 'round' },
      { tag: 'circle', cx: 40, cy: 36, r: 6, fill: 'none', stroke: '#ff2e93', 'stroke-width': 3.2 },
      { tag: 'circle', cx: 40, cy: 36, r: 2, fill: '#ff66b2' },
    ],
    lunge: [
      { tag: 'circle', cx: 30, cy: 10, r: 4.2, fill: '#e5e7eb' },
      { tag: 'line', x1: 30, y1: 15, x2: 30, y2: 27, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '30,27 42,30 43,43', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'polyline', points: '30,27 21,36 13,42', fill: 'none', stroke: '#9ca3af', 'stroke-width': 3.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'rect', x: 22, y: 24, width: 6, height: 3.5, rx: 1.5, fill: '#ff2e93' },
      { tag: 'rect', x: 32, y: 24, width: 6, height: 3.5, rx: 1.5, fill: '#ff2e93' },
    ],
    pulldown: [
      { tag: 'line', x1: 10, y1: 9, x2: 54, y2: 9, stroke: '#ff2e93', 'stroke-width': 3.5, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '21,9 25,19 32,20 39,19 43,9', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'circle', cx: 32, cy: 15, r: 4.2, fill: '#e5e7eb' },
      { tag: 'line', x1: 32, y1: 20, x2: 32, y2: 33, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '30,33 27,42', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '34,33 37,42', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
    ],
    row: [
      { tag: 'line', x1: 10, y1: 24, x2: 28, y2: 24, stroke: '#ff2e93', 'stroke-width': 2.5, 'stroke-dasharray': '3,2' },
      { tag: 'rect', x: 8, y: 12, width: 4, height: 24, rx: 2, fill: '#4b5563' },
      { tag: 'circle', cx: 38, cy: 14, r: 4.2, fill: '#e5e7eb' },
      { tag: 'line', x1: 38, y1: 19, x2: 35, y2: 33, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '35,33 23,33 20,42', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 3.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'polyline', points: '37,21 30,24 23,24', fill: 'none', stroke: '#ff66b2', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    ],
    shoulder_press: [
      { tag: 'line', x1: 13, y1: 8, x2: 51, y2: 8, stroke: '#ff2e93', 'stroke-width': 3, 'stroke-linecap': 'round' },
      { tag: 'rect', x: 10, y: 4, width: 4.5, height: 8, rx: 1.5, fill: '#ff2e93' },
      { tag: 'rect', x: 49.5, y: 4, width: 4.5, height: 8, rx: 1.5, fill: '#ff2e93' },
      { tag: 'polyline', points: '23,8 23,19 32,20 41,19 41,8', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'circle', cx: 32, cy: 15, r: 4, fill: '#e5e7eb' },
      { tag: 'line', x1: 32, y1: 20, x2: 32, y2: 33, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 30, y1: 33, x2: 27, y2: 43, stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 34, y1: 33, x2: 37, y2: 43, stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
    ],
    raise: [
      { tag: 'circle', cx: 32, cy: 12, r: 4.2, fill: '#e5e7eb' },
      { tag: 'line', x1: 32, y1: 17, x2: 32, y2: 32, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 13, y1: 19, x2: 51, y2: 19, stroke: '#e5e7eb', 'stroke-width': 3.2, 'stroke-linecap': 'round' },
      { tag: 'rect', x: 8, y: 16, width: 6, height: 6, rx: 2, fill: '#ff2e93' },
      { tag: 'rect', x: 50, y: 16, width: 6, height: 6, rx: 2, fill: '#ff2e93' },
      { tag: 'line', x1: 30, y1: 32, x2: 27, y2: 43, stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 34, y1: 32, x2: 37, y2: 43, stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
    ],
    curl: [
      { tag: 'circle', cx: 28, cy: 11, r: 4.2, fill: '#e5e7eb' },
      { tag: 'line', x1: 28, y1: 16, x2: 28, y2: 32, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '29,18 33,28 42,20', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'circle', cx: 43, cy: 18, r: 4.5, fill: '#ff2e93' },
      { tag: 'circle', cx: 43, cy: 18, r: 1.6, fill: '#fbcfe8' },
      { tag: 'line', x1: 26, y1: 32, x2: 24, y2: 43, stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 30, y1: 32, x2: 32, y2: 43, stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
    ],
    triceps: [
      { tag: 'line', x1: 42, y1: 6, x2: 42, y2: 25, stroke: '#4b5563', 'stroke-width': 2.5, 'stroke-dasharray': '3,2' },
      { tag: 'line', x1: 36, y1: 25, x2: 48, y2: 25, stroke: '#ff2e93', 'stroke-width': 3.5, 'stroke-linecap': 'round' },
      { tag: 'circle', cx: 25, cy: 11, r: 4.2, fill: '#e5e7eb' },
      { tag: 'line', x1: 25, y1: 16, x2: 25, y2: 32, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '27,18 30,27 41,25', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'line', x1: 23, y1: 32, x2: 21, y2: 43, stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 27, y1: 32, x2: 29, y2: 43, stroke: '#e5e7eb', 'stroke-width': 3.6, 'stroke-linecap': 'round' },
    ],
    core: [
      { tag: 'line', x1: 8, y1: 35, x2: 56, y2: 35, stroke: '#4b5563', 'stroke-width': 2.5, 'stroke-linecap': 'round' },
      { tag: 'circle', cx: 47, cy: 23, r: 4, fill: '#e5e7eb' },
      { tag: 'line', x1: 43, y1: 24, x2: 14, y2: 29, stroke: '#e5e7eb', 'stroke-width': 4.5, 'stroke-linecap': 'round' },
      { tag: 'line', x1: 28, y1: 26, x2: 36, y2: 25, stroke: '#ff2e93', 'stroke-width': 5, 'stroke-linecap': 'round' },
      { tag: 'polyline', points: '42,25 42,33 48,33', fill: 'none', stroke: '#e5e7eb', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
      { tag: 'line', x1: 14, y1: 29, x2: 13, y2: 34, stroke: '#e5e7eb', 'stroke-width': 3.2, 'stroke-linecap': 'round' },
    ],
    general: [
      { tag: 'line', x1: 18, y1: 24, x2: 46, y2: 24, stroke: '#e5e7eb', 'stroke-width': 4, 'stroke-linecap': 'round' },
      { tag: 'rect', x: 12, y: 14, width: 6, height: 20, rx: 2.5, fill: '#ff2e93' },
      { tag: 'rect', x: 46, y: 14, width: 6, height: 20, rx: 2.5, fill: '#ff2e93' },
      { tag: 'rect', x: 7, y: 18, width: 4, height: 12, rx: 2, fill: '#ff66b2' },
      { tag: 'rect', x: 53, y: 18, width: 4, height: 12, rx: 2, fill: '#ff66b2' },
    ],
  };

  function makeFallbackSvg(name) {
    const key = getExerciseIllustrationKey(name);
    const shapes = SCENES[key] || SCENES.general;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 64 48');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'ex-illus-svg');
    shapes.forEach((p) => {
      const node = document.createElementNS(SVG_NS, p.tag);
      Object.entries(p).forEach(([k, v]) => {
        if (k !== 'tag') node.setAttribute(k, String(v));
      });
      svg.appendChild(node);
    });
    return svg;
  }

  function createExerciseIllustration(name, size = 'sm', opts = {}) {
    const key = getExerciseIllustrationKey(name);
    const photoInfo = !state.isOffline ? findExercisePhotoInfo(name) : null;
    const wrap = document.createElement(opts.clickable && photoInfo ? 'button' : 'div');
    if (wrap.tagName === 'BUTTON') {
      wrap.type = 'button';
      wrap.setAttribute('aria-label', `View ${name} demo photos`);
      wrap.addEventListener('click', (e) => {
        e.stopPropagation();
        state.demoExerciseName = name;
        render();
      });
    }
    wrap.className = `ex-illus neu-inset ex-illus-${size}${photoInfo ? ' has-photo' : ''}${opts.clickable && photoInfo ? ' clickable' : ''}`;
    wrap.title = photoInfo ? `Tap to view ${photoInfo.name} demo` : (MOVEMENT_LABELS[key] || 'Exercise');

    if (photoInfo?.images?.[0]) {
      const img = document.createElement('img');
      img.src = photoInfo.images[0];
      img.alt = photoInfo.name || name;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.className = 'ex-illus-img';
      img.addEventListener('error', () => {
        wrap.innerHTML = '';
        wrap.className = `ex-illus neu-inset ex-illus-${size}`;
        wrap.appendChild(makeFallbackSvg(name));
      });
      wrap.appendChild(img);
    } else {
      wrap.appendChild(makeFallbackSvg(name));
    }
    return wrap;
  }

  // Expose helper to seed/mock DB in tests cleanly
  function setExerciseDbForTest(list) {
    dbEntries = Array.isArray(list) ? list.map(trimEntry) : null;
    matchCache.clear();
  }

  Object.assign(Gainz, {
    ensureExerciseDbLoaded,
    findExercisePhotoInfo,
    getExerciseIllustrationKey,
    createExerciseIllustration,
    makeFallbackSvg,
    setExerciseDbForTest,
  });
})(window.Gainz = window.Gainz || {});
