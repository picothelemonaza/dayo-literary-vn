import { isInsideQuote, splitSentences } from './sentenceRepair.js';

const RECEIVER_TONE = /^Tiếng tút[^.!?…]{0,220}(?:ống nghe|áp tai)[^.!?…]*[.!?…]?$/iu;
const PRIVATE_RECEIVER = /(?:ống nghe|điện thoại)[^.!?…]{0,120}áp (?:vào |bên )?tai/iu;
const ACCESS_CUE = /loa ngoài|loa phóng thanh|mở loa|nghe được ở|nghe rõ từ|trông thấy|nhìn thấy|lộ rõ|hé mở|cửa mở/iu;
const BARRIER = /(?:bên kia|phía sau|bên trong).*?(?:cửa|tường)|qua (?:khe|cánh cửa)/iu;
const FOOTSTEPS = /^(tiếng )đế giày(?: da| cao su| đinh sắt)?\b/iu;
const EXACT_HEARD_DISTANCE = /,\s*khoảng cách (?:chỉ )?còn (?:chừng |khoảng )?[^,.!?…]{1,32}(?=[.!?…])/iu;
const HIDDEN_FIST = /nắm đấm đập(?=.*(?:mặt tôn|cánh cửa))/iu;

/** Downgrade a few explicit viewpoint leaks in finished prose. Quoted claims and metadata stay intact. */
export function groundVisibleNarration(prose: string): string {
  let result = prose;
  for (const sentence of splitSentences(prose).reverse()) {
    if (isInsideQuote(prose, sentence.start)) continue;
    // A line introducing dialogue can end in a colon instead of a period.
    const quote = sentence.text.search(/["“”]/u);
    const text = (quote < 0 ? sentence.text : sentence.text.slice(0, quote)).trimEnd();
    if (!text) continue;
    const span = { start: sentence.start, end: sentence.start + text.length, text };
    const nearby = prose.slice(Math.max(0, span.start - 180), span.end);
    if (ACCESS_CUE.test(nearby)) continue;

    if (RECEIVER_TONE.test(span.text) && PRIVATE_RECEIVER.test(nearby)) {
      const inlineSpace = prose.slice(span.end).match(/^[ \t]+/)?.[0].length ?? 0;
      result = result.slice(0, span.start) + result.slice(span.end + inlineSpace);
      continue;
    }
    if (!BARRIER.test(span.text)) continue;

    const audible = FOOTSTEPS.test(span.text);
    const replacement = audible
      ? span.text.replace(FOOTSTEPS, '$1bước chân').replace(EXACT_HEARD_DISTANCE, '')
      : span.text.replace(HIDDEN_FIST, 'tiếng đập');
    if (replacement !== span.text) {
      result = result.slice(0, span.start) + replacement + result.slice(span.end);
    }
  }
  return result.trim();
}
