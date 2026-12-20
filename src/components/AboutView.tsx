import { ArrowRight, Code2, Image as ImageIcon, Mic, ShieldCheck, Smartphone } from 'lucide-react';
import { VexXLogo } from './VexXLogo';

interface AboutViewProps {
  onStartChat: () => void;
  onOpenSettings: () => void;
}

const CAPABILITIES = [
  {
    icon: ImageIcon,
    title: 'Pemahaman Visual & Dokumen',
    text: 'Analisis foto, baca teks dalam gambar, tinjau screenshot UI, serta ringkas dokumen PDF, teks, atau file kode.',
  },
  {
    icon: Code2,
    title: 'Asisten Coding & Belajar',
    text: 'Markdown rapi dengan syntax highlighting, salin kode satu klik, penjelasan langkah matematika, dan mode khusus.',
  },
  {
    icon: Mic,
    title: 'Voice Input & Text-to-Speech',
    text: 'Dikte pertanyaan lewat mikrofon dan dengarkan jawaban secara lisan dengan pilihan Bahasa Indonesia, Inggris, dan lainnya.',
  },
  {
    icon: ShieldCheck,
    title: 'Arsitektur Aman',
    text: 'Seluruh panggilan Gemini API berjalan melalui backend proxy server sehingga kunci API tidak pernah terekspos ke browser.',
  },
  {
    icon: Smartphone,
    title: 'Siap Android & APK',
    text: 'Tata letak responsif dengan navigasi drawer sentuh, safe-area inset, manifest PWA, serta penyimpanan lokal IndexedDB.',
  },
];

export function AboutView({ onStartChat, onOpenSettings }: AboutViewProps) {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 pb-16 sm:px-6 sm:py-10">
      <div className="vx-glass vx-border overflow-hidden rounded-3xl border p-6 sm:p-8">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center rounded-full border border-white/15 bg-[#08090B]">
            <img
              src="/src/assets/images/moon_silver_full_1797681505678.jpg"
              alt=""
              referrerPolicy="no-referrer"
              className="animate-lunar-spin absolute inset-0 h-full w-full rounded-full object-cover opacity-30 mix-blend-screen"
            />
            <VexXLogo size={42} className="relative z-10 text-white" />
          </div>
          <div>
            <h1 className="font-display vx-text text-2xl font-semibold tracking-tight sm:text-3xl">
              VexX <span className="vx-silver-text">AI</span>
            </h1>
            <p className="vx-text-muted mt-1.5 max-w-xl text-sm leading-relaxed">
              Asisten kecerdasan buatan modern bertema Dark Silver Premium dengan identitas visual Moon Experience, ditenagai oleh Google Gemini API melalui Google AI Studio.
            </p>
            <p className="vx-text-subtle mt-2 text-xs">
              Phase 1 · Web &amp; Mobile Responsive · LocalStorage &amp; IndexedDB
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onStartChat}
            className="vx-primary-btn inline-flex min-h-[42px] items-center gap-2 rounded-xl px-5 text-sm font-semibold"
          >
            <span>Mulai Percakapan</span>
            <ArrowRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[42px] items-center rounded-xl border px-5 text-sm font-medium transition-colors"
          >
            Buka Settings
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {CAPABILITIES.map(({ icon: Icon, title, text }) => (
          <div
            key={title}
            className="vx-glass vx-border rounded-2xl border p-5"
          >
            <Icon className="vx-text h-5 w-5 opacity-85" />
            <h2 className="font-display vx-text mt-3 text-[15px] font-semibold">
              {title}
            </h2>
            <p className="vx-text-muted mt-1.5 text-xs leading-relaxed sm:text-[13.5px]">
              {text}
            </p>
          </div>
        ))}
      </div>

      <div className="vx-glass vx-border mt-6 rounded-2xl border p-5 text-xs leading-relaxed vx-text-muted">
        <p className="vx-text font-medium">Transparansi Kuota &amp; Privasi</p>
        <p className="mt-1.5">
          VexX AI memprioritaskan model Gemini yang tersedia pada free tier (Gemini Helium dan Gemini 3.5 Flash Lite). Penggunaan tetap tunduk pada batas kuota dan rate limit Google AI Studio. Riwayat percakapan disimpan secara lokal di perangkat Anda melalui IndexedDB dan arsitektur repositori telah dipisahkan agar siap dimigrasikan ke database backend di tahap berikutnya.
        </p>
      </div>
    </div>
  );
}
