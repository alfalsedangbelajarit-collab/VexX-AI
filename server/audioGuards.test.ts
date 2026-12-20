import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_AUDIO_MIMES,
  ALLOWED_TTS_VOICES,
  normalizeAudioMimeType,
  verifyMagicBytesForBase64,
} from './securityGuards';
import { resolveSafeTtsLanguage, resolveSafeTtsVoice } from './audioService';

test('verifyMagicBytesForBase64 accepts valid audio/mpeg, audio/wav, and audio/webm headers', () => {
  const id3Mp3 = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x00, 0x00, 0x00]).toString('base64');
  assert.equal(verifyMagicBytesForBase64('audio/mpeg', id3Mp3), true);
  assert.equal(verifyMagicBytesForBase64('audio/mp3', id3Mp3), true);

  const syncMp3 = Buffer.from([0xff, 0xfb, 0x90, 0x64, 0x00, 0x00, 0x00, 0x00]).toString('base64');
  assert.equal(verifyMagicBytesForBase64('audio/mpeg', syncMp3), true);

  const wav = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'binary').toString('base64');
  assert.equal(verifyMagicBytesForBase64('audio/wav', wav), true);
  assert.equal(verifyMagicBytesForBase64('audio/x-wav', wav), true);

  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]).toString('base64');
  assert.equal(verifyMagicBytesForBase64('audio/webm', webm), true);
});

test('verifyMagicBytesForBase64 blocks disguised HTML and mismatched audio headers', () => {
  const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
  assert.equal(verifyMagicBytesForBase64('audio/mpeg', html), false);
  assert.equal(verifyMagicBytesForBase64('audio/wav', html), false);
  assert.equal(verifyMagicBytesForBase64('audio/webm', html), false);

  const webp = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'binary').toString('base64');
  assert.equal(verifyMagicBytesForBase64('audio/wav', webp), false);
});

test('normalizeAudioMimeType and TTS voice/language resolvers enforce allowlists', () => {
  assert.equal(ALLOWED_AUDIO_MIMES.has('audio/mpeg'), true);
  assert.equal(normalizeAudioMimeType('audio/mpeg'), 'audio/mp3');
  assert.equal(normalizeAudioMimeType('audio/x-wav'), 'audio/wav');
  assert.equal(normalizeAudioMimeType('audio/webm'), 'audio/webm');
  assert.equal(normalizeAudioMimeType('audio/ogg'), null);

  assert.equal(ALLOWED_TTS_VOICES.has('Kore'), true);
  assert.equal(resolveSafeTtsVoice('Puck'), 'Puck');
  assert.equal(resolveSafeTtsVoice('unknown-voice'), 'Kore');
  assert.equal(resolveSafeTtsLanguage('en-US'), 'en-US');
  assert.equal(resolveSafeTtsLanguage('xx-YY'), 'id-ID');
});
