import assert from 'node:assert/strict';
import {
  parseLorebook,
  selectLoreEntries,
  renderLoreInjection,
  sanitizeGeneratedLore,
  LORE_MAX_INJECTION,
  type WorldEntry,
} from './worldInfo.js';

// --- parsing ---------------------------------------------------------------
const book = parseLorebook(`
[keys: sương, rừng]
delay: 4
sticky: 3
cooldown: 2
Trời phủ sương tới thắt lưng.

[always]
Mùa này chợ họp vào sáng sớm.
`);

assert.equal(book.length, 2, 'two blocks parse');
assert.deepEqual(book[0].keys, ['sương', 'rừng'], 'keys split, trimmed, lowercased');
assert.equal(book[0].delay, 4);
assert.equal(book[0].sticky, 3);
assert.equal(book[0].cooldown, 2);
assert.equal(book[0].content, 'Trời phủ sương tới thắt lưng.', 'timing lines are not content');
assert.deepEqual(book[1].keys, [], '[always] has no keys');
assert.equal(book[1].content, 'Mùa này chợ họp vào sáng sớm.');

assert.equal(parseLorebook('').length, 0, 'empty text yields nothing');
assert.equal(parseLorebook('[keys: a]\n').length, 0, 'header without content is dropped');

const multiline = parseLorebook('[keys: a]\ndòng một\ndòng hai');
assert.equal(multiline[0].content, 'dòng một\ndòng hai', 'multi-line content is kept');

const capped = parseLorebook(`[keys: a]\n${'x'.repeat(2000)}`);
assert.equal(capped[0].content.length, 800, 'content is capped');

// --- delay -----------------------------------------------------------------
const delayed: WorldEntry[] = [
  { id: 'e0', keys: ['sương'], content: 'Sương dày.', delay: 4, sticky: 0, cooldown: 0 },
];
const early = selectLoreEntries({ entries: delayed, scanText: 'sương', turnIndex: 3, state: {} });
assert.equal(early.injections.length, 0, 'delay blocks activation before N messages');
assert.deepEqual(early.nextState, {}, 'no timer is written while delayed');

const onTime = selectLoreEntries({ entries: delayed, scanText: 'sương', turnIndex: 4, state: {} });
assert.equal(onTime.injections.length, 1, 'activates exactly at the delay boundary');

// --- keyword matching ------------------------------------------------------
const noKey = selectLoreEntries({ entries: delayed, scanText: 'nắng', turnIndex: 9, state: {} });
assert.equal(noKey.injections.length, 0, 'no keyword, no injection');
const caseInsensitive = selectLoreEntries({ entries: delayed, scanText: 'SƯƠNG mù', turnIndex: 9, state: {} });
assert.equal(caseInsensitive.injections.length, 1, 'matching is case-insensitive');

const always: WorldEntry[] = [
  { id: 'e0', keys: [], content: 'Chợ họp sáng sớm.', delay: 0, sticky: 0, cooldown: 0 },
];
assert.equal(
  selectLoreEntries({ entries: always, scanText: '', turnIndex: 0, state: {} }).injections.length,
  1,
  '[always] needs no keyword'
);

// --- sticky / cooldown -----------------------------------------------------
const timed: WorldEntry[] = [
  { id: 'e0', keys: ['sương'], content: 'Sương dày.', delay: 0, sticky: 3, cooldown: 2 },
];

const t1 = selectLoreEntries({ entries: timed, scanText: 'sương', turnIndex: 10, state: {} });
assert.equal(t1.injections.length, 1, 'turn 10 activates');
assert.deepEqual(t1.nextState['e0'], { activeUntil: 14, cooldownUntil: 16 }, '3 sticky messages after activation, then 2 cooldown');

// While sticky is running the entry stays even when the keyword is gone.
for (const turn of [11, 12, 13]) {
  const step = selectLoreEntries({ entries: timed, scanText: 'không có từ khoá', turnIndex: turn, state: t1.nextState });
  assert.equal(step.injections.length, 1, `sticky keeps the entry at turn ${turn}`);
}
const stickEnd = selectLoreEntries({ entries: timed, scanText: 'sương', turnIndex: 14, state: t1.nextState });
assert.equal(stickEnd.injections.length, 0, 'sticky window closes at activeUntil');

for (const turn of [14, 15]) {
  const step = selectLoreEntries({ entries: timed, scanText: 'sương', turnIndex: turn, state: t1.nextState });
  assert.equal(step.injections.length, 0, `cooldown blocks reactivation at turn ${turn}`);
}
const back = selectLoreEntries({ entries: timed, scanText: 'sương', turnIndex: 16, state: t1.nextState });
assert.equal(back.injections.length, 1, 'entry returns after cooldown');

// --- state hygiene ---------------------------------------------------------
assert.deepEqual(back.nextState['e0'], { activeUntil: 20, cooldownUntil: 22 }, 'timers restart from the new activation');
const fresh = selectLoreEntries({ entries: [], scanText: '', turnIndex: 5, state: { old: { activeUntil: 1, cooldownUntil: 2 } } });
assert.deepEqual(fresh.nextState, {}, 'expired timers are pruned');

// --- rendering -------------------------------------------------------------
assert.equal(renderLoreInjection([]), '', 'nothing selected, nothing rendered');
const rendered = renderLoreInjection(['Sương dày.', 'Chợ họp sớm.']);
assert.ok(rendered.includes('BỐI CẢNH ĐANG ÁP DỤNG'), 'block has a stable header');
assert.ok(rendered.includes('- Sương dày.'), 'entries are bulleted');

// --- injection budget ------------------------------------------------------
const big = Array.from({ length: 5 }, (_, i) => ({
  id: `e${i}`,
  keys: [],
  content: 'y'.repeat(700),
  delay: 0,
  sticky: 0,
  cooldown: 0,
}));
const budget = selectLoreEntries({ entries: big, scanText: '', turnIndex: 1, state: {} });
const total = budget.injections.reduce((sum, t) => sum + t.length, 0);
assert.ok(total <= LORE_MAX_INJECTION, 'injection stays inside the budget');
assert.ok(budget.injections.length < big.length, 'budget drops the entries that do not fit');

// --- generated lore clean-up -----------------------------------------------
const fenced = sanitizeGeneratedLore('```\n[keys: fog]\nThe road is gone.\n```');
assert.equal(fenced.entries, 1, 'fence is stripped and the entry parses');
assert.ok(!fenced.lore.includes('```'), 'no fence survives');

const chattered = sanitizeGeneratedLore(
  'Here is your lorebook:\n\n[keys: fog]\nThe road is gone.\n\n[keys: bell]\nThe bell rings hourly.'
);
assert.ok(chattered.lore.startsWith('[keys: fog]'), 'preamble before the first entry is dropped');
assert.equal(chattered.entries, 2);

const cappedLore = sanitizeGeneratedLore(`[keys: a]\n${'x'.repeat(9000)}`);
assert.ok(cappedLore.lore.length <= 8000, 'generated lore is capped at the stored limit');
assert.equal(cappedLore.entries, 1);

const junk = sanitizeGeneratedLore('I am sorry, I cannot do that.');
assert.equal(junk.entries, 0, 'prose without a header reports zero entries');
assert.equal(sanitizeGeneratedLore('').entries, 0, 'empty output reports zero entries');

console.log('worldInfo: all assertions passed');
