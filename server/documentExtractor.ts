import JSZip from 'jszip';

export interface ExtractedDocumentResult {
  kind: 'docx' | 'xlsx' | 'csv' | 'text';
  text: string;
  truncated: boolean;
  stats: {
    characters: number;
    sections: number;
  };
}

const MAX_ZIP_BYTES = 10 * 1024 * 1024; // 10 MB compressed input
const MAX_XML_ENTRY_BYTES = 8 * 1024 * 1024; // 8 MB per extracted XML entry (zip-bomb guard)
const MAX_OUTPUT_CHARS = 120_000;
const MAX_SHEETS = 12;
const MAX_ROWS_PER_SHEET = 600;
const MAX_COLS_PER_ROW = 40;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);/g, (_m, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function stripTags(xml: string): string {
  return decodeXmlEntities(xml.replace(/<[^>]+>/g, ''));
}

async function readZipEntrySafe(zip: JSZip, entryPath: string): Promise<string | null> {
  const file = zip.file(entryPath);
  if (!file) return null;
  const bytes = await file.async('uint8array');
  if (bytes.byteLength > MAX_XML_ENTRY_BYTES) {
    throw new Error('Ukuran konten dokumen setelah diekstrak melebihi batas keamanan (8 MB).');
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

/**
 * Extract readable text (paragraphs, line breaks, and tables) from a DOCX buffer.
 */
export async function extractDocxText(buffer: Buffer): Promise<ExtractedDocumentResult> {
  if (buffer.byteLength > MAX_ZIP_BYTES) {
    throw new Error('Ukuran file DOCX melebihi batas 10 MB.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('File DOCX tidak valid atau rusak (bukan arsip OpenXML).');
  }

  const docXml = await readZipEntrySafe(zip, 'word/document.xml');
  if (!docXml) {
    throw new Error('Isi dokumen (word/document.xml) tidak ditemukan di dalam file DOCX.');
  }

  const paragraphs: string[] = [];
  // Normalize paragraph, table cell, and break boundaries before stripping tags
  const normalized = docXml
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<w:cr\b[^>]*\/>/g, '\n')
    .replace(/<\/w:tc>/g, ' | ')
    .replace(/<\/w:tr>/g, '\n')
    .replace(/<\/w:p>/g, '\n');

  const lines = normalized.split('\n');
  for (const rawLine of lines) {
    const cleaned = stripTags(rawLine).replace(/[ \t]+/g, ' ').replace(/\|\s*$/g, '').trim();
    if (cleaned) {
      paragraphs.push(cleaned);
    }
  }

  // Optional headers/footnotes if compact
  for (const extraPath of ['word/footnotes.xml', 'word/endnotes.xml']) {
    if (paragraphs.join('\n').length >= MAX_OUTPUT_CHARS) break;
    const extraXml = await readZipEntrySafe(zip, extraPath).catch(() => null);
    if (!extraXml) continue;
    const text = stripTags(extraXml.replace(/<\/w:p>/g, '\n')).trim();
    if (text) {
      paragraphs.push(`\n--- Catatan (${extraPath.includes('foot') ? 'Footnote' : 'Endnote'}) ---\n${text}`);
    }
  }

  const joined = paragraphs.join('\n\n').trim();
  const truncated = joined.length > MAX_OUTPUT_CHARS;
  const output = truncated ? joined.slice(0, MAX_OUTPUT_CHARS) : joined;

  return {
    kind: 'docx',
    text: output,
    truncated,
    stats: {
      characters: output.length,
      sections: paragraphs.length,
    },
  };
}

function columnLettersToIndex(ref: string): number {
  const letters = ref.replace(/[0-9$]/g, '').toUpperCase();
  if (!letters) return -1;
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return index - 1;
}

function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const items: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let match: RegExpExecArray | null;
  while ((match = siRegex.exec(xml)) !== null) {
    const tParts: string[] = [];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tMatch: RegExpExecArray | null;
    while ((tMatch = tRegex.exec(match[1])) !== null) {
      tParts.push(decodeXmlEntities(tMatch[1]));
    }
    items.push(tParts.join(''));
    if (items.length >= 100_000) break;
  }
  return items;
}

function parseSheetNames(workbookXml: string | null): string[] {
  if (!workbookXml) return [];
  const names: string[] = [];
  const sheetRegex = /<sheet\b[^>]*name="([^"]+)"[^>]*\/?>/g;
  let match: RegExpExecArray | null;
  while ((match = sheetRegex.exec(workbookXml)) !== null) {
    names.push(decodeXmlEntities(match[1]));
    if (names.length >= MAX_SHEETS) break;
  }
  return names;
}

