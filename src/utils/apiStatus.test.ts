import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeQuotaStatus,
  formatTestedTimestamp,
  GEMINI_ERROR_CATALOG,
  isFreeTierModel,
} from './apiStatus';

test('GEMINI_ERROR_CATALOG covers all required HTTP error codes', () => {
  const codes = GEMINI_ERROR_CATALOG.map((item) => item.status);
  assert.deepEqual(codes, [400, 401, 403, 404, 429, 500]);
});

test('describeQuotaStatus maps all states clearly without fake numbers', () => {
  assert.equal(describeQuotaStatus('available').label, 'Normal');
  assert.equal(describeQuotaStatus('limited').label, 'Terbatas (429)');
  assert.equal(
    describeQuotaStatus('limited', { kind: 'quota_exceeded' }).label,
    'Kuota Habis (429)'
  );
  assert.equal(
    describeQuotaStatus('limited', { kind: 'local_rate_limit' }).label,
    'Batas Lokal (429)'
  );
  assert.equal(
    describeQuotaStatus('limited', { kind: 'rate_limit' }).label,
    'Terbatas (429)'
  );
  assert.equal(describeQuotaStatus('unknown').label, 'Belum terpantau');
  assert.equal(describeQuotaStatus(undefined).label, 'Belum terpantau');
});

test('formatTestedTimestamp handles null and valid timestamps', () => {
  assert.equal(formatTestedTimestamp(null), 'Belum pernah diuji');
  assert.equal(formatTestedTimestamp(undefined), 'Belum pernah diuji');
  const formatted = formatTestedTimestamp(Date.UTC(2026, 5, 10, 8, 30));
  assert.ok(formatted.includes('2026'));
});

test('isFreeTierModel allows only approved free-tier models', () => {
  assert.equal(isFreeTierModel('gemini-helium'), true);
  assert.equal(isFreeTierModel('gemini-3.5-flash-lite'), true);
  assert.equal(isFreeTierModel('gemini-4-carbon'), false);
  assert.equal(isFreeTierModel('gemini-1.5-pro'), false);
});
