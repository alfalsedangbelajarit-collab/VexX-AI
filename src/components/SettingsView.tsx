import { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  AlertTriangle,
  Activity,
  Info,
  KeyRound,
  UserRound,
} from 'lucide-react';
import type {
  ConnectionStatus,
  FontSizeOption,
  GeminiModelOption,
  GeminiTtsVoiceId,
  MoonBackgroundId,
  SystemPromptPresetId,
  ThinkingPreset,
  UserPreferences,
} from '../types/vexx';
import {
  GEMINI_TTS_VOICES,
  MOON_BACKGROUNDS,
  RESPONSE_STYLES,
  SYSTEM_PROMPT_PRESETS,
  VOICE_LANGUAGES,
  VOICE_RATES,
} from '../utils/config';
import type { RateLimitSnapshot } from '../utils/rateLimitHeaders';
import { GeminiKeyManagerCard } from './GeminiKeyManagerCard';

interface SettingsViewProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  models: GeminiModelOption[];
  connection: ConnectionStatus;
  rateLimitQuota?: RateLimitSnapshot | null;
  rateLimitResetSeconds?: number;
  onSaveKey: (apiKey: string) => Promise<{ ok: boolean; message?: string }>;
  onRemoveKey: () => Promise<void>;
  onTestConnection: () => void;
  conversationCount: number;
  onClearHistory: () => void;
  onOpenApiCenter: () => void;
  onOpenAbout: () => void;
  onOpenAccount?: () => void;
}

