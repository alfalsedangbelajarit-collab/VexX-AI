export interface ParsedSseEvent {
  event: string;
  data: Record<string, unknown> | null;
  raw: string;
}

/**
 * Incrementally parses Server-Sent Events (SSE) chunks while safely handling
 * CRLF (\r\n) line endings and partial frames split across network reads.
 */
export class SseFrameParser {
  private buffer = '';

  push(chunk: string): ParsedSseEvent[] {
    if (!chunk) return [];
    // Normalize CRLF and stray CR to LF so \n\n framing always matches
    this.buffer += chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

    const events: ParsedSseEvent[] = [];
    let separatorIdx = this.buffer.indexOf('\n\n');
    while (separatorIdx !== -1) {
      const block = this.buffer.slice(0, separatorIdx).trim();
      this.buffer = this.buffer.slice(separatorIdx + 2);
      if (block) {
        const parsed = parseSseBlock(block);
        if (parsed) events.push(parsed);
      }
      separatorIdx = this.buffer.indexOf('\n\n');
    }
    return events;
  }

  flush(): ParsedSseEvent[] {
    const trailing = this.buffer.trim();
    this.buffer = '';
    if (!trailing) return [];
    const parsed = parseSseBlock(trailing);
    return parsed ? [parsed] : [];
  }
}

export function parseSseBlock(block: string): ParsedSseEvent | null {
  const lines = block.split('\n');
  let eventName = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue; // SSE comment / keepalive
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim() || 'message';
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }

  if (dataLines.length === 0) return null;
  const raw = dataLines.join('\n');
  try {
    const parsed = JSON.parse(raw);
    return {
      event: eventName,
      data: parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null,
      raw,
    };
  } catch {
    return { event: eventName, data: null, raw };
  }
}

export function extractGeminiEventText(event: unknown): {
  text?: string;
  errorMessage?: string;
  errorStatus?: number;
} {
  if (!event || typeof event !== 'object') return {};
  const ev = event as Record<string, unknown>;
  const eventType = typeof ev.event_type === 'string' ? ev.event_type : '';

  if (eventType === 'step.delta') {
    const delta = ev.delta as Record<string, unknown> | undefined;
    if (delta && delta.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
      return { text: delta.text };
    }
  }

  if (eventType === 'error' || eventType === 'interaction.failed') {
    const errObj = (ev.error ?? ev.interaction) as Record<string, unknown> | undefined;
    const message =
      typeof errObj?.message === 'string'
        ? errObj.message
        : typeof ev.message === 'string'
          ? ev.message
          : 'Aliran Gemini berhenti karena kesalahan.';
    const status =
      typeof errObj?.status === 'number'
        ? errObj.status
        : typeof errObj?.code === 'number'
          ? errObj.code
          : undefined;
    return { errorMessage: message, errorStatus: status };
  }

  return {};
}
