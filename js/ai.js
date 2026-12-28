// AI Coach: Gemini workout generator (gemini-3.5-flash-lite) + voice microphone input.

(function (Gainz) {
  const { AI_SYSTEM_PROMPT, state, render } = Gainz;
  const { openDraftInBuilder } = Gainz;

  let recognition = null;
  let basePromptBeforeVoice = '';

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

  function getSpeechRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function stopVoiceInput() {
    if (recognition) {
      try { recognition.stop(); } catch {}
      recognition = null;
    }
    if (state.aiListening || state.aiInterim) {
      state.aiListening = false;
      state.aiInterim = '';
      render();
    }
  }

  function toggleVoiceInput() {
    if (state.aiListening) {
      stopVoiceInput();
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      state.aiError = 'Voice input is not supported in this browser. Try Chrome, Edge, or Safari.';
      render();
      return;
    }

    state.aiError = '';
    basePromptBeforeVoice = (state.aiPrompt || '').trim();
    let finalTranscript = '';

    try {
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = (typeof navigator !== 'undefined' && navigator.language) ? navigator.language : 'en-US';

      rec.onstart = () => {
        state.aiListening = true;
        state.aiInterim = '';
        render();
      };

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalTranscript += (finalTranscript ? ' ' : '') + piece.trim();
          } else {
            interim += piece;
          }
        }
        const combined = [basePromptBeforeVoice, finalTranscript].filter(Boolean).join(' ');
        state.aiPrompt = combined;
        state.aiInterim = interim.trim();
        render();
      };

      rec.onerror = (event) => {
        const code = event?.error || '';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          state.aiError = 'Microphone access denied. Allow microphone permission in your browser settings.';
        } else if (code === 'no-speech') {
          state.aiError = 'No speech detected. Tap the mic and try again.';
        } else if (code !== 'aborted') {
          state.aiError = `Voice input error (${code || 'unknown'}).`;
        }
        state.aiListening = false;
        state.aiInterim = '';
        recognition = null;
        render();
      };

      rec.onend = () => {
        state.aiListening = false;
        state.aiInterim = '';
        recognition = null;
        render();
      };

      recognition = rec;
      rec.start();
    } catch (err) {
      state.aiListening = false;
      state.aiInterim = '';
      recognition = null;
      state.aiError = err?.message || 'Could not start microphone.';
      render();
    }
  }

  async function generateWithGemini(prompt) {
    const apiKey = (state.store.aiConfig?.apiKey || '').trim();
    if (!apiKey) {
      throw new Error('Add your Gemini API key in Settings first.');
    }

    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: AI_SYSTEM_PROMPT }] },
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
    if (state.aiListening) stopVoiceInput();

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
      state.aiError = 'Type or speak what workout you want Gemini to build.';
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

  Object.assign(Gainz, { normalizePlan, extractJsonObject, toggleVoiceInput, stopVoiceInput, generateWithGemini, handleAiGenerate });
})(window.Gainz = window.Gainz || {});
