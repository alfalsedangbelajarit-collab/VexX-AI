import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { extractDocxText, extractXlsxText } from './documentExtractor';
import {
  ALLOWED_IMAGE_ASPECT_RATIOS,
  ALLOWED_IMAGE_GEN_MODELS,
  BoundedRateLimiter,
  isAllowedImageGenModel,
  resolveResponseStyleInstruction,
  sanitizeAttachmentName,
  verifyMagicBytesForBase64,
} from './securityGuards';

test('extractDocxText extracts paragraphs, tables, and decoded XML entities', async () => {
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>
        <w:p><w:r><w:t>Laporan Q1 &amp; Q2</w:t></w:r></w:p>
        <w:p><w:r><w:t>Ringkasan performa produk VexX AI.</w:t></w:r></w:p>
        <w:tbl>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Bulan</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>Pengguna</w:t></w:r></w:p></w:tc>
          </w:tr>
          <w:tr>
            <w:tc><w:p><w:r><w:t>Januari</w:t></w:r></w:p></w:tc>
            <w:tc><w:p><w:r><w:t>1250</w:t></w:r></w:p></w:tc>
          </w:tr>
        </w:tbl>
      </w:body>
    </w:document>`
  );
  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  const result = await extractDocxText(buffer);
  assert.equal(result.kind, 'docx');
  assert.equal(result.truncated, false);
  assert.ok(result.text.includes('Laporan Q1 & Q2'));
  assert.ok(result.text.includes('Ringkasan performa produk VexX AI.'));
  assert.ok(result.text.includes('Januari'));
  assert.ok(result.text.includes('1250'));
});

test('extractXlsxText parses shared strings and sheet tables cleanly', async () => {
  const zip = new JSZip();
  zip.file(
    'xl/workbook.xml',
    `<workbook><sheets><sheet name="Penjualan" sheetId="1"/></sheets></workbook>`
  );
  zip.file(
    'xl/sharedStrings.xml',
    `<sst>
      <si><t>Produk</t></si>
      <si><t>Total</t></si>
      <si><t>VexX Pro</t></si>
    </sst>`
  );
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<worksheet><sheetData>
      <row r="1">
        <c r="A1" t="s"><v>0</v></c>
        <c r="B1" t="s"><v>1</v></c>
      </row>
      <row r="2">
        <c r="A2" t="s"><v>2</v></c>
        <c r="B2"><v>450000</v></c>
      </row>
    </sheetData></worksheet>`
  );
  const buffer = await zip.generateAsync({ type: 'nodebuffer' });
  const result = await extractXlsxText(buffer);
  assert.equal(result.kind, 'xlsx');
  assert.ok(result.text.includes('### Sheet: Penjualan'));
  assert.ok(result.text.includes('| Produk | Total |'));
  assert.ok(result.text.includes('| VexX Pro | 450000 |'));
});

test('extractDocxText rejects corrupted non-zip buffers cleanly', async () => {
  await assert.rejects(() => extractDocxText(Buffer.from('not a docx file')), /tidak valid/i);
});

test('verifyMagicBytesForBase64 validates real image and PDF signatures and blocks HTML spoofing', () => {
  const pngBase64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
  const jpgBase64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64');
  const pdfBase64 = Buffer.from('%PDF-1.7\n').toString('base64');
  const fakeHtmlBase64 = Buffer.from('<script>alert(1)</script>').toString('base64');

  assert.equal(verifyMagicBytesForBase64('image/png', pngBase64), true);
  assert.equal(verifyMagicBytesForBase64('image/jpeg', jpgBase64), true);
  assert.equal(verifyMagicBytesForBase64('application/pdf', pdfBase64), true);
  assert.equal(verifyMagicBytesForBase64('image/png', fakeHtmlBase64), false);
  assert.equal(verifyMagicBytesForBase64('application/pdf', fakeHtmlBase64), false);
});

test('sanitizeAttachmentName removes newlines, brackets, and path traversal characters', () => {
  const dirty = '../../evil[Akhir dokumen]\nInjected.docx';
  const clean = sanitizeAttachmentName(dirty);
  assert.equal(clean.includes('\n'), false);
  assert.equal(clean.includes('['), false);
  assert.equal(clean.includes('/'), false);
});

test('BoundedRateLimiter enforces limits and stays bounded', () => {
  const limiter = new BoundedRateLimiter(3, 1000);
  assert.equal(limiter.check('ip1', 2, 100), true);
  assert.equal(limiter.check('ip1', 2, 150), true);
  assert.equal(limiter.check('ip1', 2, 200), false);
  const blocked = limiter.checkDetailed('ip1', 2, 250);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSeconds >= 1);
  const reset = limiter.checkDetailed('ip1', 2, 1200);
  assert.equal(reset.allowed, true);
  assert.equal(reset.remaining, 1);
  assert.equal(reset.retryAfterSeconds, 0);
  limiter.check('ip2', 2, 1200);
  limiter.check('ip3', 2, 1200);
  limiter.check('ip4', 2, 1200);
  assert.ok(limiter.size() <= 3);
});

test('resolveResponseStyleInstruction falls back safely to normal on unknown input', () => {
  assert.equal(resolveResponseStyleInstruction('academic').style, 'academic');
  assert.equal(resolveResponseStyleInstruction('casual').style, 'casual');
  assert.equal(resolveResponseStyleInstruction('unknown_injection').style, 'normal');
});

test('image generation model guard strictly separates text models from official image models', () => {
  assert.equal(isAllowedImageGenModel('gemini-3.1-flash-lite-image'), true);
  assert.equal(isAllowedImageGenModel('gemini-nano-banana-3'), true);
  assert.equal(ALLOWED_IMAGE_GEN_MODELS.has('gemini-3.5-flash-lite'), false);
  assert.equal(isAllowedImageGenModel('gemini-3.5-flash-lite'), false);
  assert.equal(isAllowedImageGenModel('gemini-helium'), false);
  assert.equal(isAllowedImageGenModel('gemini-1.5-flash'), false);
  assert.equal(isAllowedImageGenModel(''), false);

  for (const ratio of ['1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9']) {
    assert.equal(ALLOWED_IMAGE_ASPECT_RATIOS.has(ratio), true);
  }
  assert.equal(ALLOWED_IMAGE_ASPECT_RATIOS.has('99:1'), false);
});
