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
  };

  Object.assign(Gainz, { loadJson, toDateKey, formatDuration, formatShortTimer, formatUkDate, getStartOfWeek, emptyExercise, emptyDay, el, svgIcon, ICONS });
})(window.Gainz = window.Gainz || {});
