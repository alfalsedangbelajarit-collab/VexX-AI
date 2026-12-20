import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Trash2,
  Wand2,
  Info,
} from 'lucide-react';
import type { ConnectionStatus, GeneratedImageItem } from '../types/vexx';
import { createId, formatRelativeTime, makeSafeDownloadFilename } from '../utils/chatHelpers';
import { generateGeminiImage } from '../utils/geminiClient';
import {
  clearAllGeneratedImages,
  deleteGeneratedImageById,
  listGeneratedImages,
  saveGeneratedImage,
} from '../utils/storage';

interface ImageStudioViewProps {
  connection: ConnectionStatus;
  onOpenApiCenter: () => void;
  onOpenImageAnalysis: () => void;
}

const ASPECT_RATIOS = [
  { id: '1:1', label: '1:1', desc: 'Persegi' },
  { id: '16:9', label: '16:9', desc: 'Landscape' },
  { id: '9:16', label: '9:16', desc: 'Vertikal' },
  { id: '4:3', label: '4:3', desc: 'Klasik' },
  { id: '3:4', label: '3:4', desc: 'Potret' },
] as const;

const IMAGE_MODELS = [
  {
    id: 'gemini-3.1-flash-lite-image',
    name: 'Gemini 3.1 Flash Lite Image',
    desc: 'Cepat untuk draf visual dan iterasi ide.',
    supportsQuality: false,
  },
  {
    id: 'gemini-nano-banana-3',
    name: 'Gemini Nano Banana 3',
    desc: 'Resolusi tinggi (1K / 2K / 4K) dan detail lebih tajam.',
    supportsQuality: true,
  },
] as const;

const QUALITY_OPTIONS = ['1K', '2K', '4K'] as const;

const SAMPLE_PROMPTS = [
  'Kastil observatorium futuristik di atas permukaan bulan berwarna perak metalik, pencahayaan rim moonlight realistis, atmosfer tenang',
  'Foto produk jam tangan titanium minimalis di atas batu vulkanik hitam, cahaya studio samping lembut, detail makro',
  'Ilustrasi arsitektur perpustakaan modern dengan jendela kaca menghadap bumi dan bintang, nuansa obsidian dan platinum',
];

