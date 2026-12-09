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

export function speakPhasorNotice(text: string, settings?: VoiceSettings): void {
  if (!text.trim()) return;
  if (!settings || !settings.enabled || settings.ttsEngine !== 'browser-tts') return;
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
      const matched = voices.find((v) => v.name === settings.ttsVoice || v.voiceURI === settings.ttsVoice);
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

  const startMediaRecorder = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      reportError('Microphone capture is not supported in this browser context.');
      return;
    }

    setError(null);
    setInterimText('');
    chunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;

      // Live audio amplitude meter for subtle waveform animation.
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
            setAudioLevel(Math.min(1, rms * 4.5));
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
      cleanupAudioMeter();
      reportError(err instanceof Error ? err.message : 'Microphone permission denied.');
    }
  }, [cleanupAudioMeter, onTranscript, reportError, settings.sttLanguage, taskId]);

  const start = useCallback(() => {
    if (!settings.enabled || listening || transcribing) return;
    if (settings.sttEngine === 'browser-speech') {
      startBrowserSpeech();
    } else {
      void startMediaRecorder();
    }
  }, [listening, settings.enabled, settings.sttEngine, startBrowserSpeech, startMediaRecorder, transcribing]);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
    } else {
      start();
    }
  }, [listening, start, stop]);

  useEffect(() => {
    return () => {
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
