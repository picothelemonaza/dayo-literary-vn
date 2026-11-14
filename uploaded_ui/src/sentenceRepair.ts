/**
 * Sentence-level repair.
 *
 * The whole-reply corrective pass costs a full turn (~30 s) to fix one bad sentence. This module
 * rewrites only the sentences that carry the fault and splices them back, so paragraphs, voice,
 * ledger and the rest of the reply are untouched. The same primitive can later serve the
 * player-agency guard, where a single "he sat down" leaking into the narrator needs one sentence
 * replaced, not a whole scene re-rolled.
 *
 * Mechanics: dialogue is off-limits (a simile inside quotes belongs to the character), tag blocks
 * are off-limits (ledger/world/note must be byte-identical), and every replacement is mapped back
 * to the exact character offsets it came from.
 */

export interface SentenceSpan {
  start: number;
  end: number;
  text: string;
}

export interface StyleTic extends SentenceSpan {
  kind: 'explained-simile';
  index: number;
}

/** Tags whose contents must never be rewritten or reflowed. */
const BLOCK_TAG = /<(story_state|world|note|thought)>[\s\S]*?<\/\1>/gi;

/**
 * A comparison that is standing in for an observation: "như đang…", "giống như thể…",
 * "tựa như đợi…". The comparison itself is not the problem; using it to explain intent is.
 *
 * No trailing `\b`: Vietnamese letters with diacritics are not `\w`, so `\b` after "thể" never
 * matches and the word is silently skipped.
 */
const EXPLAINED_SIMILE =
  /(?:như|tựa|hệt|giống như|chẳng khác)\s+(?:đang|thể|muốn|đợi|chờ|kẻ|con|một|thứ|người|đứa)(?=\s|$|[.,;:!?…])/iu;

export function protectedRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  BLOCK_TAG.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = BLOCK_TAG.exec(text))) {
    ranges.push({ start: match.index, end: match.index + match[0].length });
  }
  return ranges;
}

const isProtected = (ranges: Array<{ start: number; end: number }>, at: number) =>
  ranges.some((range) => at >= range.start && at < range.end);

/** True when the offset sits inside a quoted span, counted by pair parity. */
export function isInsideQuote(text: string, at: number): boolean {
  let open = false;
  for (let i = 0; i < at; i++) {
    const ch = text[i];
    if (ch === '"' || ch === '“' || ch === '”') open = !open;
  }
  return open;
}

