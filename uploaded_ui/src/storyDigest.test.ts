import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIGEST_MARKER,
  DIGEST_MAX_CHARS,
  buildDigestPrompt,
  digestCoverage,
  formatDigest,
  needsDigest,
  parseDigest,
} from './storyDigest.js';

test('digest triggers every five messages, not on every turn', () => {
  assert.equal(needsDigest(4, []), false, 'short thread never digests');
  assert.equal(needsDigest(9, []), false, 'below the first window');
  assert.equal(needsDigest(10, []), true, 'first digest after ten messages');
  const stored = [`${DIGEST_MARKER} tới lượt 12: mọi thứ đang treo.`];
  assert.equal(needsDigest(14, stored), false, 'no re-digest two turns later');
  assert.equal(needsDigest(17, stored), true, 'digest again after five new messages');
  assert.equal(digestCoverage(stored), 12);
  assert.equal(digestCoverage(['TÓM TẮT tới lượt 30: cũ', ...stored]), 12, 'other markers are ignored');
});

test('digest parsing tolerates fences, prose and out-of-range probabilities', () => {
  const parsed = parseDigest([
    '```json',
    '{"tomTat":"Họ rời sân bay.","huongSapToi":[',
    '{"huong":"Chuyến xe bị hoãn","xacSuat":140},',
    '{"huong":"Một người quen xuất hiện","xacSuat":22.6},',
    '{"huong":"Cơn mưa kéo tới","xacSuat":-3},',
    '{"huong":"Hướng thứ tư bị bỏ","xacSuat":10}]}',
    '```',
  ].join('\n'));
  assert.ok(parsed);
  assert.equal(parsed.tomTat, 'Họ rời sân bay.');
  assert.equal(parsed.huongSapToi.length, 3, 'at most three beats survive');
  assert.deepEqual(parsed.huongSapToi.map((b) => b.xacSuat), [100, 23, 0]);
  assert.equal(parseDigest('không có json ở đây'), null);
  assert.equal(parseDigest('{"tomTat":"","huongSapToi":[]}'), null, 'empty digest is a failure, not a blank memory');
});

test('formatted digest is one marked, bounded line that reads as a suggestion', () => {
  const line = formatDigest({
    tomTat: 'Ren đã đổi lịch bơi và Yui phản đối.',
    huongSapToi: [
      { huong: 'Yui tự gọi cho ban tổ chức', xacSuat: 55 },
      { huong: 'Buổi tập bị dời sang sáng mai', xacSuat: 30 },
    ],
  }, 20);
  assert.ok(line.startsWith(`${DIGEST_MARKER} tới lượt 20:`));
  assert.ok(line.includes('Yui tự gọi cho ban tổ chức (55%)'));
  assert.ok(line.includes('không bắt buộc'));
  assert.equal(digestCoverage([line]), 20);

  const long = formatDigest({
    tomTat: 'x'.repeat(DIGEST_MAX_CHARS + 500),
    huongSapToi: [],
  }, 5);
  assert.ok(long.length <= DIGEST_MARKER.length + 40 + DIGEST_MAX_CHARS + 1);
});

test('digest transcript drops state blocks and keeps the newest material', () => {
  const messages = [
    { role: 'user', content: 'Đầu truyện.' },
    { role: 'model', content: 'Câu chuyện mở ra.\n<story_state>{"a":1}</story_state>' },
    { role: 'user', content: 'Cuối truyện.' },
  ];
  const prompt = buildDigestPrompt(messages);
  assert.ok(prompt.user.includes('NGƯỜI CHƠI: Cuối truyện.'));
  assert.ok(!prompt.user.includes('<story_state>'), 'ledger never enters the digest input');
  assert.ok(prompt.system.includes('JSON'), 'the contract asks for JSON only');
  assert.ok(prompt.system.includes('người chơi'), 'the digest may not write for the player');
});
