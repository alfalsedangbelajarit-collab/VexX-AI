import { Keyboard, X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string[]; label: string; description: string }> = [
  {
    keys: ['Ctrl / ⌘', 'K'],
    label: 'Percakapan baru',
    description: 'Buka ruang chat baru secara instan dari mana saja.',
  },
  {
    keys: ['Ctrl / ⌘', '/'],
    label: 'Daftar pintasan',
    description: 'Tampilkan atau tutup panduan pintasan keyboard ini.',
  },
  {
    keys: ['Enter'],
    label: 'Kirim pesan',
    description: 'Kirim pesan atau prompt gambar dari kolom input.',
  },
  {
    keys: ['Shift', 'Enter'],
    label: 'Baris baru',
    description: 'Tambahkan baris baru tanpa mengirim pesan.',
  },
  {
    keys: ['Esc'],
    label: 'Tutup panel',
    description: 'Tutup menu samping mobile atau dialog yang sedang aktif.',
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="vx-glass-strong vx-border-strong w-full max-w-md rounded-3xl border p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="vx-border flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border bg-black/[0.04] dark:bg-white/[0.06]">
              <Keyboard className="vx-text h-5 w-5" />
            </div>
            <div>
              <h2
                id="shortcuts-modal-title"
                className="font-display vx-text text-lg font-semibold leading-tight"
              >
                Pintasan Keyboard
              </h2>
              <p className="vx-text-subtle text-xs">Navigasi cepat di VexX AI</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup daftar pintasan"
            className="vx-text-muted hover:vx-text flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-black/5 dark:hover:bg-white/[0.08]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <ul className="vx-border mt-4 divide-y divide-black/10 rounded-2xl border dark:divide-white/[0.08]">
          {SHORTCUTS.map((item) => (
            <li key={item.label} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="vx-text text-sm font-medium">{item.label}</p>
                <p className="vx-text-subtle text-xs leading-snug">{item.description}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="vx-surface-card vx-border vx-text rounded-lg border px-2 py-1 font-mono text-[11px] font-medium whitespace-nowrap"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={onClose}
          className="vx-primary-btn mt-5 min-h-[44px] w-full rounded-xl text-sm font-semibold transition-transform active:scale-[0.99]"
        >
          Mengerti
        </button>
      </div>
    </div>
  );
}
