import assert from 'node:assert/strict';
import {
  splitSentences,
  findStyleTics,
  applyRepairs,
  buildRepairPrompt,
  parseRepairs,
  repairStyleTics,
  isInsideQuote,
  type RepairTransport,
} from './sentenceRepair.js';

const prose = [
  'Hà không nhìn chiếc đồng hồ. Cô nhìn tôi, hai tay vẫn đặt trên mặt quầy, ngón cái miết nhẹ lên mép gỗ, như đang chờ tôi nói con số trước.',
  '',
  '"Anh ngồi đi." Cô đẩy ghế ra bằng mũi chân, không đứng dậy.',
  '',
  'Đèn tuýp kêu một tiếng rồi sáng ổn định lại.',
].join('\n');

// --- sentence splitting ----------------------------------------------------
const spans = splitSentences(prose);
assert.ok(spans.length >= 5, 'sentences split on ., !, ?, …');
assert.equal(spans[0].text, 'Hà không nhìn chiếc đồng hồ.');
assert.ok(spans.every((span) => prose.slice(span.start, span.end).trim() === span.text), 'offsets map back to the text');

const withTags = `${prose}\n\n<story_state>{"version":1,"facts":[]}</story_state>`;
assert.ok(
  !splitSentences(withTags).some((span) => span.text.includes('<story_state>')),
  'tag blocks are excluded from sentence spans'
);

// --- tic detection --------------------------------------------------------
const tics = findStyleTics(prose);
assert.equal(tics.length, 1, 'only the explanatory comparison is flagged');
assert.ok(tics[0].text.includes('như đang chờ'), 'flagged sentence is the right one');
assert.ok(tics[0].text.endsWith('trước.'), 'the whole sentence is targeted, not just three words');

// Dialogue is the character's voice, not the narrator's tic.
assert.equal(
  findStyleTics('"Tôi đứng đây như đang chờ ai đó." Cô nhìn ra cửa.').length,
  0,
  'similes inside quotes are left alone'
);
assert.equal(findStyleTics('Cô đứng như tượng. Anh ngồi như đang đợi.').length, 1, 'second sentence is the tic');
assert.equal(findStyleTics('Mưa rơi như trút. Gió lạnh như cắt da.').length, 0, 'ordinary similes are not tics');
// District marks break a trailing \b in JS, so every variant is asserted explicitly.
assert.equal(findStyleTics('Cô nhìn tôi như thể đang đếm.').length, 1, '"như thể" is caught');
assert.equal(findStyleTics('Cô nhìn tôi tựa như chờ ai.').length, 1, '"tựa như" is caught');
assert.equal(findStyleTics('Cô đứng giống như thể đang canh cửa.').length, 1, '"giống như thể" is caught');
assert.equal(findStyleTics('Cô đứng như một cái bóng.').length, 1, '"như một" is caught');
assert.equal(findStyleTics('Cô đứng như tượng gỗ bên cửa.').length, 0, 'a plain comparison is left alone');
assert.equal(findStyleTics(`${prose}\n<note>như đang chờ</note>`).length, 1, 'notes are not scanned');

// A single call is bounded so cost stays predictable.
const many = 'Cô đứng như đang chờ. Anh ngồi như đang đợi. Nó nhìn như thể muốn nói. Họ im như chờ loa.'
assert.equal(findStyleTics(many, 2).length, 2, 'limit caps the number of repaired sentences');

// --- quoting ---------------------------------------------------------------
assert.equal(isInsideQuote('Anh ấy nói: "đừng đi', 20), true);
assert.equal(isInsideQuote('Anh ấy nói: "đừng đi" rồi cúi xuống', 34), false);

// --- prompt ---------------------------------------------------------------
const prompt = buildRepairPrompt([{ sentence: 'Cô đứng như đang chờ.', before: 'Cửa mở.', after: 'Anh ngồi.' }]);
assert.ok(prompt.includes('JSON array'), 'prompt asks for a JSON array');
assert.ok(prompt.includes('Trước đó: Cửa mở.'), 'prompt carries context');
assert.ok(prompt.includes('1. Cô đứng như đang chờ.'), 'prompt numbers the sentence');

// --- response parsing -----------------------------------------------------
assert.deepEqual(parseRepairs('["Một", "Hai"]', 2), ['Một', 'Hai'], 'JSON array parses');
assert.deepEqual(parseRepairs('```json\n["Một"]\n```', 1), ['Một'], 'fences are stripped');
assert.deepEqual(parseRepairs('1. Một\n2. Hai', 2), ['Một', 'Hai'], 'numbered list parses');
assert.deepEqual(parseRepairs('["Một","Hai","Ba"]', 2), ['Một', 'Hai'], 'extra items are dropped');
assert.deepEqual(parseRepairs('', 1), [], 'empty answer yields nothing');

// --- splicing -------------------------------------------------------------
const applied = applyRepairs(prose, tics, ['Cô nhìn tôi, ngón cái miết lên mép gỗ, rồi dừng lại ở đó.']);
assert.ok(!applied.includes('như đang chờ'), 'the tic is gone');
assert.ok(applied.includes('Đèn tuýp kêu một tiếng'), 'the rest of the reply is untouched');
assert.ok(applied.includes('"Anh ngồi đi."'), 'dialogue is untouched');
assert.equal(findStyleTics(applied).length, 0, 'nothing left to flag');

// Two tics are replaced independently and in order.
const two = 'Cô đứng như đang chờ.\n\nAnh ngồi như đang đợi.';
const twoTics = findStyleTics(two);
assert.equal(twoTics.length, 2);
const twoFixed = applyRepairs(two, twoTics, ['Cô đứng ở bậc cửa.', 'Anh ngồi xuống mép ghế.']);
assert.equal(twoFixed, 'Cô đứng ở bậc cửa.\n\nAnh ngồi xuống mép ghế.');

// --- orchestration --------------------------------------------------------
let calls = 0;
const transport: RepairTransport = {
  async rewrite(items) {
    calls += 1;
    return items.map(() => 'Cô nhìn tôi, ngón cái miết lên mép gỗ.');
  },
};
const clean = await repairStyleTics('Cô đứng như tượng. Anh ngồi xuống.', transport);
assert.equal(clean.repaired, 0, 'clean prose costs no call');
assert.equal(calls, 0, 'no provider call when there is nothing to fix');

const fixed = await repairStyleTics(prose, transport);
assert.equal(fixed.repaired, 1, 'one sentence repaired');
assert.ok(!fixed.text.includes('như đang chờ'));

const failing: RepairTransport = { async rewrite() { throw new Error('offline'); } };
const survived = await repairStyleTics(prose, failing);
assert.equal(survived.text, prose, 'a failed repair keeps the original text');
assert.equal(survived.repaired, 0);

const shortAnswer: RepairTransport = { async rewrite() { return ['Chỉ một câu']; } };
const partial = await repairStyleTics(two, shortAnswer);
assert.equal(partial.repaired, 1, 'missing replacements leave those sentences as they were');
assert.ok(partial.text.includes('Anh ngồi như đang đợi.'), 'unreplaced sentence survives verbatim');

console.log('sentenceRepair: all assertions passed');