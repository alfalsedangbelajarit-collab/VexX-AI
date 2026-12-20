import type {
  AssistantModeId,
  FontSizeOption,
  GeminiModelOption,
  GeminiTtsVoiceId,
  MoonBackgroundId,
  ResponseStyleId,
  SystemPromptPresetId,
  UserPreferences,
} from '../types/vexx';

export const APP_NAME = 'VexX AI';
export const APP_TAGLINE = 'Lunar Intelligence Assistant';

export const DEFAULT_MODELS: GeminiModelOption[] = [
  {
    id: 'gemini-helium',
    name: 'Gemini Helium',
    description:
      'Cepat, cerdas, dan multimodal untuk percakapan umum, coding, analisis gambar, dan dokumen.',
    tier: 'Free Tier',
    multimodal: true,
    freeTierEligible: true,
    supportsText: true,
    supportsImage: true,
    supportsPdf: true,
    recommended: true,
    source: 'curated',
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash Lite',
    description:
      'Sangat ringan dan responsif dengan latensi rendah untuk pertanyaan cepat dan ringkasan.',
    tier: 'Free Tier',
    multimodal: true,
    freeTierEligible: true,
    supportsText: true,
    supportsImage: true,
    supportsPdf: true,
    recommended: false,
    source: 'curated',
  },
];

export const RESPONSE_STYLES: Array<{
  id: ResponseStyleId;
  label: string;
  description: string;
}> = [
  { id: 'normal', label: 'Normal', description: 'Natural, adaptif, dan seimbang' },
  { id: 'concise', label: 'Singkat', description: 'Langsung ke inti, padat 1–4 kalimat' },
  { id: 'detailed', label: 'Detail', description: 'Menyeluruh, contoh & langkah jelas' },
  { id: 'professional', label: 'Profesional', description: 'Formal, rapi, dan objektif' },
  { id: 'casual', label: 'Santai', description: 'Akrab, ringan, dan mudah dicerna' },
  { id: 'academic', label: 'Akademik', description: 'Sistematis, presisi, & bernalar ilmiah' },
];

export interface SystemPromptPreset {
  id: Exclude<SystemPromptPresetId, 'custom'>;
  label: string;
  description: string;
  instruction: string;
}

export const SYSTEM_PROMPT_PRESETS: SystemPromptPreset[] = [
  {
    id: 'general',
    label: 'Umum',
    description: 'Seimbang, natural, dan adaptif untuk berbagai pertanyaan harian.',
    instruction:
      'Jawab secara natural, jelas, dan langsung ke inti. Sesuaikan kedalaman penjelasan dengan kompleksitas pertanyaan pengguna.',
  },
  {
    id: 'translator',
    label: 'Penerjemah',
    description: 'Terjemahan alami lintas bahasa dengan menjaga konteks & nuansa.',
    instruction:
      'Bertindak sebagai penerjemah profesional. Berikan terjemahan yang alami, tepat konteks, dan tidak kaku. Tambahkan catatan nuansa singkat hanya jika penting.',
  },
  {
    id: 'document_writer',
    label: 'Penulis Dokumen',
    description: 'Struktur rapi untuk laporan, proposal, artikel, dan email resmi.',
    instruction:
      'Bertindak sebagai penulis dan editor dokumen profesional. Susun tulisan dengan struktur jelas, alur logis, diksi efektif, dan siap pakai.',
  },
  {
    id: 'brainstorm',
    label: 'Brainstorm',
    description: 'Eksplorasi ide kreatif, opsi beragam, dan sudut pandang segar.',
    instruction:
      'Bertindak sebagai partner brainstorming strategis dan kreatif. Berikan beberapa opsi ide yang berbeda beserta alasan singkat, lalu bantu memilih yang paling kuat.',
  },
];

export function getSystemPromptPreset(id?: SystemPromptPresetId): SystemPromptPreset | undefined {
  if (!id || id === 'custom') return undefined;
  return SYSTEM_PROMPT_PRESETS.find((p) => p.id === id);
}

export const VOICE_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;

export const GEMINI_TTS_VOICES: Array<{
  id: GeminiTtsVoiceId;
  label: string;
  description: string;
}> = [
  { id: 'Kore', label: 'Kore', description: 'Jernih & seimbang (default)' },
  { id: 'Zephyr', label: 'Zephyr', description: 'Halus, tenang & natural' },
  { id: 'Puck', label: 'Puck', description: 'Cerah & ekspresif' },
  { id: 'Charon', label: 'Charon', description: 'Dalam & berwibawa' },
  { id: 'Fenrir', label: 'Fenrir', description: 'Tegas & dinamis' },
];

