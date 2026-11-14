import assert from 'node:assert/strict';
import { findKnowledgeLeaks, buildKnowledgeRepairPrompt, overlapCount } from './knowledgeGuard.js';

const facts = [
  { text: 'Mẹ Nam gọi ba lần vì chuyện nợ ở nhà', knownBy: ['Nam'] },
  { text: 'Tiệm của Hà đang nợ tiền điện tháng này', knownBy: ['Hà'] },
];

// --- overlap ---------------------------------------------------------------
assert.equal(
  overlapCount('Hà nhận ra mẹ Nam gọi vì chuyện nợ.', 'Mẹ Nam gọi ba lần vì chuyện nợ ở nhà'),
  4,
  'shared word pairs identify the fact ("mẹ nam", "nam gọi", "vì chuyện", "chuyện nợ")'
);
assert.equal(overlapCount('Cô mở ngăn kéo.', 'Mẹ Nam gọi ba lần vì chuyện nợ ở nhà'), 0);

// --- the reported failure --------------------------------------------------
const leak = 'Hà nhận ra mẹ Nam gọi vì chuyện nợ, nên cô không hỏi gì thêm.';
const found = findKnowledgeLeaks(leak, facts, ['Hà', 'Nam']);
assert.equal(found.length, 1, 'a character naming the caller is flagged');
assert.equal(found[0].character, 'Hà');
assert.ok(found[0].fact.includes('Mẹ Nam'), 'the fact it leaked is reported');

// --- negative cases --------------------------------------------------------
assert.equal(
  findKnowledgeLeaks('Hà nghe chuông điện thoại trong ba lô rồi quay lại núm vặn.', facts, ['Hà', 'Nam']).length,
  0,
  'reacting to the ring is not a leak'
);
assert.equal(
  findKnowledgeLeaks('Nam nhận ra mẹ gọi vì chuyện nợ.', facts, ['Hà', 'Nam']).length,
  0,
  'the character listed in knownBy may know it'
);
assert.equal(
  findKnowledgeLeaks('Hà biết tiệm mình nợ tiền điện vì chuyện đó cô tự lo.', facts, ['Hà', 'Nam']).length,
  0,
  'knowing her own fact is allowed'
);
assert.equal(
  findKnowledgeLeaks('Hà đoán mẹ Nam gọi vì chuyện nợ nhưng cô không chắc.', [{ text: 'Mẹ Nam gọi vì chuyện nợ' }], ['Hà']).length,
  0,
  'a fact with no knownBy list is not treated as a leak'
);
assert.equal(
  findKnowledgeLeaks('Hà biết mẹ gọi vì chuyện nợ.', facts, []).length,
  0,
  'no present characters, nothing to check'
);
assert.equal(
  findKnowledgeLeaks('<story_state>{"facts":[{"text":"Hà biết mẹ gọi vì chuyện nợ"}]}</story_state>', facts, ['Hà']).length,
  0,
  'tag blocks are never scanned'
);

// The subject test: a name buried in a subordinate clause is not the knower.
assert.equal(
  findKnowledgeLeaks('Tiếng chuông làm Hà nhận ra mẹ Nam gọi vì chuyện nợ.', facts, ['Hà']).length,
  1,
  'the character still counts as the knower when the verb follows the name'
);

// --- budget ----------------------------------------------------------------
const many = 'Hà nhận ra mẹ Nam gọi vì chuyện nợ. Nam biết mẹ gọi vì chuyện nợ nhà mình.';
assert.ok(findKnowledgeLeaks(many, facts, ['Hà', 'Nam'], 1).length <= 1, 'limit caps the repairs');

// --- prompt ----------------------------------------------------------------
const prompt = buildKnowledgeRepairPrompt([
  { sentence: leak, before: 'Cô đặt kính lúp xuống.', after: 'Cô không hỏi gì.', character: 'Hà', fact: facts[0].text },
]);
assert.ok(prompt.includes('JSON array'), 'asks for JSON');
assert.ok(prompt.includes('chưa biết: Mẹ Nam gọi'), 'states what the character must not know');
assert.ok(prompt.includes('Trước đó:'), 'carries context');

console.log('knowledgeGuard: all assertions passed');