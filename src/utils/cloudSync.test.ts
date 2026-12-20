import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cloudRecordToConversation,
  sanitizeConversationForCloud,
  sanitizeFirestoreId,
} from './cloudSync.ts';
import type { Conversation } from '../types/vexx.ts';

test('sanitizeFirestoreId strips unsafe characters and clamps length', () => {
  assert.equal(sanitizeFirestoreId('chat/with spaces!@#$%'), 'chat_with_spaces_____');
  assert.equal(sanitizeFirestoreId('a'.repeat(200)).length, 128);
});

test('sanitizeConversationForCloud strips base64 blobs and bounds messages to 80', () => {
  const conv: Conversation = {
    id: 'chat_123',
    title: 'Judul '.repeat(30),
    mode: 'coding',
    model: 'gemini-helium',
    createdAt: 1000,
    updatedAt: 2000,
    messages: Array.from({ length: 95 }, (_, idx) => ({
      id: `msg_${idx}`,
      role: idx % 2 === 0 ? 'user' : 'assistant',
      content: `Pesan ${idx}`,
      createdAt: 1000 + idx,
      attachments:
        idx === 94
          ? [
              {
                id: 'att_1',
                name: 'foto.png',
                mimeType: 'image/png',
                kind: 'image',
                size: 50000,
                data: 'SUPER_LARGE_BASE64_DATA_DO_NOT_UPLOAD',
                previewUrl: 'data:image/png;base64,XXXX',
              },
            ]
          : undefined,
    })),
  };

  const payload = sanitizeConversationForCloud(conv, 'uid_abc');
  assert.equal(payload.ownerId, 'uid_abc');
  assert.ok(payload.title.length <= 120);
  assert.equal(payload.messages.length, 80);
  const last = payload.messages[payload.messages.length - 1];
  assert.equal('data' in last, false);
  assert.equal('attachments' in last, false);
  assert.deepEqual(last.attachmentNames, ['foto.png']);

  const roundTrip = cloudRecordToConversation(payload);
  assert.equal(roundTrip.id, 'chat_123');
  assert.equal(roundTrip.messages.length, 80);
});

test('sanitizeConversationForCloud preserves pinned flag and expanded modes', () => {
  const conv: Conversation = {
    id: 'chat_pin_1',
    title: 'Terjemahan Resmi',
    mode: 'translator',
    pinned: true,
    model: 'gemini-helium',
    createdAt: 1000,
    updatedAt: 2000,
    messages: [{ id: 'm1', role: 'user', content: 'Halo dunia', createdAt: 1000 }],
  };

  const payload = sanitizeConversationForCloud(conv, 'uid_xyz');
  assert.equal(payload.mode, 'translator');
  assert.equal(payload.pinned, true);

  const restored = cloudRecordToConversation(payload);
  assert.equal(restored.mode, 'translator');
  assert.equal(restored.pinned, true);
});

test('sanitizeConversationForCloud strips generatedImage base64 blobs and keeps safe summary', () => {
  const conv: Conversation = {
    id: 'chat_img_1',
    title: 'Poster Bulan',
    mode: 'general',
    model: 'gemini-helium',
    createdAt: 1000,
    updatedAt: 2000,
    messages: [
      {
        id: 'm_user',
        role: 'user',
        content: 'Poster bulan perak minimalis',
        createdAt: 1000,
        messageKind: 'image',
        imagePrompt: 'Poster bulan perak minimalis',
        imageAspectRatio: '16:9',
      },
      {
        id: 'm_img',
        role: 'assistant',
        content: '',
        createdAt: 1500,
        model: 'gemini-3.1-flash-lite-image',
        messageKind: 'image',
        imagePrompt: 'Poster bulan perak minimalis',
        imageAspectRatio: '16:9',
        generatedImage: {
          prompt: 'Poster bulan perak minimalis',
          model: 'gemini-3.1-flash-lite-image',
          aspectRatio: '16:9',
          mimeType: 'image/png',
          imageDataUrl: 'data:image/png;base64,HUGE_BASE64_IMAGE_BLOB_NEVER_UPLOAD',
          latencyMs: 3200,
        },
      },
    ],
  };

  const payload = sanitizeConversationForCloud(conv, 'uid_img');
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('HUGE_BASE64_IMAGE_BLOB_NEVER_UPLOAD'), false);
  const assistantRecord = payload.messages[1];
  assert.equal(assistantRecord.content, '[Gambar dibuat (16:9): Poster bulan perak minimalis]');
  assert.deepEqual(assistantRecord.attachmentNames, ['image:16:9']);
});
