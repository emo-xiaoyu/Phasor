import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  PhasorSettings,
  Task,
  UnifiedProvider,
  VoiceCorrectResult,
  VoiceStatusResponse,
  VoiceTranscribeInput,
  VoiceTranscribeResult
} from '@phasor/protocol';

const execFileAsync = promisify(execFile);

function findLocalWhisperBinary(customCmd?: string): string | null {
  const explicit = customCmd?.trim();
  if (explicit) {
    try {
      if (fs.existsSync(explicit) && fs.statSync(explicit).isFile()) {
        return explicit;
      }
    } catch {
      // Ignore invalid custom path
    }
  }
  const pathEnv = process.env.PATH ?? '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const candidates =
    process.platform === 'win32'
      ? ['whisper-cli.exe', 'whisper-cpp.exe', 'whisper.exe']
      : ['whisper-cli', 'whisper-cpp', 'whisper'];
  for (const dir of dirs) {
    for (const name of candidates) {
      const full = path.join(dir, name);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return full;
        }
      } catch {
        // Ignore inaccessible PATH directory
      }
    }
  }
  return null;
}

const COMMON_PHONETIC_ALIASES: Record<string, string[]> = {
  Phasor: ['飞瑟', '费瑟', '菲瑟', 'phaser'],
  Worktree: ['我吹', '工作树', 'work tree'],
  Codex: ['可乐x', '扣戴克斯', 'code x'],
  Antigravity: ['反重力', 'anti gravity'],
  'Claude Code': ['克劳德代码', 'claudecode', 'cloud code'],
  TypeScript: ['type script', 'ts脚本'],
  Vitest: ['vi test', 'v test'],
  ACP: ['a c p']
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function collectProjectHotwords(settings: PhasorSettings, task?: Task): string[] {
  const result = new Set<string>();
  for (const word of settings.voice?.hotwords ?? []) {
    const clean = word.trim();
    if (clean) result.add(clean);
  }
  if (settings.voice?.autoProjectHotwords !== false) {
    if (task) {
      const repoBase = path.basename(task.repoPath || '').trim();
      if (repoBase && repoBase.length >= 2) result.add(repoBase);
      if (task.branchName) {
        for (const seg of task.branchName.split(/[/_-]+/)) {
          const clean = seg.trim();
          if (clean.length >= 3 && /^[a-zA-Z0-9.-]+$/.test(clean)) {
            result.add(clean);
          }
        }
      }
    }
    for (const proj of settings.projects ?? []) {
      const cleanName = proj.name?.trim();
      if (cleanName && cleanName.length >= 2) result.add(cleanName);
    }
  }
  return [...result].slice(0, 60);
}

export function applyVoiceHotwords(rawText: string, hotwords: string[]): VoiceCorrectResult {
  let text = rawText;
  const applied = new Set<string>();

  const uniqueHotwords = [...new Set(hotwords.map((w) => w.trim()).filter(Boolean))].sort(
    (a, b) => b.length - a.length
  );

  for (const canonical of uniqueHotwords) {
    const aliases = COMMON_PHONETIC_ALIASES[canonical] ?? [];
    for (const alias of aliases) {
      const rx = new RegExp(escapeRegExp(alias), 'gi');
      if (rx.test(text)) {
        text = text.replace(rx, () => canonical);
        applied.add(canonical);
      }
    }

    if (/^[a-zA-Z0-9._ -]+$/.test(canonical) && canonical.length >= 2) {
      const boundaryRx = new RegExp(
        `(?<![a-zA-Z0-9])${escapeRegExp(canonical)}(?![a-zA-Z0-9])`,
        'gi'
      );
      text = text.replace(boundaryRx, (match) => {
        if (match !== canonical) {
          applied.add(canonical);
        }
        return canonical;
      });
    }
  }

  return {
    text: text.trim(),
    rawText,
    appliedHotwords: [...applied]
  };
}

function resolveSttEndpoint(
  settings: PhasorSettings
): { url: string; apiKey: string; model: string; engineLabel: string } | null {
  const voice = settings.voice;
  if (!voice) return null;

  if (voice.sttEngine === 'custom-openai') {
    const url = voice.customSttUrl.trim();
    if (!url) return null;
    const normalizedUrl = /\/audio\/transcriptions\/?$/i.test(url)
      ? url
      : `${url.replace(/\/+$/, '')}/audio/transcriptions`;
    return {
      url: normalizedUrl,
      apiKey: voice.customSttApiKey.trim(),
      model: voice.sttModel.trim() || 'whisper-1',
      engineLabel: 'custom-openai'
    };
  }

  if (voice.sttEngine === 'provider-api') {
    const provider: UnifiedProvider | undefined =
      (voice.sttProviderId
        ? settings.providers.find((p) => p.id === voice.sttProviderId)
        : undefined) ?? settings.providers.find((p) => p.enabled && p.apiKey.trim().length > 0);
    if (!provider?.baseUrl.trim() || !provider.apiKey.trim()) {
      return null;
    }
    const base = provider.baseUrl.trim().replace(/\/+$/, '');
    const url = /\/audio\/transcriptions$/i.test(base) ? base : `${base}/audio/transcriptions`;
    return {
      url,
      apiKey: provider.apiKey.trim(),
      model: voice.sttModel.trim() || 'whisper-1',
      engineLabel: `provider:${provider.name}`
    };
  }

  if (voice.sttEngine === 'local-whisper') {
    const url = (voice.localWhisperUrl || 'http://127.0.0.1:8178/inference').trim();
    if (!url) return null;
    return {
      url,
      apiKey: '',
      model: voice.sttModel.trim() || 'whisper-local',
      engineLabel: 'local-whisper-http'
    };
  }

  return null;
}

export function getVoiceStatus(settings: PhasorSettings, task?: Task): VoiceStatusResponse {
  const voice = settings.voice;
  const hotwords = collectProjectHotwords(settings, task);
  const endpoint = resolveSttEndpoint(settings);
  const localBin = findLocalWhisperBinary(voice?.localWhisperCmd);
  const modelReady = Boolean(
    voice?.localWhisperModelPath?.trim() && fs.existsSync(voice.localWhisperModelPath.trim())
  );
  const localHttpConfigured = Boolean(voice?.localWhisperUrl?.trim());
  const localWhisperAvailable = Boolean((localBin && modelReady) || localHttpConfigured);
  const localWhisperDetail =
    localBin && modelReady
      ? `CLI: ${path.basename(localBin)}`
      : localHttpConfigured
        ? `HTTP: ${voice?.localWhisperUrl?.trim()}`
        : 'Not configured';

  return {
    enabled: voice?.enabled ?? true,
    sttEngine: voice?.sttEngine ?? 'browser-speech',
    providerConfigured:
      voice?.sttEngine === 'browser-speech'
        ? true
        : voice?.sttEngine === 'local-whisper'
          ? localWhisperAvailable
          : endpoint !== null,
    localWhisperAvailable,
    localWhisperDetail,
    activeHotwordCount: hotwords.length,
    sampleHotwords: hotwords.slice(0, 12)
  };
}

function guessAudioFilename(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('wav')) return 'voice.wav';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'voice.m4a';
  if (lower.includes('ogg')) return 'voice.ogg';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'voice.mp3';
  return 'voice.webm';
}

