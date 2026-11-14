/**
 * roleplayContext.ts — shared, provider-agnostic helpers for roleplay prompting,
 * message normalization and history compaction.
 *
 * Single source of truth used by both the client-side prompt engine and the
 * server routes. No paid/API calls live here; everything is deterministic and
 * pure so it can be unit-tested in isolation.
 */

export type Role = 'user' | 'model';
export type Message = { role: string; content: string };

export interface CompactResult {
  /** Alternating, sanitized message list (starts and ends with 'user'). */
  processedMessages: Array<{ role: string; content: string }>;
  /** True when older history was excerpted into a bounded notes block. */
  isCompacted: boolean;
  /** Number of messages moved into the older-notes excerpt block. */
  olderCount: number;
}

/** Hard default compaction budget in UTF-16 code units (≈ characters). */
export const DEFAULT_COMPACT_BUDGET = 120_000;

/** Neutral filler turns used only to satisfy provider alternation rules. */
export const NEUTRAL_START_TURN = 'Begin.';
export const NEUTRAL_CONTINUE_TURN = 'Respond to the latest request.';

const OMIT_MARKER = ' …[lược]… ';
const HEADTAIL_TRUNC_MARKER = ' …[đoạn giữa lớn đã lược]… ';
const NOTE_LABEL =
  '[LƯỢC LỊCH SỬ CŨ — trích đoạn đầu/cuối từng tin, không phải bản tóm tắt đầy đủ; đừng suy diễn phần bị lược.]';
const NO_ROOM_NOTE = '(Không đủ ngân sách giữ trích đoạn tin cũ.)';
const JOIN_RESERVE = 4; // accounts for '\n\n' merges produced by sanitizeAlternatingTurns

/** Sum of content lengths, in UTF-16 code units (deterministic budget measure). */
function charLen(messages: Message[]): number {
  let n = 0;
  for (const m of messages) n += m.content.length;
  return n;
}

/** Extract explicit `<note>` memory contents (attributed) from a turn. */
function extractNoteTexts(text: string): string[] {
  const out: string[] = [];
  const re = /<note\b[^>]*>([\s\S]*?)<\/note>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const inner = m[1] && m[1].trim();
    if (inner) out.push(inner);
  }
  return out;
}

/** Prose without ephemeral thought/world blocks; note blocks removed to avoid duplication. */
function stripThoughtWorld(text: string): string {
  return String(text || '')
    .replace(/<thought[^>]*>[\s\S]*?<\/thought>/gi, '')
    .replace(/<world[^>]*>[\s\S]*?<\/world>/gi, '')
    .replace(/<story_state\b[^>]*>[\s\S]*?<\/story_state>/gi, '')
    .replace(/<note[^>]*>[\s\S]*?<\/note>/gi, ' ')
    .trim();
}

/**
 * Bounded excerpt of a turn: keeps explicit `<note>` memory (attributed notes are
 * the durable memory, never discarded) plus head/tail prose, all within `cap`.
 * Never invents a summary.
 */
function excerptNote(text: string, cap: number): string {
  const notes = extractNoteTexts(text);
  const prose = stripThoughtWorld(text);

  if (notes.length === 0) return headTail(prose, cap, OMIT_MARKER);

  const noteBudget = Math.max(1, Math.floor(cap * 0.6));
  const notePart = headTail(notes.map((n) => `[ghi chú] ${n}`).join(' | '), noteBudget, OMIT_MARKER);
  const proseBudget = cap - notePart.length - 3;
  const prosePart = prose && proseBudget > 16 ? headTail(prose, proseBudget, OMIT_MARKER) : '';
  const combined = [notePart, prosePart].filter(Boolean).join(' · ');
  return combined.length > cap ? headTail(combined, cap, OMIT_MARKER) : combined;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}
function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * Slice a string without ever splitting a UTF-16 surrogate pair. `start` and `end`
 * are adjusted to code-point boundaries, so emoji and other astral characters are
 * never emitted as lone halves.
 */
function safeSlice(text: string, start: number, end: number): string {
  const len = text.length;
  let s = Math.max(0, Math.min(len, start));
  let e = Math.max(0, Math.min(len, end));
  while (s > 0 && s < len && isLowSurrogate(text.charCodeAt(s))) s++;
  while (e > 0 && e < len && isLowSurrogate(text.charCodeAt(e))) e++;
  return text.slice(s, e);
}

/** Head/tail truncation that keeps both the opening and the closing intact. */
function headTail(text: string, maxLen: number, marker: string): string {
  if (text.length <= maxLen) return text;
  const m = marker.length;
  const usable = maxLen - m - 2; // slack so surrogate-adjustments never overshoot
  if (usable <= 0) return safeSlice(text, 0, Math.max(0, maxLen - 2));
  const tailLen = Math.floor(usable / 2);
  const headLen = usable - tailLen;
  return safeSlice(text, 0, headLen) + marker + safeSlice(text, text.length - tailLen, text.length);
}

