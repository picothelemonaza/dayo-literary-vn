import { resolveProviderBaseUrl } from './promptEngine.js';

/**
 * History summarization, ported from SillyTavern's "Summarize" extension.
 *
 * Old turns are compressed into one short recap that lives in `session.narrativeMemory`, which is
 * already injected as lore every turn. That keeps continuity cheap: instead of re-sending 20 turns
 * of prose, the model gets one paragraph and the last N messages.
 *
 * Coverage is encoded in the summary text itself ("TÓM TẮT tới lượt 20"), so the trigger is
 * idempotent without a new Firestore field (the session document whitelist has no room for one).
 */

export const SUMMARY_MARKER = 'TÓM TẮT';
export const DEFAULT_SUMMARY_WINDOW = 14;
export const SUMMARY_TRIGGER_EXTRA = 8;
/** Only compress in blocks, otherwise every new message would re-summarize one more turn. */
export const SUMMARY_BLOCK = 8;

export interface SummaryMessage {
  role: string;
  content: string;
}

export function coverageOf(memory: readonly string[] | undefined | null): number {
  if (!Array.isArray(memory)) return 0;
  let max = 0;
  for (const item of memory) {
    if (typeof item !== 'string' || !item.startsWith(SUMMARY_MARKER)) continue;
    const m = item.match(/tới lượt\s+(\d+)/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

/** Summarize once the conversation is longer than the window plus a slack margin, then only in blocks. */
export function needsSummary(messageCount: number, memory: readonly string[] | undefined | null, window = DEFAULT_SUMMARY_WINDOW): boolean {
  if (messageCount < window + SUMMARY_TRIGGER_EXTRA) return false;
  const covered = coverageOf(memory);
  return messageCount - window - covered >= SUMMARY_BLOCK;
}

export const SUMMARY_MAX_CHARS = 1200;

export function formatSummary(text: string, throughIndex: number): string {
  let body = String(text || '').replace(/\s+/g, ' ').trim();
  if (!body) return '';
  if (body.length > SUMMARY_MAX_CHARS) {
    // Cut on a sentence boundary: a hard slice left the stored recap ending mid-word.
    const window = body.slice(0, SUMMARY_MAX_CHARS);
    const lastStop = Math.max(window.lastIndexOf('. '), window.lastIndexOf('! '), window.lastIndexOf('? '));
    body = lastStop > 200 ? window.slice(0, lastStop + 1) : `${window.trimEnd()}…`;
  }
  return `${SUMMARY_MARKER} tới lượt ${throughIndex}: ${body}`;
}

/**
 * Everything the model needs to compress: the prose so far (minus the very recent window that stays
 * verbatim) and the previous recap, so summaries chain instead of losing earlier threads.
 */
export function buildSummaryPrompt(
  messages: readonly SummaryMessage[],
  throughIndex: number,
  previousSummary?: string
): { system: string; user: string; transcript: string } {
  const transcript = messages
    .slice(0, Math.max(0, throughIndex))
    .map((m) => {
      const speaker = m.role === 'user' ? 'NGƯỜI CHƠI' : 'DIỄN BIẾN';
      const body = String(m.content || '')
        .replace(/<story_state>[\s\S]*?<\/story_state>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return body ? `${speaker}: ${body}` : '';
    })
    .filter(Boolean)
    .join('\n')
    .slice(-14000);

  const system = [
    'Bạn nén lại phần đầu của một truyện nhập vai tiếng Việt thành một đoạn tóm tắt duy nhất.',
    'Giữ: ai đang ở đâu, quan hệ và thái độ giữa các nhân vật, lời hứa và bí mật, vật phẩm đã đổi tay, mốc thời gian, và những gì đang treo lơ lửng.',
    'Bỏ: văn xuôi miêu tả, lời thoại nguyên văn, cảm xúc nhất thời không dẫn tới hành động.',
    'Không thêm sự kiện không có trong bản ghi. Không đoán. Viết 120–220 từ, văn kể, không gạch đầu dòng.',
  ].join(' ');

  const user = previousSummary
    ? `TÓM TẮT CŨ:\n${previousSummary}\n\nDIỄN BIẾN MỚI:\n${transcript}\n\nHãy viết bản tóm tắt gộp cả hai.`
    : `DIỄN BIẾN:\n${transcript}\n\nHãy viết bản tóm tắt.`;

  return { system, user, transcript };
}

export interface SummaryConfig {
  provider?: string;
  model?: string;
  apiKey?: string;
  apiKeysPool?: Array<{ key: string; provider?: string; isActive?: boolean }>;
  customBaseUrl?: string;
}

export function resolveSummaryKey(config: SummaryConfig): string {
  const direct = String(config.apiKey || '').trim();
  if (direct) return direct;
  const pool = Array.isArray(config.apiKeysPool) ? config.apiKeysPool : [];
  const match = pool.find((item) => item && item.isActive !== false && String(item.key || '').trim());
  return match ? String(match.key).trim() : '';
}

/** One provider call. Returns the recap text or null; callers keep the old memory on null. */
export async function summarizeHistory(params: {
  messages: readonly SummaryMessage[];
  throughIndex: number;
  previousSummary?: string;
  config: SummaryConfig;
  signal?: AbortSignal;
}): Promise<{ summary: string; text: string } | null> {
  const { messages, throughIndex, previousSummary, config, signal } = params;
  const provider = String(config.provider || '').toLowerCase();
  const key = resolveSummaryKey(config);
  const { system, user } = buildSummaryPrompt(messages, throughIndex, previousSummary);

  if (provider === 'gemini') {
    try {
      const res = await fetch('/api/gemini/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        body: JSON.stringify({
          apiKey: key,
          model: String(config.model || 'gemini-3.8-flash').replace(/^req\//, ''),
          systemInstruction: system,
          contents: user,
          temperature: 0.2,
          maxOutputTokens: 700,
        }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      const text = String(json?.text ?? '').trim();
      const summary = formatSummary(text, throughIndex);
      return summary ? { summary, text } : null;
    } catch {
      return null;
    }
  }

  if (!key) return null;
  const url = resolveProviderBaseUrl(provider, config.customBaseUrl, key);
  if (!url) return null;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  };
  if (key.startsWith('sk-stali-') || provider === 'stali') {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify({
        model: String(config.model || '').replace(/^req\//, ''),
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.2,
        top_p: 1,
        max_tokens: 700,
        stream: false,
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const text = String(json?.choices?.[0]?.message?.content ?? json?.content?.[0]?.text ?? '').trim();
    const summary = formatSummary(text, throughIndex);
    return summary ? { summary, text } : null;
  } catch {
    return null;
  }
}