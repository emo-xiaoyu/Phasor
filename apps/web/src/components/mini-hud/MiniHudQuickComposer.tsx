import type { AgentModelOption, ExecutionMode } from '@phasor/protocol';
import {
  Cpu,
  FileText,
  FolderOpen,
  MessageCircle,
  Paperclip,
  Send,
  SlidersHorizontal,
  X
} from 'lucide-react';
import {
  type ClipboardEvent as ReactClipboardEvent,
  type RefObject,
  useRef,
  useState
} from 'react';
import { useI18n } from '../../i18n';
import {
  formatAttachmentsForPrompt,
  type UploadedAttachment,
  uploadFilesToDaemon
} from '../AttachmentStrip';
import type { MiniHudSkinTokens } from './living-bot-meta';
import type { MiniHudInputFocusHandlers } from './MiniHudApprovalCards';
import type { MiniHudProjectOption } from './mini-hud-drop';

export interface MiniHudQuickComposerProps {
  promptInputRef: RefObject<HTMLInputElement | null>;
  promptDraft: string;
  onChangePrompt: (val: string) => void;
  placeholder: string;
  sending: boolean;
  sendNotice: { ok: boolean; text: string } | null;
  activeRoom?: { id: string; name: string } | null;
  chimeIntoRoom: boolean;
  onToggleChimeRoom: () => void;
  onOpenRoom?: (roomId: string) => void;
  projectOptions: MiniHudProjectOption[];
  selectedRepoPath: string;
  onChangeRepoPath: (repoPath: string) => void;
  onPickFolder?: () => Promise<string | null>;
  availableModels: AgentModelOption[];
  selectedModel: string;
  onChangeModel: (model: string) => void;
  executionMode: ExecutionMode;
  onChangeExecutionMode: (mode: ExecutionMode) => void;
  supportsMode: boolean;
  dark: boolean;
  skinTokens: MiniHudSkinTokens;
  inputHandlers: MiniHudInputFocusHandlers;
  onSubmitPrompt: (finalPrompt: string) => Promise<void>;
}

const MODE_ORDER: ExecutionMode[] = ['full-auto', 'accept-edits', 'plan'];

