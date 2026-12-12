import { useCallback, useEffect, useRef, useState } from 'react';

export type SignovaVoiceStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'error';

const ERR_QUOTA_LIMIT =
  'LOOKS LIKE YOU HAVE LOST YOUR FREE SUBSCRIPTION LOG IN TO GET STARTED WITH UNLIMITED REPLIES';
const ERR_AI_ISSUE = "LOOKS LIKE THERE'S AN ISSUE ON OUR END";
const ERR_SYSTEM_BUG = 'SYSTEM HAS FOUND A BUG PLZ TRY AGAIN';

interface UseSignovaVoiceOptions {
  getSignHistory: () => string[];
}

// Resamples hardware audio (44.1kHz / 48kHz / 16kHz) to 16kHz PCM for universal device support
function downsampleTo16kBase64(
  input: Float32Array,
  sourceRate: number
): string {
  const targetRate = 16000;
  let samples = input;

  if (sourceRate !== targetRate && sourceRate > targetRate) {
    const ratio = sourceRate / targetRate;
    const newLength = Math.max(1, Math.round(input.length / ratio));
    const result = new Float32Array(newLength);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < result.length) {
      const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
      let accum = 0;
      let count = 0;
      for (
        let i = offsetBuffer;
        i < nextOffsetBuffer && i < input.length;
        i++
      ) {
        accum += input[i];
        count++;
      }
      result[offsetResult] = count > 0 ? accum / count : 0;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }
    samples = result;
  }

  const int16 = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

function createCrossDeviceAudioContext(preferredRate?: number): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (preferredRate) {
    try {
      return new AudioCtx({ sampleRate: preferredRate });
    } catch {
      return new AudioCtx();
    }
  }
  return new AudioCtx();
}

