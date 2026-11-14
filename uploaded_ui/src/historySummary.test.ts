import assert from 'node:assert/strict';
import {
  coverageOf,
  needsSummary,
  formatSummary,
  buildSummaryPrompt,
  SUMMARY_MARKER,
} from './historySummary.js';

// --- coverage parsing -----------------------------------------------------
assert.equal(coverageOf([]), 0);
assert.equal(coverageOf(undefined), 0);
assert.equal(coverageOf(['ghi chú thường', `${SUMMARY_MARKER} tới lượt 20: nội dung`]), 20);
assert.equal(
  coverageOf([`${SUMMARY_MARKER} tới lượt 12: a`, `${SUMMARY_MARKER} tới lượt 30: b`]),
  30,
  'later recap wins'
);

// --- trigger --------------------------------------------------------------
assert.equal(needsSummary(10, []), false, 'short thread never summarizes');
assert.equal(needsSummary(21, []), false, 'needs window(14) + slack(8) = 22 messages');
assert.equal(needsSummary(22, []), true, 'crosses the threshold and compresses one block');
assert.equal(needsSummary(23, [`${SUMMARY_MARKER} tới lượt 8: x`]), false, 'must not re-summarize every new message');
assert.equal(needsSummary(29, [`${SUMMARY_MARKER} tới lượt 8: x`]), false, 'still inside the block');
assert.equal(needsSummary(30, [`${SUMMARY_MARKER} tới lượt 8: x`]), true, 'next block of 8');
assert.equal(needsSummary(40, [`${SUMMARY_MARKER} tới lượt 26: x`]), false, 'already covered up to the window edge');
assert.equal(needsSummary(40, [`${SUMMARY_MARKER} tới lượt 20: x`]), false, 'gap of 6 is still inside the block');
assert.equal(needsSummary(42, [`${SUMMARY_MARKER} tới lượt 20: x`]), true, 'gap reaches a full block');

// --- formatting -----------------------------------------------------------
const formatted = formatSummary('  nhiều   khoảng trắng\nxuống dòng  ', 14);
assert.ok(formatted.startsWith(`${SUMMARY_MARKER} tới lượt 14:`));
assert.ok(!formatted.includes('\n'), 'recap must be a single line');
assert.equal(formatSummary('   ', 14), '', 'empty recap is dropped');
assert.ok(formatSummary('x'.repeat(2000), 14).length <= SUMMARY_MARKER.length + 40 + 1200);
// A long recap must be cut on a sentence boundary, never mid-word.
const longRecap = formatSummary(`${'Một câu hoàn chỉnh. '.repeat(120)}`, 20);
assert.ok(!longRecap.endsWith('Một câu hoàn chỉnh'), 'must not clip mid-sentence');
assert.ok(longRecap.endsWith('.') || longRecap.endsWith('…') || longRecap.endsWith('. '), 'recap must end on a boundary');

// --- prompt ---------------------------------------------------------------
const history = [
  { role: 'user', content: 'Tôi mở cửa.' },
  { role: 'model', content: 'Cửa kêu cót két. <story_state>{"version":1,"facts":[]}</story_state>' },
  { role: 'user', content: 'Tôi bước vào.' },
  { role: 'model', content: 'Trong phòng tối om.' },
];
const built = buildSummaryPrompt(history, 2);
assert.ok(built.transcript.includes('NGƯỜI CHƠI: Tôi mở cửa.'));
assert.ok(!built.transcript.includes('<story_state>'), 'ledger must not enter the summary input');
assert.ok(!built.transcript.includes('Trong phòng tối om.'), 'turns after throughIndex are excluded');
assert.ok(built.system.includes('Không thêm sự kiện không có trong bản ghi'));

const chained = buildSummaryPrompt(history, 4, `${SUMMARY_MARKER} tới lượt 8: bản cũ`);
assert.ok(chained.user.includes('TÓM TẮT CŨ') && chained.user.includes('bản cũ'));

console.log('history summary tests passed');