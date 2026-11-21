import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundVisibleNarration } from './pointOfView.js';

test('a private receiver cannot reveal a counted sequence of tones to the viewpoint', () => {
  const source = 'Thắng nhấc ống nghe rồi áp vào tai. Tiếng tút dài vọng ra từ loa ống nghe, lặp lại bốn lần không có người nhấc máy. Thắng đặt ống nghe xuống.';
  assert.equal(groundVisibleNarration(source), 'Thắng nhấc ống nghe rồi áp vào tai. Thắng đặt ống nghe xuống.');
});

test('an audible sound through a barrier does not establish visual details', () => {
  const source = 'Tiếng đế giày da nện trên nền bê tông bên kia cánh cửa sắt, khoảng cách chỉ còn chừng chục mét. Bên trong xưởng, nắm đấm đập thình thình vào mặt tôn cánh cửa.';
  const result = groundVisibleNarration(source);
  assert.match(result, /Tiếng bước chân nện/);
  assert.match(result, /tiếng đập thình thình/);
  assert.doesNotMatch(result, /giày da|chục mét|nắm đấm/);
});

test('dialogue, story metadata, direct sight and an audible speaker are preserved', () => {
  const source = 'Thắng áp điện thoại vào tai rồi bật loa ngoài. Tiếng tút dài vọng ra từ máy, lặp lại bốn lần. "Tiếng đế giày da nện sau cánh cửa sắt." <note>Tiếng đế giày da nện sau cánh cửa sắt.</note> Qua cửa mở, đôi giày da lộ rõ.';
  assert.equal(groundVisibleNarration(source), source);
});
