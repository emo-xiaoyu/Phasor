import { FileText, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';

export interface UploadedAttachment {
  id: string;
  name: string;
  mimeType: string;
  filePath: string;
  sizeBytes: number;
  isImage: boolean;
  previewUrl?: string;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export async function uploadFilesToDaemon(fileList: FileList | File[]): Promise<UploadedAttachment[]> {
  const files = Array.from(fileList);
  const uploaded: UploadedAttachment[] = [];
  for (const file of files) {
    if (file.size > 15 * 1024 * 1024) continue;
    const dataUrl = await fileToBase64(file);
    const res = await api.uploadAttachment({
      name: file.name || `paste-${Date.now()}.png`,
      mimeType: file.type || 'application/octet-stream',
      dataBase64: dataUrl
    });
    uploaded.push({
      ...res,
      previewUrl: res.isImage ? dataUrl : undefined
    });
  }
  return uploaded;
}

export function formatAttachmentsForPrompt(attachments: UploadedAttachment[]): string {
  if (attachments.length === 0) return '';
  const lines = attachments.map((att) =>
    att.isImage
      ? `[Attached Image: ${att.name}] ${att.filePath}`
      : `[Attached File: ${att.name}] ${att.filePath}`
  );
  return `${lines.join('\n')}\n\n`;
}

export function ImageLightbox({
  src,
  alt,
  onClose
}: {
  src: string;
  alt?: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-5 top-5 rounded-full bg-white/15 p-2 text-white transition hover:bg-white/25"
      >
        <X className="h-5 w-5" />
      </button>
      <img
        src={src}
        alt={alt || 'preview'}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[88vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl ring-1 ring-white/20"
      />
    </div>,
    document.body
  );
}

export function AttachmentStrip({
  attachments,
  onRemove
}: {
  attachments: UploadedAttachment[];
  onRemove: (id: string) => void;
}) {
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);

  if (attachments.length === 0) return null;

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {attachments.map((att) =>
          att.isImage && att.previewUrl ? (
            <div key={att.id} className="group relative h-14 w-14 shrink-0">
              <button
                type="button"
                onClick={() => setPreview({ src: att.previewUrl!, alt: att.name })}
                className="h-full w-full overflow-hidden rounded-xl border border-slate-200/90 bg-slate-100 shadow-2xs transition hover:ring-2 hover:ring-sky-400"
                title={att.name}
              >
                <img
                  src={att.previewUrl}
                  alt={att.name}
                  className="h-full w-full object-cover"
                />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(att.id);
                }}
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-xs transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <div
              key={att.id}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-2.5 py-1.5 text-[11px] text-slate-700 shadow-2xs"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="max-w-[140px] truncate font-medium">{att.name}</span>
              <button
                type="button"
                onClick={() => onRemove(att.id)}
                className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )
        )}
      </div>

      {preview && (
        <ImageLightbox
          src={preview.src}
          alt={preview.alt}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}

const ATTACH_LINE_RE = /^\[Attached (Image|File): ([^\]]+)\]\s+(.+)$/;

export function UserMessageWithAttachments({ content }: { content: string }) {
  const [preview, setPreview] = useState<{ src: string; alt: string } | null>(null);

  const lines = content.split(/\r?\n/);
  const images: Array<{ name: string; url: string }> = [];
  const files: Array<{ name: string }> = [];
  const textLines: string[] = [];

  for (const line of lines) {
    const m = line.match(ATTACH_LINE_RE);
    if (m) {
      const kind = m[1];
      const name = m[2];
      const rawPath = m[3].trim();
      const baseName = rawPath.split(/[\\/]/).pop() || '';
      if (kind === 'Image' && baseName) {
        images.push({ name, url: `/api/attachments/${encodeURIComponent(baseName)}` });
      } else {
        files.push({ name });
      }
    } else {
      textLines.push(line);
    }
  }

  const cleanText = textLines.join('\n').trim();

  return (
    <div className="space-y-2">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((img, i) => (
            <button
              key={`${img.url}-${i}`}
              type="button"
              onClick={() => setPreview({ src: img.url, alt: img.name })}
              className="overflow-hidden rounded-xl border border-white/20 bg-white/10 transition hover:opacity-90"
              title={img.name}
            >
              <img
                src={img.url}
                alt={img.name}
                className="max-h-40 max-w-[200px] object-cover"
              />
            </button>
          ))}
        </div>
      )}
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {files.map((f, i) => (
            <span
              key={`${f.name}-${i}`}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2 py-0.5 text-[11px]"
            >
              <FileText className="h-3 w-3" />
              <span>{f.name}</span>
            </span>
          ))}
        </div>
      )}
      {cleanText && <div className="whitespace-pre-wrap">{cleanText}</div>}
      {preview && (
        <ImageLightbox
          src={preview.src}
          alt={preview.alt}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  );
}