export function MiniHudQuickComposer({
  promptInputRef,
  promptDraft,
  onChangePrompt,
  placeholder,
  sending,
  sendNotice,
  activeRoom,
  chimeIntoRoom,
  onToggleChimeRoom,
  onOpenRoom,
  projectOptions,
  selectedRepoPath,
  onChangeRepoPath,
  onPickFolder,
  availableModels,
  selectedModel,
  onChangeModel,
  executionMode,
  onChangeExecutionMode,
  supportsMode,
  dark,
  skinTokens,
  inputHandlers,
  onSubmitPrompt
}: MiniHudQuickComposerProps) {
  const { t } = useI18n();
  const alabaster = skinTokens.alabaster;
  const muted = skinTokens.mutedCls;
  const dividerCls = skinTokens.dividerCls;

  const [showConfigStrip, setShowConfigStrip] = useState(false);
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composingRef = useRef(false);

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setUploading(true);
    try {
      const uploaded = await uploadFilesToDaemon(arr);
      if (uploaded.length > 0) {
        setAttachments((prev) => [...prev, ...uploaded].slice(0, 6));
      }
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = (e: ReactClipboardEvent<HTMLInputElement>) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length > 0) {
      e.preventDefault();
      void handleUploadFiles(files);
    }
  };

  const handleCycleMode = () => {
    const idx = MODE_ORDER.indexOf(executionMode);
    const next = MODE_ORDER[(idx + 1) % MODE_ORDER.length] ?? 'full-auto';
    onChangeExecutionMode(next);
  };

  const modeLabel =
    executionMode === 'plan'
      ? t.miniHud.modePlan
      : executionMode === 'accept-edits'
        ? t.miniHud.modeAcceptEdits
        : t.miniHud.modeFullAuto;

  const triggerSubmit = async () => {
    if (sending || uploading) return;
    const trimmed = promptDraft.trim();
    if (!trimmed && attachments.length === 0) return;
    const prefix = formatAttachmentsForPrompt(attachments);
    const body = trimmed || t.miniHud.dropAttachmentFallback;
    await onSubmitPrompt(`${prefix}${body}`);
    setAttachments([]);
  };

  const selectCls = `min-w-0 truncate rounded-lg border px-1.5 py-0.5 text-[10px] outline-none transition ${
    dark
      ? 'border-white/12 bg-[#161B28] text-slate-200'
      : alabaster
        ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#2C2824]'
        : 'border-slate-200 bg-white text-slate-700'
  }`;

  const activeProjectLabel =
    projectOptions.find((p) => p.repoPath === selectedRepoPath)?.label ||
    selectedRepoPath.replace(/\\/g, '/').split('/').filter(Boolean).pop() ||
    t.miniHud.projectNone;

  return (
    <form
      className={`border-t px-2.5 py-2 ${dividerCls} ${
        dark ? 'bg-black/15' : alabaster ? 'bg-[#F6F4EF]/85' : 'bg-slate-50/65'
      }`}
      onSubmit={(e) => {
        e.preventDefault();
        void triggerSubmit();
      }}
    >
      {/* Compact Context Bar: Room chime-in + Workspace/Model/Mode config toggle */}
      <div className="mb-1.5 flex items-center justify-between gap-1 text-[10px]">
        <div className="flex min-w-0 items-center gap-1">
          {activeRoom ? (
            <button
              type="button"
              onClick={onToggleChimeRoom}
              className={`inline-flex max-w-[148px] items-center gap-1 truncate rounded-full border px-2 py-0.5 font-medium transition ${
                chimeIntoRoom
                  ? dark
                    ? 'border-indigo-400/45 bg-indigo-500/22 text-indigo-200'
                    : 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : dark
                    ? 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
                    : alabaster
                      ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#6B645B]'
                      : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              <MessageCircle className="h-2.5 w-2.5 shrink-0" />
              <span className="truncate">
                {chimeIntoRoom
                  ? `${t.miniHud.chimeModeOn}: ${activeRoom.name}`
                  : `${t.miniHud.chimeModeToggle}: ${activeRoom.name}`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowConfigStrip((v) => !v)}
              title={t.miniHud.configStripHint}
              className={`inline-flex max-w-[164px] items-center gap-1 truncate rounded-full border px-2 py-0.5 font-medium transition ${
                showConfigStrip
                  ? skinTokens.accentBtnCls
                  : dark
                    ? 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    : alabaster
                      ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#5C554C] hover:bg-[#EFEAE0]'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FolderOpen className="h-2.5 w-2.5 shrink-0 opacity-75" />
              <span className="truncate">{activeProjectLabel}</span>
            </button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {activeRoom && onOpenRoom && (
            <button
              type="button"
              onClick={() => onOpenRoom(activeRoom.id)}
              className="hover:underline"
              style={{ color: skinTokens.accentHex }}
            >
              {t.miniHud.toastEnterChatroom} ↗
            </button>
          )}
          {!chimeIntoRoom && (
            <>
              {supportsMode && (
                <button
                  type="button"
                  onClick={handleCycleMode}
                  title={t.miniHud.configStripHint}
                  className={`rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] font-medium transition ${
                    dark
                      ? 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      : alabaster
                        ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#5C554C] hover:bg-[#EFEAE0]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {modeLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowConfigStrip((v) => !v)}
                title={t.miniHud.configStripHint}
                className={`inline-flex h-5 w-5 items-center justify-center rounded-md border transition ${
                  showConfigStrip
                    ? skinTokens.accentBtnCls
                    : dark
                      ? 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
                      : alabaster
                        ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#6B645B] hover:text-[#1F1D1A]'
                        : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                }`}
              >
                <SlidersHorizontal className="h-2.5 w-2.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Expandable Workspace & Model Picker Strip */}
      {showConfigStrip && !chimeIntoRoom && (
        <div
          className={`mb-1.5 grid grid-cols-2 gap-1.5 rounded-xl border p-1.5 ${
            dark
              ? 'border-white/10 bg-white/[0.04]'
              : alabaster
                ? 'border-[#E5DEC9] bg-[#FFFDF9]/90'
                : 'border-slate-200/80 bg-white'
          }`}
        >
          <div className="flex min-w-0 items-center gap-1">
            <FolderOpen className={`h-3 w-3 shrink-0 ${muted}`} />
            <select
              aria-label={t.miniHud.projectLabel}
              value={selectedRepoPath}
              onFocus={inputHandlers.onFocus}
              onBlur={inputHandlers.onBlur}
              onChange={(e) => {
                const val = e.target.value;
                if (val === '__pick__' && onPickFolder) {
                  void onPickFolder().then((picked) => {
                    if (picked) onChangeRepoPath(picked);
                  });
                  return;
                }
                onChangeRepoPath(val);
              }}
              className={`w-full ${selectCls}`}
            >
              {projectOptions.length === 0 && !selectedRepoPath && (
                <option value="">{t.miniHud.projectNone}</option>
              )}
              {selectedRepoPath && !projectOptions.some((p) => p.repoPath === selectedRepoPath) && (
                <option value={selectedRepoPath}>{activeProjectLabel}</option>
              )}
              {projectOptions.map((opt) => (
                <option key={opt.repoPath} value={opt.repoPath}>
                  {opt.label}
                </option>
              ))}
              {onPickFolder && <option value="__pick__">+ {t.miniHud.pickFolderShort}</option>}
            </select>
          </div>

          <div className="flex min-w-0 items-center gap-1">
            <Cpu className={`h-3 w-3 shrink-0 ${muted}`} />
            <select
              aria-label={t.miniHud.modelLabel}
              value={selectedModel}
              onFocus={inputHandlers.onFocus}
              onBlur={inputHandlers.onBlur}
              onChange={(e) => onChangeModel(e.target.value)}
              className={`w-full ${selectCls}`}
            >
              <option value="">{t.miniHud.modelDefault}</option>
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label || m.id}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Compact Pending Attachment Thumbnails / Chips */}
      {(attachments.length > 0 || uploading) && (
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {attachments.map((att) => (
            <div
              key={att.id}
              className={`relative inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 text-[10px] ${
                dark
                  ? 'border-white/14 bg-white/[0.06] text-slate-200'
                  : alabaster
                    ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#2C2824]'
                    : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {att.isImage && att.previewUrl ? (
                <img src={att.previewUrl} alt={att.name} className="h-5 w-5 rounded object-cover" />
              ) : (
                <FileText className="h-3 w-3 shrink-0 opacity-70" />
              )}
              <span className="max-w-[92px] truncate">{att.name}</span>
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((item) => item.id !== att.id))}
                className="rounded p-0.2 opacity-70 hover:text-rose-500 hover:opacity-100"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          ))}
          {uploading && (
            <span className={`text-[10px] ${muted}`}>{t.miniHud.uploadingAttachment}</span>
          )}
        </div>
      )}

      {/* Prompt Input Row */}
      <div className="flex items-center gap-1.5">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleUploadFiles(e.target.files);
            }
            e.target.value = '';
          }}
        />
        <button
          type="button"
          disabled={uploading || sending}
          onClick={() => fileInputRef.current?.click()}
          title={t.miniHud.attachFileHint}
          className={`inline-flex h-8 w-7 shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-45 ${
            dark
              ? 'border-white/12 bg-white/[0.05] text-slate-300 hover:bg-white/10'
              : alabaster
                ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#6B645B] hover:bg-[#EFEAE0]'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-100'
          }`}
        >
          <Paperclip className="h-3.5 w-3.5" />
        </button>

        <input
          ref={promptInputRef}
          value={promptDraft}
          onMouseDown={inputHandlers.onMouseDown}
          onFocus={inputHandlers.onFocus}
          onBlur={inputHandlers.onBlur}
          onPaste={handlePaste}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
          }}
          onChange={(e) => onChangePrompt(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.shiftKey &&
              !composingRef.current &&
              !e.nativeEvent.isComposing &&
              e.keyCode !== 229
            ) {
              e.preventDefault();
              void triggerSubmit();
            }
          }}
          placeholder={placeholder}
          className={`min-w-0 flex-1 rounded-xl border px-2.5 py-1.5 text-xs outline-none transition ${
            dark
              ? 'border-white/14 bg-white/[0.06] text-white placeholder:text-slate-500 focus:border-sky-400/60'
              : alabaster
                ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#1F1D1A] placeholder:text-[#9A9184] focus:border-[#9A5B25]/60'
                : 'border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-sky-400'
          }`}
        />
        <button
          type="submit"
          disabled={sending || uploading || (!promptDraft.trim() && attachments.length === 0)}
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition disabled:opacity-45 ${skinTokens.accentBtnCls}`}
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </div>
      {sendNotice && (
        <div
          className={`mt-1 truncate px-0.5 text-[10.5px] font-medium ${
            sendNotice.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'
          }`}
        >
          {sendNotice.text}
        </div>
      )}
    </form>
  );
}