export interface MoonBackgroundOption {
  id: MoonBackgroundId;
  label: string;
  description: string;
  imageUrl: string;
  isOrb?: boolean;
}

export const MOON_BACKGROUNDS: MoonBackgroundOption[] = [
  {
    id: 'full',
    label: 'Silver Full Moon',
    description: 'Bulan purnama realistis dengan rotasi lambat dan cahaya perak.',
    imageUrl: '/src/assets/images/moon_silver_full_1797681505678.jpg',
    isOrb: true,
  },
  {
    id: 'crescent',
    label: 'Crescent Drift',
    description: 'Bulan sabit perak di langit luar angkasa gelap yang tenang.',
    imageUrl: '/src/assets/images/moon_bg_crescent_1797681505055.jpg',
  },
  {
    id: 'eclipse',
    label: 'Eclipse Corona',
    description: 'Gerhana bulan dengan cincin korona metalik platinum.',
    imageUrl: '/src/assets/images/moon_bg_eclipse_1797681504165.jpg',
  },
  {
    id: 'horizon',
    label: 'Lunar Horizon',
    description: 'Cakrawala kawah bulan dari orbit rendah yang futuristik.',
    imageUrl: '/src/assets/images/moon_bg_horizon_1797681503865.jpg',
  },
];

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'dark',
  moonBackground: 'full',
  model: 'gemini-helium',
  fontSize: 'md',
  voiceLanguage: 'id-ID',
  voiceName: 'Kore',
  voiceRate: 1,
  responseStyle: 'normal',
  autoScroll: true,
  showParticles: true,
  thinkingPreset: 'medium',
  customInstruction: '',
  systemPromptPresetId: 'general',
  sidebarCollapsed: false,
  responseLanguage: 'auto',
};

export interface AssistantModeConfig {
  id: AssistantModeId;
  title: string;
  shortTitle: string;
  subtitle: string;
  placeholder: string;
  systemInstruction: string;
  prompts: Array<{ title: string; text: string }>;
}

