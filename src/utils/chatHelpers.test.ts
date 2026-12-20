import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyFileKind,
  exportConversationAsJson,
  exportConversationAsMarkdown,
  exportConversationAsPlainText,
  formatBytes,
  formatRelativeTime,
  generateConversationTitle,
  groupConversationsByDate,
  isSafeHref,
  makeSafeDownloadFilename,
  markdownToPlainText,
  sortAndFilterConversations,
  sortConversationsWithPins,
  validateAttachmentFile,
} from './chatHelpers';
import {
  getFontSizeClass,
  getMoonBackgroundOption,
  getSystemPromptPreset,
  SYSTEM_PROMPT_PRESETS,
} from './config';
import type { Conversation } from '../types/vexx';

test('generateConversationTitle creates concise clean title', () => {
  assert.equal(generateConversationTitle('   ### Jelaskan gravitasi   '), 'Jelaskan gravitasi');
  assert.equal(generateConversationTitle('', true), 'Analisis Lampiran');
  assert.equal(generateConversationTitle('', false), 'Percakapan Baru');

  const longTitle = generateConversationTitle(
    'Buatkan rencana pembelajaran pemrograman TypeScript dari tingkat pemula sampai mahir dalam waktu 30 hari'
  );
  assert.ok(longTitle.endsWith('…'));
  assert.ok(longTitle.length <= 48);
});

test('classifyFileKind and validateAttachmentFile enforce safe types and limits', () => {
  assert.equal(classifyFileKind('photo.png', 'image/png'), 'image');
  assert.equal(classifyFileKind('notes.pdf', 'application/pdf'), 'pdf');
  assert.equal(
    classifyFileKind(
      'proposal.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ),
    'docx'
  );
  assert.equal(classifyFileKind('laporan.xlsx', ''), 'xlsx');
  assert.equal(classifyFileKind('app.tsx', ''), 'text');
  assert.equal(classifyFileKind('malware.exe', 'application/x-msdownload'), null);

  assert.equal(validateAttachmentFile('ok.jpg', 'image/jpeg', 1024, 0).ok, true);
  assert.equal(validateAttachmentFile('ok.docx', '', 2048, 0).ok, true);
  assert.equal(validateAttachmentFile('ok.xlsx', '', 4096, 0).ok, true);
  assert.equal(validateAttachmentFile('huge.png', 'image/png', 12 * 1024 * 1024, 0).ok, false);
  assert.equal(validateAttachmentFile('too-many.txt', 'text/plain', 50, 5).ok, false);
  assert.equal(validateAttachmentFile('script.exe', 'application/octet-stream', 50, 0).ok, false);
});

test('formatBytes and formatRelativeTime produce readable Indonesian labels', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(2 * 1024 * 1024), '2.0 MB');

  const now = 1_700_000_000_000;
  assert.equal(formatRelativeTime(now - 20_000, now), 'Baru saja');
  assert.equal(formatRelativeTime(now - 5 * 60_000, now), '5 mnt lalu');
  assert.equal(formatRelativeTime(now - 3 * 3_600_000, now), '3 jam lalu');
});

test('sortAndFilterConversations sorts newest first and matches content', () => {
  const chats: Conversation[] = [
    {
      id: '1',
      title: 'Belajar Python',
      mode: 'study',
      messages: [{ id: 'm1', role: 'user', content: 'Apa itu list comprehension?', createdAt: 100 }],
      createdAt: 100,
      updatedAt: 100,
      model: 'gemini-helium',
    },
    {
      id: '2',
      title: 'Desain UI Bulan',
      mode: 'general',
      messages: [{ id: 'm2', role: 'user', content: 'Dark silver aesthetic', createdAt: 200 }],
      createdAt: 200,
      updatedAt: 200,
      model: 'gemini-helium',
    },
  ];

  const sorted = sortAndFilterConversations(chats, '');
  assert.equal(sorted[0].id, '2');

  const filtered = sortAndFilterConversations(chats, 'comprehension');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '1');
});

test('markdownToPlainText strips syntax for clean TTS output', () => {
  const md = '## Judul\nHalo **dunia**! Lihat [link](https://example.com) dan `kode`:\n```ts\nconst x = 1;\n```';
  const plain = markdownToPlainText(md);
  assert.ok(!plain.includes('##'));
  assert.ok(!plain.includes('**'));
  assert.ok(!plain.includes('const x = 1'));
  assert.ok(plain.includes('Halo dunia!'));
  assert.ok(plain.includes('link'));
});

test('isSafeHref blocks javascript and data URLs', () => {
  assert.equal(isSafeHref('https://ai.google.dev'), true);
  assert.equal(isSafeHref('mailto:hi@example.com'), true);
  assert.equal(isSafeHref('javascript:alert(1)'), false);
  assert.equal(isSafeHref('data:text/html,<script>alert(1)</script>'), false);
});

test('config helpers return valid defaults', () => {
  assert.equal(getMoonBackgroundOption('eclipse').id, 'eclipse');
  assert.equal(getFontSizeClass('sm').includes('13.5px'), true);
  assert.equal(getFontSizeClass('lg').includes('16.5px'), true);
});

test('sortConversationsWithPins keeps pinned conversations at top', () => {
  const chats: Conversation[] = [
    {
      id: 'older-pinned',
      title: 'Catatan Penting',
      mode: 'general',
      pinned: true,
      messages: [],
      createdAt: 10,
      updatedAt: 100,
      model: 'gemini-helium',
    },
    {
      id: 'newer-unpinned',
      title: 'Chat Baru',
      mode: 'general',
      pinned: false,
      messages: [],
      createdAt: 20,
      updatedAt: 500,
      model: 'gemini-helium',
    },
  ];
  const sorted = sortConversationsWithPins(chats);
  assert.equal(sorted[0].id, 'older-pinned');
  assert.equal(sorted[1].id, 'newer-unpinned');
});

