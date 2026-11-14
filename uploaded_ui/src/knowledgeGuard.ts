/**
 * Knowledge-leak guard.
 *
 * The narrator is omniscient but the characters are not: a fact the ledger marks as known only by
 * the player must not come out of another character's mouth or thoughts. Prompt rules alone did not
 * hold in the customer report (a phone inside a backpack, and a character naming the caller and the
 * message), and the short-scene A/B could not reproduce it, so the check is deterministic instead:
 * a sentence is a leak when a present character is its subject, the verb is a knowledge verb, and
 * the sentence overlaps a fact that character is not listed in `knownBy` for.
 */

import { splitSentences, protectedRanges } from './sentenceRepair.js';

export interface KnowledgeFact {
  text: string;
  knownBy?: string[];
}

export interface KnowledgeLeak {
  sentence: string;
  start: number;
  end: number;
  character: string;
  fact: string;
}

const KNOWLEDGE_VERB = /\b(biết|nhận ra|đoán ra|đoán được|hiểu ra|vỡ lẽ|kịp hiểu|nhận thấy)\b/iu;
function normalize(value: string): string {
  return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Word bigrams, not single words: Vietnamese leaks reuse the fact's phrasing ("chuyện nợ",
 * "mẹ nam"), while single words are mostly generic verbs and short nouns. Stop words are kept
 * inside a pair, because dropping them breaks adjacency ("vì chuyện" disappears).
 */
function bigrams(text: string): string[] {
  const words = normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 1);
  const out: string[] = [];
  for (let i = 0; i + 1 < words.length; i += 1) {
    out.push(`${words[i]} ${words[i + 1]}`);
  }
  return out;
}

/** How many distinctive word pairs a sentence shares with a fact. */
export function overlapCount(sentence: string, fact: string): number {
  const wanted = new Set(bigrams(fact));
  if (wanted.size === 0) return 0;
  return [...new Set(bigrams(sentence))].filter((pair) => wanted.has(pair)).length;
}

function isSubject(sentence: string, name: string): boolean {
  const at = normalize(sentence).indexOf(normalize(name));
  if (at === -1) return false;
  // The character must lead the sentence (subject), not sit in a subordinate clause far later.
  return at <= 24;
}

/**
 * @param prose Narration of the finished reply (tag blocks already stripped).
 * @param facts Facts from the merged ledger, with their knownBy lists.
 * @param presentNames Characters who can act in this scene.
 */
export function findKnowledgeLeaks(
  prose: string,
  facts: KnowledgeFact[],
  presentNames: string[],
  limit = 2
): KnowledgeLeak[] {
  const text = String(prose || '');
  if (!text.trim() || facts.length === 0) return [];

  const names = presentNames.map((name) => String(name || '').trim()).filter((name) => name.length >= 2);
  if (names.length === 0) return [];

  const ranges = protectedRanges(text);
  const leaks: KnowledgeLeak[] = [];

  for (const span of splitSentences(text)) {
    if (leaks.length >= limit) break;
    if (ranges.some((range) => span.start < range.end && span.end > range.start)) continue;
    if (!KNOWLEDGE_VERB.test(span.text)) continue;

    for (const name of names) {
      if (!isSubject(span.text, name)) continue;

      const secret = facts.find((fact) => {
        // No knownBy list means "unclear who knows" — do not accuse the model of a leak there.
        if (!Array.isArray(fact.knownBy) || fact.knownBy.length === 0) return false;
        const knows = fact.knownBy.some((who) => normalize(who) === normalize(name));
        if (knows) return false;
        return overlapCount(span.text, fact.text) >= 2;
      });

      if (secret) {
        leaks.push({ sentence: span.text, start: span.start, end: span.end, character: name, fact: secret.text });
        break;
      }
    }
  }

  return leaks;
}

/** Prompt lines for the repair pass: what the character is allowed to know. */
export function buildKnowledgeRepairPrompt(
  items: Array<{ sentence: string; before: string; after: string; character: string; fact: string }>
): string {
  const lines = [
    'Viết lại từng câu dưới đây và giữ nguyên người, vật, sự kiện, thời gian, giọng kể.',
    'Lỗi cần sửa: câu để một nhân vật biết điều mà người đó chưa hề biết.',
    'Yêu cầu:',
    '- Nhân vật chỉ được quan sát dấu vết bên ngoài (âm thanh, ánh sáng, cử chỉ, vật thể) và suy đoán, có thể sai.',
    '- Bỏ hẳn phần nội dung bí mật; không thay bằng cách nói khác cũng tiết lộ nội dung đó.',
    '- Không thêm sự kiện, nhân vật hay đồ vật mới; giữ nguyên chủ ngữ và người được nhắc tới.',
    '- Mỗi mục trả về đúng một câu, độ dài xấp xỉ câu cũ, cùng giọng kể.',
    '- Trả về đúng một JSON array gồm ' + items.length + ' chuỗi, không markdown, không giải thích.',
    '',
  ];
  items.forEach((item, index) => {
    lines.push(`${index + 1}. ${item.sentence}`);
    lines.push(`   Nhân vật: ${item.character} — chưa biết: ${item.fact}`);
    if (item.before) lines.push(`   Trước đó: ${item.before}`);
    if (item.after) lines.push(`   Sau đó: ${item.after}`);
  });
  return lines.join('\n');
}