export const ASSISTANT_MODES: Record<AssistantModeId, AssistantModeConfig> = {
  general: {
    id: 'general',
    title: 'VexX AI Chat',
    shortTitle: 'Chat',
    subtitle: 'What can I help you with today?',
    placeholder: 'Tanyakan apa saja ke VexX AI...',
    systemInstruction: '',
    prompts: [
      {
        title: 'Jelaskan konsep',
        text: 'Jelaskan cara kerja komputasi kuantum dengan analogi sederhana dalam Bahasa Indonesia.',
      },
      {
        title: 'Ide website',
        text: 'Buatkan 3 konsep website portofolio modern beserta struktur halaman dan palet warnanya.',
      },
      {
        title: 'Tulis artikel',
        text: 'Tulis artikel singkat tentang bagaimana AI membantu produktivitas pelajar dan kreator.',
      },
      {
        title: 'Bantu coding',
        text: 'Buatkan komponen React TypeScript untuk kartu harga responsif dengan Tailwind CSS.',
      },
    ],
  },
  image: {
    id: 'image',
    title: 'Image Analysis',
    shortTitle: 'Image Analysis',
    subtitle: 'Unggah foto, screenshot, atau grafik untuk analisis visual & OCR.',
    placeholder: 'Unggah atau tempel gambar (Ctrl+V), lalu tanyakan isinya...',
    systemInstruction:
      'Fokus pada analisis visual multimodal yang teliti: jelaskan objek utama, baca dan transkripsi teks yang terlihat (OCR), analisis tata letak screenshot jika ada, dan jawab pertanyaan spesifik secara terstruktur.',
    prompts: [
      {
        title: 'Ekstrak teks (OCR)',
        text: 'Baca dan salin seluruh teks yang ada di dalam gambar ini secara rapi.',
      },
      {
        title: 'Jelaskan objek',
        text: 'Identifikasi dan jelaskan objek utama, warna, serta konteks yang terlihat pada foto ini.',
      },
      {
        title: 'Review screenshot UI',
        text: 'Analisis screenshot tampilan aplikasi ini dan berikan 3 saran perbaikan UX yang praktis.',
      },
      {
        title: 'Ringkas grafik / tabel',
        text: 'Jelaskan tren utama dan angka penting yang terlihat dalam gambar grafik atau tabel ini.',
      },
    ],
  },
  coding: {
    id: 'coding',
    title: 'Coding Assistant',
    shortTitle: 'Coding Assistant',
    subtitle: 'Arsitektur kode, debugging, optimasi, dan berbagai bahasa pemrograman.',
    placeholder: 'Tempel kode, error log, atau jelaskan fitur yang ingin dibuat...',
    systemInstruction:
      'Berperan sebagai senior software engineer. Berikan kode bersih, modular, aman, bebas bug, gunakan sintaks modern sesuai bahasa yang diminta, dan sertakan penjelasan singkat mengapa solusi tersebut tepat.',
    prompts: [
      {
        title: 'Debug error',
        text: 'Bantu cari penyebab error "Cannot read properties of undefined (reading map)" di React dan cara mengatasinya.',
      },
      {
        title: 'Buat REST API',
        text: 'Buatkan contoh endpoint Express.js TypeScript dengan validasi input dan error handling yang rapi.',
      },
      {
        title: 'Optimasi algoritma',
        text: 'Jelaskan perbedaan kompleksitas O(n), O(n log n), dan O(n²) beserta contoh kasus nyata.',
      },
      {
        title: 'Android WebView',
        text: 'Bagaimana langkah membungkus aplikasi web React + Vite menjadi APK Android dengan Capacitor?',
      },
    ],
  },
  study: {
    id: 'study',
    title: 'Study Assistant',
    shortTitle: 'Study Assistant',
    subtitle: 'Penjelasan materi, langkah matematika, rangkuman, dan latihan soal.',
    placeholder: 'Tulis materi pelajaran, soal matematika, atau unggah catatan...',
    systemInstruction:
      'Berperan sebagai tutor sabar dan sistematis. Jelaskan konsep dari dasar, gunakan contoh konkret, selesaikan hitungan matematika langkah demi langkah, lalu tawarkan 1 pertanyaan latihan singkat di akhir bila relevan.',
    prompts: [
      {
        title: 'Langkah matematika',
        text: 'Selesaikan persamaan kuadrat 2x² - 5x - 3 = 0 lengkap dengan langkah demi langkah.',
      },
      {
        title: 'Ringkas materi',
        text: 'Buatkan rangkuman poin penting tentang proses fotosintesis dan reaksi terang vs gelap.',
      },
      {
        title: 'Latihan kuis',
        text: 'Buat 5 soal pilihan ganda tentang sejarah kemerdekaan Indonesia lengkap dengan kunci jawaban.',
      },
      {
        title: 'Rencana belajar',
        text: 'Susun jadwal belajar 7 hari untuk memahami dasar Python dari nol.',
      },
    ],
  },
  writing: {
    id: 'writing',
    title: 'Writing Assistant',
    shortTitle: 'Writing Assistant',
    subtitle: 'Artikel, dokumen, email profesional, copywriting, dan penyuntingan teks.',
    placeholder: 'Tulis draf, topik artikel, atau teks yang ingin disunting...',
    systemInstruction:
      'Berperan sebagai editor dan penulis profesional. Perhatikan kejelasan, alur paragraf, diksi yang natural (bukan terjemahan kaku), dan tawarkan variasi nada bila diminta.',
    prompts: [
      {
        title: 'Tulis email profesional',
        text: 'Buatkan email lamaran kerja yang sopan, singkat, dan meyakinkan untuk posisi Frontend Developer.',
      },
      {
        title: 'Artikel & outline',
        text: 'Buatkan artikel ringkas tentang dampak teknologi cloud pada bisnis kecil di Indonesia.',
      },
      {
        title: 'Buat prompt AI',
        text: 'Rancangkan prompt terstruktur untuk membuat rencana konten media sosial selama 30 hari.',
      },
      {
        title: 'Sunting & perhalus',
        text: 'Perbaiki tata bahasa dan alur teks agar lebih ringkas, jelas, dan mudah dibaca.',
      },
    ],
  },
  translator: {
    id: 'translator',
    title: 'AI Translator',
    shortTitle: 'AI Translator',
    subtitle: 'Terjemahan natural multibahasa dengan konteks budaya yang tepat.',
    placeholder: 'Masukkan teks dan bahasa tujuan (mis. "Ke Inggris formal: ...")...',
    systemInstruction:
      'Berperan sebagai penerjemah profesional multibahasa. Hasilkan terjemahan yang alami, sesuai konteks, dan tidak kaku. Jika pengguna tidak menyebut bahasa tujuan, terjemahkan Indonesia ↔ Inggris. Sertakan catatan nuansa singkat hanya jika penting.',
    prompts: [
      {
        title: 'Indonesia → Inggris formal',
        text: 'Terjemahkan ke Bahasa Inggris profesional: "Mohon maaf atas keterlambatan balasan kami. Berikut kami lampirkan pembaruan proyek terbaru."',
      },
      {
        title: 'Inggris → Indonesia natural',
        text: 'Terjemahkan ke Bahasa Indonesia yang santai namun rapi: "We are thrilled to ship this update after months of listening to your feedback."',
      },
      {
        title: 'Bahasa Jepang sopan',
        text: 'Bagaimana cara mengucapkan "Terima kasih atas bantuannya hari ini" dalam Bahasa Jepang sopan (keigo) beserta cara bacanya?',
      },
      {
        title: 'Cek nuansa istilah',
        text: 'Jelaskan perbedaan nuansa penggunaan kata "however", "nevertheless", dan "even though" dalam tulisan akademik.',
      },
    ],
  },
  document: {
    id: 'document',
    title: 'Document Assistant',
    shortTitle: 'Document Assistant',
    subtitle: 'Unggah PDF, DOCX, XLSX, CSV, atau TXT untuk dirangkum dan dianalisis.',
    placeholder: 'Unggah dokumen (PDF, DOCX, XLSX, CSV, TXT) lalu ajukan pertanyaan...',
    systemInstruction:
      'Berperan sebagai analis dokumen yang teliti. Jawab berdasarkan isi dokumen yang benar-benar dilampirkan, sebutkan fakta/angka penting apa adanya, jangan mengarang isi yang tidak ada dalam file, dan buat ringkasan poin penting yang mudah dipindai.',
    prompts: [
      {
        title: 'Ringkas dokumen',
        text: 'Rangkum isi dokumen yang saya lampirkan menjadi ringkasan eksekutif singkat dan jelas.',
      },
      {
        title: 'Poin penting & aksi',
        text: 'Ekstrak 5–7 poin penting serta daftar tindak lanjut dari dokumen ini.',
      },
      {
        title: 'Analisis data tabel',
        text: 'Analisis baris dan angka penting pada spreadsheet/CSV ini dan soroti temuan utamanya.',
      },
      {
        title: 'Jelaskan istilah teknis',
        text: 'Jelaskan bagian atau istilah teknis yang sulit dipahami dalam dokumen ini dengan bahasa sederhana.',
      },
    ],
  },
  brainstorm: {
    id: 'brainstorm',
    title: 'AI Brainstorming',
    shortTitle: 'AI Brainstorming',
    subtitle: 'Eksplorasi ide kreatif, strategi produk, konten, dan pemecahan masalah.',
    placeholder: 'Ceritakan topik atau tantangan yang ingin dieksplorasi idenya...',
    systemInstruction:
      'Berperan sebagai partner brainstorming kreatif dan strategis. Tawarkan ide yang beragam (mulai dari praktis hingga berani), sertakan alasan singkat tiap ide, dan bantu pengguna mempersempit opsi terbaik.',
    prompts: [
      {
        title: 'Ide produk digital',
        text: 'Bantu brainstorm 5 ide aplikasi produktivitas mobile yang unik untuk pelajar dan pekerja kreatif di Indonesia.',
      },
      {
        title: 'Konsep konten 1 minggu',
        text: 'Buatkan 7 ide konten edukasi singkat bertema teknologi dan AI untuk TikTok/Reels.',
      },
      {
        title: 'Nama brand & tagline',
        text: 'Sarankan 6 nama brand modern dan tagline singkat untuk layanan kopi lokal minimalis.',
      },
      {
        title: 'Strategi proyek',
        text: 'Saya ingin membangun portofolio developer dalam 14 hari. Bantu pecah menjadi ide proyek dan milestone realistis.',
      },
    ],
  },
};

