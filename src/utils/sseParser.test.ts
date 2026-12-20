import assert from 'node:assert/strict';
import test from 'node:test';
import { SseFrameParser, extractGeminiEventText } from './sseParser.ts';

test('SseFrameParser handles split chunks, keepalive comments, and multiple events', () => {
  const parser = new SseFrameParser();

  assert.deepEqual(parser.push(': keepalive\n\n'), []);
  assert.deepEqual(parser.push('event: start\nda'), []);

  const first = parser.push('ta: {"model":"gemini-helium"}\n\nevent: delta\ndata: {"text":"Ha');
  assert.equal(first.length, 1);
  assert.equal(first[0].event, 'start');
  assert.deepEqual(first[0].data, { model: 'gemini-helium' });

  const second = parser.push('lo!"}\n\nevent: done\ndata: {"ok":true}\n\n');
  assert.equal(second.length, 2);
  assert.equal(second[0].event, 'delta');
  assert.deepEqual(second[0].data, { text: 'Halo!' });
  assert.equal(second[1].event, 'done');
  assert.deepEqual(second[1].data, { ok: true });
});

test('SseFrameParser normalizes CRLF line endings from proxies', () => {
  const parser = new SseFrameParser();
  const events = parser.push('event: delta\r\ndata: {"text":"Hai"}\r\n\r\n');
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'delta');
  assert.deepEqual(events[0].data, { text: 'Hai' });
});

test('SseFrameParser flushes trailing event without ending double newline', () => {
  const parser = new SseFrameParser();
  assert.deepEqual(parser.push('event: error\ndata: {"code":"TIMEOUT","message":"Habis"}'), []);
  const flushed = parser.flush();
  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].event, 'error');
  assert.equal(flushed[0].data?.code, 'TIMEOUT');
});

test('extractGeminiEventText parses text deltas and upstream error events', () => {
  assert.deepEqual(
    extractGeminiEventText({ event_type: 'step.delta', delta: { type: 'text', text: 'Halo' } }),
    { text: 'Halo' }
  );
  assert.deepEqual(
    extractGeminiEventText({ event_type: 'step.delta', delta: { type: 'thought', text: 'Hmm' } }),
    {}
  );
  assert.deepEqual(
    extractGeminiEventText({ event_type: 'error', error: { status: 429, message: 'Quota' } }),
    { errorMessage: 'Quota', errorStatus: 429 }
  );
});
