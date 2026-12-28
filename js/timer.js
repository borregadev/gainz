// Web Audio alert beep and floating rest countdown timer.

(function (Gainz) {
  const { state, render, formatDuration } = Gainz;

  let audioCtx = null;
  let restIntervalId = null;
  let wakeLockSentinel = null;

  async function syncWakeLock() {
    const shouldHold = !!(state.activeWorkout && state.store.prefs?.wakeLock);
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (!nav?.wakeLock?.request) {
      state.wakeLockActive = false;
      return;
    }
    try {
      if (shouldHold && (!wakeLockSentinel || wakeLockSentinel.released)) {
        wakeLockSentinel = await nav.wakeLock.request('screen');
        state.wakeLockActive = true;
        wakeLockSentinel.addEventListener?.('release', () => {
          state.wakeLockActive = false;
        });
      } else if (!shouldHold && wakeLockSentinel) {
        await wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
        state.wakeLockActive = false;
      }
    } catch {
      state.wakeLockActive = false;
    }
  }

  function unlockAudio() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch {
      return null;
    }
  }

  function playBeep() {
    try {
      if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    } catch {}

    const ctx = unlockAudio();
    if (ctx) {
      [[880, 0, 0.22], [1046.5, 0.18, 0.22], [1318.5, 0.36, 0.45]].forEach(([freq, delay, dur]) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(1.0, ctx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + delay + dur);
        osc.connect(gain).connect(ctx.destination);
        osc.start(ctx.currentTime + delay);
        osc.stop(ctx.currentTime + delay + dur);
      });
    }

    try {
      const sampleRate = 8000;
      const numSamples = Math.floor(sampleRate * 0.45);
      const buffer = new ArrayBuffer(44 + numSamples);
      const view = new DataView(buffer);
      const writeStr = (off, str) => {
        for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
      };
      writeStr(0, 'RIFF');
      view.setUint32(4, 36 + numSamples, true);
      writeStr(8, 'WAVE');
      writeStr(12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate, true);
      view.setUint16(32, 1, true);
      view.setUint16(34, 8, true);
      writeStr(36, 'data');
      view.setUint32(40, numSamples, true);
      for (let i = 0; i < numSamples; i++) {
        const t = i / sampleRate;
        const freq = t < 0.2 ? 987.77 : 1318.5;
        view.setUint8(44 + i, 128 + Math.round(Math.sin(2 * Math.PI * freq * t) * 110));
      }
      const blob = new Blob([buffer], { type: 'audio/wav' });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = 1.0;
      audio.onended = () => URL.revokeObjectURL(url);
      audio.play().catch(() => URL.revokeObjectURL(url));
    } catch {}
  }

  function syncRestLoop() {
    if (restIntervalId) {
      clearInterval(restIntervalId);
      restIntervalId = null;
    }
    if (!state.rest.active || !state.rest.running || !state.rest.end) return;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((state.rest.end - Date.now()) / 1000));
      state.restSec = rem;
      if (rem <= 0 && !state.rest.done) {
        state.rest.running = false;
        state.rest.done = true;
        playBeep();
        syncRestLoop();
      }
      updateRestBarDom();
    };
    tick();
    restIntervalId = setInterval(tick, 250);
  }

  function startRest(name, sec) {
    unlockAudio();
    state.rest = { active: true, name, end: Date.now() + sec * 1000, pausedMs: null, total: sec, running: true, done: false };
    state.restSec = sec;
    syncRestLoop();
    render();
  }

  function addRest(sec) {
    unlockAudio();
    const r = state.rest;
    if (r.done || (!r.running && state.restSec <= 0)) {
      r.end = Date.now() + sec * 1000;
      r.pausedMs = null;
      r.total = Math.max(r.total, sec);
      r.running = true;
      r.done = false;
      state.restSec = sec;
      syncRestLoop();
    } else if (r.running && r.end) {
      r.end += sec * 1000;
      state.restSec += sec;
    } else if (r.pausedMs != null) {
      r.pausedMs += sec * 1000;
      state.restSec += sec;
    }
    updateRestBarDom();
  }

  function updateRestBarDom() {
    const clockEl = document.getElementById('rest-clock');
    const fillEl = document.getElementById('rest-fill');
    const labelEl = document.getElementById('rest-label');
    if (!clockEl || !fillEl || !labelEl) return;
    const r = state.rest;
    clockEl.textContent = formatDuration(state.restSec);
    clockEl.className = `rest-clock font-mono tabular-nums${r.done ? ' done' : ''}`;
    labelEl.textContent = r.done ? 'Rest Complete' : r.name;
    const pct = r.total > 0 ? Math.min(100, (state.restSec / r.total) * 100) : 0;
    fillEl.style.width = r.done ? '100%' : `${pct}%`;
    fillEl.className = `rest-progress-fill${r.done ? ' done' : ''}`;
  }

  Object.assign(Gainz, { unlockAudio, playBeep, syncRestLoop, startRest, addRest, updateRestBarDom, syncWakeLock });
})(window.Gainz = window.Gainz || {});