test('exportConversationAsMarkdown, exportConversationAsJson, and makeSafeDownloadFilename work cleanly', () => {
  const conv: Conversation = {
    id: 'c1',
    title: 'Analisis Laporan Q4 / 2026!',
    mode: 'document',
    pinned: true,
    model: 'gemini-helium',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_100_000,
    messages: [
      { id: 'u1', role: 'user', content: 'Tolong ringkas', createdAt: 1_700_000_000_000 },
      { id: 'a1', role: 'assistant', content: 'Berikut ringkasannya.', createdAt: 1_700_000_050_000 },
    ],
  };

  const md = exportConversationAsMarkdown(conv);
  assert.ok(md.includes('# Analisis Laporan Q4 / 2026!'));
  assert.ok(md.includes('## Anda'));
  assert.ok(md.includes('## VexX AI'));

  const parsed = JSON.parse(exportConversationAsJson(conv));
  assert.equal(parsed.pinned, true);
  assert.equal(parsed.mode, 'document');
  assert.equal(parsed.messages.length, 2);

  assert.equal(makeSafeDownloadFilename(conv.title, 'md'), 'analisis-laporan-q4-2026.md');
  assert.equal(makeSafeDownloadFilename('!!!', '.json'), 'vexx-chat.json');
  assert.equal(makeSafeDownloadFilename(conv.title, 'txt'), 'analisis-laporan-q4-2026.txt');

  const txt = exportConversationAsPlainText({
    ...conv,
    messages: [
      {
        id: 'u1',
        role: 'user',
        content: 'Tolong ringkas dokumen ini',
        createdAt: 1_700_000_000_000,
        attachments: [
          {
            id: 'a1',
            name: 'laporan.pdf',
            mimeType: 'application/pdf',
            kind: 'pdf',
            size: 1024,
            data: '',
          },
        ],
      },
      { id: 'a1', role: 'assistant', content: 'Ringkasan siap.', createdAt: 1_700_000_050_000 },
    ],
  });
  assert.ok(txt.includes('Analisis Laporan Q4 / 2026!'));
  assert.ok(txt.includes('[Lampiran: laporan.pdf]'));
  assert.ok(txt.includes('Anda:\n'));
  assert.ok(txt.includes('VexX AI:\nRingkasan siap.'));
});

test('groupConversationsByDate groups pinned, today, yesterday, last7days, and older accurately', () => {
  const nowDate = new Date(2026, 11, 20, 15, 30, 0);
  const now = nowDate.getTime();
  const day = 24 * 60 * 60 * 1000;

  const makeConv = (id: string, updatedAt: number, pinned = false): Conversation => ({
    id,
    title: `Chat ${id}`,
    mode: 'general',
    pinned,
    messages: [],
    createdAt: updatedAt,
    updatedAt,
    model: 'gemini-helium',
  });

  const groups = groupConversationsByDate(
    [
      makeConv('old-pinned', now - 20 * day, true),
      makeConv('today', now - 2 * 60 * 60 * 1000),
      makeConv('yesterday', now - day),
      makeConv('week', now - 4 * day),
      makeConv('older', now - 15 * day),
    ],
    now
  );

  assert.deepEqual(
    groups.map((g) => g.label),
    ['Disematkan', 'Hari ini', 'Kemarin', '7 hari terakhir', 'Lebih lama']
  );
  assert.equal(groups[0].items[0].id, 'old-pinned');
  assert.equal(groups[1].items[0].id, 'today');
  assert.equal(groups[2].items[0].id, 'yesterday');
  assert.equal(groups[3].items[0].id, 'week');
  assert.equal(groups[4].items[0].id, 'older');

  // Empty buckets are omitted
  const onlyToday = groupConversationsByDate([makeConv('t1', now - 1000)], now);
  assert.equal(onlyToday.length, 1);
  assert.equal(onlyToday[0].key, 'today');
});

test('sortAndFilterConversations matches both title and message content case-insensitively', () => {
  const chats: Conversation[] = [
    {
      id: 'a',
      title: 'Rencana Liburan Bali',
      mode: 'general',
      messages: [{ id: 'm1', role: 'user', content: 'Rekomendasi pantai sepi', createdAt: 1 }],
      createdAt: 1,
      updatedAt: 1,
      model: 'gemini-helium',
    },
    {
      id: 'b',
      title: 'Review Kode',
      mode: 'coding',
      messages: [{ id: 'm2', role: 'assistant', content: 'Gunakan useMemo dengan bijak', createdAt: 2 }],
      createdAt: 2,
      updatedAt: 2,
      model: 'gemini-helium',
    },
  ];
  assert.deepEqual(sortAndFilterConversations(chats, 'BALI').map((c) => c.id), ['a']);
  assert.deepEqual(sortAndFilterConversations(chats, 'usememo').map((c) => c.id), ['b']);
  assert.deepEqual(sortAndFilterConversations(chats, 'tidak-ada'), []);
});

test('SYSTEM_PROMPT_PRESETS provides all required Indonesian presets', () => {
  assert.deepEqual(
    SYSTEM_PROMPT_PRESETS.map((p) => p.label),
    ['Umum', 'Penerjemah', 'Penulis Dokumen', 'Brainstorm']
  );
  assert.equal(getSystemPromptPreset('translator')?.label, 'Penerjemah');
  assert.equal(getSystemPromptPreset('custom'), undefined);
});