export function useSignovaVoice({ getSignHistory }: UseSignovaVoiceOptions) {
  const [status, setStatus] = useState<SignovaVoiceStatus>('idle');
  const [muted, setMuted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const inputAnalyserRef = useRef<AnalyserNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const mutedRef = useRef<boolean>(false);
  const statusRef = useRef<SignovaVoiceStatus>('idle');
  const getSignHistoryRef = useRef(getSignHistory);

  useEffect(() => {
    getSignHistoryRef.current = getSignHistory;
  }, [getSignHistory]);

  const updateStatus = useCallback((next: SignovaVoiceStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const clearScheduledAudio = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Ignore already stopped source
      }
    });
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const stopSession = useCallback(() => {
    clearScheduledAudio();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    inputAnalyserRef.current = null;
    outputAnalyserRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    mutedRef.current = false;
    setMuted(false);
    updateStatus('idle');
  }, [clearScheduledAudio, updateStatus]);

  const playPcmChunk = useCallback(
    (base64Pcm: string) => {
      const outCtx = outputCtxRef.current;
      const outAnalyser = outputAnalyserRef.current;
      if (!outCtx || !outAnalyser) return;

      if (outCtx.state === 'suspended') {
        outCtx.resume().catch(() => {});
      }

      const samples = base64ToFloat32Pcm(base64Pcm);
      // 24kHz Gemini Live PCM automatically resamples to hardware rate in Web Audio
      const buffer = outCtx.createBuffer(1, samples.length, 24000);
      buffer.getChannelData(0).set(samples);

      const source = outCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(outAnalyser);

      const now = outCtx.currentTime;
      if (nextStartTimeRef.current < now) {
        nextStartTimeRef.current = now + 0.015;
      }

      const startAt = nextStartTimeRef.current;
      nextStartTimeRef.current = startAt + buffer.duration;

      activeSourcesRef.current.add(source);
      updateStatus('speaking');

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (
          activeSourcesRef.current.size === 0 &&
          statusRef.current === 'speaking'
        ) {
          updateStatus('listening');
        }
      };

      source.start(startAt);
    },
    [updateStatus]
  );

  const startSession = useCallback(async () => {
    if (
      statusRef.current === 'connecting' ||
      statusRef.current === 'listening' ||
      statusRef.current === 'speaking'
    ) {
      return;
    }

    setErrorMessage(null);
    updateStatus('connecting');

    try {
      // Create and unlock AudioContexts synchronously inside user tap/click for iOS & Android
      const inputCtx = createCrossDeviceAudioContext(16000);
      const outputCtx = createCrossDeviceAudioContext(24000);
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      if (inputCtx.state === 'suspended') void inputCtx.resume();
      if (outputCtx.state === 'suspended') void outputCtx.resume();

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const inputAnalyser = inputCtx.createAnalyser();
      inputAnalyser.fftSize = 256;
      inputAnalyser.smoothingTimeConstant = 0.78;
      inputAnalyserRef.current = inputAnalyser;

      const outputAnalyser = outputCtx.createAnalyser();
      outputAnalyser.fftSize = 256;
      outputAnalyser.smoothingTimeConstant = 0.75;
      outputAnalyser.connect(outputCtx.destination);
      outputAnalyserRef.current = outputAnalyser;

      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${location.host}/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        const latestHistory = getSignHistoryRef.current();
        ws.send(
          JSON.stringify({
            type: 'init',
            signHistory: latestHistory,
          })
        );

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(2048, 1, 1);
        processorRef.current = processor;

        const zeroGain = inputCtx.createGain();
        zeroGain.gain.value = 0;

        source.connect(inputAnalyser);
        inputAnalyser.connect(processor);
        processor.connect(zeroGain);
        zeroGain.connect(inputCtx.destination);

        const actualSampleRate = inputCtx.sampleRate;
        processor.onaudioprocess = (event) => {
          if (
            mutedRef.current ||
            !wsRef.current ||
            wsRef.current.readyState !== WebSocket.OPEN
          ) {
            return;
          }
          const channel = event.inputBuffer.getChannelData(0);
          const base64 = downsampleTo16kBase64(channel, actualSampleRate);
          wsRef.current.send(JSON.stringify({ type: 'audio', data: base64 }));
        };
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type: string;
            data?: string;
            message?: string;
          };
          if (msg.type === 'ready') {
            if (statusRef.current === 'connecting') {
              updateStatus('listening');
            }
          } else if (msg.type === 'audio' && msg.data) {
            playPcmChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            clearScheduledAudio();
            updateStatus('listening');
          } else if (msg.type === 'turn_complete') {
            if (activeSourcesRef.current.size === 0) {
              updateStatus('listening');
            }
          } else if (msg.type === 'error') {
            const raw = (msg.message || '').toLowerCase();
            const mapped = raw.includes('subscription') || raw.includes('429') || raw.includes('quota')
              ? ERR_QUOTA_LIMIT
              : raw.includes('bug')
                ? ERR_SYSTEM_BUG
                : msg.message || ERR_AI_ISSUE;
            setErrorMessage(mapped);
            stopSession();
            updateStatus('error');
          }
        } catch {
          setErrorMessage(ERR_SYSTEM_BUG);
          stopSession();
          updateStatus('error');
        }
      };

      ws.onerror = () => {
        setErrorMessage(ERR_AI_ISSUE);
        stopSession();
        updateStatus('error');
      };

      ws.onclose = () => {
        if (statusRef.current !== 'idle' && statusRef.current !== 'error') {
          stopSession();
        }
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
        setErrorMessage('ALLOW MICROPHONE ACCESS TO TALK TO SIGNOVA');
      } else {
        setErrorMessage(ERR_SYSTEM_BUG);
      }
      stopSession();
      updateStatus('error');
    }
  }, [clearScheduledAudio, playPcmChunk, stopSession, updateStatus]);

  const toggleSession = useCallback(() => {
    if (statusRef.current === 'idle' || statusRef.current === 'error') {
      void startSession();
    } else {
      stopSession();
    }
  }, [startSession, stopSession]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
  }, []);

  const sendSignHistoryUpdate = useCallback((lines: string[]) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'sign_history_update',
          signHistory: lines,
        })
      );
    }
  }, []);

  const getAudioLevels = useCallback(() => {
    let inputLevel = 0;
    let outputLevel = 0;

    if (inputAnalyserRef.current && !mutedRef.current) {
      const arr = new Uint8Array(inputAnalyserRef.current.frequencyBinCount);
      inputAnalyserRef.current.getByteFrequencyData(arr);
      let sum = 0;
      for (let i = 0; i < arr.length; i++) sum += arr[i];
      inputLevel = Math.min(1, sum / (arr.length * 95));
    }

    if (outputAnalyserRef.current) {
      const arr = new Uint8Array(outputAnalyserRef.current.frequencyBinCount);
      outputAnalyserRef.current.getByteFrequencyData(arr);
      let sum = 0;
      for (let i = 0; i < arr.length; i++) sum += arr[i];
      outputLevel = Math.min(1, sum / (arr.length * 85));
    }

    return { inputLevel, outputLevel };
  }, []);

  useEffect(() => {
    return () => {
      stopSession();
    };
  }, [stopSession]);

  return {
    status,
    muted,
    errorMessage,
    startSession,
    stopSession,
    toggleSession,
    toggleMute,
    sendSignHistoryUpdate,
    getAudioLevels,
  };
}
