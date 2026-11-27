import assert from 'node:assert/strict';
import {
  applyVariationPrompt,
  buildVariationSection,
  clampVariation,
  detectRepeatedMotifs,
  variationBand,
} from './variation.js';

// 1. The dial is clamped and rounded; garbage falls back to off, not to NaN.
assert.equal(clampVariation(150), 100);
assert.equal(clampVariation(-5), 0);
assert.equal(clampVariation('40'), 40);
assert.equal(clampVariation(33.6), 34);
assert.equal(clampVariation(Number.NaN), 0);
assert.equal(clampVariation(undefined), 0);

// 2. Band boundaries.
assert.equal(variationBand(0), 'off');
assert.equal(variationBand(1), 'low');
assert.equal(variationBand(25), 'low');
assert.equal(variationBand(26), 'mid');
assert.equal(variationBand(50), 'mid');
assert.equal(variationBand(51), 'high');
assert.equal(variationBand(75), 'high');
assert.equal(variationBand(76), 'max');

// 3. Detector: three replies opening the same way and repeating one distinctive word.
const replies = [
  { role: 'assistant', content: '*Cơn mưa ngoài cửa sổ vẫn nặng hạt.* Cô đứng dậy, kéo tấm rèm. "Đi thôi."' },
  { role: 'user', content: 'Tôi gật đầu.' },
  { role: 'model', content: '*Cơn mưa ngoài cửa sổ vẫn nặng hạt.* Hắn nhìn ra ngoài, rồi bật lửa. "Chờ chút."' },
  { role: 'assistant', content: '*Cơn mưa ngoài cửa sổ vẫn nặng hạt.* Không ai nói gì thêm, chỉ có tiếng mưa.' },
];
const motifs = detectRepeatedMotifs(replies);
assert.equal(motifs.openings.length, 1, 'repeated stage opening must be reported');
assert.equal(motifs.openings[0].count, 3);
assert.ok(motifs.words.some((w) => w.text === 'mưa' || w.text === 'nặng'), 'repeated distinctive word must be reported');

// Character names are excluded so a cast member showing up every turn is not "repetition".
const withoutName = detectRepeatedMotifs(replies, { characterNames: ['mưa'] });
assert.ok(!withoutName.words.some((w) => w.text === 'mưa'), 'character name must be excluded');

// Fewer than three replies: nothing to infer, no noise.
assert.deepEqual(detectRepeatedMotifs(replies.slice(0, 2)), { openings: [], words: [], starters: [] });

// 4. Section text carries the level and the ban list.
const section = buildVariationSection(60, motifs);
assert.ok(section.includes('60%'));
assert.ok(section.includes('KHÔNG LẶP LẠI'));
assert.ok(section.includes('Mở cảnh bằng'));
assert.equal(buildVariationSection(0, motifs), '', 'zero must produce no section at all');

// 5. Injection into a prompt: 0 leaves the prompt byte-identical, >0 lands before the contract.
const prompt = 'LUẬT A\n\nHỢP ĐỒNG ĐẦU RA\nnội dung';
const options = { contractMarker: '\n\nHỢP ĐỒNG ĐẦU RA' };
assert.equal(applyVariationPrompt(prompt, { variation: 0 }, replies, options), prompt);
assert.equal(applyVariationPrompt(prompt, {}, replies, options), prompt);
const injected = applyVariationPrompt(prompt, { variation: 80 }, replies, options);
assert.ok(injected.includes('BIẾN THIÊN NGẪU NHIÊN (80%)'));
assert.ok(injected.indexOf('BIẾN THIÊN NGẪU NHIÊN') < injected.indexOf('HỢP ĐỒNG ĐẦU RA'));
assert.ok(injected.trimEnd().endsWith('nội dung'), 'contract body must stay last');
// Free chat has no contract: the dial must not invent one.
assert.equal(applyVariationPrompt('Bạn là trợ lý.', { variation: 90 }, replies, options), 'Bạn là trợ lý.');

// 6. Catch repeated Vietnamese colors, compound objects, and place names right from 2 replies.
const twoTurnRepeat = [
  { role: 'assistant', content: 'Trong quán nhậu, cô đặt tách sứ màu vàng xuống cạnh khay đỏ.' },
  { role: 'user', content: 'Tôi nhìn sang.' },
  { role: 'assistant', content: 'Giữa quán nhậu ồn ào, tách sứ dưới ánh đèn vàng vẫn nằm cạnh khay đỏ.' },
];
const twoMotifs = detectRepeatedMotifs(twoTurnRepeat);
const detectedTexts = twoMotifs.words.map((w) => w.text);
assert.ok(detectedTexts.includes('vàng'), 'repeated color (vàng) must be caught on 2nd reply');
assert.ok(detectedTexts.includes('đỏ'), 'repeated 2-char color (đỏ) must be caught despite length < 3');
assert.ok(detectedTexts.includes('quán nhậu'), 'repeated compound location (quán nhậu) must be caught');
assert.ok(detectedTexts.includes('tách sứ'), 'repeated compound object (tách sứ) must be caught');

console.log('variation tests passed');
