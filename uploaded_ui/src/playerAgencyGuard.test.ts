import assert from 'node:assert/strict';
import {
  findMetaNarration,
  findPlayerBodyActions,
  findAgencyIssues,
} from './playerAgencyGuard.js';

const PLAYER = 'Trúc Linh';
const USER_ACTION = 'Trúc Linh đẩy mạnh cánh cửa xe, loạng choạng bước xuống mặt đường nhựa. Cô không nhìn lại, chỉ siết chặt chiếc túi xách trong tay.';

// --- meta-narration: real strings from the measured runs -------------------
const meta = findMetaNarration('Cậu đứng im lìm chắn gió cho cô, không lập tức chạm vào người cô để ép buộc.');
assert.equal(meta.length, 1, 'must flag "không chạm vào người cô"');
assert.equal(meta[0].kind, 'meta-narration');

assert.equal(findMetaNarration('Cậu không chạm vào người cô, không kéo hay đẩy cơ thể cô.').length, 1);
assert.equal(findMetaNarration('Cậu không nói gì, chỉ nhìn theo bóng lưng cô.').length, 0, 'silence is not meta-narration');
assert.equal(findMetaNarration('Cô không giữ được bình tĩnh.').length, 0, 'player negating their own body is not meta-narration');

// --- player body: name as subject, verb absent from the player's message ---
const body = findPlayerBodyActions('Trúc Linh vấp phải một nắp cống rồi ngã dúi dục.', PLAYER, USER_ACTION);
assert.equal(body.length, 1);
assert.ok(body[0].reason.includes('vấp') || body[0].reason.includes('ngã'));

// Object position must not be flagged: the NPC is acting, not the player.
assert.equal(
  findPlayerBodyActions('Cảnh Thần bước lên chắn trước Trúc Linh, không để cô đi tiếp.', PLAYER, USER_ACTION).length,
  0,
  'object position is not god-moding'
);

// A verb the player already wrote is their own narration, not an invention.
assert.equal(
  findPlayerBodyActions('Trúc Linh bước thêm một bước về phía mép đường.', PLAYER, USER_ACTION).length,
  0,
  'verb present in the player message must not be flagged'
);

// Pronoun-only subjects are outside regex reach; document the boundary rather than guess.
assert.equal(
  findPlayerBodyActions('Chiếc giày bệt quẹt lên gờ đá làm cô hơi chúi người về phía trước.', PLAYER, USER_ACTION).length,
  0,
  'body-part causality is a known blind spot'
);

// Dialogue must not count as narration — including a quote that opens in one sentence and closes in
// the next (the case that produced a false "god-moding" warning on a real reply).
assert.equal(
  findPlayerBodyActions('"Chị Linh, đừng ngồi dưới đất thế này, lạnh lắm."', PLAYER, USER_ACTION).length,
  0,
  'quoted dialogue is not god-moding'
);
assert.equal(
  findMetaNarration('"Chị không muốn uống nước, cũng không chịu ngẩng lên nhìn em..." Giọng cậu cất lên giữa màn đêm.').length,
  0,
  'multi-sentence dialogue must be stripped before matching'
);
assert.equal(
  findPlayerBodyActions('Cảnh Thần nói: "Đừng ngồi dưới đất. Chị Linh, đứng lên đi." Rồi cậu im lặng.', PLAYER, USER_ACTION).length,
  0,
  'dialogue spanning two sentences never becomes narration'
);

// --- combined -------------------------------------------------------------
const combined = findAgencyIssues(
  'Cậu không chạm vào người cô. Trúc Linh vấp phải nắp cống.',
  PLAYER,
  USER_ACTION
);
assert.equal(combined.length, 2);
assert.deepEqual(combined.map((i) => i.kind).sort(), ['meta-narration', 'player-body']);

console.log('player agency guard tests passed');