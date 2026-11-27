import assert from 'node:assert/strict';
import {
  applyRegenerateDivergencePrompt,
  extractRejectedVariantSummary,
} from './regenerateDivergence.js';

const base = 'LUẬT\n\nHỢP ĐỒNG ĐẦU RA\n- Giữ quyền tự chủ và môi trường.';
const marker = '\n\nHỢP ĐỒNG ĐẦU RA';

// 1. No-op when neither regenNonce nor rejectedVariants is present.
assert.equal(applyRegenerateDivergencePrompt(base, { contractMarker: marker }), base);

// 2. Free chat (no contract marker) stays untouched.
assert.equal(
  applyRegenerateDivergencePrompt('Bạn là trợ lý.', {
    contractMarker: marker,
    regenNonce: 123,
    rejectedVariants: ['Trời mưa.'],
  }),
  'Bạn là trợ lý.',
);

// 3. Summary extracts AI-invented props/events while protecting player words and character names.
const summary = extractRejectedVariantSummary(
  ['Cảnh Thần gõ bật lửa lên mặt bàn gỗ, ngoài hiên cúp điện tối om. "Anh đợi lâu chưa?"'],
  {
    latestUserMessage: 'Tôi đặt chiếc cặp da xuống ghế.',
    characterNames: ['Cảnh Thần'],
  },
);
assert.equal(summary.openingSnippets.length, 1);
assert.equal(summary.dialogueSnippets[0], 'Anh đợi lâu chưa?');
assert.ok(summary.staleTerms.some((t) => t.includes('bật lửa') || t.includes('cúp điện')));
assert.ok(!summary.staleTerms.some((t) => t.includes('cặp da')), 'player-written props must never be blocked');
assert.ok(!summary.staleTerms.some((t) => t.includes('cảnh thần')), 'character names must never be blocked');

// 4. Different nonces yield different divergence vectors and preserve the contract anchor ending.
const out1 = applyRegenerateDivergencePrompt(base, {
  contractMarker: marker,
  regenNonce: 10,
  rejectedVariants: ['Ngoài hiên cúp điện tối om.'],
});
const out2 = applyRegenerateDivergencePrompt(base, {
  contractMarker: marker,
  regenNonce: 17,
  rejectedVariants: ['Ngoài hiên cúp điện tối om.'],
});
assert.notEqual(out1, out2);
assert.ok(out1.includes('REGENERATE BẮT BUỘC:'));
assert.ok(out1.endsWith('và môi trường.'));
assert.ok(!out1.includes('NPC'));
assert.ok(!out1.includes('CẤM'));

console.log('Regenerate divergence tests passed.');