/**
 * Chuẩn hóa các lượt: gộp các lượt cùng vai liên tiếp, bảo đảm bắt đầu/kết thúc bằng 'user'
 * và dùng lượt điền trung tính (không gợi ý diễn biến mới) cho phần thiếu.
 */
export function sanitizeAlternatingTurns(messages: Message[]): Message[] {
  if (!Array.isArray(messages) || messages.length === 0) return [];

  const merged: Message[] = [];
  for (const m of messages) {
    const rawRole: Role = m.role === 'model' || m.role === 'assistant' ? 'model' : 'user';
    const content = String(m.content || '').trim();
    if (!content) continue;

    if (merged.length > 0 && merged[merged.length - 1].role === rawRole) {
      merged[merged.length - 1].content += `\n\n${content}`;
    } else {
      merged.push({ role: rawRole, content });
    }
  }

  if (merged.length === 0) return [];

  if (merged[0].role !== 'user') {
    merged.unshift({ role: 'user', content: NEUTRAL_START_TURN });
  }
  if (merged[merged.length - 1].role !== 'user') {
    merged.push({ role: 'user', content: NEUTRAL_CONTINUE_TURN });
  }

  return merged;
}

/**
 * Silenciously compact chat history into a hard character bound.
 *
 * Contract (unchanged result shape):
 *  - `processedMessages` alternates and starts/ends with 'user'.
 *  - Total content length (including every synthetic string) is `<= budget`.
 *  - Latest user input is preserved verbatim unless that single message alone
 *    exceeds the budget, in which case it is head/tail-truncated with an
 *    explicit marker.
 *  - Older messages become a single leading `user` context block of bounded
 *    head/tail excerpts (explicitly NOT a semantic summary), then the history is
 *    sanitized/merged — no fabricated assistant acknowledgements are inserted.
 *
 * @param messages   raw message list (any order/roles, sanitized internally)
 * @param windowSize max number of trailing messages kept verbatim (default 14)
 * @param budget     hard char bound including synthetic strings (default 120000)
 */
export function compactChatHistory(
  messages: Message[],
  windowSize: number = 14,
  budget: number = DEFAULT_COMPACT_BUDGET
): CompactResult {
  const hardBudget = Math.max(1, Math.floor(Number(budget) || DEFAULT_COMPACT_BUDGET));
  const input = Array.isArray(messages) ? messages : [];
  const alt = sanitizeAlternatingTurns(input);

  // Fits without compaction — return as-is (and it is already <= budget).
  if (charLen(alt) <= hardBudget) {
    return { processedMessages: alt, isCompacted: false, olderCount: 0 };
  }

  const labelNeeded = alt.length > 1;
  const overhead = labelNeeded ? NOTE_LABEL.length + JOIN_RESERVE : 0;

  // 1. Latest user verbatim (or explicit head/tail truncation if it alone is too big).
  const last = alt[alt.length - 1];
  const lastCap = hardBudget - overhead;
  let latestText = last.content;
  if (latestText.length > lastCap) {
    latestText = headTail(latestText, Math.max(0, lastCap), HEADTAIL_TRUNC_MARKER);
  }

  // 2. Greedily keep the most recent older turns verbatim (up to windowSize).
  const kept: Message[] = [{ role: 'user', content: latestText }];
  let keptLen = latestText.length;
  const maxWindow = Math.max(1, Math.floor(windowSize) || 1);
  for (let i = alt.length - 2; i >= 0 && kept.length < maxWindow; i--) {
    const candidate = alt[i];
    const extra = candidate.content.length + JOIN_RESERVE;
    if (keptLen + extra + overhead > hardBudget) break;
    kept.push(candidate);
    keptLen += candidate.content.length;
  }
  kept.reverse(); // back to chronological order

  const older = alt.slice(0, alt.length - kept.length);

  // 3. Build the older-notes context block within the remaining budget.
  const remaining = Math.max(0, hardBudget - keptLen - overhead);
  const contextText = buildNoteContext(NOTE_LABEL, older, remaining);

  // 4. Assemble, sanitize, and hard-clamp to the budget no matter what.
  const result = assembleAndClamp(contextText, kept, hardBudget);

  return { processedMessages: result, isCompacted: true, olderCount: older.length };
}

/** Build the bounded head/tail excerpt label block for older messages. */
function buildNoteContext(label: string, older: Message[], budget: number): string {
  if (older.length === 0) return '';
  if (budget <= label.length) return label;
  const linePrefix = 12; // "[NN role]: " approximation
  const cap = Math.max(4, Math.floor((budget - label.length) / older.length) - linePrefix);
  const lines = older.map((m, i) => {
    const excerpt = excerptNote(m.content, cap);
    return `[${i + 1} ${m.role}]: ${excerpt}`;
  });
  return `${label}\n${lines.join('\n')}`;
}