export function SettingsView({
  preferences,
  onUpdatePreferences,
  models,
  connection,
  rateLimitQuota = null,
  rateLimitResetSeconds = 0,
  onSaveKey,
  onRemoveKey,
  onTestConnection,
  conversationCount,
  onClearHistory,
  onOpenApiCenter,
  onOpenAbout,
  onOpenAccount,
}: SettingsViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [activeTab, setActiveTab] = useState<'general' | 'gemini'>('general');
  const activePresetId: SystemPromptPresetId = preferences.systemPromptPresetId ?? 'general';

  const handleClear = () => {
    onClearHistory();
    setConfirmClear(false);
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6 pb-16 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display vx-text text-2xl font-semibold tracking-tight sm:text-3xl">
            Settings
          </h1>
          <p className="vx-text-muted mt-1.5 text-sm">
            Atur Gemini API Key, model Free Tier, tampilan Moon Experience, dan penyimpanan lokal.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Bagian pengaturan"
          className="vx-border inline-flex self-start rounded-xl border bg-black/[0.04] p-1 sm:self-auto dark:bg-white/[0.04]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            onClick={() => setActiveTab('general')}
            className={`min-h-[44px] rounded-lg px-4 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'general' ? 'vx-primary-btn' : 'vx-text-muted hover:vx-text'
            }`}
          >
            Umum
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gemini'}
            onClick={() => setActiveTab('gemini')}
            className={`min-h-[44px] rounded-lg px-4 text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'gemini' ? 'vx-primary-btn' : 'vx-text-muted hover:vx-text'
            }`}
          >
            Gemini API
          </button>
        </div>
      </div>

      {activeTab === 'gemini' ? (
        <div className="space-y-6">
          <GeminiKeyManagerCard
            connection={connection}
            onSaveKey={onSaveKey}
            onTestConnection={onTestConnection}
            onRemoveKey={onRemoveKey}
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenApiCenter}
              className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-4 text-xs font-medium transition-colors"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Buka Dashboard API Key Center Lengkap</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 1. Gemini Connection Quick Card */}
          <section className="vx-glass vx-border rounded-3xl border p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="vx-text h-4.5 w-4.5" />
                  <h2 className="font-display vx-text text-lg font-semibold">
                    Koneksi Google Gemini API
                  </h2>
                </div>
                <p className="vx-text-muted max-w-xl text-sm leading-relaxed">
                  {connection.keySource === 'user' && connection.maskedKey
                    ? `API Key pribadi tersimpan terenkripsi (${connection.maskedKey}).`
                    : connection.keySource === 'server' && connection.maskedKey
                      ? `Menggunakan API Key server (${connection.maskedKey}). Anda dapat mengganti dengan key pribadi di tab Gemini API.`
                      : 'Belum ada API Key aktif. Buka tab Gemini API untuk memasukkan dan menguji kunci Anda.'}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('gemini')}
                  className="vx-border vx-text hover:border-silver/50 inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border bg-black/[0.03] px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors dark:bg-white/[0.04]"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Kelola API Key</span>
                </button>
                <button
                  type="button"
                  onClick={onTestConnection}
                  disabled={connection.testing}
                  className="vx-primary-btn inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap disabled:opacity-60"
                >
                  {connection.testing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span>{connection.testing ? 'Menguji...' : 'Test Connection'}</span>
                </button>
              </div>
            </div>

            {/* Live status readout */}
            <div className="vx-border mt-4 rounded-2xl border bg-black/[0.04] p-4 dark:bg-white/[0.03]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div className="flex items-center gap-2">
                  {connection.connected === true ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 dark:text-emerald-400" />
                      <span className="vx-text font-medium">Terhubung ke Google Gemini</span>
                    </>
                  ) : connection.connected === false ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-500 dark:text-amber-400" />
                      <span className="vx-text font-medium">Koneksi perlu perhatian</span>
                    </>
                  ) : connection.configured ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-silver" />
                      <span className="vx-text font-medium">Siap — belum diuji sesi ini</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-500 dark:text-amber-400" />
                      <span className="vx-text font-medium">Menunggu API Key</span>
                    </>
                  )}
                </div>

                {typeof connection.latencyMs === 'number' && connection.connected && (
                  <span className="vx-text-subtle font-mono text-xs tabular-nums">
                    {connection.latencyMs} ms
                  </span>
                )}
              </div>

              {connection.message && (
                <p className="vx-text-muted mt-1.5 text-xs leading-relaxed">
                  {connection.message} {connection.hint ?? ''}
                </p>
              )}
              {!connection.message && (
                <p className="vx-text-subtle mt-1.5 text-xs leading-relaxed">
                  VexX AI memprioritaskan model Gemini yang tersedia pada free tier. Kuota dan batas kecepatan mengikuti kebijakan Google AI Studio Anda.
                </p>
              )}

              <div className="vx-border mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
                <span className="vx-text-muted inline-flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 shrink-0" />
                  <span>Batas permintaan lokal (per menit)</span>
                </span>
                {rateLimitQuota ? (
                  <span className="vx-text font-mono font-medium tabular-nums">
                    Sisa {rateLimitQuota.remaining}/{rateLimitQuota.limit} req
                    {rateLimitResetSeconds > 0 ? ` · reset ${rateLimitResetSeconds} dtk` : ''}
                  </span>
                ) : (
                  <span className="vx-text-subtle">
                    Aktif setelah permintaan API pertama
                  </span>
                )}
              </div>
            </div>
          </section>

      {/* 2. Model Selection */}
      <section className="vx-glass vx-border rounded-3xl border p-5 sm:p-6">
        <h2 className="font-display vx-text text-lg font-semibold">Model Selection</h2>
        <p className="vx-text-muted mt-1 text-sm">
          Pilih model Gemini yang diprioritaskan untuk free tier sesuai kebutuhan kecepatan dan kedalaman jawaban.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {models.map((m) => {
            const active = preferences.model === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdatePreferences({ model: m.id })}
                aria-pressed={active}
                className={`flex flex-col items-start rounded-2xl border p-4 text-left transition-all ${
                  active
                    ? 'vx-surface-card border-silver/70 shadow-sm'
                    : 'vx-border hover:border-silver/35 bg-transparent'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-display vx-text text-[15px] font-semibold">
                    {m.name}
                  </span>
                  <span className="vx-text-subtle text-xs">
                    {active ? 'Aktif' : m.recommended ? 'Direkomendasikan' : m.tier}
                  </span>
                </div>
                <p className="vx-text-muted mt-1.5 text-xs leading-relaxed">{m.description}</p>
                <p className="vx-text-subtle mt-2 text-[11.5px]">
                  {m.tier} · {m.multimodal ? 'Teks, Gambar & PDF' : 'Teks'}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Moon Background Selection */}
      <section className="vx-glass vx-border rounded-3xl border p-5 sm:p-6">
        <h2 className="font-display vx-text text-lg font-semibold">Moon Background</h2>
        <p className="vx-text-muted mt-1 text-sm">
          Pilih nuansa visual bulan untuk menemani ruang kerja VexX AI.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {MOON_BACKGROUNDS.map((bg) => {
            const active = preferences.moonBackground === bg.id;
            return (
              <button
                key={bg.id}
                type="button"
                onClick={() => onUpdatePreferences({ moonBackground: bg.id as MoonBackgroundId })}
                aria-pressed={active}
                className={`group overflow-hidden rounded-2xl border text-left transition-all ${
                  active ? 'border-silver/80' : 'vx-border hover:border-silver/35'
                }`}
              >
                <div className="relative h-28 w-full overflow-hidden bg-[#08090B]">
                  <img
                    src={bg.imageUrl}
                    alt={bg.label}
                    referrerPolicy="no-referrer"
                    className={`h-full w-full transition-transform duration-300 group-hover:scale-105 ${
                      bg.isOrb ? 'object-contain p-2' : 'object-cover'
                    }`}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 left-3 font-display text-sm font-semibold text-white">
                    {bg.label}
                  </span>
                  {active && (
                    <span className="absolute top-2.5 right-3 text-xs font-medium text-white">
                      Dipilih
                    </span>
                  )}
                </div>
                <p className="vx-surface-card vx-text-muted px-3.5 py-2.5 text-xs">
                  {bg.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Theme, Typography & Voice */}
      <section className="vx-glass vx-border space-y-5 rounded-3xl border p-5 sm:p-6">
        <h2 className="font-display vx-text text-lg font-semibold">
          Tampilan &amp; Preferensi
        </h2>

        {/* Theme switch */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="vx-text text-sm font-medium">Tema</p>
            <p className="vx-text-subtle text-xs">Dark Silver Premium atau Silver Light</p>
          </div>
          <div className="vx-border inline-flex rounded-xl border p-1 bg-black/[0.04] dark:bg-white/[0.04]">
            <button
              type="button"
              onClick={() => onUpdatePreferences({ theme: 'dark' })}
              aria-pressed={preferences.theme === 'dark'}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors ${
                preferences.theme === 'dark' ? 'vx-primary-btn' : 'vx-text-muted hover:vx-text'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              <span>Dark Silver</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdatePreferences({ theme: 'light' })}
              aria-pressed={preferences.theme === 'light'}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-colors ${
                preferences.theme === 'light' ? 'vx-primary-btn' : 'vx-text-muted hover:vx-text'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              <span>Silver Light</span>
            </button>
          </div>
        </div>

        <hr className="vx-border border-t" />

        {/* Font size */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="vx-text text-sm font-medium">Ukuran Teks Chat</p>
            <p className="vx-text-subtle text-xs">Sesuaikan kenyamanan membaca di layar HP atau desktop</p>
          </div>
          <div className="vx-border inline-flex rounded-xl border p-1 bg-black/[0.04] dark:bg-white/[0.04]">
            {(
              [
                { id: 'sm', label: 'Kecil' },
                { id: 'md', label: 'Normal' },
                { id: 'lg', label: 'Besar' },
              ] as Array<{ id: FontSizeOption; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdatePreferences({ fontSize: opt.id })}
                aria-pressed={preferences.fontSize === opt.id}
                className={`min-h-[44px] rounded-lg px-3.5 text-xs font-medium transition-colors ${
                  preferences.fontSize === opt.id ? 'vx-primary-btn' : 'vx-text-muted hover:vx-text'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <hr className="vx-border border-t" />

        {/* Reasoning depth */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="vx-text text-sm font-medium">Gaya Respons Model</p>
            <p className="vx-text-subtle text-xs">Atur keseimbangan kecepatan dan kedalaman penalaran</p>
          </div>
          <div className="vx-border inline-flex rounded-xl border p-1 bg-black/[0.04] dark:bg-white/[0.04]">
            {(
              [
                { id: 'low', label: 'Cepat' },
                { id: 'medium', label: 'Seimbang' },
                { id: 'high', label: 'Mendalam' },
              ] as Array<{ id: ThinkingPreset; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onUpdatePreferences({ thinkingPreset: opt.id })}
                aria-pressed={preferences.thinkingPreset === opt.id}
                className={`min-h-[44px] rounded-lg px-3.5 text-xs font-medium transition-colors ${
                  preferences.thinkingPreset === opt.id
                    ? 'vx-primary-btn'
                    : 'vx-text-muted hover:vx-text'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <hr className="vx-border border-t" />

        {/* Response Style (6 options) */}
        <div>
          <p className="vx-text text-sm font-medium">Gaya Jawaban AI</p>
          <p className="vx-text-subtle mt-0.5 text-xs">
            Diterapkan langsung ke instruksi sistem Gemini pada setiap percakapan
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {RESPONSE_STYLES.map((style) => {
              const active = preferences.responseStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ responseStyle: style.id })}
                  aria-pressed={active}
                  className={`rounded-2xl border p-3 text-left transition-all ${
                    active
                      ? 'vx-surface-card border-silver/75 shadow-sm'
                      : 'vx-border hover:border-silver/35 bg-transparent'
                  }`}
                >
                  <p className="vx-text text-xs font-semibold">{style.label}</p>
                  <p className="vx-text-subtle mt-0.5 text-[11px] leading-snug">
                    {style.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <hr className="vx-border border-t" />

        {/* Voice Language & Speed */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <label htmlFor="voice-lang-select" className="vx-text text-sm font-medium">
              Bahasa Suara (Input &amp; Text-to-Speech)
            </label>
            <p className="vx-text-subtle text-xs">Digunakan oleh tombol mikrofon dan pemutar suara</p>
          </div>
          <select
            id="voice-lang-select"
            value={preferences.voiceLanguage}
            onChange={(e) => onUpdatePreferences({ voiceLanguage: e.target.value })}
            className="vx-surface-card vx-border vx-text min-h-[44px] rounded-xl border px-3 text-sm focus:border-silver/60 focus:outline-none"
          >
            {VOICE_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <label htmlFor="voice-name-select" className="vx-text text-sm font-medium">
              Suara Gemini (TTS)
            </label>
            <p className="vx-text-subtle text-xs">
              Dipakai oleh tombol Putar di tiap balasan. Otomatis beralih ke suara browser bila TTS gagal atau kuota habis.
            </p>
          </div>
          <select
            id="voice-name-select"
            value={preferences.voiceName ?? 'Kore'}
            onChange={(e) =>
              onUpdatePreferences({ voiceName: e.target.value as GeminiTtsVoiceId })
            }
            className="vx-surface-card vx-border vx-text min-h-[44px] rounded-xl border px-3 text-sm focus:border-silver/60 focus:outline-none"
          >
            {GEMINI_TTS_VOICES.map((voice) => (
              <option key={voice.id} value={voice.id}>
                {voice.label} — {voice.description}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="vx-text text-sm font-medium">Kecepatan Suara (TTS)</p>
            <p className="vx-text-subtle text-xs">Atur tempo pembacaan jawaban VexX AI</p>
          </div>
          <div className="vx-border inline-flex flex-wrap rounded-xl border bg-black/[0.04] p-1 dark:bg-white/[0.04]">
            {VOICE_RATES.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => onUpdatePreferences({ voiceRate: rate })}
                aria-pressed={preferences.voiceRate === rate}
                className={`min-h-[44px] min-w-[44px] rounded-lg px-2.5 text-xs font-medium tabular-nums transition-colors ${
                  preferences.voiceRate === rate
                    ? 'vx-primary-btn'
                    : 'vx-text-muted hover:vx-text'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>

        <hr className="vx-border border-t" />

        {/* Toggles */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="vx-border flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5">
            <div>
              <p className="vx-text text-sm font-medium">Partikel Bintang &amp; Bulan</p>
              <p className="vx-text-subtle text-xs">Animasi cahaya perak lembut</p>
            </div>
            <input
              type="checkbox"
              checked={preferences.showParticles}
              onChange={(e) => onUpdatePreferences({ showParticles: e.target.checked })}
              className="h-5 w-5 accent-slate-300"
            />
          </label>

          <label className="vx-border flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5">
            <div>
              <p className="vx-text text-sm font-medium">Auto-scroll Chat</p>
              <p className="vx-text-subtle text-xs">Ikuti teks saat streaming</p>
            </div>
            <input
              type="checkbox"
              checked={preferences.autoScroll}
              onChange={(e) => onUpdatePreferences({ autoScroll: e.target.checked })}
              className="h-5 w-5 accent-slate-300"
            />
          </label>
        </div>

        {/* System Prompt Presets + Custom Instruction */}
        <div className="space-y-4">
          <div>
            <p className="vx-text text-sm font-medium">Preset System Prompt</p>
            <p className="vx-text-subtle mt-0.5 text-xs">
              Pilih peran dasar VexX AI. Preset yang dipilih otomatis disimpan dan dikirim ke Gemini.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SYSTEM_PROMPT_PRESETS.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdatePreferences({
                        systemPromptPresetId: preset.id,
                      })
                    }
                    aria-pressed={active}
                    className={`min-h-[44px] rounded-2xl border p-3.5 text-left transition-all ${
                      active
                        ? 'vx-surface-card border-silver/75 shadow-sm'
                        : 'vx-border hover:border-silver/35 bg-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="vx-text text-xs font-semibold">{preset.label}</p>
                      {active && (
                        <span className="vx-text-muted text-[11px] font-medium">Aktif</span>
                      )}
                    </div>
                    <p className="vx-text-subtle mt-1 text-[11.5px] leading-snug">
                      {preset.description}
                    </p>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onUpdatePreferences({ systemPromptPresetId: 'custom' })}
              aria-pressed={activePresetId === 'custom'}
              className={`mt-2 min-h-[44px] w-full rounded-xl border px-3.5 py-2 text-left text-xs font-medium transition-colors ${
                activePresetId === 'custom'
                  ? 'vx-surface-card border-silver/75 vx-text'
                  : 'vx-border vx-text-muted hover:border-silver/35 hover:vx-text'
              }`}
            >
              Mode Kustom — hanya gunakan instruksi tambahan di bawah
            </button>
          </div>

          <div>
            <label htmlFor="custom-instruction" className="vx-text block text-sm font-medium">
              Instruksi Tambahan (Opsional)
            </label>
            <p className="vx-text-subtle mt-0.5 text-xs">
              Digabung dengan preset aktif, atau berdiri sendiri jika Mode Kustom dipilih.
            </p>
            <textarea
              id="custom-instruction"
              value={preferences.customInstruction}
              onChange={(e) => onUpdatePreferences({ customInstruction: e.target.value })}
              rows={3}
              placeholder="Tambahkan preferensi gaya jawaban Anda..."
              className="vx-surface-card vx-border vx-text placeholder:vx-text-subtle mt-2.5 w-full rounded-2xl border p-3.5 text-sm leading-relaxed focus:border-silver/60 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* 5. Data Management & About */}
      <section className="vx-glass vx-border rounded-3xl border p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display vx-text text-lg font-semibold">
              Penyimpanan Lokal
            </h2>
            <p className="vx-text-muted mt-1 text-sm tabular-nums">
              {conversationCount} percakapan tersimpan di IndexedDB perangkat ini.
            </p>
          </div>

          {confirmClear ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="vx-text-muted hover:vx-text min-h-[40px] rounded-xl px-3 text-xs font-medium"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="min-h-[40px] rounded-xl bg-rose-500/20 px-4 text-xs font-semibold text-rose-300 transition-colors hover:bg-rose-500/30"
              >
                Ya, Hapus Semua
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={conversationCount === 0}
              onClick={() => setConfirmClear(true)}
              className="vx-border vx-text-muted hover:text-rose-300 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium transition-colors disabled:opacity-45"
            >
              <Trash2 className="h-4 w-4" />
              <span>Clear Chat History</span>
            </button>
          )}
        </div>

        <hr className="vx-border my-5 border-t" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="vx-text text-sm font-medium">Akun &amp; Aplikasi</p>
            <p className="vx-text-subtle text-xs">Kelola profil, kata sandi, sinkronisasi cloud, atau info VexX AI</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors"
              >
                <UserRound className="h-3.5 w-3.5" />
                <span>Kelola Akun</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAbout}
              className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-medium transition-colors"
            >
              <Info className="h-3.5 w-3.5" />
              <span>About VexX AI</span>
            </button>
          </div>
        </div>
      </section>
      </>
      )}
    </div>
  );
}
