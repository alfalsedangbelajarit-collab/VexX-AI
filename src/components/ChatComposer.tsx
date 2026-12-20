import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import {
  ArrowUp,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Square,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ChatAttachment,
  ResponseStyleId,
} from '../types/vexx';
import { createId, formatBytes, validateAttachmentFile } from '../utils/chatHelpers';
import { RESPONSE_STYLES } from '../utils/config';
import { extractDocumentOnServer } from '../utils/geminiClient';
import { fileToAttachment } from '../utils/storage';

const CHAT_IMAGE_MODELS = [
  { id: 'gemini-3.1-flash-lite-image', label: 'Flash Lite Image', supportsQuality: false },
  { id: 'gemini-nano-banana-3', label: 'Nano Banana 3', supportsQuality: true },
] as const;

const CHAT_IMAGE_RATIOS = ['1:1', '16:9', '9:16', '4:3', '3:4'] as const;
const CHAT_IMAGE_QUALITIES = ['1K', '2K', '4K'] as const;

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: {
    resultIndex?: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface ChatComposerProps {
  value: string;
  onChange: (val: string) => void;
  attachments: ChatAttachment[];
  onAddAttachments: (items: ChatAttachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  onSend: () => void;
  onCreateImage: () => void;
  onStop: () => void;
  isGenerating: boolean;
  isGeneratingImage: boolean;
  cooldownSeconds?: number;
  composerMode: 'chat' | 'image';
  onChangeComposerMode: (mode: 'chat' | 'image') => void;
  imageModel: string;
  onChangeImageModel: (model: string) => void;
  imageAspectRatio: string;
  onChangeImageAspectRatio: (ratio: string) => void;
  imageQuality: string;
  onChangeImageQuality: (quality: string) => void;
  placeholder: string;
  voiceLanguage: string;
  responseStyle: ResponseStyleId;
  onChangeResponseStyle: (style: ResponseStyleId) => void;
}

export function ChatComposer({
  value,
  onChange,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  onSend,
  onCreateImage,
  onStop,
  isGenerating,
  isGeneratingImage,
  cooldownSeconds = 0,
  composerMode,
  onChangeComposerMode,
  imageModel,
  onChangeImageModel,
  imageAspectRatio,
  onChangeImageAspectRatio,
  imageQuality,
  onChangeImageQuality,
  placeholder,
  voiceLanguage,
  responseStyle,
  onChangeResponseStyle,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const [listening, setListening] = useState(false);
  const [extractingCount, setExtractingCount] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Auto-resize textarea smoothly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const handleFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const created: ChatAttachment[] = [];

    for (const file of files) {
      const check = validateAttachmentFile(
        file.name,
        file.type,
        file.size,
        attachments.length + created.length
      );
      if (!check.ok) {
        showNotice(check.error);
        continue;
      }
      const isBinaryOffice = check.kind === 'docx' || check.kind === 'xlsx';
      if (isBinaryOffice) setExtractingCount((c) => c + 1);
      try {
        const att = await fileToAttachment(
          file,
          check.kind,
          createId('att'),
          extractDocumentOnServer
        );
        created.push(att);
      } catch (err) {
        showNotice(
          err instanceof Error ? err.message : `Gagal membaca file "${file.name}".`
        );
      } finally {
        if (isBinaryOffice) setExtractingCount((c) => Math.max(0, c - 1));
      }
    }

    if (created.length > 0) {
      onAddAttachments(created);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleFiles(pastedFiles);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      void handleFiles(e.dataTransfer.files);
    }
  };

  const toggleVoice = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

    if (!SpeechRec) {
      showNotice('Voice input belum didukung di browser ini. Coba gunakan Chrome terbaru.');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = voiceLanguage || 'id-ID';
      rec.continuous = false;
      rec.interimResults = true;

      const baseValue = value.trim() ? `${value.trim()} ` : '';
      let finalSegment = '';

      rec.onresult = (event) => {
        let interimSegment = '';
        let rebuiltFinal = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            rebuiltFinal += piece;
          } else {
            interimSegment += piece;
          }
        }
        finalSegment = rebuiltFinal;
        const combined = `${finalSegment}${interimSegment}`.trim();
        onChange(`${baseValue}${combined}`);
      };

      rec.onerror = (event) => {
        setListening(false);
        if (event.error === 'not-allowed') {
          showNotice('Izin mikrofon ditolak. Aktifkan akses mikrofon di browser Anda.');
        } else if (event.error === 'no-speech') {
          showNotice('Suara belum terdeteksi. Dekatkan mikrofon lalu coba lagi.');
        } else if (event.error !== 'aborted') {
          showNotice('Tidak dapat menangkap suara. Silakan coba lagi.');
        }
      };

      rec.onend = () => {
        setListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      showNotice('Gagal memulai perekaman suara.');
    }
  };

  const isImageMode = composerMode === 'image';
  const busy = isGenerating || isGeneratingImage;
  const coolingDown = cooldownSeconds > 0;
  const selectedImageModelMeta =
    CHAT_IMAGE_MODELS.find((m) => m.id === imageModel) ?? CHAT_IMAGE_MODELS[0];

  const canSubmit =
    !busy &&
    !coolingDown &&
    extractingCount === 0 &&
    (isImageMode
      ? value.trim().length > 0
      : value.trim().length > 0 || attachments.length > 0);

  const handlePrimarySubmit = () => {
    if (!canSubmit) return;
    if (isImageMode) {
      onCreateImage();
    } else {
      onSend();
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl">
      {coolingDown && !busy && (
        <div
          role="status"
          aria-live="polite"
          className="mb-2 flex items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-2 text-xs text-amber-700 dark:text-amber-200"
        >
          <span className="tabular-nums">
            Batas permintaan (429) aktif — tunggu {cooldownSeconds} dtk sebelum mengirim lagi. API Key dan model tidak diubah otomatis.
          </span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="vx-surface-card vx-border mb-2 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs vx-text-muted"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Tutup pemberitahuan"
            className="vx-text-subtle hover:vx-text"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isImageMode && !dragging) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          if (isImageMode) {
            e.preventDefault();
            setDragging(false);
            return;
          }
          handleDrop(e);
        }}
        className={`vx-glass-strong rounded-3xl border shadow-[0_12px_40px_rgba(0,0,0,0.28)] transition-colors ${
          dragging || isImageMode
            ? 'border-silver/70 ring-1 ring-silver/25'
            : 'vx-border-strong focus-within:border-silver/50'
        }`}
      >
        {/* Create Image mode configuration bar */}
        {isImageMode && (
          <div className="vx-border flex flex-col gap-2 border-b px-3.5 py-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <span className="font-display vx-text inline-flex shrink-0 items-center gap-1.5 text-[11.5px] font-semibold">
                <Wand2 className="h-3.5 w-3.5 text-silver" />
                <span>Mode Gambar</span>
              </span>
              <button
                type="button"
                onClick={() => onChangeComposerMode('chat')}
                aria-label="Keluar dari mode Create Image"
                className="vx-text-subtle hover:vx-text inline-flex h-6 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors hover:bg-white/10 sm:hidden"
              >
                <X className="h-3 w-3" />
                <span>Batal</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:flex-1 sm:pl-2">
              <select
                aria-label="Model pembuat gambar"
                value={imageModel}
                onChange={(e) => onChangeImageModel(e.target.value)}
                className="vx-border vx-text-muted hover:vx-text h-7 rounded-lg border bg-black/[0.04] px-2 text-[11px] font-medium focus:border-silver/60 focus:outline-none dark:bg-white/[0.05]"
              >
                {CHAT_IMAGE_MODELS.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#14171D] text-[#F5F5F5]">
                    {m.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Rasio gambar"
                value={imageAspectRatio}
                onChange={(e) => onChangeImageAspectRatio(e.target.value)}
                className="vx-border vx-text-muted hover:vx-text h-7 rounded-lg border bg-black/[0.04] px-2 text-[11px] font-medium focus:border-silver/60 focus:outline-none dark:bg-white/[0.05]"
              >
                {CHAT_IMAGE_RATIOS.map((r) => (
                  <option key={r} value={r} className="bg-[#14171D] text-[#F5F5F5]">
                    {r}
                  </option>
                ))}
              </select>
              {selectedImageModelMeta.supportsQuality && (
                <select
                  aria-label="Resolusi gambar"
                  value={imageQuality}
                  onChange={(e) => onChangeImageQuality(e.target.value)}
                  className="vx-border vx-text-muted hover:vx-text h-7 rounded-lg border bg-black/[0.04] px-2 text-[11px] font-medium focus:border-silver/60 focus:outline-none dark:bg-white/[0.05]"
                >
                  {CHAT_IMAGE_QUALITIES.map((q) => (
                    <option key={q} value={q} className="bg-[#14171D] text-[#F5F5F5]">
                      {q}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <button
              type="button"
              onClick={() => onChangeComposerMode('chat')}
              aria-label="Keluar dari mode Create Image"
              className="vx-text-subtle hover:vx-text hidden h-6 shrink-0 items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors hover:bg-white/10 sm:inline-flex"
            >
              <X className="h-3 w-3" />
              <span>Batal</span>
            </button>
          </div>
        )}

        {/* Pending attachments strip (chat mode only) */}
        {!isImageMode && (attachments.length > 0 || extractingCount > 0) && (
          <div className="flex flex-wrap gap-2 px-3.5 pt-3">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="vx-surface-card vx-border relative flex items-center gap-2 rounded-xl border p-1.5 pr-2.5"
              >
                {att.kind === 'image' && att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="h-10 w-10 rounded-lg object-cover"
                  />
                ) : att.kind === 'audio' ? (
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-black/5 dark:bg-white/[0.06]">
                    <Volume2 className="h-4 w-4 text-silver" />
                  </div>
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-black/5 dark:bg-white/[0.06]">
                    <FileText className="vx-text-muted h-4 w-4" />
                  </div>
                )}
                <div className="max-w-[140px] min-w-0">
                  <p className="vx-text truncate text-xs font-medium">{att.name}</p>
                  <p className="vx-text-subtle text-[11px]">
                    {att.kind === 'audio'
                      ? `AUDIO · ${formatBytes(att.size)}`
                      : att.extractedFrom && att.extractedFrom !== 'text'
                        ? `${att.extractedFrom.toUpperCase()} · ${formatBytes(att.size)}`
                        : formatBytes(att.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={`Hapus lampiran ${att.name}`}
                  className="vx-text-subtle hover:vx-text ml-0.5 flex h-11 w-11 items-center justify-center rounded-full hover:bg-black/5 sm:h-9 sm:w-9 dark:hover:bg-white/10"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {extractingCount > 0 && (
              <div className="vx-surface-card vx-border flex items-center gap-2 rounded-xl border px-3 py-2 text-xs vx-text-muted">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-silver" />
                <span>Membaca isi dokumen…</span>
              </div>
            )}
            {attachments.some((att) => att.kind === 'audio') && (
              <p className="vx-text-subtle w-full text-[11px] leading-snug">
                Audio yang dilampirkan akan dikirim ke server dan diproses oleh Gemini.
              </p>
            )}
          </div>
        )}

        {/* Text input */}
        <div className="px-4 pt-3.5 pb-1.5">
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onPaste={isImageMode ? undefined : handlePaste}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handlePrimarySubmit();
              }
            }}
            placeholder={
              isImageMode
                ? 'Deskripsikan gambar atau poster…'
                : dragging
                  ? 'Lepaskan gambar atau dokumen di sini…'
                  : listening
                    ? 'Mendengarkan suara Anda…'
                    : placeholder
            }
            rows={1}
            aria-label={
              isImageMode
                ? 'Deskripsi gambar atau poster untuk VexX AI'
                : 'Kolom pertanyaan untuk VexX AI'
            }
            className="vx-text placeholder:vx-text-subtle max-h-[168px] min-h-[28px] w-full resize-none bg-transparent text-[15px] leading-relaxed focus:outline-none"
          />
        </div>

        {/* Bottom action toolbar */}
        <div className="flex items-center justify-between gap-1.5 px-2 pb-2 sm:gap-2 sm:px-2.5 sm:pb-2.5">
          <div className="flex min-w-0 items-center gap-0.5">
            {!isImageMode && (
              <>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  aria-label="Upload gambar"
                  title="Upload gambar"
                  className="vx-text-muted hover:vx-text flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/[0.08]"
                >
                  <ImageIcon className="h-[18px] w-[18px]" />
                </button>

                <input
                  ref={docInputRef}
                  type="file"
                  accept="audio/mpeg,audio/wav,audio/webm,.mp3,.wav,.webm,.pdf,.docx,.xlsx,.txt,.md,.markdown,.csv,.json,.js,.jsx,.ts,.tsx,.py,.html,.css,.sql,.xml,.yaml,.yml,.log"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    void handleFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  aria-label="Upload dokumen atau audio"
                  title="Upload dokumen atau audio (MP3, WAV, WebM, PDF, DOCX, XLSX, CSV, TXT, Kode)"
                  className="vx-text-muted hover:vx-text flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-black/5 dark:hover:bg-white/[0.08]"
                >
                  <Paperclip className="h-[18px] w-[18px]" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={toggleVoice}
              aria-label={listening ? 'Hentikan input suara' : 'Input suara'}
              title={listening ? 'Hentikan rekaman suara' : `Voice Input (${voiceLanguage})`}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors ${
                listening
                  ? 'bg-rose-500/20 text-rose-400 hover:bg-rose-500/30'
                  : 'vx-text-muted hover:vx-text hover:bg-black/5 dark:hover:bg-white/[0.08]'
              }`}
            >
              {listening ? (
                <MicOff className="h-[18px] w-[18px]" />
              ) : (
                <Mic className="h-[18px] w-[18px]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onChangeComposerMode(isImageMode ? 'chat' : 'image')}
              aria-pressed={isImageMode}
              aria-label="Create Image"
              title="Buat gambar atau poster dengan Gemini Image API"
              className={`ml-0.5 inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium whitespace-nowrap transition-colors sm:px-3 ${
                isImageMode
                  ? 'vx-primary-btn border-transparent'
                  : 'vx-border vx-text-muted hover:vx-text bg-black/[0.03] hover:border-silver/50 dark:bg-white/[0.04]'
              }`}
            >
              <Wand2 className="h-3.5 w-3.5 shrink-0" />
              <span>Create Image</span>
            </button>

            {!isImageMode && (
              <select
                aria-label="Gaya jawaban VexX AI"
                value={responseStyle}
                onChange={(e) => onChangeResponseStyle(e.target.value as ResponseStyleId)}
                title="Gaya jawaban VexX AI"
                className="vx-border vx-text-muted hover:vx-text ml-1 hidden h-11 max-w-[116px] rounded-xl border bg-black/[0.03] px-2.5 text-xs font-medium transition-colors focus:border-silver/50 focus:outline-none sm:block dark:bg-white/[0.04]"
              >
                {RESPONSE_STYLES.map((st) => (
                  <option key={st.id} value={st.id} className="bg-[#14171D] text-[#F5F5F5]">
                    {st.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {isGenerating ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Hentikan jawaban"
              title="Stop generating"
              className="vx-primary-btn flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition-transform active:scale-95"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span className="hidden sm:inline">Stop</span>
            </button>
          ) : isGeneratingImage ? (
            <button
              type="button"
              disabled
              aria-label="Sedang membuat gambar"
              className="vx-primary-btn flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold opacity-80"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="hidden sm:inline">Membuat…</span>
            </button>
          ) : coolingDown ? (
            <button
              type="button"
              disabled
              aria-label={`Tunggu ${cooldownSeconds} detik sebelum mengirim lagi`}
              className="vx-border vx-text-muted flex h-11 shrink-0 cursor-not-allowed items-center gap-1.5 rounded-full border bg-amber-500/10 px-3 text-xs font-semibold tabular-nums"
            >
              <span>Tunggu {cooldownSeconds} dtk</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handlePrimarySubmit}
              disabled={!canSubmit}
              aria-label={isImageMode ? 'Buat gambar sekarang' : 'Kirim pesan'}
              title={isImageMode ? 'Buat gambar dengan Gemini Image API' : 'Kirim pesan'}
              className={`flex h-11 shrink-0 items-center justify-center rounded-full transition-all duration-150 ${
                isImageMode ? 'gap-1.5 px-3.5 text-xs font-semibold' : 'w-11'
              } ${
                canSubmit
                  ? 'vx-primary-btn shadow-sm active:scale-95'
                  : 'vx-text-subtle cursor-not-allowed bg-black/5 dark:bg-white/[0.06]'
              }`}
            >
              {isImageMode ? (
                <>
                  <Wand2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Buat</span>
                </>
              ) : (
                <ArrowUp className="h-[18px] w-[18px]" />
              )}
            </button>
          )}
        </div>
      </div>

      <p className="vx-text-subtle mt-2 text-center text-[11px] sm:text-[11.5px]">
        {isImageMode
          ? 'Mode Create Image memakai Gemini Image API resmi (memerlukan billing aktif di Google AI Studio).'
          : 'VexX AI bisa keliru. Periksa info penting.'}
      </p>
    </div>
  );
}