/** Sanitize context+kept, then deterministically trim until it fits the budget. */
function assembleAndClamp(contextText: string, kept: Message[], budget: number): Message[] {
  const tryFit = (ctx: string): Message[] | null => {
    const assembled = ctx ? [{ role: 'user', content: ctx }, ...kept] : kept;
    const out = sanitizeAlternatingTurns(assembled);
    return charLen(out) <= budget ? out : null;
  };

  // 1. Full note context.
  let fit = tryFit(contextText);
  if (fit) return fit;

  // 2. Drop excerpt lines one at a time (newest first), keeping the label line[0].
  const lines = contextText.split('\n');
  while (lines.length > 1) {
    lines.splice(lines.length - 1, 1);
    fit = tryFit(lines.join('\n'));
    if (fit) return fit;
  }

  // 3. Label alone (or nothing).
  const labelOnly = lines[0] || '';
  if (labelOnly) {
    fit = tryFit(labelOnly);
    if (fit) return fit;
  }

  // 4. Drop the context entirely; keep only the (already budget-sized) recent window.
  return hardTrimKept(kept, budget);
}

/** Last-resort: trim the kept window (never the newest user) to the budget. */
function hardTrimKept(kept: Message[], budget: number): Message[] {
  let list = kept.slice();
  let out = sanitizeAlternatingTurns(list);

  while (charLen(out) > budget && list.length > 1) {
    list = list.slice(1); // drop the OLDEST kept turn
    out = sanitizeAlternatingTurns(list);
  }

  if (charLen(out) > budget && list.length === 1) {
    const m = list[0];
    out = sanitizeAlternatingTurns([{ role: m.role, content: headTail(m.content, Math.max(0, budget), HEADTAIL_TRUNC_MARKER) }]);
  }

  return out;
}

// ---------------------------------------------------------------------------
// Roleplay mode resolution
// ---------------------------------------------------------------------------

/** Any object with a name we can treat as a character. */
type CharacterLike = { name?: string } | null | undefined;

export interface RoleplayModeInput {
  characters?: Array<CharacterLike> | null;
  character?: CharacterLike;
  messages?: Array<{ role?: string; content?: string }> | null;
  bareBones?: Array<unknown> | null;
  sessionLore?: string[] | null;
  scenarioStartSeed?: string | null;
  preConfigMode?: 'chat_rp' | 'viet_chuong_dai' | string | null;
  roleplayMode?: 'roleplay' | 'chat' | string | null;
}

function hasActionMarker(text: string): boolean {
  // Legacy evidence: an asterisk-wrapped action in ANY history turn.
  return text.includes('*');
}

/**
 * Decide whether a request should run in roleplay/story mode (true) versus a
 * plain free-chat assistant (false).
 *
 * Stability rules (in priority order):
 *  1. An explicit `roleplayMode` ('roleplay' | 'chat') always wins.
 *  2. Presence of characters / bareBones / lore / scenario seed, or chapter mode
 *     (`viet_chuong_dai`), forces roleplay.
 *  3. Any history turn carrying an asterisk action marker (`*...*`) is treated as
 *     roleplay evidence — quotes alone do NOT switch modes, so an ordinary final
 *     user sentence (even one containing quotes) stays in chat.
 *  4. Otherwise it resolves to free chat.
 */
export function resolveRoleplayMode(input: RoleplayModeInput = {}): boolean {
  if (input.roleplayMode === 'roleplay') return true;
  if (input.roleplayMode === 'chat') return false;

  if (Array.isArray(input.characters) && input.characters.some((c) => c && c.name)) return true;
  if (input.character && input.character.name) return true;
  if (Array.isArray(input.bareBones) && input.bareBones.length > 0) return true;
  if (Array.isArray(input.sessionLore) && input.sessionLore.some((x) => typeof x === 'string' && x.trim())) return true;
  if (typeof input.scenarioStartSeed === 'string' && input.scenarioStartSeed.trim()) return true;
  if (input.preConfigMode === 'viet_chuong_dai') return true;

  if (Array.isArray(input.messages) && input.messages.some((m) => typeof m?.content === 'string' && hasActionMarker(m.content))) {
    return true;
  }

  return false;
}

/**
 * Canonical boolean helper for the parent integration: returns `true` when the
 * request should run in roleplay mode (equivalently, `isFreeChat === !isRoleplayRequest`).
 */
export function isRoleplayRequest(input: RoleplayModeInput = {}): boolean {
  return resolveRoleplayMode(input);
}