export async function transcribeVoiceAudio(
  input: VoiceTranscribeInput,
  settings: PhasorSettings,
  task?: Task,
  fetchImpl: typeof fetch = fetch
): Promise<VoiceTranscribeResult> {
  const startedAt = Date.now();

  const audioBytes = Buffer.from(input.audioBase64, 'base64');
  if (audioBytes.byteLength === 0) {
    throw new Error('Audio payload is empty.');
  }
  if (audioBytes.byteLength > 25 * 1024 * 1024) {
    throw new Error('Audio payload exceeds 25 MB limit.');
  }

  const hotwords = [...collectProjectHotwords(settings, task), ...(input.extraHotwords ?? [])];
  const promptHint = hotwords.slice(0, 30).join(', ');
  const languageRaw = (input.language ?? settings.voice?.sttLanguage ?? 'zh-CN').trim();
  const isoLang = languageRaw.split('-')[0]?.toLowerCase() || 'zh';

  // Local offline Whisper CLI path (when binary + ggml model file are configured)
  if (settings.voice?.sttEngine === 'local-whisper') {
    const localBin = findLocalWhisperBinary(settings.voice.localWhisperCmd);
    const modelPath = settings.voice.localWhisperModelPath?.trim() || '';
    if (localBin && modelPath && fs.existsSync(modelPath)) {
      const ext = path.extname(guessAudioFilename(input.mimeType || 'audio/webm')) || '.webm';
      const tmpAudio = path.join(os.tmpdir(), `phasor-voice-${crypto.randomUUID()}${ext}`);
      try {
        fs.writeFileSync(tmpAudio, audioBytes);
        const args = ['-m', modelPath, '-f', tmpAudio, '--no-timestamps'];
        if (isoLang && isoLang !== 'auto') {
          args.push('-l', isoLang);
        }
        if (promptHint) {
          args.push('--prompt', promptHint);
        }
        const { stdout } = await execFileAsync(localBin, args, {
          windowsHide: true,
          timeout: 45_000,
          maxBuffer: 4 * 1024 * 1024
        });
        const rawText = stdout.replace(/\r?\n+/g, ' ').trim();
        const corrected = applyVoiceHotwords(rawText, hotwords);
        return {
          text: corrected.text,
          rawText: corrected.rawText,
          engine: `local-whisper-cli:${path.basename(localBin)}`,
          durationMs: Date.now() - startedAt,
          appliedHotwords: corrected.appliedHotwords
        };
      } finally {
        try {
          fs.unlinkSync(tmpAudio);
        } catch {
          // Ignore temp audio cleanup errors
        }
      }
    }
  }

  const endpoint = resolveSttEndpoint(settings);
  if (!endpoint) {
    throw new Error(
      'Voice transcription provider is not configured. Select a Provider with an API key, start a local whisper-server, or set a custom OpenAI-compatible STT URL in Settings -> Voice.'
    );
  }

  const form = new FormData();
  const blob = new Blob([audioBytes], { type: input.mimeType || 'audio/webm' });
  form.append('file', blob, guessAudioFilename(input.mimeType || 'audio/webm'));
  form.append('model', endpoint.model);
  if (isoLang && isoLang !== 'auto') {
    form.append('language', isoLang);
  }
  if (promptHint) {
    form.append('prompt', promptHint);
  }

  const headers: Record<string, string> = {};
  if (endpoint.apiKey) {
    headers.Authorization = `Bearer ${endpoint.apiKey}`;
  }

  const res = await fetchImpl(endpoint.url, {
    method: 'POST',
    headers,
    body: form
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`STT request failed (${res.status}): ${errText.slice(0, 240)}`);
  }

  const contentType = res.headers.get('content-type') ?? '';
  let rawText = '';
  if (contentType.includes('application/json')) {
    const data = (await res.json()) as { text?: string; transcript?: string };
    rawText = String(data.text ?? data.transcript ?? '').trim();
  } else {
    rawText = (await res.text()).trim();
  }

  const corrected = applyVoiceHotwords(rawText, hotwords);
  return {
    text: corrected.text,
    rawText: corrected.rawText,
    engine: endpoint.engineLabel,
    durationMs: Date.now() - startedAt,
    appliedHotwords: corrected.appliedHotwords
  };
}
