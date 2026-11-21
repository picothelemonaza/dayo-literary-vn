import { resolveProviderBaseUrl } from './promptEngine.js';
import { resolveSummaryKey, type SummaryConfig, type SummaryMessage } from './historySummary.js';

/**
 * Every few turns, one cheap call turns the recent prose into two things:
 *   1. a compact plot recap, and
 *   2. a short list of plausible next beats with rough probabilities.
 *
 * The beats are explicitly advisory. They are stored as a marked line in `narrativeMemory`, which is
 * already injected every turn, and the system prompt says such a line is a suggestion, never a fact.
 * That is the difference between "the world is drifting somewhere" and "the world already did this".
 */

export const DIGEST_MARKER = 'HƯỚNG SẮP TỚI';
export const DIGEST_EVERY = 5;
export const DIGEST_MAX_CHARS = 900;
export const DIGEST_TRANSCRIPT_CHARS = 40000;

export interface DigestBeat {
  huong: string;
  xacSuat: number;
}

export interface Digest {
  tomTat: string;
  huongSapToi: DigestBeat[];
}

/** Which turn the stored digest covers, read back out of the text itself (no extra Firestore field). */
export function digestCoverage(memory: readonly string[] | undefined | null): number {
  if (!Array.isArray(memory)) return 0;
  let max = 0;
  for (const item of memory) {
    if (typeof item !== 'string' || !item.startsWith(DIGEST_MARKER)) continue;
    const m = item.match(/tới lượt\s+(\d+)/i);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

/** One digest per DIGEST_EVERY turns of new material — not one per message. */
export function needsDigest(messageCount: number, memory: readonly string[] | undefined | null): boolean {
  if (messageCount < DIGEST_EVERY * 2) return false;
  return messageCount - digestCoverage(memory) >= DIGEST_EVERY;
}

function cleanTranscript(messages: readonly SummaryMessage[]): string {
  return messages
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
    .slice(-DIGEST_TRANSCRIPT_CHARS);
}

export function buildDigestPrompt(messages: readonly SummaryMessage[]): { system: string; user: string } {
  const system = [
    'Bạn là người đọc bản thảo cho một truyện nhập vai tiếng Việt.',
    'Nhiệm vụ: (1) tóm tắt ngắn diễn biến đã xảy ra, (2) đề xuất các hướng sắp tới CÓ THỂ xảy ra kèm xác suất thô.',
    'Chỉ dùng sự kiện có trong bản ghi. Không bịa tên, không thêm quan hệ chưa xuất hiện, không viết thay lời hay hành động của người chơi.',
    'Hướng sắp tới phải bám vào việc đang treo lơ lửng, nghĩa vụ, quan hệ hoặc hệ quả đã gieo; 3 hướng, khác nhau rõ rệt, xác suất cộng lại không quá 100.',
    'Trả về đúng một JSON, không kèm chữ nào khác:',
    '{"tomTat":"3-5 câu văn kể","huongSapToi":[{"huong":"một câu cụ thể","xacSuat":60},{"huong":"...","xacSuat":25},{"huong":"...","xacSuat":15}]}',
  ].join(' ');

  return {
    system,
    user: `DIỄN BIẾN GẦN NHẤT:\n${cleanTranscript(messages)}\n\nHãy trả về JSON theo đúng khuôn.`,
  };
}

function clampBeat(raw: unknown): DigestBeat | null {
  if (!raw || typeof raw !== 'object') return null;
  const beat = raw as Record<string, unknown>;
  const huong = String(beat.huong ?? beat.direction ?? '').replace(/\s+/g, ' ').trim();
  if (!huong) return null;
  const value = Number(beat.xacSuat ?? beat.probability ?? 0);
  const xacSuat = Number.isFinite(value) ? Math.max(0, Math.min(100, Math.round(value))) : 0;
  return { huong: huong.slice(0, 160), xacSuat };
}

/** Parse the model's JSON, tolerating fences and stray prose around the object. */
export function parseDigest(text: string): Digest | null {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const source = parsed as Record<string, unknown>;
  const tomTat = String(source.tomTat ?? source.summary ?? '').replace(/\s+/g, ' ').trim();
  const list = Array.isArray(source.huongSapToi) ? source.huongSapToi : Array.isArray(source.beats) ? source.beats : [];
  const huongSapToi = list.map(clampBeat).filter((b): b is DigestBeat => Boolean(b)).slice(0, 3);
  if (!tomTat && huongSapToi.length === 0) return null;
  return { tomTat: tomTat.slice(0, 600), huongSapToi };
}

/** One line, so it fits the existing `narrativeMemory` list and is injected as lore unchanged. */
export function formatDigest(digest: Digest, throughTurn: number): string {
  const recap = digest.tomTat || 'Diễn biến tiếp tục theo các tuyến đang mở.';
  const beats = digest.huongSapToi
    .map((b) => `${b.huong} (${b.xacSuat}%)`)
    .join('; ');
  const text = beats
    ? `${recap} Có thể xảy ra, không bắt buộc: ${beats}.`
    : recap;
  const body = text.length > DIGEST_MAX_CHARS
    ? `${text.slice(0, DIGEST_MAX_CHARS).replace(/\s+\S*$/, '')}…`
    : text;
  return `${DIGEST_MARKER} tới lượt ${throughTurn}: ${body}`;
}

/** One provider call. Returns the formatted memory line, or null on any failure. */
export async function generateDigest(params: {
  messages: readonly SummaryMessage[];
  throughTurn: number;
  config: SummaryConfig;
  signal?: AbortSignal;
}): Promise<string | null> {
  const { messages, throughTurn, config, signal } = params;
  const provider = String(config.provider || '').toLowerCase();
  const key = resolveSummaryKey(config);
  const { system, user } = buildDigestPrompt(messages);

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
          temperature: 0.4,
          maxOutputTokens: 900,
        }),
      });
      if (!res.ok) return null;
      const json = await res.json();
      const text = String(json?.text ?? '').trim();
      const digest = parseDigest(text);
      return digest ? formatDigest(digest, throughTurn) : null;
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
        temperature: 0.4,
        top_p: 0.9,
        max_tokens: 900,
        stream: false,
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const text = String(json?.choices?.[0]?.message?.content ?? json?.content?.[0]?.text ?? '').trim();
    const digest = parseDigest(text);
    return digest ? formatDigest(digest, throughTurn) : null;
  } catch {
    return null;
  }
}
