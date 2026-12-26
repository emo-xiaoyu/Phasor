import type { VoiceSettings, VoiceSttEngine, VoiceTtsEngine } from '@phasor/protocol';
import { Check, Mic, Plus, Sparkles, Volume2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import {
  isBrowserSpeechSupported,
  isBrowserTtsSupported,
  speakPhasorNotice
} from '../../lib/voice';
import { usePhasorStore } from '../../store';

export function VoiceTab() {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const { settings, saveSettings } = usePhasorStore();
  const voice: VoiceSettings = settings.voice;

  const [newHotword, setNewHotword] = useState('');
  const [testInput, setTestInput] = useState('请用飞瑟的我吹跑一下 typescript 和 vi test');
  const [testResult, setTestResult] = useState<{ text: string; applied: string[] } | null>(null);
  const [voices, setVoices] = useState<string[]>([]);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    if (!isBrowserTtsSupported()) return;
    const loadVoices = () => {
      const list = window.speechSynthesis
        .getVoices()
        .map((v) => v.name)
        .filter(Boolean);
      setVoices([...new Set(list)].slice(0, 40));
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const [customSttUrlDraft, setCustomSttUrlDraft] = useState(voice.customSttUrl);
  const [customSttApiKeyDraft, setCustomSttApiKeyDraft] = useState('');
  const [sttModelDraft, setSttModelDraft] = useState(voice.sttModel);

  useEffect(() => {
    setCustomSttUrlDraft(voice.customSttUrl);
  }, [voice.customSttUrl]);

  useEffect(() => {
    setSttModelDraft(voice.sttModel);
  }, [voice.sttModel]);

  const updateVoice = (patch: Partial<VoiceSettings>) => {
    void saveSettings({
      voice: { ...voice, ...patch }
    }).then(() => {
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 1800);
    });
  };

  const addHotword = () => {
    const clean = newHotword.trim();
    if (!clean) return;
    if (voice.hotwords.includes(clean)) {
      setNewHotword('');
      return;
    }
    updateVoice({ hotwords: [...voice.hotwords, clean] });
    setNewHotword('');
  };

  const removeHotword = (word: string) => {
    updateVoice({ hotwords: voice.hotwords.filter((w) => w !== word) });
  };

  const runHotwordTest = async () => {
    const res = await api.correctVoiceText({ text: testInput, extraHotwords: [] });
    setTestResult({ text: res.text, applied: res.appliedHotwords });
  };

  const enabledProviders = settings.providers.filter((p) => p.enabled);

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            {isZh ? '语音输入、热词纠偏与语音播报' : 'Voice Input, Hotwords & TTS'}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {isZh
              ? '支持聊天坞与 Phasor Bot 一键语音口述、中英技术术语热词纠偏，以及任务关键节点语音播报。'
              : 'Dictate prompts in Composer & Phasor Bot with project technical hotword correction and event voice announcements.'}
          </p>
        </div>
        {savedToast && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200/80">
            <Check className="h-3 w-3" />
            {isZh ? '已保存' : 'Saved'}
          </span>
        )}
      </div>

      {/* Master Toggle & STT Engine */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/80">
              <Mic className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                {isZh ? '启用语音输入 (STT)' : 'Enable Voice Input (STT)'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isZh
                  ? '在聊天输入坞显示麦克风按钮，并支持快捷键按住/切换语音听写'
                  : 'Show microphone trigger in Composer and enable Push-to-Talk dictation'}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={voice.enabled}
            onChange={(e) => updateVoice({ enabled: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
          />
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              {
                id: 'browser-speech',
                title: isZh ? '系统 / 浏览器原生' : 'Browser Native Speech',
                desc: isBrowserSpeechSupported()
                  ? isZh
                    ? '免 Key 零费用，实时流式转写'
                    : 'Free, zero API key, live streaming'
                  : isZh
                    ? '当前内核不支持原生 Speech API'
                    : 'Unavailable in current runtime'
              },
              {
                id: 'local-whisper',
                title: isZh ? '本地离线 Whisper' : 'Local Offline Whisper',
                desc: isZh
                  ? '直连本地 whisper.cpp / whisper-server，断网也能离线转写'
                  : 'Run offline via local whisper.cpp CLI or loopback whisper-server'
              },
              {
                id: 'provider-api',
                title: isZh ? '复用服务商中心 Key' : 'Reuse Providers Hub',
                desc: isZh
                  ? '复用已配置的 OpenAI / 豆包 / 百炼等 Whisper 兼容接口'
                  : 'Reuse configured OpenAI-compatible provider key'
              },
              {
                id: 'custom-openai',
                title: isZh ? '自定义 STT 端点' : 'Custom STT Endpoint',
                desc: isZh
                  ? '连接自建 OpenAI 兼容语音转写服务'
                  : 'Connect any custom OpenAI-compatible STT endpoint'
              }
            ] as Array<{ id: VoiceSttEngine; title: string; desc: string }>
          ).map((opt) => {
            const selected = voice.sttEngine === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateVoice({ sttEngine: opt.id })}
                className={`rounded-xl border p-3 text-left transition ${
                  selected
                    ? 'border-sky-300 bg-sky-50/70 ring-1 ring-sky-200'
                    : 'border-slate-200 bg-slate-50/40 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900">{opt.title}</div>
                <div className="mt-1 text-[11px] leading-relaxed text-slate-500">{opt.desc}</div>
              </button>
            );
          })}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">
              {isZh ? '识别语言' : 'Recognition Language'}
            </span>
            <select
              value={voice.sttLanguage}
              onChange={(e) => updateVoice({ sttLanguage: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-sky-400"
            >
              <option value="zh-CN">中文 (zh-CN · 中英混输)</option>
              <option value="en-US">English (en-US)</option>
              <option value="ja-JP">日本語 (ja-JP)</option>
              <option value="auto">{isZh ? '自动检测' : 'Auto Detect'}</option>
            </select>
          </label>

          <label className="block">
            <span className="text-[11px] font-medium text-slate-600">
              {isZh ? '快捷听写热键' : 'Dictation Shortcut'}
            </span>
            <input
              type="text"
              value={voice.pushToTalkKey}
              onChange={(e) => updateVoice({ pushToTalkKey: e.target.value })}
              placeholder="Alt+Space"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
            />
          </label>
        </div>

        {voice.sttEngine === 'local-whisper' && (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                {isZh ? '本地 whisper-server 地址' : 'Local whisper-server URL'}
              </span>
              <input
                type="text"
                value={voice.localWhisperUrl ?? 'http://127.0.0.1:8178/inference'}
                onChange={(e) => updateVoice({ localWhisperUrl: e.target.value })}
                placeholder="http://127.0.0.1:8178/inference"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                {isZh ? '本地 whisper-cli 路径（可选）' : 'Local whisper-cli binary (optional)'}
              </span>
              <input
                type="text"
                value={voice.localWhisperCmd ?? ''}
                onChange={(e) => updateVoice({ localWhisperCmd: e.target.value })}
                placeholder="whisper-cli"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                {isZh ? '本地 GGML 模型路径（CLI 用）' : 'Local GGML model path (for CLI)'}
              </span>
              <input
                type="text"
                value={voice.localWhisperModelPath ?? ''}
                onChange={(e) => updateVoice({ localWhisperModelPath: e.target.value })}
                placeholder="C:/models/ggml-small.bin"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
          </div>
        )}

        {/* VAD Auto-Stop & Global System Hotkey */}
        <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/50 px-3 py-2">
            <div>
              <div className="text-xs font-medium text-slate-800">
                {isZh ? 'VAD 静音自动断句' : 'VAD Auto-Stop on Silence'}
              </div>
              <div className="text-[10.5px] text-slate-500">
                {isZh ? '说完停顿自动结束录音并转写' : 'Auto-stop & transcribe after pause'}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={500}
                max={5000}
                step={100}
                value={voice.vadSilenceMs ?? 1400}
                onChange={(e) =>
                  updateVoice({
                    vadSilenceMs: Math.max(500, Math.min(5000, Number(e.target.value) || 1400))
                  })
                }
                className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center font-mono text-[11px] text-slate-800 outline-none"
                title={isZh ? '静音阈值（毫秒）' : 'Silence duration (ms)'}
              />
              <input
                type="checkbox"
                checked={voice.vadEnabled !== false}
                onChange={(e) => updateVoice({ vadEnabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/50 px-3 py-2">
            <div>
              <div className="text-xs font-medium text-slate-800">
                {isZh ? '桌面端系统级全局热键' : 'Desktop Global Voice Hotkey'}
              </div>
              <div className="text-[10.5px] text-slate-500">
                {isZh
                  ? '在任意窗口按下热键唤醒 Phasor 并开始听写'
                  : 'Trigger voice dictation from anywhere via Electron globalShortcut'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(voice.globalHotkeyEnabled)}
              onChange={(e) => {
                const next = e.target.checked;
                updateVoice({ globalHotkeyEnabled: next });
                void window.phasorDesktop?.setVoiceGlobalHotkey?.(
                  next,
                  voice.pushToTalkKey || 'Alt+Space'
                );
              }}
              className="h-4 w-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
          </div>
        </div>

        {voice.sttEngine === 'provider-api' && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                {isZh ? '选择 Providers Hub 服务商' : 'Select Provider'}
              </span>
              <select
                value={voice.sttProviderId ?? ''}
                onChange={(e) => updateVoice({ sttProviderId: e.target.value || null })}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-sky-400"
              >
                <option value="">
                  {isZh ? '自动选用首个可用服务商' : 'Auto-pick first enabled provider'}
                </option>
                {enabledProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.baseUrl})
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                {isZh ? '转写模型名' : 'Transcription Model'}
              </span>
              <input
                type="text"
                value={voice.sttModel}
                onChange={(e) => updateVoice({ sttModel: e.target.value })}
                placeholder="whisper-1"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
          </div>
        )}

        {voice.sttEngine === 'custom-openai' && (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <label className="block sm:col-span-1">
              <span className="text-[11px] font-medium text-slate-600">
                {isZh ? '自定义 STT 地址' : 'Custom STT Base URL'}
              </span>
              <input
                type="text"
                value={customSttUrlDraft}
                onChange={(e) => setCustomSttUrlDraft(e.target.value)}
                onBlur={() => {
                  if (customSttUrlDraft !== voice.customSttUrl) {
                    updateVoice({ customSttUrl: customSttUrlDraft });
                  }
                }}
                placeholder="http://127.0.0.1:8080/v1"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <label className="block sm:col-span-1">
              <span className="text-[11px] font-medium text-slate-600">API Key</span>
              <input
                type="password"
                value={customSttApiKeyDraft}
                onChange={(e) => setCustomSttApiKeyDraft(e.target.value)}
                onBlur={() => {
                  const trimmed = customSttApiKeyDraft.trim();
                  if (trimmed) {
                    setCustomSttApiKeyDraft('');
                    updateVoice({ customSttApiKey: trimmed });
                  }
                }}
                placeholder={voice.hasCustomSttApiKey ? '••••••••' : 'Optional for local server'}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
            <label className="block sm:col-span-1">
              <span className="text-[11px] font-medium text-slate-600">
                {isZh ? '模型 ID' : 'Model ID'}
              </span>
              <input
                type="text"
                value={sttModelDraft}
                onChange={(e) => setSttModelDraft(e.target.value)}
                onBlur={() => {
                  if (sttModelDraft !== voice.sttModel) {
                    updateVoice({ sttModel: sttModelDraft });
                  }
                }}
                placeholder="whisper-1"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 outline-none focus:border-sky-400"
              />
            </label>
          </div>
        )}
      </div>

      {/* Hotwords & Technical Correction */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-violet-600" />
            <div className="text-sm font-semibold text-slate-900">
              {isZh ? '技术热词与中英混输纠偏' : 'Technical Hotwords & Mixed-Language Correction'}
            </div>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
            <input
              type="checkbox"
              checked={voice.autoProjectHotwords}
              onChange={(e) => updateVoice({ autoProjectHotwords: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
            />
            <span>{isZh ? '自动注入项目/分支词库' : 'Auto-inject repo & branch terms'}</span>
          </label>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {voice.hotwords.map((word) => (
            <span
              key={word}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
            >
              <span>{word}</span>
              <button
                type="button"
                onClick={() => removeHotword(word)}
                className="text-slate-400 hover:text-rose-600"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>

        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={newHotword}
            onChange={(e) => setNewHotword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addHotword();
              }
            }}
            placeholder={
              isZh
                ? '添加自定义术语（如 Supabase、Kubernetes、Hono）'
                : 'Add custom term (e.g. Hono, Kubernetes)'
            }
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-sky-400"
          />
          <button
            type="button"
            onClick={addHotword}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isZh ? '添加' : 'Add'}</span>
          </button>
        </div>

        <div className="mt-3 rounded-xl border border-slate-100 bg-[var(--surface-subtle)] p-3">
          <div className="text-[11px] font-medium text-slate-600">
            {isZh ? '热词纠偏演练' : 'Hotword Correction Playground'}
          </div>
          <div className="mt-1.5 flex gap-2">
            <input
              type="text"
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-sky-400"
            />
            <button
              type="button"
              onClick={() => void runHotwordTest()}
              className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100"
            >
              {isZh ? '测试纠偏' : 'Test'}
            </button>
          </div>
          {testResult && (
            <div className="mt-2 text-[11px] text-slate-700">
              <span className="font-semibold text-emerald-700">{isZh ? '结果：' : 'Output: '}</span>
              <span>{testResult.text}</span>
              {testResult.applied.length > 0 && (
                <span className="ml-2 text-[10px] text-slate-400">
                  ({testResult.applied.join(', ')})
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* TTS Announcements */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200/80">
              <Volume2 className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">
                {isZh ? '关键事件语音播报 (TTS)' : 'Event Voice Announcements (TTS)'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isZh
                  ? '后台任务完成、触发审批或报错时通过系统语音轻声提醒'
                  : 'Announce task completion, approval requests, or failures via speech synthesis'}
              </div>
            </div>
          </div>
          <select
            value={voice.ttsEngine}
            onChange={(e) => updateVoice({ ttsEngine: e.target.value as VoiceTtsEngine })}
            className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-sky-400"
          >
            <option value="off">{isZh ? '关闭播报' : 'Off'}</option>
            <option value="browser-tts">{isZh ? '系统语音合成' : 'System TTS'}</option>
          </select>
        </div>

        {voice.ttsEngine === 'browser-tts' && (
          <div className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-[11px] font-medium text-slate-600">
                  {isZh ? '系统音色' : 'System Voice'}
                </span>
                <select
                  value={voice.ttsVoice}
                  onChange={(e) => updateVoice({ ttsVoice: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-sky-400"
                >
                  <option value="">{isZh ? '系统默认音色' : 'System Default'}</option>
                  {voices.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="flex justify-between text-[11px] font-medium text-slate-600">
                  <span>{isZh ? '语速' : 'Speech Rate'}</span>
                  <span className="font-mono">{voice.ttsRate.toFixed(2)}x</span>
                </span>
                <input
                  type="range"
                  min={0.7}
                  max={1.6}
                  step={0.05}
                  value={voice.ttsRate}
                  onChange={(e) => updateVoice({ ttsRate: Number(e.target.value) })}
                  className="mt-2.5 w-full accent-sky-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={voice.announceOnComplete}
                  onChange={(e) => updateVoice({ announceOnComplete: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                />
                <span>{isZh ? '任务完成时播报' : 'On completion'}</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={voice.announceOnApproval}
                  onChange={(e) => updateVoice({ announceOnApproval: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                />
                <span>{isZh ? '等待审批时播报' : 'On approval request'}</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={voice.announceOnFailure}
                  onChange={(e) => updateVoice({ announceOnFailure: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600"
                />
                <span>{isZh ? '任务失败时播报' : 'On failure'}</span>
              </label>
              <button
                type="button"
                onClick={() =>
                  speakPhasorNotice(
                    isZh
                      ? 'Phasor 语音播报已就绪，任务完成时会第一时间提醒你。'
                      : 'Phasor voice announcements are ready.',
                    voice
                  )
                }
                className="ml-auto rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
              >
                {isZh ? '试听播报' : 'Test Voice'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
