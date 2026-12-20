import {
  AlertTriangle,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquareText,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ConnectionStatus, GeminiModelOption } from '../types/vexx';
import {
  describeQuotaStatus,
  formatTestedTimestamp,
  GEMINI_ERROR_CATALOG,
} from '../utils/apiStatus';
import { GeminiEmblem } from './GeminiEmblem';
import { GeminiKeyManagerCard } from './GeminiKeyManagerCard';

export interface ModelTestState {
  testing: boolean;
  ok?: boolean;
  latencyMs?: number;
  message?: string;
}

interface ApiKeyCenterViewProps {
  models: GeminiModelOption[];
  activeModelId: string;
  modelsSource: 'curated' | 'api';
  modelsNote?: string;
  modelsLoading: boolean;
  modelTestStates: Record<string, ModelTestState>;
  connection: ConnectionStatus;
  cooldownSeconds?: number;
  onSelectModel: (modelId: string) => void;
  onTestModel: (modelId: string) => void;
  onSaveKey: (apiKey: string) => Promise<{ ok: boolean; message?: string }>;
  onRemoveKey: () => Promise<void>;
  onTestConnection: () => void;
  onRefreshModels: () => void;
  onOpenChat: () => void;
}

export function ApiKeyCenterView({
  models,
  activeModelId,
  modelsSource,
  modelsNote,
  modelsLoading,
  modelTestStates,
  connection,
  cooldownSeconds = 0,
  onSelectModel,
  onTestModel,
  onSaveKey,
  onRemoveKey,
  onTestConnection,
  onRefreshModels,
  onOpenChat,
}: ApiKeyCenterViewProps) {
  const activeModel = models.find((m) => m.id === activeModelId) ?? models[0];
  const quota = describeQuotaStatus(connection.quotaStatus, connection.limitInfo);

  const connectionLabel =
    connection.connected === true
      ? 'Connected'
      : connection.connected === false
        ? 'Failed'
        : 'Belum diuji';

  const keyStatusLabel =
    connection.keySource === 'user'
      ? 'API Key pribadi'
      : connection.keySource === 'server'
        ? 'Server key aktif'
        : 'Belum dikonfigurasi';

  const activeErrorStatus = connection.lastError?.status ?? null;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 pb-16 sm:px-6 sm:py-10">
      {/* Hero Banner with original Gemini-style metallic silver glow */}
      <section className="vx-glass vx-border relative overflow-hidden rounded-3xl border p-6 sm:p-8">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full"
          style={{
            background:
              'radial-gradient(circle, rgba(226,232,240,0.16) 0%, rgba(192,192,192,0.03) 50%, transparent 72%)',
          }}
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col items-start gap-3.5 sm:flex-row sm:gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-silver/20 bg-[#0D0F14] shadow-[0_0_32px_rgba(205,214,228,0.14)] sm:h-16 sm:w-16">
              <GeminiEmblem size={38} />
            </div>
            <div className="min-w-0">
              <p className="vx-text-subtle text-xs font-medium">
                Google Gemini API · Free Mode Aktif
              </p>
              <h1 className="font-display vx-text mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                API Key Center
              </h1>
              <p className="vx-text-muted mt-1.5 max-w-2xl text-sm leading-relaxed">
                Pantau status koneksi Google Gemini melalui server proxy aman, uji ketersediaan model secara nyata, dan kelola pilihan model Free Tier.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onTestConnection}
              disabled={connection.testing || cooldownSeconds > 0}
              className="vx-primary-btn inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60"
            >
              {connection.testing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span className="tabular-nums">
                {connection.testing
                  ? 'Menguji...'
                  : cooldownSeconds > 0
                    ? `Tunggu ${cooldownSeconds} dtk`
                    : 'Test Connection'}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenChat}
              className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[42px] items-center justify-center rounded-xl border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors"
            >
              Kembali ke Chat
            </button>
          </div>
        </div>
      </section>

      {/* 1. API Status Dashboard */}
      <section aria-label="API Status Dashboard">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display vx-text text-lg font-semibold">
            API Status Dashboard
          </h2>
          <p className="vx-text-subtle text-xs tabular-nums">
            Terakhir diuji: {formatTestedTimestamp(connection.lastTestedAt)}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="vx-glass vx-border rounded-2xl border p-4">
            <p className="vx-text-subtle text-xs">Status Koneksi</p>
            <div className="mt-2 flex items-center gap-2">
              {connection.connected === true ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500 dark:text-emerald-400" />
              ) : connection.connected === false ? (
                <XCircle className="h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 text-silver" />
              )}
              <span className="font-display vx-text text-base font-semibold">
                {connectionLabel}
              </span>
            </div>
            <p className="vx-text-subtle mt-1 text-xs tabular-nums">
              {typeof connection.latencyMs === 'number' && connection.connected
                ? `Latensi ${connection.latencyMs} ms`
                : connection.httpStatus
                  ? `HTTP ${connection.httpStatus}`
                  : 'Menunggu pengujian nyata'}
            </p>
          </div>

          <div className="vx-glass vx-border rounded-2xl border p-4">
            <p className="vx-text-subtle text-xs">Model Aktif</p>
            <p className="font-display vx-text mt-2 truncate text-base font-semibold">
              {activeModel?.name ?? activeModelId}
            </p>
            <p className="vx-text-subtle mt-1 truncate font-mono text-[11.5px]">
              {activeModelId}
            </p>
          </div>

          <div className="vx-glass vx-border rounded-2xl border p-4">
            <p className="vx-text-subtle text-xs">Status API Key</p>
            <div className="mt-2 flex items-center gap-2">
              <Lock className="vx-text-muted h-4 w-4 shrink-0" />
              <span className="font-display vx-text text-base font-semibold">
                {keyStatusLabel}
              </span>
            </div>
            <p className="vx-text-subtle mt-1 truncate font-mono text-[11.5px]">
              {connection.maskedKey || 'Masukkan key di bawah'}
            </p>
          </div>

          <div className="vx-glass vx-border rounded-2xl border p-4">
            <p className="vx-text-subtle text-xs">Status Kuota &amp; Limit</p>
            <p className="font-display vx-text mt-2 text-base font-semibold">
              {quota.label}
            </p>
            <p className="vx-text-subtle mt-1 text-xs leading-snug">
              {cooldownSeconds > 0
                ? `Jeda aktif: ${cooldownSeconds} dtk lagi`
                : connection.limitInfo?.attempts && connection.limitInfo?.maxAttempts
                  ? `Percobaan ${connection.limitInfo.attempts}/${connection.limitInfo.maxAttempts}`
                  : 'Free Mode · Key/model tetap'}
            </p>
          </div>
        </div>

        {/* Dedicated rate-limit info strip */}
        {(connection.quotaStatus === 'limited' || cooldownSeconds > 0) && (
          <div
            role="status"
            aria-live="polite"
            className="mt-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] px-4 py-3 text-xs text-amber-700 dark:text-amber-200"
          >
            <p className="font-medium">
              {cooldownSeconds > 0
                ? `Batas permintaan aktif — tunggu ${cooldownSeconds} detik sebelum pengujian atau pengiriman berikutnya.`
                : quota.detail}
            </p>
            <p className="mt-0.5 opacity-85">
              VexX AI menerapkan exponential backoff terbatas (maks 2× retry chat / 1× gambar), menghormati header Retry-After, dan tidak pernah mengganti API Key atau model secara otomatis.
            </p>
          </div>
        )}

        {/* Last test / error detail banner */}
        {(connection.lastError || connection.message) && (
          <div
            className={`mt-3 rounded-2xl border p-4 text-sm ${
              connection.connected === true
                ? 'border-emerald-500/25 bg-emerald-500/[0.06]'
                : connection.connected === false
                  ? 'border-rose-500/25 bg-rose-500/[0.07]'
                  : 'vx-border bg-black/[0.03] dark:bg-white/[0.03]'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {connection.connected === true ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500 dark:text-emerald-400" />
              ) : connection.connected === false ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              ) : (
                <ShieldCheck className="vx-text-muted mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <p
                  className={`font-medium ${
                    connection.connected === true
                      ? 'text-emerald-700 dark:text-emerald-200'
                      : connection.connected === false
                        ? 'text-rose-700 dark:text-rose-200'
                        : 'vx-text'
                  }`}
                >
                  {connection.lastError
                    ? connection.lastError.message.includes(String(connection.lastError.status))
                      ? `Error terakhir: ${connection.lastError.message}`
                      : `Error terakhir (${connection.lastError.status}): ${connection.lastError.message}`
                    : connection.message}
                </p>
                {(connection.lastError?.hint || connection.hint) && (
                  <p className="vx-text-muted text-xs leading-relaxed">
                    {connection.lastError?.hint || connection.hint}
                  </p>
                )}
                {connection.lastError?.attempts && connection.lastError?.maxAttempts && (
                  <p className="vx-text-subtle text-[11px] font-medium tabular-nums">
                    Percobaan {connection.lastError.attempts}/{connection.lastError.maxAttempts}
                    {typeof connection.lastError.retryAfterSeconds === 'number'
                      ? ` · Retry-After ${connection.lastError.retryAfterSeconds} dtk`
                      : ''}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2. Interactive Gemini API Key Manager */}
      <GeminiKeyManagerCard
        connection={connection}
        onSaveKey={onSaveKey}
        onTestConnection={onTestConnection}
        onRemoveKey={onRemoveKey}
      />

      {/* 3. Live Model Manager */}
      <section className="vx-glass vx-border rounded-3xl border p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display vx-text text-lg font-semibold">
              Model Manager
            </h2>
            <p className="vx-text-muted mt-1 text-sm">
              {modelsNote ||
                'Pilih model Gemini Free Tier yang digunakan oleh VexX AI. Tidak ada fallback ke model berbayar.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshModels}
            disabled={modelsLoading}
            className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[40px] shrink-0 items-center justify-center gap-2 rounded-xl border px-3.5 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${modelsLoading ? 'animate-spin' : ''}`} />
            <span>{modelsLoading ? 'Memuat...' : 'Muat Ulang Model'}</span>
          </button>
        </div>

        <p className="vx-text-subtle mt-3 text-xs">
          Sumber katalog: {modelsSource === 'api' ? 'Google Gemini API (Live)' : 'Daftar Free Tier terverifikasi'} · Hanya model non-berbayar yang diaktifkan
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {models.map((m) => {
            const active = activeModelId === m.id;
            const supportsText = m.supportsText !== false;
            const supportsImage = m.supportsImage ?? m.multimodal;
            const testState = modelTestStates[m.id];

            return (
              <div
                key={m.id}
                className={`flex flex-col rounded-2xl border p-4 text-left transition-all ${
                  active
                    ? 'vx-surface-card border-silver/75 shadow-sm'
                    : 'vx-border hover:border-silver/35 bg-transparent'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="font-display vx-text text-[15px] font-semibold">
                    {m.name}
                  </span>
                  <span className="vx-text-subtle text-xs">
                    {active ? 'Aktif' : m.tier}
                  </span>
                </div>

                <p className="vx-text-subtle mt-0.5 font-mono text-[11.5px]">{m.id}</p>
                <p className="vx-text-muted mt-2 flex-1 text-xs leading-relaxed">
                  {m.description}
                </p>

                <div className="vx-text-subtle mt-3 flex flex-wrap items-center gap-3 text-xs">
                  {supportsText && (
                    <span className="inline-flex items-center gap-1">
                      <MessageSquareText className="h-3.5 w-3.5" />
                      Teks
                    </span>
                  )}
                  {supportsImage && (
                    <span className="inline-flex items-center gap-1">
                      <ImageIcon className="h-3.5 w-3.5" />
                      Gambar &amp; PDF
                    </span>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{m.tier}</span>
                </div>

                {testState?.message && (
                  <p
                    className={`mt-2.5 text-[11.5px] leading-snug ${
                      testState.ok === true
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : testState.ok === false
                          ? 'text-rose-600 dark:text-rose-300'
                          : 'vx-text-muted'
                    }`}
                  >
                    {testState.message}
                    {typeof testState.latencyMs === 'number' && testState.ok
                      ? ` (${testState.latencyMs} ms)`
                      : ''}
                  </p>
                )}

                <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-black/10 pt-3 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => onSelectModel(m.id)}
                    aria-pressed={active}
                    className={`min-h-[34px] rounded-xl px-3 text-xs font-semibold transition-colors ${
                      active
                        ? 'vx-primary-btn'
                        : 'vx-border vx-text border bg-black/[0.03] hover:border-silver/50 dark:bg-white/[0.04]'
                    }`}
                  >
                    {active ? 'Dipilih' : 'Pilih Model'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onTestModel(m.id)}
                    disabled={Boolean(testState?.testing) || cooldownSeconds > 0}
                    className="vx-border vx-text-muted hover:vx-text inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {testState?.testing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span className="tabular-nums">
                      {testState?.testing
                        ? 'Menguji…'
                        : cooldownSeconds > 0
                          ? `Tunggu ${cooldownSeconds} dtk`
                          : 'Test Model'}
                    </span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <p className="vx-text-subtle mt-4 text-xs leading-relaxed">
          Catatan Free Mode: ketersediaan dan batas kuota setiap model mengikuti kebijakan Free Tier akun Google AI Studio Anda. VexX AI tidak akan mengaktifkan billing otomatis atau beralih diam-diam ke model berbayar.
        </p>
      </section>

      {/* 4. Error Handling Reference (400 / 401 / 403 / 404 / 429 / 500) */}
      <section className="vx-glass vx-border rounded-3xl border p-5 sm:p-6">
        <h2 className="font-display vx-text text-lg font-semibold">
          Panduan Status &amp; Penanganan Error
        </h2>
        <p className="vx-text-muted mt-1 text-sm">
          Setiap kode status dari Gemini API dipetakan menjadi pesan yang mudah dipahami agar Anda segera tahu langkah perbaikannya.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {GEMINI_ERROR_CATALOG.map((item) => {
            const isHighlighted = activeErrorStatus === item.status;
            return (
              <div
                key={item.status}
                className={`rounded-2xl border p-4 transition-colors ${
                  isHighlighted
                    ? 'border-rose-500/40 bg-rose-500/[0.08]'
                    : 'vx-border bg-black/[0.02] dark:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono vx-text text-sm font-semibold tabular-nums">
                    {item.status}
                  </span>
                  <span className="vx-text-subtle text-xs">
                    {isHighlighted ? 'Terakhir terjadi' : item.title}
                  </span>
                </div>
                <p className="vx-text mt-1.5 text-xs font-medium">{item.summary}</p>
                <p className="vx-text-muted mt-1 text-xs leading-relaxed">{item.action}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
