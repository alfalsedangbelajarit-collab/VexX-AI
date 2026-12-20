export interface ApiErrorReference {
  status: number;
  title: string;
  code: string;
  summary: string;
  action: string;
}

export const GEMINI_ERROR_CATALOG: ApiErrorReference[] = [
  {
    status: 400,
    title: 'Invalid Request',
    code: 'INVALID_REQUEST',
    summary: 'Format prompt, parameter model, atau lampiran tidak sesuai.',
    action: 'Periksa kembali isi pesan, ukuran file, atau pastikan model diizinkan pada Free Mode.',
  },
  {
    status: 401,
    title: 'Unauthorized',
    code: 'UNAUTHORIZED',
    summary: 'Kunci API tidak valid atau tidak terotorisasi oleh Google AI Studio.',
    action: 'Perbarui GEMINI_API_KEY di panel Settings > Secrets.',
  },
  {
    status: 403,
    title: 'Permission Denied',
    code: 'PERMISSION_DENIED',
    summary: 'Kunci API tidak memiliki izin untuk mengakses model ini.',
    action: 'Pastikan kunci aktif dan berasal dari proyek Google AI Studio yang benar.',
  },
  {
    status: 404,
    title: 'Model Not Found',
    code: 'MODEL_NOT_FOUND',
    summary: 'ID model yang dipilih tidak tersedia atau sudah dihentikan.',
    action: 'Muat ulang daftar model di Model Manager lalu pilih Gemini Helium atau Gemini 3.5 Flash Lite.',
  },
  {
    status: 429,
    title: 'Rate Limit / Quota Exceeded',
    code: 'RATE_LIMIT',
    summary: 'Batas kecepatan permintaan atau kuota API (429 / RESOURCE_EXHAUSTED) tercapai.',
    action: 'Tunggu waktu Retry-After / reset kuota. VexX AI tidak mengganti API Key maupun model secara otomatis.',
  },
  {
    status: 500,
    title: 'Internal Server Error',
    code: 'INTERNAL_SERVER_ERROR',
    summary: 'Gangguan sementara pada server atau layanan Gemini upstream.',
    action: 'Uji ulang koneksi setelah beberapa saat.',
  },
];

export function describeQuotaStatus(
  status: 'unknown' | 'available' | 'limited' | undefined,
  limitInfo?: {
    kind: 'rate_limit' | 'quota_exceeded' | 'local_rate_limit';
    retryAfterSeconds?: number | null;
    attempts?: number;
    maxAttempts?: number;
  } | null
): {
  label: string;
  detail: string;
} {
  switch (status) {
    case 'available':
      return {
        label: 'Normal',
        detail: 'Permintaan terakhir berhasil tanpa hambatan kuota.',
      };
    case 'limited':
      if (limitInfo?.kind === 'quota_exceeded') {
        return {
          label: 'Kuota Habis (429)',
          detail: 'Kuota Gemini API habis (RESOURCE_EXHAUSTED). Periksa kuota di Google AI Studio. Key/model tidak diubah otomatis.',
        };
      }
      if (limitInfo?.kind === 'local_rate_limit') {
        return {
          label: 'Batas Lokal (429)',
          detail: 'Permintaan dikirim terlalu cepat. Tunggu sebentar sebelum mengirim kembali.',
        };
      }
      return {
        label: 'Terbatas (429)',
        detail: 'Batas kecepatan permintaan (RESOURCE_EXHAUSTED) sementara tercapai. Key dan model tidak diubah otomatis.',
      };
    default:
      return {
        label: 'Belum terpantau',
        detail: 'Status kuota diperbarui otomatis setelah pengujian koneksi atau chat nyata.',
      };
  }
}

export function formatTestedTimestamp(timestamp?: number | null): string {
  if (!timestamp) return 'Belum pernah diuji';
  return new Date(timestamp).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function isFreeTierModel(modelId: string): boolean {
  const normalized = modelId.trim().toLowerCase();
  return normalized === 'gemini-helium' || normalized === 'gemini-3.5-flash-lite';
}
