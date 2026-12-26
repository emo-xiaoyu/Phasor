import type { VoiceSettings } from '@phasor/protocol';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResult;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getBrowserSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function isBrowserSpeechSupported(): boolean {
  return getBrowserSpeechRecognitionCtor() !== null;
}

export function isBrowserTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/**
 * Matches a KeyboardEvent against a user-configured shortcut string
 * such as "Alt+Space", "Ctrl+Shift+V", "CommandOrControl+Shift+M", or "F9".
 */
export function matchesHotkeyCombo(e: KeyboardEvent, spec: string): boolean {
  const parts = spec
    .split('+')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return false;

  let wantCtrl = false;
  let wantMeta = false;
  let wantCmdOrCtrl = false;
  let wantAlt = false;
  let wantShift = false;
  let keyToken = '';

  for (const part of parts) {
    if (part === 'ctrl' || part === 'control') wantCtrl = true;
    else if (part === 'meta' || part === 'cmd' || part === 'command' || part === 'super')
      wantMeta = true;
    else if (part === 'commandorcontrol' || part === 'cmdorctrl') wantCmdOrCtrl = true;
    else if (part === 'alt' || part === 'option') wantAlt = true;
    else if (part === 'shift') wantShift = true;
    else keyToken = part;
  }

  if (!keyToken) return false;
  if (wantCmdOrCtrl) {
    if (!e.ctrlKey && !e.metaKey) return false;
  } else {
    if (e.ctrlKey !== wantCtrl) return false;
    if (e.metaKey !== wantMeta) return false;
  }
  if (e.altKey !== wantAlt) return false;
  if (e.shiftKey !== wantShift) return false;

  const codeLower = e.code.toLowerCase();
  const keyLower = e.key.toLowerCase();
  if (keyToken === 'space') {
    return codeLower === 'space' || keyLower === ' ';
  }
  return keyLower === keyToken || codeLower === keyToken || codeLower === `key${keyToken}`;
}

