import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { ConnectionStatus } from '../types/vexx';

interface GeminiKeyManagerCardProps {
  connection: ConnectionStatus;
  onSaveKey: (apiKey: string) => Promise<{ ok: boolean; message?: string }>;
  onTestConnection: () => void;
  onRemoveKey: () => Promise<void>;
}

export function GeminiKeyManagerCard({
  connection,
  onSaveKey,
  onTestConnection,
  onRemoveKey,
}: GeminiKeyManagerCardProps) {
  const hasUserKey = connection.keySource === 'user' && Boolean(connection.maskedKey);
  const [replacing, setReplacing] = useState(false);
  const [inputKey, setInputKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const showInputForm = !hasUserKey || replacing;

  const handlePaste = async () => {
    setValidationError(null);
    setFeedback(null);
    try {
      if (!navigator.clipboard?.readText) {
        setValidationError('Browser tidak mengizinkan akses clipboard otomatis. Tempel manual dengan Ctrl+V / tahan-tempel.');
        return;
      }
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) {
        setValidationError('Clipboard kosong. Salin API Key dari Google AI Studio terlebih dahulu.');
        return;
      }
      setInputKey(text);
    } catch {
      setValidationError('Izin membaca clipboard ditolak. Tempel manual langsung ke kolom input.');
    }
  };

  const handleSave = async () => {
    const trimmed = inputKey.trim();
    if (!trimmed) {
      setValidationError('Masukkan Gemini API Key terlebih dahulu sebelum menyimpan.');
      return;
    }
    if (trimmed.length < 16 || /\s/.test(trimmed)) {
      setValidationError('Format API Key tidak valid. Pastikan tidak ada spasi dan kunci disalin utuh.');
      return;
    }

    setValidationError(null);
    setFeedback(null);
    const result = await onSaveKey(trimmed);

    if (result.ok) {
      // Wipe plaintext key from React component state immediately after secure server save
      setInputKey('');
      setShowKey(false);
      setReplacing(false);
      setFeedback({
        tone: 'ok',
        text: result.message || 'API Key berhasil disimpan terenkripsi dan terhubung ke Gemini.',
      });
    } else {
      setFeedback({
        tone: 'err',
        text: result.message || 'Gagal memvalidasi API Key. Periksa kembali kunci Anda.',
      });
    }
  };

  const handleConfirmRemove = async () => {
    setFeedback(null);
    setValidationError(null);
    await onRemoveKey();
    setConfirmRemove(false);
    setReplacing(false);
    setInputKey('');
    setShowKey(false);
    setFeedback({ tone: 'ok', text: 'API Key pengguna berhasil dihapus dari sesi server.' });
  };

  return (
    <section className="vx-glass vx-border rounded-3xl border p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <KeyRound className="vx-text h-4.5 w-4.5" />
            <h2 className="font-display vx-text text-lg font-semibold">
              Gemini API Key
            </h2>
          </div>
          <p className="vx-text-muted max-w-2xl text-sm leading-relaxed">
            Masukkan API Key dari Google AI Studio untuk menggunakan model Free Tier secara langsung. Kunci dikirim ke backend, dienkripsi per sesi pengguna (<span className="font-mono text-xs vx-text">AES-256-GCM</span>), tidak disimpan di LocalStorage, dan tidak pernah ditampilkan penuh setelah tersimpan.
          </p>
        </div>

        <a
          href="https://aistudio.google.com/app/apikey"
          target="_blank"
          rel="noopener noreferrer"
          className="vx-border vx-text hover:border-silver/50 inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border bg-black/[0.03] px-3.5 text-xs font-medium whitespace-nowrap transition-colors dark:bg-white/[0.04]"
        >
          <span>Ambil API Key</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      {/* Saved user key masked summary */}
      {hasUserKey && !replacing && (
        <div className="vx-border mt-5 rounded-2xl border bg-black/[0.04] p-4 dark:bg-white/[0.03]">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="vx-text-subtle text-xs">API Key tersimpan (terenkripsi di server)</p>
              <p className="font-mono vx-text mt-1 text-base font-medium tracking-wider">
                {connection.maskedKey}
              </p>
              <p className="vx-text-subtle mt-1 text-xs">
                {connection.connected === true
                  ? `Connected · ${typeof connection.latencyMs === 'number' ? `${connection.latencyMs} ms` : 'Terverifikasi'}`
                  : connection.connected === false
                    ? 'Failed — jalankan Test Connection atau ganti kunci'
                    : 'Siap diuji'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onTestConnection}
                disabled={connection.testing}
                className="vx-primary-btn inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
              >
                {connection.testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                <span>{connection.testing ? 'Menguji...' : 'Test Connection'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setReplacing(true);
                  setValidationError(null);
                  setFeedback(null);
                }}
                className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[40px] items-center justify-center rounded-xl border px-3.5 text-xs font-medium whitespace-nowrap transition-colors"
              >
                Replace API Key
              </button>

              {confirmRemove ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(false)}
                    className="vx-text-muted hover:vx-text min-h-[40px] rounded-xl px-2.5 text-xs font-medium"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={connection.removing}
                    onClick={() => void handleConfirmRemove()}
                    className="min-h-[40px] rounded-xl bg-rose-500/20 px-3 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-500/30 disabled:opacity-60 dark:text-rose-200"
                  >
                    {connection.removing ? 'Menghapus...' : 'Ya, Hapus'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmRemove(true)}
                  className="vx-border vx-text-muted hover:text-rose-600 dark:hover:text-rose-300 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-medium whitespace-nowrap transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Remove API Key</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Server-env key present note (when user hasn't saved a personal override yet) */}
      {!hasUserKey && connection.keySource === 'server' && connection.maskedKey && (
        <div className="vx-border mt-4 flex flex-col gap-2 rounded-2xl border bg-black/[0.03] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:bg-white/[0.03]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="vx-text-muted h-4 w-4 shrink-0" />
            <span className="vx-text-muted">
              Saat ini menggunakan server key (<span className="font-mono vx-text">{connection.maskedKey}</span>). Anda tetap dapat memasukkan API Key pribadi di bawah.
            </span>
          </div>
          <button
            type="button"
            onClick={onTestConnection}
            disabled={connection.testing}
            className="vx-border vx-text shrink-0 self-start rounded-lg border px-3 py-1.5 font-medium transition-colors hover:border-silver/50 sm:self-auto"
          >
            {connection.testing ? 'Menguji...' : 'Test Connection'}
          </button>
        </div>
      )}

      {/* Input Form */}
      {showInputForm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSave();
          }}
          className="mt-5 space-y-3"
          autoComplete="off"
        >
          <label htmlFor="gemini-api-key-input" className="vx-text block text-xs font-medium">
            {replacing ? 'Masukkan API Key Baru untuk Mengganti' : 'Gemini API Key'}
          </label>

          <div className="vx-surface-card vx-border flex items-center gap-1 rounded-2xl border p-1.5 pl-3 transition-colors focus-within:border-silver/60 sm:gap-1.5 sm:pl-3.5">
            <input
              id="gemini-api-key-input"
              type={showKey ? 'text' : 'password'}
              value={inputKey}
              onChange={(e) => {
                setInputKey(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="Paste your Gemini API Key here"
              autoComplete="off"
              spellCheck={false}
              className="vx-text placeholder:vx-text-subtle min-w-0 flex-1 bg-transparent py-2 font-mono text-[13px] placeholder:font-sans placeholder:text-[13px] placeholder:tracking-normal focus:outline-none sm:text-sm sm:placeholder:text-sm"
            />

            <button
              type="button"
              onClick={() => void handlePaste()}
              aria-label="Tempel API Key dari clipboard"
              title="Paste"
              className="vx-text-muted hover:vx-text inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs font-medium transition-colors hover:bg-black/5 sm:h-10 sm:px-2.5 dark:hover:bg-white/[0.08]"
            >
              <ClipboardPaste className="h-4 w-4" />
              <span className="hidden sm:inline">Paste</span>
            </button>

            <button
              type="button"
              onClick={() => setShowKey((prev) => !prev)}
              aria-label={showKey ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
              title={showKey ? 'Hide' : 'Show'}
              className="vx-text-muted hover:vx-text flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-black/5 sm:h-10 sm:w-10 dark:hover:bg-white/[0.08]"
            >
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {validationError && (
            <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-300">
              {validationError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={connection.saving}
              className="vx-primary-btn inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold whitespace-nowrap disabled:opacity-60"
            >
              {connection.saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              <span>{connection.saving ? 'Memvalidasi & Menyimpan...' : 'Save API Key'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!hasUserKey && connection.keySource !== 'server') {
                  setValidationError('Simpan API Key terlebih dahulu sebelum menjalankan Test Connection.');
                  return;
                }
                setValidationError(null);
                onTestConnection();
              }}
              disabled={connection.testing}
              className="vx-border vx-text hover:border-silver/50 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border bg-black/[0.03] px-4 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-60 dark:bg-white/[0.04]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${connection.testing ? 'animate-spin' : ''}`} />
              <span>{connection.testing ? 'Menguji...' : 'Test Connection'}</span>
            </button>

            {replacing && (
              <button
                type="button"
                onClick={() => {
                  setReplacing(false);
                  setInputKey('');
                  setShowKey(false);
                  setValidationError(null);
                }}
                className="vx-text-muted hover:vx-text min-h-[42px] rounded-xl px-3 text-xs font-medium"
              >
                Batal
              </button>
            )}
          </div>
        </form>
      )}

      {/* Feedback banner after Save / Test / Remove */}
      {feedback && (
        <div
          role="status"
          className={`mt-4 flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
            feedback.tone === 'ok'
              ? 'border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-700 dark:text-emerald-200'
              : 'border-rose-500/25 bg-rose-500/[0.07] text-rose-700 dark:text-rose-200'
          }`}
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Honest persistence disclosure */}
      <p className="vx-text-subtle mt-4 text-xs leading-relaxed">
        {connection.persistentStorageConfigured
          ? 'Penyimpanan aman backend aktif. Kunci API Anda dienkripsi dengan AES-256-GCM dan dipisahkan per sesi pengguna.'
          : 'Mode sesi terenkripsi aktif: API Key dienkripsi (AES-256-GCM) di memori server terisolasi per sesi dan tidak disimpan di browser/LocalStorage. Jika server dimulai ulang, masukkan kembali kunci atau atur GEMINI_API_KEY di panel Secrets untuk penyimpanan permanen.'}
      </p>
    </section>
  );
}