export function ImageStudioView({
  connection,
  onOpenApiCenter,
  onOpenImageAnalysis,
}: ImageStudioViewProps) {
  const [prompt, setPrompt] = useState('');
  const [model, setModel] = useState<string>(IMAGE_MODELS[0].id);
  const [aspectRatio, setAspectRatio] = useState<string>('1:1');
  const [quality, setQuality] = useState<string>('1K');
  const [generating, setGenerating] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [currentResult, setCurrentResult] = useState<GeneratedImageItem | null>(null);
  const [history, setHistory] = useState<GeneratedImageItem[]>([]);
  const [errorInfo, setErrorInfo] = useState<{
    message: string;
    hint?: string;
    status?: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    listGeneratedImages()
      .then((items) => {
        if (active) setHistory(items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const selectedModelMeta = IMAGE_MODELS.find((m) => m.id === model) ?? IMAGE_MODELS[0];

  const handleGenerate = async (e?: React.FormEvent, overridePrompt?: string) => {
    e?.preventDefault();
    const clean = (overridePrompt ?? prompt).trim();
    if (!clean) {
      setErrorInfo({ message: 'Tulis deskripsi gambar terlebih dahulu sebelum menekan Generate.' });
      return;
    }

    setGenerating(true);
    setErrorInfo(null);

    try {
      const res = await generateGeminiImage({
        prompt: clean,
        aspectRatio,
        model,
        quality: selectedModelMeta.supportsQuality ? quality : undefined,
      });

      if (!res.ok || !res.imageDataUrl) {
        setErrorInfo({
          status: res.status,
          message: res.message || 'Tidak dapat menghasilkan gambar dengan konfigurasi saat ini.',
          hint:
            res.hint ||
            'Pastikan API Key Anda di Google AI Studio memiliki akses serta kuota ke model generasi gambar Gemini.',
        });
        return;
      }

      const item: GeneratedImageItem = {
        id: createId('img'),
        prompt: clean,
        model: res.model || model,
        aspectRatio: res.aspectRatio || aspectRatio,
        quality: res.quality || (selectedModelMeta.supportsQuality ? quality : 'Standard'),
        mimeType: res.mimeType || 'image/png',
        imageDataUrl: res.imageDataUrl,
        createdAt: Date.now(),
        latencyMs: res.latencyMs,
      };
      setCurrentResult(item);
      setHistory((prev) => [item, ...prev]);
      void saveGeneratedImage(item);
    } catch {
      setErrorInfo({
        message: 'Gagal menghubungi server generasi gambar VexX AI.',
        hint: 'Periksa koneksi internet Anda lalu coba ulangi kembali.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = (item: GeneratedImageItem) => {
    const ext = item.mimeType.includes('jpeg') ? 'jpg' : item.mimeType.includes('webp') ? 'webp' : 'png';
    const link = document.createElement('a');
    link.href = item.imageDataUrl;
    link.download = makeSafeDownloadFilename(item.prompt, ext);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyPrompt = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      // Ignore if clipboard blocked
    }
  };

  const handleDeleteItem = (id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
    if (currentResult?.id === id) setCurrentResult(null);
    void deleteGeneratedImageById(id);
  };

  const handleClearHistory = () => {
    setHistory([]);
    setCurrentResult(null);
    void clearAllGeneratedImages();
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 pb-16 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="vx-text-subtle text-xs font-medium">
            Google Gemini Image Generation
          </p>
          <h1 className="font-display vx-text mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
            AI Image Studio
          </h1>
          <p className="vx-text-muted mt-1.5 max-w-2xl text-sm leading-relaxed">
            Buat visual langsung dari deskripsi teks menggunakan model gambar resmi Google Gemini.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenImageAnalysis}
          className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 self-start rounded-xl border px-4 text-xs font-medium whitespace-nowrap transition-colors sm:self-auto"
        >
          <ImageIcon className="h-3.5 w-3.5" />
          <span>Analisis Foto / OCR</span>
        </button>
      </div>

      {/* Honest Free-Tier / Paid-Key Notice */}
      <div className="vx-border flex flex-col gap-3 rounded-2xl border bg-black/[0.03] p-4 text-xs sm:flex-row sm:items-center sm:justify-between dark:bg-white/[0.03]">
        <div className="flex items-start gap-2.5">
          <Info className="vx-text-muted mt-0.5 h-4 w-4 shrink-0" />
          <p className="vx-text-muted leading-relaxed">
            <span className="vx-text font-medium">Transparansi kuota:</span> Tidak semua model Gemini mendukung pembuatan gambar, dan model generasi gambar resmi (<span className="font-mono">gemini-3.1-flash-lite-image</span>, <span className="font-mono">gemini-nano-banana-3</span>) umumnya membutuhkan API Key dengan kuota/billing aktif di Google AI Studio. VexX AI tidak membuat gambar palsu bila API tidak tersedia.
          </p>
        </div>
        {!connection.configured && (
          <button
            type="button"
            onClick={onOpenApiCenter}
            className="vx-primary-btn shrink-0 self-start rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap sm:self-auto"
          >
            Atur API Key
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Controls Column */}
        <form onSubmit={(e) => void handleGenerate(e)} className="space-y-4 lg:col-span-5">
          <div className="vx-glass vx-border space-y-4 rounded-3xl border p-5">
            <div>
              <label htmlFor="vx-img-prompt" className="vx-text block text-xs font-medium">
                Deskripsi Gambar (Prompt)
              </label>
              <textarea
                id="vx-img-prompt"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={4}
                placeholder="Deskripsikan subjek, gaya pencahayaan, warna, sudut kamera, dan suasana..."
                className="vx-surface-card vx-border vx-text placeholder:vx-text-subtle mt-2 w-full resize-none rounded-2xl border p-3.5 text-sm leading-relaxed focus:border-silver/60 focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SAMPLE_PROMPTS.map((sample, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setPrompt(sample)}
                    className="vx-border vx-text-subtle hover:vx-text rounded-lg border px-2.5 py-1 text-[11px] transition-colors"
                  >
                    Contoh {i + 1}
                  </button>
                ))}
              </div>
            </div>

            {/* Model Picker */}
            <div>
              <p className="vx-text mb-2 text-xs font-medium">Model Gemini Image</p>
              <div className="space-y-2">
                {IMAGE_MODELS.map((m) => {
                  const active = model === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setModel(m.id)}
                      aria-pressed={active}
                      className={`w-full rounded-2xl border p-3 text-left transition-colors ${
                        active
                          ? 'vx-surface-card border-silver/70'
                          : 'vx-border bg-transparent hover:border-silver/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display vx-text text-xs font-semibold">{m.name}</span>
                        <span className="vx-text-subtle text-[11px]">{active ? 'Dipilih' : 'Berbayar'}</span>
                      </div>
                      <p className="vx-text-muted mt-1 text-[11.5px] leading-relaxed">{m.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Aspect Ratio */}
            <div>
              <p className="vx-text mb-2 text-xs font-medium">Rasio Gambar</p>
              <div className="grid grid-cols-5 gap-1.5">
                {ASPECT_RATIOS.map((r) => {
                  const active = aspectRatio === r.id;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setAspectRatio(r.id)}
                      aria-pressed={active}
                      title={r.desc}
                      className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors ${
                        active
                          ? 'vx-primary-btn border-transparent'
                          : 'vx-border vx-text-muted hover:vx-text'
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resolution / Quality (Nano Banana 3 only) */}
            {selectedModelMeta.supportsQuality && (
              <div>
                <p className="vx-text mb-2 text-xs font-medium">Kualitas Resolusi</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUALITY_OPTIONS.map((q) => {
                    const active = quality === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuality(q)}
                        aria-pressed={active}
                        className={`min-h-[38px] rounded-xl border text-xs font-semibold transition-colors ${
                          active
                            ? 'vx-primary-btn border-transparent'
                            : 'vx-border vx-text-muted hover:vx-text'
                        }`}
                      >
                        {q}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={generating}
              className="vx-primary-btn flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-transform active:scale-[0.99] disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Membuat gambar...</span>
                </>
              ) : (
                <>
                  <Wand2 className="h-4 w-4" />
                  <span>Generate Gambar</span>
                </>
              )}
            </button>

            {errorInfo && (
              <div
                role="alert"
                className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.08] p-3.5 text-xs"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
                  <div className="space-y-1">
                    <p className="font-medium text-rose-700 dark:text-rose-200">
                      {errorInfo.status ? `(${errorInfo.status}) ` : ''}
                      {errorInfo.message}
                    </p>
                    {errorInfo.hint && (
                      <p className="vx-text-muted leading-relaxed">{errorInfo.hint}</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Live Preview Column */}
        <div className="lg:col-span-7">
          <div className="vx-glass vx-border flex min-h-[380px] flex-col rounded-3xl border p-5 sm:min-h-[460px]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
              <p className="font-display vx-text text-sm font-semibold">Pratinjau Hasil</p>
              {currentResult && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyPrompt(currentResult.prompt)}
                    className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors"
                  >
                    {copiedPrompt ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedPrompt ? 'Disalin' : 'Copy Prompt'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => {
                      setPrompt(currentResult.prompt);
                      void handleGenerate(undefined, currentResult.prompt);
                    }}
                    className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Regenerate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(currentResult)}
                    className="vx-primary-btn inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              )}
            </div>

            <div className="vx-border relative flex flex-1 items-center justify-center overflow-hidden rounded-2xl border bg-black/25 p-4 dark:bg-black/40">
              {generating ? (
                <div className="flex flex-col items-center gap-3 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-silver" />
                  <p className="vx-text text-sm font-medium">Menghubungi Gemini Image API…</p>
                  <p className="vx-text-subtle max-w-xs text-xs">
                    Proses biasanya memakan waktu 5–20 detik tergantung resolusi dan antrean.
                  </p>
                </div>
              ) : currentResult ? (
                <img
                  src={currentResult.imageDataUrl}
                  alt={currentResult.prompt}
                  className="max-h-[420px] w-auto rounded-xl object-contain shadow-2xl"
                />
              ) : (
                <div className="flex max-w-xs flex-col items-center text-center">
                  <ImageIcon className="vx-text-subtle h-10 w-10 opacity-50" />
                  <p className="font-display vx-text mt-3 text-base font-semibold">
                    Belum ada hasil gambar
                  </p>
                  <p className="vx-text-muted mt-1 text-xs leading-relaxed">
                    Tulis deskripsi, pilih rasio, lalu tekan Generate Gambar untuk menampilkan hasil di sini.
                  </p>
                </div>
              )}
            </div>

            {currentResult && (
              <div className="mt-3 space-y-1 text-xs">
                <p className="vx-text line-clamp-2 font-medium">{currentResult.prompt}</p>
                <p className="vx-text-subtle tabular-nums">
                  {currentResult.model} · {currentResult.aspectRatio} · {currentResult.quality}
                  {typeof currentResult.latencyMs === 'number'
                    ? ` · ${(currentResult.latencyMs / 1000).toFixed(1)} dtk`
                    : ''}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* History */}
      {history.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display vx-text text-lg font-semibold">
              Riwayat Gambar ({history.length})
            </h2>
            <button
              type="button"
              onClick={handleClearHistory}
              className="vx-text-subtle hover:text-rose-400 inline-flex items-center gap-1.5 text-xs font-medium transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Hapus Riwayat</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {history.map((item) => (
              <div
                key={item.id}
                className="vx-glass vx-border overflow-hidden rounded-2xl border"
              >
                <button
                  type="button"
                  onClick={() => setCurrentResult(item)}
                  className="block aspect-square w-full overflow-hidden bg-black/30"
                  aria-label={`Tampilkan gambar ${item.prompt}`}
                >
                  <img
                    src={item.imageDataUrl}
                    alt={item.prompt}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 hover:scale-105"
                  />
                </button>
                <div className="space-y-2 p-3">
                  <p className="vx-text line-clamp-2 text-xs font-medium">{item.prompt}</p>
                  <p className="vx-text-subtle text-[11px] tabular-nums">
                    {item.aspectRatio} · {formatRelativeTime(item.createdAt)}
                  </p>
                  <div className="flex items-center justify-between gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setPrompt(item.prompt)}
                      className="vx-text-muted hover:vx-text inline-flex items-center gap-1 text-[11px]"
                      title="Gunakan ulang prompt"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Pakai</span>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDownload(item)}
                        aria-label="Download gambar"
                        className="vx-text-muted hover:vx-text flex h-7 w-7 items-center justify-center rounded-lg hover:bg-white/10"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label="Hapus gambar"
                        className="vx-text-muted hover:text-rose-400 flex h-7 w-7 items-center justify-center rounded-lg hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