/**
 * Extract worksheet rows and values from an XLSX buffer into readable Markdown tables.
 */
export async function extractXlsxText(buffer: Buffer): Promise<ExtractedDocumentResult> {
  if (buffer.byteLength > MAX_ZIP_BYTES) {
    throw new Error('Ukuran file XLSX melebihi batas 10 MB.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('File XLSX tidak valid atau rusak (bukan arsip OpenXML).');
  }

  const sharedStringsXml = await readZipEntrySafe(zip, 'xl/sharedStrings.xml').catch(() => null);
  const sharedStrings = parseSharedStrings(sharedStringsXml);

  const workbookXml = await readZipEntrySafe(zip, 'xl/workbook.xml').catch(() => null);
  const sheetNames = parseSheetNames(workbookXml);

  const sheetPaths = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] ?? '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] ?? '0', 10);
      return na - nb;
    })
    .slice(0, MAX_SHEETS);

  if (sheetPaths.length === 0) {
    throw new Error('Tidak ditemukan worksheet yang dapat dibaca di dalam file XLSX.');
  }

  const sections: string[] = [];
  let totalChars = 0;
  let truncated = false;

  for (let sIdx = 0; sIdx < sheetPaths.length; sIdx++) {
    if (totalChars >= MAX_OUTPUT_CHARS) {
      truncated = true;
      break;
    }

    const xml = await readZipEntrySafe(zip, sheetPaths[sIdx]);
    if (!xml) continue;
    const sheetTitle = sheetNames[sIdx] || `Sheet ${sIdx + 1}`;
    const rows: string[][] = [];

    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRegex.exec(xml)) !== null) {
      if (rows.length >= MAX_ROWS_PER_SHEET) {
        truncated = true;
        break;
      }
      const rowCells: string[] = [];
      const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cellMatch: RegExpExecArray | null;
      while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
        const attrs = cellMatch[1];
        const body = cellMatch[2];
        const refMatch = /\br="([A-Z]+[0-9]+)"/i.exec(attrs);
        const typeMatch = /\bt="([^"]+)"/i.exec(attrs);
        const cellType = typeMatch?.[1] ?? '';

        let val = '';
        if (cellType === 'inlineStr') {
          const isMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(body);
          val = isMatch ? decodeXmlEntities(isMatch[1]) : '';
        } else {
          const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
          const rawV = vMatch ? decodeXmlEntities(vMatch[1]) : '';
          if (cellType === 's') {
            const idx = parseInt(rawV, 10);
            val = Number.isFinite(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : rawV;
          } else if (cellType === 'b') {
            val = rawV === '1' ? 'TRUE' : 'FALSE';
          } else {
            val = rawV;
          }
        }

        const sanitizedVal = val.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();
        const colIdx = refMatch ? columnLettersToIndex(refMatch[1]) : rowCells.length;
        if (colIdx >= 0 && colIdx < MAX_COLS_PER_ROW) {
          while (rowCells.length < colIdx) rowCells.push('');
          rowCells[colIdx] = sanitizedVal;
        }
      }

      if (rowCells.some((c) => c.length > 0)) {
        rows.push(rowCells);
      }
    }

    if (rows.length === 0) continue;

    const maxCols = Math.min(
      MAX_COLS_PER_ROW,
      rows.reduce((max, r) => Math.max(max, r.length), 0)
    );
    const lines: string[] = [`### Sheet: ${sheetTitle}`];
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const padded = Array.from({ length: maxCols }, (_, i) => rows[rIdx][i] ?? '');
      lines.push(`| ${padded.join(' | ')} |`);
      if (rIdx === 0) {
        lines.push(`| ${Array.from({ length: maxCols }, () => '---').join(' | ')} |`);
      }
    }

    const sectionText = lines.join('\n');
    sections.push(sectionText);
    totalChars += sectionText.length;
  }

  const joined = sections.join('\n\n').trim();
  const finalTruncated = truncated || joined.length > MAX_OUTPUT_CHARS;
  const output = joined.length > MAX_OUTPUT_CHARS ? joined.slice(0, MAX_OUTPUT_CHARS) : joined;

  return {
    kind: 'xlsx',
    text: output,
    truncated: finalTruncated,
    stats: {
      characters: output.length,
      sections: sections.length,
    },
  };
}
