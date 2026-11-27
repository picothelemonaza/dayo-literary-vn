import assert from 'node:assert/strict';
import { needsForwardNudge, tailOf, FORWARD_NUDGE_INSTRUCTION } from './passiveEnding.js';

// The reported shape: everything is done, the narrator faces the player and waits.
assert.equal(
  needsForwardNudge('Lan giữ chân phanh, mắt không rời cột đèn, chờ xem Vy sẽ làm gì tiếp theo.'),
  true,
  'waiting to see what the player does'
);
assert.equal(
  needsForwardNudge('Cả hai người ngồi im, không ai nói gì, chỉ nhìn sang phía Vy.'),
  true,
  'everyone goes quiet and looks at the player'
);
assert.equal(
  needsForwardNudge('Xe đã nổ máy, mọi người đã lên đủ. Lan quay sang nhìn Vy, chờ một lời.'),
  true,
  'the exact "car waiting" case'
);
assert.equal(
  needsForwardNudge('Cửa khép lại. Lan giữ nguyên tư thế trên ghế lái.'),
  true,
  'frozen posture'
);

// Legitimate waiting that must not trigger a continuation.
assert.equal(
  needsForwardNudge('Lan giữ chân phanh, chờ một khoảng trống đủ rộng để hòa vào dòng xe.'),
  false,
  'waiting for traffic is scene progress, not passivity'
);
assert.equal(
  needsForwardNudge('Minh đợi cà phê nguội rồi mới uống, tay gõ nhịp lên thành cốc.'),
  false,
  'ordinary detail is not a waiting beat'
);
assert.equal(needsForwardNudge(''), false, 'empty prose');
assert.equal(needsForwardNudge('   '), false, 'whitespace only');
assert.equal(needsForwardNudge('“Cậu có muốn nghe sự thật không?” Lan ngồi im, chờ câu trả lời.'), false, 'question followed by a statement beat does not end on ?');
assert.equal(needsForwardNudge('“Tôi đã gửi lá thư.” Lan giữ nguyên tư thế.'), false, 'a disclosure is progress even without movement');
assert.equal(needsForwardNudge('Lan nghiêng đầu nhìn sang: “Giờ cậu muốn đi tiếp hay quay lại?”'), true, 'ending directly on a question triggers open-ending nudge');
assert.equal(needsForwardNudge('Vậy bước tiếp theo em định làm gì?'), true, 'narrator question at the end triggers open-ending nudge');
assert.ok(FORWARD_NUDGE_INSTRUCTION.includes('giữ điểm dừng'));
assert.ok(FORWARD_NUDGE_INSTRUCTION.includes('kết thúc mở'));
assert.ok(!FORWARD_NUDGE_INSTRUCTION.includes('thì chuyển bánh'));

// Only the tail counts: an early waiting sentence followed by action is fine.
const long =
  'Ngồi im một lúc, Lan chờ xem Vy nói gì. ' +
  'Rồi cô gạt cần số, nhả phanh và cho xe lăn bánh ra khỏi cổng, bánh trước chạm vỉa hè một tiếng rồi êm lại. '.repeat(12) +
  'Xe tấp vào lề trước cửa hàng, đèn xi nhan vẫn nháy.';
assert.equal(needsForwardNudge(long), false, 'only the tail decides');

// tailOf keeps the last N words.
assert.equal(tailOf('một hai ba bốn năm', 2), 'bốn năm');
assert.ok(FORWARD_NUDGE_INSTRUCTION.includes('<story_state>'), 'nudge keeps the ledger contract');

console.log('passiveEnding: all assertions passed');