/** Split prose into sentence spans. Dialogue and tag blocks keep their own boundaries. */
export function splitSentences(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  const ranges = protectedRanges(text);
  let start = 0;

  const flush = (end: number) => {
    const raw = text.slice(start, end);
    if (raw.trim()) {
      const leading = raw.length - raw.trimStart().length;
      spans.push({ start: start + leading, end, text: raw.trim() });
    }
  };

  for (let i = 0; i < text.length; i++) {
    if (isProtected(ranges, i)) continue;
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…' && ch !== '”') continue;

    let j = i + 1;
    while (j < text.length && /[.!?…"'”]/.test(text[j])) j += 1;
    const next = text[j];
    if (next !== undefined && !/\s/.test(next)) continue;

    flush(j);
    while (j < text.length && /\s/.test(text[j])) j += 1;
    start = j;
    i = j - 1;
  }

  flush(text.length);

  // A span that overlaps a tag block is dropped rather than trimmed: nothing inside
  // <story_state>/<world>/<note>/<thought> may be rewritten, and a partial span would shift offsets.
  return spans.filter(
    (span) => !ranges.some((range) => span.start < range.end && span.end > range.start)
  );
}

/**
 * Sentences that use a comparison to explain intent, emotion or power instead of showing it.
 * Quoted dialogue and tag blocks are excluded, so a character may still speak in similes.
 */
export function findStyleTics(text: string, limit = 3): StyleTic[] {
  const ranges = protectedRanges(text);
  const tics: StyleTic[] = [];

  for (const span of splitSentences(text)) {
    if (tics.length >= limit) break;
    if (isProtected(ranges, span.start)) continue;
    if (isInsideQuote(text, span.start)) continue;
    if (/^["“]/.test(span.text)) continue;
    if (!EXPLAINED_SIMILE.test(span.text)) continue;
    tics.push({ ...span, kind: 'explained-simile', index: tics.length });
  }

  return tics;
}

/** Context a rewriter needs: the sentence before and after, so the replacement fits. */
export function contextFor(text: string, tic: StyleTic): { before: string; after: string } {
  const spans = splitSentences(text);
  const at = spans.findIndex((span) => span.start === tic.start);
  return {
    before: at > 0 ? spans[at - 1].text : '',
    after: at >= 0 && at + 1 < spans.length ? spans[at + 1].text : '',
  };
}

export function buildRepairPrompt(items: Array<{ sentence: string; before: string; after: string }>): string {
  const lines = [
    'Viết lại từng câu dưới đây và giữ nguyên người, vật, sự kiện, thời gian, giọng kể.',
    'Yêu cầu:',
    '- Câu hiện tại dùng một lối so sánh để giải thích ý đồ, cảm xúc hoặc thế đứng của nhân vật. Hãy thay phần so sánh đó bằng một chi tiết cụ thể quan sát được ngay trong cảnh này.',
    '- Giữ nguyên chủ ngữ của câu và đúng người đang được nhắc tới; người đó không tự quan sát chính mình. Không thêm tên riêng mới.',
    '- Không thêm sự kiện, nhân vật, đồ vật hay địa điểm mới; không đổi ai đang làm gì.',
    '- Mỗi mục trả về đúng một câu, độ dài xấp xỉ câu cũ.',
    '- Trả về đúng một JSON array gồm ' + items.length + ' chuỗi, không markdown, không giải thích.',
    '',
  ];
  items.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.sentence}`);
    if (item.before) lines.push(`   Trước đó: ${item.before}`);
    if (item.after) lines.push(`   Sau đó: ${item.after}`);
  });
  return lines.join('\n');
}

/** Accept a JSON array, or the numbered list a model falls back to. */
export function parseRepairs(raw: string, expected: number): string[] {
  const text = String(raw || '').trim().replace(/^```[a-z]*\s*/i, '').replace(/\s*```$/, '').trim();
  if (!text) return [];

  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed
        .map((item) => String(item ?? '').trim())
        .filter(Boolean)
        .slice(0, expected);
    }
  } catch {
    // Fall through to the numbered-list parser.
  }

  const numbered = text
    .split(/\r?\n/)
    .map((line) => line.match(/^\s*\d+[.)]\s+(.*)$/))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => match[1].trim())
    .filter(Boolean);

  return numbered.slice(0, expected);
}

/** Splice replacements in, right to left, so earlier offsets stay valid. */
export function applyRepairs(text: string, tics: StyleTic[], replacements: string[]): string {
  let out = text;
  for (let i = tics.length - 1; i >= 0; i--) {
    const replacement = (replacements[i] || '').trim();
    if (!replacement) continue;
    const tic = tics[i];
    out = `${out.slice(0, tic.start)}${replacement}${out.slice(tic.end)}`;
  }
  return out;
}

export interface RepairTransport {
  /** One provider call that turns sentences into replacements. Never throws for the caller. */
  rewrite(items: Array<{ sentence: string; before: string; after: string }>): Promise<string[]>;
}

/**
 * Repair the style tics in one reply. A failure at any point returns the text unchanged: this is
 * a polish pass, so it must never cost the reader a turn.
 */
export async function repairStyleTics(
  text: string,
  transport: RepairTransport,
  limit = 3
): Promise<{ text: string; repaired: number }> {
  const tics = findStyleTics(text, limit);
  if (tics.length === 0) return { text, repaired: 0 };

  const items = tics.map((tic) => ({ sentence: tic.text, ...contextFor(text, tic) }));
  try {
    const replacements = await transport.rewrite(items);
    if (replacements.length === 0) return { text, repaired: 0 };
    const padded = tics.map((_tic, index) => replacements[index] || '');
    const next = applyRepairs(text, tics, padded);
    const repaired = padded.filter(Boolean).length;
    return { text: next, repaired };
  } catch {
    return { text, repaired: 0 };
  }
}