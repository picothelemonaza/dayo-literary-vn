import { resolveProviderBaseUrl } from './promptEngine.js';
import { extractStoryState } from './storyLedger.js';

/**
 * Lazy ledger repair (mức 0): a model turn that ends without a <story_state> block is re-read
 * from the prose that is already saved in Firestore, and the missing block is derived on the
 * next turn. No queue, no background tab, no extra Firestore schema: the absent block itself is
 * the "pending job" marker, so a closed tab only delays the repair, it never loses the story.
 */

export interface LedgerRepairConfig {
  provider?: string;
  model?: string;
  apiKey?: string;
  apiKeysPool?: Array<{ key: string; provider?: string; isActive?: boolean }>;
  customBaseUrl?: string;
}

export interface LedgerRepairHistoryEntry {
  role: string;
  content: string;
}

const MAX_PROSE_CHARS = 14_000;
const MAX_PRIOR_LEDGER_CHARS = 4_000;

const SCHEMA_HINT =
  '{"version":1,"actors":[{"name":"Tên","presence":"present","location":"địa điểm","source":"diễn biến","status":"confirmed"}],"facts":[{"text":"dữ kiện ngắn","status":"confirmed","source":"nguồn","knownBy":["Tên người biết"]}]}';

export function hasStoryLedger(text: string): boolean {
  return /<story_state>[\s\S]*?<\/story_state>/i.test(String(text || ''));
}

/**
 * Index of the newest model turn that carries prose but no ledger, or -1.
 * Only the newest one is repaired per turn, so a long backlog costs at most one call per turn.
 */
export function findLastUnloggedModelTurn(history: ReadonlyArray<LedgerRepairHistoryEntry>): number {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entry = history[i];
    const role = String(entry?.role || '').toLowerCase();
    if (role !== 'model' && role !== 'assistant') continue;
    const content = String(entry?.content || '').trim();
    if (!content) continue;
    return hasStoryLedger(content) ? -1 : i;
  }
  return -1;
}

export function buildLedgerExtractionPrompt(
  prose: string,
  priorLedger?: string
): { system: string; user: string } {
  const system = [
    'Bạn là bộ trích xuất sổ liên tục cho một truyện nhập vai tiếng Việt.',
    'Đọc văn xuôi đã xảy ra và trả về DUY NHẤT một khối JSON hợp lệ, không markdown, không giải thích.',
    `Schema: ${SCHEMA_HINT}`,
    'Chỉ ghi dữ kiện có trong văn bản. Không suy đoán, không thêm bí mật mà nhân vật chưa biết, không thêm hành động của người chơi.',
    'Nếu không có gì mới, trả về {"version":1,"facts":[]}.',
  ].join(' ');

  const user = JSON.stringify({
    so_lien_tuc_truoc: String(priorLedger || '').slice(-MAX_PRIOR_LEDGER_CHARS),
    van_xuoi: String(prose || '').slice(-MAX_PROSE_CHARS),
  });

  return { system, user };
}

/** Extract the first balanced JSON object and validate it through the ledger schema. */
export function parseLedgerBlock(raw: string): string | null {
  const text = String(raw || '').replace(/```(?:json)?/gi, '');
  const start = text.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) { end = i; break; }
    }
  }
  if (end === -1) return null;

  const json = text.slice(start, end + 1);
  const block = `<story_state>${json}</story_state>`;
  const parsed = extractStoryState(block);
  const hasData =
    parsed.facts.length > 0 ||
    parsed.events.length > 0 ||
    parsed.actors.length > 0 ||
    parsed.locations.length > 0 || Boolean(parsed.threads?.length);
  return hasData ? block : null;
}

function resolveKey(config: LedgerRepairConfig): string {
  const direct = String(config.apiKey || '').trim();
  if (direct) return direct;
  const pool = Array.isArray(config.apiKeysPool) ? config.apiKeysPool : [];
  const match = pool.find(
    (item) => item && item.isActive !== false && String(item.key || '').trim()
  );
  return match ? String(match.key).trim() : '';
}

/**
 * Ask the configured provider for a ledger diff. Returns a validated `<story_state>` block or null.
 * Providers without an OpenAI-compatible endpoint (Google direct) return null: the writer keeps its
 * own mandatory contract there, so repair is a net, not the primary path.
 */
export async function extractLedgerBlock(params: {
  prose: string;
  priorLedger?: string;
  config: LedgerRepairConfig;
  signal?: AbortSignal;
}): Promise<string | null> {
  const { prose, priorLedger, config, signal } = params;
  if (!String(prose || '').trim()) return null;

  const key = resolveKey(config);
  if (!key) return null;

  const provider = String(config.provider || '').toLowerCase();
  if (provider === 'gemini') return null;

  const url = resolveProviderBaseUrl(provider, config.customBaseUrl, key);
  if (!url) return null;

  const { system, user } = buildLedgerExtractionPrompt(prose, priorLedger);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`,
  };
  if (key.startsWith('sk-stali-') || provider === 'stali') {
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
  }
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://dayo.chat';
    headers['X-Title'] = 'Dayo Ledger Repair';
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
        temperature: 0,
        top_p: 1,
        max_tokens: 900,
        stream: false,
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const content =
      json?.choices?.[0]?.message?.content ??
      json?.content?.[0]?.text ??
      '';
    return parseLedgerBlock(String(content));
  } catch {
    return null;
  }
}