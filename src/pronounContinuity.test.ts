import assert from 'node:assert/strict';
import {
  applyPronounContinuityPrompt,
  buildPronounLockBlock,
  extractPronounSnapshot,
  parsePronounsFromStoryStateText,
} from './pronounContinuity.js';

// 1. Player calling character "anh" locks anti-mirroring rule (character cannot call player "anh" back).
const snap1 = extractPronounSnapshot({
  charList: [{ name: 'Minh Khôi' }],
  userPersona: { personaName: 'Lan' },
  messages: [
    { role: 'user', content: '*Ngồi xuống.* "Anh uống nước đi, để em đi lấy cốc."' },
  ],
});
assert.equal(snap1.playerToChar?.self, 'em');
assert.equal(snap1.playerToChar?.address, 'anh');
assert.equal(snap1.antiMirrorRules.length, 1);
assert.ok(snap1.antiMirrorRules[0].includes('không nhại ngược gọi người chơi là "anh"'));

// 2. Card firstMessage vocative ("Chị Linh?") locks character calling player "chị".
const snap2 = extractPronounSnapshot({
  charList: [{ name: 'Lục Cảnh Thần', firstMessage: 'Chị Linh? Sao giờ này chị còn ở đây?' }],
  userPersona: { personaName: 'Trúc Linh' },
  messages: [
    { role: 'model', content: 'Cảnh Thần đặt chiếc cốc xuống. Anh nhìn ra ngoài hiên.' },
  ],
});
assert.equal(snap2.charToPlayer?.address, 'chị');
assert.deepEqual(snap2.narratorByChar, [{ name: 'Lục Cảnh Thần', pronoun: 'anh' }]);

// 3. Compound words ("con đường", "cô đơn", "ánh sáng", "bạn bè") produce zero false positives.
const snap3 = extractPronounSnapshot({
  charList: [{ name: 'Vanya' }],
  messages: [
    { role: 'user', content: '"Con đường này cô đơn quá, bạn bè đâu hết rồi?"' },
  ],
});
assert.equal(snap3.playerToChar, undefined);
assert.equal(snap3.antiMirrorRules.length, 0);

// 4. Ledger pronouns parsed from formatted storyState text survive history compaction.
const parsedFromState = parsePronounsFromStoryStateText(
  'Xưng hô & ngôi kể đã ghi nhận:\n- Cảnh Thần -> Trúc Linh: tự xưng "em", gọi "chị" [ngôi kể: "cậu"]',
);
assert.deepEqual(parsedFromState, [
  { from: 'Cảnh Thần', to: 'Trúc Linh', self: 'em', address: 'chị', narrator: 'cậu' },
]);

// 5. applyPronounContinuityPrompt preserves contract ending and leaves free chat untouched.
const basePrompt = 'LUẬT\n\nHỢP ĐỒNG ĐẦU RA\n- Giữ quyền tự chủ và môi trường.';
const injected = applyPronounContinuityPrompt(basePrompt, {
  contractMarker: '\n\nHỢP ĐỒNG ĐẦU RA',
  messages: [{ role: 'user', content: '"Anh đợi em chút nhé."' }],
  charList: [{ name: 'Cảnh Thần' }],
  pronounLock: 'Cảnh Thần xưng em - gọi chị',
});
assert.ok(injected.includes('KHÓA ĐỒNG NHẤT XƯNG HÔ & NGÔI KỂ'));
assert.ok(injected.includes('Cảnh Thần xưng em - gọi chị'));
assert.ok(injected.indexOf('KHÓA ĐỒNG NHẤT XƯNG HÔ') < injected.indexOf('\n\nHỢP ĐỒNG ĐẦU RA'));
assert.ok(injected.endsWith('và môi trường.'));
assert.equal(
  applyPronounContinuityPrompt('Bạn là trợ lý.', {
    contractMarker: '\n\nHỢP ĐỒNG ĐẦU RA',
    pronounLock: 'test',
  }),
  'Bạn là trợ lý.',
);
assert.equal(buildPronounLockBlock({ narratorByChar: [], ledgerEntries: [], antiMirrorRules: [] }), '');

console.log('Pronoun continuity tests passed.');