export interface ExploreCategory {
  id: string;
  category: string;
  title: string;
  description: string;
  mode: AssistantModeId;
  actionView?: 'image-studio';
  samplePrompt: string;
  capabilities: string[];
}

export const EXPLORE_ASSISTANTS: ExploreCategory[] = [
  {
    id: 'exp-coding',
    category: 'Rekayasa',
    title: 'AI Coding Assistant',
    description: 'Bantu menulis, men-debug, meninjau, dan mengoptimalkan kode lintas bahasa pemrograman.',
    mode: 'coding',
    samplePrompt: 'Berikan checklist praktis untuk melakukan code review pada aplikasi React TypeScript modern.',
    capabilities: ['Debug error', 'REST API', 'Refactor', 'Android APK'],
  },
  {
    id: 'exp-study',
    category: 'Akademik',
    title: 'AI Study Assistant',
    description: 'Jelaskan materi pelajaran, selesaikan matematika langkah demi langkah, dan buat kuis latihan.',
    mode: 'study',
    samplePrompt: 'Jelaskan konsep turunan (derivative) dalam kalkulus dengan contoh kehidupan sehari-hari.',
    capabilities: ['Matematika', 'Ringkasan', 'Kuis latihan', 'Rencana belajar'],
  },
  {
    id: 'exp-writing',
    category: 'Penulisan',
    title: 'AI Writing Assistant',
    description: 'Susun artikel, email profesional, proposal, copywriting, serta rapikan alur dan ejaan.',
    mode: 'writing',
    samplePrompt: 'Buatkan outline artikel 800 kata tentang cara belajar efektif di era AI.',
    capabilities: ['Artikel', 'Email formal', 'Copywriting', 'Penyuntingan'],
  },
  {
    id: 'exp-translator',
    category: 'Bahasa',
    title: 'AI Translator',
    description: 'Terjemahkan Indonesia, Inggris, Jepang, Korea, Arab, dan lainnya dengan nuansa alami.',
    mode: 'translator',
    samplePrompt: 'Terjemahkan ke Bahasa Inggris profesional: "Terima kasih atas kerja samanya. Kami menantikan diskusi selanjutnya minggu depan."',
    capabilities: ['Multibahasa', 'Konteks formal', 'Bahasa santai', 'Nuansa istilah'],
  },
  {
    id: 'exp-document',
    category: 'Dokumen',
    title: 'AI Document Assistant',
    description: 'Unggah PDF, DOCX, XLSX, CSV, atau TXT untuk dirangkum, diekstrak, dan ditanya isinya.',
    mode: 'document',
    samplePrompt: 'Apa format dokumen yang didukung dan bagaimana cara terbaik merangkum laporan panjang di VexX AI?',
    capabilities: ['PDF', 'DOCX & XLSX', 'CSV & TXT', 'Ringkasan poin'],
  },
  {
    id: 'exp-image',
    category: 'Visual',
    title: 'AI Image Assistant',
    description: 'Analisis foto, screenshot, OCR teks dalam gambar — atau buat gambar baru di Image Studio.',
    mode: 'image',
    actionView: 'image-studio',
    samplePrompt: 'Apa saja informasi yang bisa kamu ekstrak dari screenshot dashboard analitik?',
    capabilities: ['OCR teks', 'Analisis foto', 'Cek UI', 'Generate gambar'],
  },
  {
    id: 'exp-brainstorm',
    category: 'Kreatif',
    title: 'AI Brainstorming',
    description: 'Hasilkan ide produk, nama brand, konsep konten, dan strategi proyek secara terarah.',
    mode: 'brainstorm',
    samplePrompt: 'Bantu brainstorm 5 ide aplikasi produktivitas mobile yang unik untuk pelajar di Indonesia.',
    capabilities: ['Ide produk', 'Nama brand', 'Konten kreatif', 'Strategi'],
  },
];

export const VOICE_LANGUAGES = [
  { code: 'id-ID', label: 'Bahasa Indonesia' },
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'ja-JP', label: '日本語 (Japanese)' },
  { code: 'ko-KR', label: '한국어 (Korean)' },
  { code: 'ar-SA', label: 'العربية (Arabic)' },
] as const;

export function getFontSizeClass(size: FontSizeOption): string {
  switch (size) {
    case 'sm':
      return 'text-[13.5px] leading-[1.6]';
    case 'lg':
      return 'text-[16.5px] leading-[1.7]';
    default:
      return 'text-[15px] leading-[1.65]';
  }
}

export function getMoonBackgroundOption(id: MoonBackgroundId): MoonBackgroundOption {
  return MOON_BACKGROUNDS.find((m) => m.id === id) ?? MOON_BACKGROUNDS[0];
}