export function speakPhasorNotice(text: string, settings?: VoiceSettings): void {
  if (!text.trim()) return;
  if (!settings?.enabled || settings.ttsEngine !== 'browser-tts') return;
  if (!isBrowserTtsSupported()) return;

  try {
    const synth = window.speechSynthesis;
    if (synth.speaking) {
      synth.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = settings.sttLanguage || 'zh-CN';
    utterance.rate = Math.max(0.6, Math.min(1.8, settings.ttsRate ?? 1.05));
    if (settings.ttsVoice) {
      const voices = synth.getVoices();
      const matched = voices.find(
        (v) => v.name === settings.ttsVoice || v.voiceURI === settings.ttsVoice
      );
      if (matched) utterance.voice = matched;
    }
    synth.speak(utterance);
  } catch {
    // Ignore speech synthesis errors in restricted environments
  }
}

export interface UseVoiceInputOptions {
  settings: VoiceSettings;
  taskId?: string;
  onTranscript: (text: string, meta?: { appliedHotwords?: string[] }) => void;
  onError?: (message: string) => void;
}

export interface UseVoiceInputState {
  listening: boolean;
  transcribing: boolean;
  interimText: string;
  audioLevel: number;
  error: string | null;
  toggle: () => void;
  start: () => void;
  stop: () => void;
}

export function useVoiceInput(options: UseVoiceInputOptions): UseVoiceInputState {
  const { settings, taskId, onTranscript, onError } = options;
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const finalBufferRef = useRef<string>('');
  const chunksRef = useRef<Blob[]>([]);

  const cleanupAudioMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const reportError = useCallback(
    (msg: string) => {
      setError(msg);
      onError?.(msg);
    },
    [onError]
  );

  const stop = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore recorder stop errors
      }
    }
    setListening(false);
  }, []);

  const startBrowserSpeech = useCallback(() => {
    const Ctor = getBrowserSpeechRecognitionCtor();
    if (!Ctor) {
      reportError(
        'Browser SpeechRecognition is unavailable in this environment. Switch to Provider API / Custom OpenAI Whisper in Settings -> Voice.'
      );
      return;
    }

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = settings.sttLanguage || 'zh-CN';
    finalBufferRef.current = '';
    setInterimText('');
    setError(null);

    recognition.onresult = (event) => {
      let interim = '';
      let finals = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const part = res?.[0]?.transcript ?? '';
        if (res?.isFinal) {
          finals += part;
        } else {
          interim += part;
        }
      }
      if (finals) {
        finalBufferRef.current = `${finalBufferRef.current} ${finals}`.trim();
      }
      setInterimText(`${finalBufferRef.current} ${interim}`.trim());
      setAudioLevel(interim || finals ? 0.65 : 0.25);
    };

    recognition.onerror = (event) => {
      const code = event?.error || 'speech-error';
      if (code !== 'no-speech' && code !== 'aborted') {
        reportError(`Voice recognition error: ${code}`);
      }
      setListening(false);
      setAudioLevel(0);
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
      setAudioLevel(0);
      const raw = finalBufferRef.current.trim();
      finalBufferRef.current = '';
      setInterimText('');
      if (!raw) return;

      setTranscribing(true);
      void api
        .correctVoiceText({ text: raw, taskId, extraHotwords: [] })
        .then((corrected) => {
          onTranscript(corrected.text || raw, { appliedHotwords: corrected.appliedHotwords });
        })
        .catch(() => {
          onTranscript(raw);
        })
        .finally(() => {
          setTranscribing(false);
        });
    };

    recognitionRef.current = recognition;
    setListening(true);
    setAudioLevel(0.2);
    try {
      recognition.start();
    } catch (err) {
      setListening(false);
      reportError(err instanceof Error ? err.message : String(err));
    }
  }, [onTranscript, reportError, settings.sttLanguage, taskId]);

  const mountedRef = useRef(true);
  const acquiringRef = useRef(false);
  const sessionSeqRef = useRef(0);

  const startMediaRecorder = useCallback(async () => {
    if (acquiringRef.current) return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      reportError('Microphone capture is not supported in this browser context.');
      return;
    }

    acquiringRef.current = true;
    const seq = ++sessionSeqRef.current;
    setError(null);
    setInterimText('');
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      acquiringRef.current = false;
      if (!mountedRef.current || seq !== sessionSeqRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;

      // Live audio amplitude meter + WebAudio RMS VAD auto-silence stop.
      const vadEnabled = settings.vadEnabled !== false;
      const vadSilenceMs = Math.max(500, Math.min(5000, settings.vadSilenceMs ?? 1400));
      let hasDetectedSpeech = false;
      let silenceStartedAt = 0;

      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const sample = () => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) {
              const v = (data[i]! - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / data.length);
            const level = Math.min(1, rms * 4.5);
            setAudioLevel(level);

            if (vadEnabled && recorder.state === 'recording') {
              if (level >= 0.09) {
                hasDetectedSpeech = true;
                silenceStartedAt = 0;
              } else if (hasDetectedSpeech) {
                const now = performance.now();
                if (silenceStartedAt === 0) {
                  silenceStartedAt = now;
                } else if (now - silenceStartedAt >= vadSilenceMs) {
                  try {
                    recorder.stop();
                  } catch {
                    // Ignore stop race
                  }
                  setListening(false);
                  return;
                }
              }
            }

            rafRef.current = requestAnimationFrame(sample);
          };
          rafRef.current = requestAnimationFrame(sample);
        }
      } catch {
        // Ignore visualizer failures
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        cleanupAudioMeter();
        recorderRef.current = null;
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        if (blob.size < 256) return;

        setTranscribing(true);
        void blob
          .arrayBuffer()
          .then((buf) =>
            api.transcribeVoice({
              audioBase64: arrayBufferToBase64(buf),
              mimeType,
              language: settings.sttLanguage,
              taskId,
              extraHotwords: []
            })
          )
          .then((res) => {
            if (res.text) {
              onTranscript(res.text, { appliedHotwords: res.appliedHotwords });
            }
          })
          .catch((err) => {
            reportError(err instanceof Error ? err.message : String(err));
          })
          .finally(() => {
            setTranscribing(false);
          });
      };

      recorder.start();
      setListening(true);
    } catch (err) {
      acquiringRef.current = false;
      cleanupAudioMeter();
      reportError(err instanceof Error ? err.message : 'Microphone permission denied.');
    }
  }, [
    cleanupAudioMeter,
    onTranscript,
    reportError,
    settings.sttLanguage,
    settings.vadEnabled,
    settings.vadSilenceMs,
    taskId
  ]);

  const start = useCallback(() => {
    if (!settings.enabled || listening || transcribing) return;
    if (settings.sttEngine === 'browser-speech') {
      startBrowserSpeech();
    } else {
      void startMediaRecorder();
    }
  }, [
    listening,
    settings.enabled,
    settings.sttEngine,
    startBrowserSpeech,
    startMediaRecorder,
    transcribing
  ]);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
    } else {
      start();
    }
  }, [listening, start, stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      acquiringRef.current = false;
      sessionSeqRef.current += 1;
      stop();
      cleanupAudioMeter();
    };
  }, [cleanupAudioMeter, stop]);

  return {
    listening,
    transcribing,
    interimText,
    audioLevel,
    error,
    toggle,
    start,
    stop
  };
}

let activeReadAloudId: string | null = null;

export function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' 代码块已省略 ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stopReadAloud(): void {
  activeReadAloudId = null;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function toggleReadAloud(
  id: string,
  text: string,
  lang = 'zh-CN',
  onFinished?: () => void
): boolean {
  if (!isBrowserTtsSupported()) return false;
  const synth = window.speechSynthesis;
  if (activeReadAloudId === id && synth.speaking) {
    stopReadAloud();
    return false;
  }

  const clean = stripMarkdownForSpeech(text).slice(0, 1800);
  if (!clean) return false;

  try {
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = lang;
    utterance.rate = 1.05;
    activeReadAloudId = id;
    utterance.onend = () => {
      if (activeReadAloudId === id) {
        activeReadAloudId = null;
        onFinished?.();
      }
    };
    utterance.onerror = () => {
      if (activeReadAloudId === id) {
        activeReadAloudId = null;
        onFinished?.();
      }
    };
    synth.speak(utterance);
    return true;
  } catch {
    activeReadAloudId = null;
    return false;
  }
}
