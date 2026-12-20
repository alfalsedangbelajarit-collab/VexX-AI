import { memo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { ChatMessage, ThemeMode } from '../types/vexx';
import { formatBytes, makeSafeDownloadFilename } from '../utils/chatHelpers';
import { MarkdownRenderer } from './MarkdownRenderer';
import { VexXLogo } from './VexXLogo';

interface ChatMessageItemProps {
  message: ChatMessage;
  theme: ThemeMode;
  fontSizeClass: string;
  isStreaming: boolean;
  isLastAssistant: boolean;
  cooldownSeconds?: number;
  speechState: 'idle' | 'loading' | 'playing' | 'paused';
  onRegenerate: () => void;
  onRegenerateImage?: (message: ChatMessage) => void;
  onEditUserMessage: (messageId: string, newText: string) => void;
  onToggleSpeak: (message: ChatMessage) => void;
  onStopSpeak: () => void;
  onRetryError?: () => void;
}

export const ChatMessageItem = memo(function ChatMessageItem({
  message,
  theme,
  fontSizeClass,
  isStreaming,
  isLastAssistant,
  cooldownSeconds = 0,
  speechState,
  onRegenerate,
  onRegenerateImage,
  onEditUserMessage,
  onToggleSpeak,
  onStopSpeak,
  onRetryError,
}: ChatMessageItemProps) {
  const [copied, setCopied] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [zoomImage, setZoomImage] = useState<{ src: string; name: string } | null>(null);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const handleCopyPrompt = async (promptText: string) => {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const handleDownloadGeneratedImage = () => {
    const img = message.generatedImage;
    if (!img) return;
    const ext = img.mimeType.includes('jpeg')
      ? 'jpg'
      : img.mimeType.includes('webp')
        ? 'webp'
        : 'png';
    const link = document.createElement('a');
    link.href = img.imageDataUrl;
    link.download = makeSafeDownloadFilename(img.prompt, ext);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const submitEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setEditing(false);
    onEditUserMessage(message.id, trimmed);
  };

  if (message.role === 'user') {
    return (
      <div className="animate-fade-up flex flex-col items-end gap-2">
        {/* Attachments */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="flex max-w-[88%] flex-wrap justify-end gap-2">
            {message.attachments.map((att) =>
              att.kind === 'image' && (att.previewUrl || att.data) ? (
                <button
                  key={att.id}
                  type="button"
                  onClick={() =>
                    setZoomImage({
                      src: att.previewUrl || `data:${att.mimeType};base64,${att.data}`,
                      name: att.name,
                    })
                  }
                  className="vx-border overflow-hidden rounded-2xl border transition-transform hover:scale-[1.02]"
                  aria-label={`Lihat gambar ${att.name}`}
                >
                  <img
                    src={att.previewUrl || `data:${att.mimeType};base64,${att.data}`}
                    alt={att.name}
                    className="h-28 w-28 object-cover sm:h-36 sm:w-36"
                  />
                </button>
              ) : (
                  <div
                  key={att.id}
                  className="vx-surface-card vx-border flex max-w-[240px] items-center gap-2 rounded-xl border px-3 py-2 text-xs"
                >
                  {att.kind === 'audio' ? (
                    <Volume2 className="h-4 w-4 shrink-0 text-silver" />
                  ) : (
                    <FileText className="vx-text-muted h-4 w-4 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="vx-text truncate font-medium">{att.name}</p>
                    <p className="vx-text-subtle">
                      {att.kind === 'audio'
                        ? `AUDIO · ${formatBytes(att.size)}`
                        : att.extractedFrom && att.extractedFrom !== 'text'
                          ? `${att.extractedFrom.toUpperCase()} · ${formatBytes(att.size)}`
                          : formatBytes(att.size)}
                    </p>
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* User bubble or edit box */}
        {editing ? (
          <div className="vx-surface-card vx-border-strong w-full max-w-[90%] rounded-2xl border p-3 sm:max-w-[78%]">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={3}
              aria-label="Edit pertanyaan"
              className={`vx-text w-full resize-none bg-transparent focus:outline-none ${fontSizeClass}`}
            />
            <div className="mt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(message.content);
                  setEditing(false);
                }}
                className="vx-text-muted hover:vx-text min-h-[44px] sm:min-h-[36px] rounded-xl px-3 text-xs font-medium transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={submitEdit}
                className="vx-primary-btn min-h-[44px] sm:min-h-[36px] rounded-xl px-4 text-xs font-semibold transition-all"
              >
                Kirim Ulang
              </button>
            </div>
          </div>
        ) : (
          <div className="group flex max-w-[90%] flex-col items-end gap-1 sm:max-w-[78%]">
            {message.content && (
              <div
                className={`rounded-2xl rounded-tr-md border px-4 py-3 whitespace-pre-wrap break-words ${fontSizeClass} ${
                  theme === 'dark'
                    ? 'border-white/12 bg-[#1D2129] text-[#F5F5F5]'
                    : 'border-black/10 bg-[#14171D] text-[#F5F5F5]'
                }`}
              >
                {message.content}
              </div>
            )}
            <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">
              <button
                type="button"
                onClick={() => {
                  setDraft(message.content);
                  setEditing(true);
                }}
                aria-label="Edit pertanyaan ini"
                className="vx-text-subtle hover:vx-text flex min-h-[44px] sm:min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs transition-colors"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
              {message.content && (
                <button
                  type="button"
                  onClick={handleCopy}
                  aria-label="Salin pertanyaan"
                  className="vx-text-subtle hover:vx-text flex min-h-[44px] sm:min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs transition-colors"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Disalin' : 'Salin'}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Simple image zoom lightbox */}
        {zoomImage && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Pratinjau ${zoomImage.name}`}
            onClick={() => setZoomImage(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={() => setZoomImage(null)}
              aria-label="Tutup pratinjau gambar"
              className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={zoomImage.src}
              alt={zoomImage.name}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[85vh] max-w-[92vw] rounded-2xl object-contain"
            />
          </div>
        )}
      </div>
    );
  }

  // Assistant message
  return (
    <div className="animate-fade-up flex items-start gap-3 sm:gap-4">
      <div
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
          theme === 'dark'
            ? 'border-white/15 bg-[#14171D]'
            : 'border-black/12 bg-white'
        }`}
      >
        <VexXLogo
          size={19}
          className={`vx-text ${isStreaming ? 'animate-stream-pulse' : ''}`}
        />
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
          <span className="font-display vx-text font-semibold">VexX AI</span>
          {message.model && (
            <>
              <span className="vx-text-subtle" aria-hidden="true">·</span>
              <span className="vx-text-subtle">
                {message.model === 'gemini-3.5-flash-lite'
                  ? 'Gemini 3.5 Flash Lite'
                  : message.model === 'gemini-3.1-flash-lite-image'
                    ? 'Gemini 3.1 Flash Lite Image'
                    : message.model === 'gemini-nano-banana-3'
                      ? 'Gemini Nano Banana 3'
                      : message.model === 'gemini-helium'
                        ? 'Gemini Helium'
                        : message.model}
              </span>
            </>
          )}
        </div>

        {/* Dedicated Image Generation message branch (never renders text as image) */}
        {message.messageKind === 'image' ? (
          message.error ? (
            <div
              role="alert"
              className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.07] p-4 text-sm"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <p className="font-medium text-rose-700 dark:text-rose-200">
                    {message.error.status &&
                    !message.error.message.includes(String(message.error.status))
                      ? `(${message.error.status}) `
                      : ''}
                    {message.error.message}
                  </p>
                  {message.error.hint && (
                    <p className="vx-text-muted text-xs leading-relaxed">
                      {message.error.hint}
                    </p>
                  )}
                  {message.error.attempts && message.error.maxAttempts && message.error.attempts > 1 && (
                    <p className="vx-text-subtle text-[11px] font-medium tabular-nums">
                      Percobaan {message.error.attempts}/{message.error.maxAttempts} · Batas percobaan tercapai
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1.5">
                    {onRegenerateImage && (
                      <button
                        type="button"
                        onClick={() => onRegenerateImage(message)}
                        disabled={cooldownSeconds > 0}
                        className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-rose-200"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span className="tabular-nums">
                          {cooldownSeconds > 0 ? `Tunggu ${cooldownSeconds} dtk` : 'Regenerate'}
                        </span>
                      </button>
                    )}
                    {message.imagePrompt && (
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(message.imagePrompt || '')}
                        className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors hover:border-silver/50"
                      >
                        {copiedPrompt ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>{copiedPrompt ? 'Prompt Disalin' : 'Copy Prompt'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ) : message.generatedImage ? (
            <div className="space-y-2.5">
              <div className="vx-glass vx-border overflow-hidden rounded-2xl border p-2.5 sm:max-w-[520px]">
                <button
                  type="button"
                  onClick={() =>
                    setZoomImage({
                      src: message.generatedImage!.imageDataUrl,
                      name: message.generatedImage!.prompt,
                    })
                  }
                  aria-label="Perbesar hasil gambar"
                  className="block w-full overflow-hidden rounded-xl bg-black/35"
                >
                  <img
                    src={message.generatedImage.imageDataUrl}
                    alt={message.generatedImage.prompt}
                    className="max-h-[420px] w-full object-contain"
                  />
                </button>
                <div className="mt-2.5 space-y-1 px-1 text-xs">
                  <p className="vx-text line-clamp-2 font-medium">
                    {message.generatedImage.prompt}
                  </p>
                  <p className="vx-text-subtle tabular-nums">
                    {message.generatedImage.aspectRatio}
                    {message.generatedImage.quality
                      ? ` · ${message.generatedImage.quality}`
                      : ''}
                    {typeof message.generatedImage.latencyMs === 'number'
                      ? ` · ${(message.generatedImage.latencyMs / 1000).toFixed(1)} dtk`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadGeneratedImage}
                  aria-label="Download gambar"
                  className="vx-primary-btn inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-transform active:scale-95"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download</span>
                </button>

                {onRegenerateImage && (
                  <button
                    type="button"
                    onClick={() => onRegenerateImage(message)}
                    aria-label="Buat ulang gambar"
                    className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border bg-black/[0.03] px-3 text-xs font-medium transition-colors hover:border-silver/50 dark:bg-white/[0.04]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Regenerate</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    void handleCopyPrompt(
                      message.generatedImage?.prompt || message.imagePrompt || ''
                    )
                  }
                  aria-label="Copy Prompt"
                  className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border bg-black/[0.03] px-3 text-xs font-medium transition-colors hover:border-silver/50 dark:bg-white/[0.04]"
                >
                  {copiedPrompt ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedPrompt ? 'Prompt Disalin' : 'Copy Prompt'}</span>
                </button>
              </div>
            </div>
          ) : isStreaming ? (
            <div
              role="status"
              aria-live="polite"
              className="vx-glass vx-border flex max-w-[420px] flex-col items-center justify-center gap-3 rounded-2xl border px-6 py-10 text-center"
            >
              <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl border border-silver/30 bg-white/[0.05]">
                <Loader2 className="h-6 w-6 animate-spin text-silver" />
              </div>
              <div className="space-y-1">
                <p className="font-display vx-text text-sm font-semibold">
                  Sedang membuat gambar…
                </p>
                <p className="vx-text-muted text-xs leading-relaxed">
                  Menghubungi Gemini Image API ({message.imageAspectRatio || '1:1'}).
                </p>
              </div>
              <div className="h-1.5 w-40 overflow-hidden rounded-full bg-white/10">
                <div className="animate-stream-pulse h-full w-2/3 rounded-full bg-gradient-to-r from-silver/40 via-white/80 to-silver/40" />
              </div>
            </div>
          ) : (
            <div className="vx-border flex flex-wrap items-center gap-3 rounded-2xl border bg-black/[0.03] px-4 py-3 text-xs vx-text-muted dark:bg-white/[0.03]">
              <ImageIcon className="h-4 w-4 shrink-0 opacity-60" />
              <span>Gambar tidak tersedia untuk permintaan ini.</span>
              {onRegenerateImage && (
                <button
                  type="button"
                  onClick={() => onRegenerateImage(message)}
                  className="vx-border vx-text inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors hover:border-silver/50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </button>
              )}
            </div>
          )
        ) : message.error ? (
          <div role="alert" className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.07] p-4 text-sm">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium text-rose-700 dark:text-rose-200">
                  {message.error.status === 429 && !message.error.message.includes('429')
                    ? '(429) '
                    : ''}
                  {message.error.message}
                </p>
                {message.error.hint && (
                  <p className="vx-text-muted text-xs leading-relaxed">
                    {message.error.hint}
                  </p>
                )}
                {message.error.attempts && message.error.maxAttempts && message.error.attempts > 1 && (
                  <p className="vx-text-subtle text-[11px] font-medium tabular-nums">
                    Percobaan {message.error.attempts}/{message.error.maxAttempts} · Retry otomatis dihentikan agar kuota aman
                  </p>
                )}
                {onRetryError && (
                  <button
                    type="button"
                    onClick={onRetryError}
                    disabled={cooldownSeconds > 0}
                    className="mt-2 inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60 dark:text-rose-200"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span className="tabular-nums">
                      {cooldownSeconds > 0 ? `Tunggu ${cooldownSeconds} dtk` : 'Coba lagi'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : message.content ? (
          <MarkdownRenderer
            content={message.content}
            theme={theme}
            className={fontSizeClass}
            streaming={isStreaming}
          />
        ) : isStreaming ? (
          message.retryNotice ? (
            <div
              role="status"
              aria-live="polite"
              className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2 text-xs text-amber-700 dark:text-amber-200"
            >
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              <span className="tabular-nums">
                Batas permintaan tercapai (429). Mencoba ulang otomatis ({message.retryNotice.attempt}/{message.retryNotice.maxAttempts}) dalam {message.retryNotice.retryAfterSeconds} detik…
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 py-2 text-sm vx-text-muted">
              <span className="animate-stream-pulse inline-block h-2 w-2 rounded-full bg-silver" />
              <span>Menyusun jawaban…</span>
            </div>
          )
        ) : (
          <div className="vx-border flex flex-wrap items-center gap-3 rounded-2xl border bg-black/[0.03] px-4 py-3 text-xs vx-text-muted dark:bg-white/[0.03]">
            <span>
              {message.stopped
                ? 'Respons dihentikan sebelum teks diterima.'
                : 'Tidak ada jawaban teks yang diterima.'}
            </span>
            {onRetryError && (
              <button
                type="button"
                onClick={onRetryError}
                disabled={cooldownSeconds > 0}
                className="vx-border vx-text inline-flex min-h-[44px] sm:min-h-[32px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors hover:border-silver/50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="tabular-nums">
                  {cooldownSeconds > 0 ? `Tunggu ${cooldownSeconds} dtk` : 'Coba lagi'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Action toolbar for text replies */}
        {message.messageKind !== 'image' && !isStreaming && message.content && !message.error && (
          <div className="flex flex-wrap items-center gap-1 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              aria-label="Salin jawaban"
              className="vx-text-subtle hover:vx-text flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs transition-colors hover:bg-black/5 dark:hover:bg-white/[0.06]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Disalin' : 'Salin'}</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSpeak(message)}
              aria-label={
                speechState === 'loading'
                  ? 'Memuat suara Gemini'
                  : speechState === 'playing'
                    ? 'Jeda pembacaan suara'
                    : speechState === 'paused'
                      ? 'Lanjutkan pembacaan suara'
                      : 'Putar suara jawaban'
              }
              className="vx-text-subtle hover:vx-text flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs transition-colors hover:bg-black/5 dark:hover:bg-white/[0.06]"
            >
              {speechState === 'loading' ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Memuat…</span>
                </>
              ) : speechState === 'playing' ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Jeda</span>
                </>
              ) : speechState === 'paused' ? (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Lanjut</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Putar</span>
                </>
              )}
            </button>

            {speechState !== 'idle' && (
              <button
                type="button"
                onClick={onStopSpeak}
                aria-label="Hentikan suara"
                className="vx-text-subtle hover:text-rose-400 flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs transition-colors hover:bg-rose-500/10"
              >
                <Square className="h-3 w-3 fill-current" />
                <span>Stop</span>
              </button>
            )}

            {isLastAssistant && (
              <button
                type="button"
                onClick={onRegenerate}
                aria-label="Buat ulang jawaban"
                className="vx-text-subtle hover:vx-text flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs transition-colors hover:bg-black/5 dark:hover:bg-white/[0.06]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Regenerate</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Lightbox zoom for generated images */}
      {zoomImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Pratinjau ${zoomImage.name}`}
          onClick={() => setZoomImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setZoomImage(null)}
            aria-label="Tutup pratinjau gambar"
            className="absolute top-4 right-4 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={zoomImage.src}
            alt={zoomImage.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-[92vw] rounded-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
});
