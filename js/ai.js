// AI Coach: Gemini Live API (two-way real-time voice over WebSocket) + gemini-3.5-flash-lite text generation.

(function (Gainz) {
  const { AI_SYSTEM_PROMPT, state, showToast, render, openDraftInBuilder } = Gainz;

  const LIVE_MODEL = 'models/gemini-live-1';
  const TEXT_MODEL = 'gemini-3.5-flash-lite';
  const TARGET_INPUT_RATE = 16000;
  const OUTPUT_SAMPLE_RATE = 24000;

  const LIVE_SYSTEM_INSTRUCTION = `You are Gainz, a friendly, concise real-time voice workout coach inside the Gainz workout tracker app.
Speak naturally and keep replies short (1 to 3 sentences) since the user is listening in real time.
Help the user plan workouts, pick exercises, tweak sets/reps/rest, or stay motivated.
Whenever the user asks you to create, build, or add a workout plan (or agrees to one you suggested), call the "create_workout_plan" tool with the complete structured plan so it opens immediately in the app for them to review and add to their Workouts tab.`;

  const CREATE_PLAN_TOOL = {
    functionDeclarations: [
      {
        name: 'create_workout_plan',
        description: 'Create a structured workout plan and open it in the Gainz builder so the user can review and add it to the main Workouts tab.',
        parameters: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING', description: 'Short plan name, e.g. 4-Day Upper / Lower' },
            tagline: { type: 'STRING', description: 'Short summary, e.g. Hypertrophy · Gym' },
            days: {
              type: 'ARRAY',
              description: 'List of workout days (1 to 7 days)',
              items: {
                type: 'OBJECT',
                properties: {
                  title: { type: 'STRING', description: 'e.g. Day 1: Push' },
                  exercises: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        sets: { type: 'INTEGER' },
                        reps: { type: 'STRING', description: 'e.g. 8-12' },
                        type: { type: 'STRING', description: 'Strength, Hypertrophy, or Endurance' },
                        defaultTimerSec: { type: 'INTEGER', description: 'Rest timer in seconds' },
                        note: { type: 'STRING', description: 'Brief form cue' },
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
    ],
  };

  let ws = null;
  let micStream = null;
  let inputAudioCtx = null;
  let inputSource = null;
  let inputProcessor = null;
  let outputAudioCtx = null;
  let nextPlayTime = 0;
  let activeSources = [];
  let setupComplete = false;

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
    if (!outputAudioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      outputAudioCtx = new Ctx({ sampleRate });
    }
    if (outputAudioCtx.state === 'suspended') {
      outputAudioCtx.resume().catch(() => {});
    }

    const binary = atob(base64);
    const byteLen = binary.length;
    const sampleCount = Math.floor(byteLen / 2);
    if (!sampleCount) return;

    const audioBuffer = outputAudioCtx.createBuffer(1, sampleCount, sampleRate);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const lo = binary.charCodeAt(i * 2);
      const hi = binary.charCodeAt(i * 2 + 1);
      let val = (hi << 8) | lo;
      if (val >= 0x8000) val -= 0x10000;
      channelData[i] = val / 32768;
    }

    const source = outputAudioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(outputAudioCtx.destination);
    const now = outputAudioCtx.currentTime;
    if (nextPlayTime < now) nextPlayTime = now + 0.03;
    source.start(nextPlayTime);
    nextPlayTime += audioBuffer.duration;
    activeSources.push(source);
    source.onended = () => {
      activeSources = activeSources.filter((s) => s !== source);
      if (activeSources.length === 0 && state.liveVoiceStatus === 'speaking') {
        state.liveVoiceStatus = 'listening';
        render();
      }
    };

    if (state.liveVoiceStatus !== 'speaking') {
      state.liveVoiceStatus = 'speaking';
      render();
    }
  }

  function handleToolCalls(toolCall) {
    const calls = Array.isArray(toolCall?.functionCalls) ? toolCall.functionCalls : [];
    const responses = calls.map((call) => {
      if (call.name === 'create_workout_plan') {
        try {
          const plan = normalizePlan(call.args, 'Gemini Voice Plan');
          openDraftInBuilder(plan);
          showToast(`Drafted “${plan.name}”`);
          return {
            id: call.id,
            name: call.name,
            response: { ok: true, planName: plan.name, daysCount: plan.days.length },
          };
        } catch (err) {
          return {
            id: call.id,
            name: call.name,
            response: { ok: false, error: err?.message || 'Could not create plan.' },
          };
        }
      }
      return { id: call.id, name: call.name, response: { ok: false, error: 'Unknown tool' } };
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

    if (sc.turnComplete && activeSources.length === 0 && state.liveVoiceStatus === 'speaking') {
      state.liveVoiceStatus = 'listening';
      render();
    }
  }

  function stopLiveVoice(silent = false) {
    setupComplete = false;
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
      // Unlock audio output immediately inside user gesture
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!outputAudioCtx && Ctx) {
        outputAudioCtx = new Ctx({ sampleRate: OUTPUT_SAMPLE_RATE });
      }
      if (outputAudioCtx?.state === 'suspended') {
        await outputAudioCtx.resume().catch(() => {});
      }

      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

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
                  prebuiltVoiceConfig: { voiceName: 'Kore' },
                },
              },
            },
            systemInstruction: {
              parts: [{ text: LIVE_SYSTEM_INSTRUCTION }],
            },
            tools: [CREATE_PLAN_TOOL],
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
    startLiveVoice,
    stopLiveVoice,
    toggleLiveVoice,
    toggleMuteLiveVoice,
    generateWithGemini,
    handleAiGenerate,
  });
})(window.Gainz = window.Gainz || {});
