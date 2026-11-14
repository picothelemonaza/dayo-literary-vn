import assert from 'node:assert/strict';
import {
  applyRandomizerPrompt,
  buildTagInstruction,
  clampRange,
  RANDOM_TAGS,
  resolveTags,
  stripRandomTags,
  tagFor,
} from './randomizer.js';

// 1. Range is clamped; garbage keeps the fallback instead of becoming NaN.
assert.equal(clampRange(200, 100), 200);
assert.equal(clampRange(0, 100), 2);
assert.equal(clampRange(999999, 100), 5000);
assert.equal(clampRange('150', 100), 150);
assert.equal(clampRange(Number.NaN, 100), 100);
assert.equal(clampRange(undefined, 100), 100);

// 2. Tag text matches the agreed syntax.
assert.equal(tagFor({ key: 'region', label: '', range: 200 }), '<region,range=200>');
assert.deepEqual(
  RANDOM_TAGS.map(tagFor),
  ['<region,range=200>', '<time,range=120>', '<event,range=150>', '<palette,range=80>',
   '<situation,range=150>', '<location,range=200>', '<weather,range=60>', '<ambience,range=60>']
);

// 3. Preset overrides change only the range, never the tag list.
const overridden = resolveTags({ region: 300, location: 5 });
assert.equal(overridden.find((t) => t.key === 'region')!.range, 300);
assert.equal(overridden.find((t) => t.key === 'location')!.range, 5);
assert.equal(overridden.find((t) => t.key === 'time')!.range, 120, 'unset keys keep defaults');

// 4. The instruction teaches the actual algorithm: build N, index first, equal odds, no bias.
const instruction = buildTagInstruction(resolveTags({ region: 200 }));
assert.ok(instruction.includes('<region,range=200>'));
for (const phrase of ['NGẦM', 'xác suất bằng nhau', '[1..range]', 'Cấm lấy ứng viên đầu danh sách', '<story_state>', 'KHÔNG ĐƯỢC IN RA']) {
  assert.ok(instruction.includes(phrase), `missing rule: ${phrase}`);
}

// 5. Leaked tags are stripped from prose; real story tags survive.
assert.equal(stripRandomTags('Trời lạnh. <region,range=200> Cô ấy mở cửa.'), 'Trời lạnh. Cô ấy mở cửa.');
assert.equal(stripRandomTags('<event,range=150>'), '');
assert.equal(stripRandomTags('a<note>x</note>b'), 'a<note>x</note>b');
assert.equal(stripRandomTags('<story_state>{"version":1}</story_state>'), '<story_state>{"version":1}</story_state>');
assert.equal(stripRandomTags('<weird,range=9>'), '', 'any range tag is treated as ours');

// 6. Injection: off -> untouched, on -> before contract, free chat -> untouched, deterministic.
const prompt = 'LUẬT A\n\nHỢP ĐỒNG ĐẦU RA\nnội dung';
const options = { contractMarker: '\n\nHỢP ĐỒNG ĐẦU RA' };
assert.equal(applyRandomizerPrompt(prompt, {}, options), prompt);
assert.equal(applyRandomizerPrompt(prompt, { randomizer: false }, options), prompt);
assert.equal(applyRandomizerPrompt('Bạn là trợ lý.', { randomizer: true }, options), 'Bạn là trợ lý.');

const injected = applyRandomizerPrompt(prompt, { randomizer: true }, options);
assert.ok(injected.includes('[TAG QUAY NGẪU NHIÊN'));
assert.ok(injected.includes('<region,range=200>'));
assert.ok(injected.indexOf('[TAG QUAY NGẪU NHIÊN') < injected.indexOf('HỢP ĐỒNG ĐẦU RA'));
assert.ok(injected.trimEnd().endsWith('nội dung'), 'contract body must stay last');
assert.equal(injected, applyRandomizerPrompt(prompt, { randomizer: true }, options), 'no client-side randomness');

// 7. Custom ranges flow through the preset path.
const custom = applyRandomizerPrompt(prompt, { randomizer: true, randomRanges: { region: 300 } }, options);
assert.ok(custom.includes('<region,range=300>'));
assert.ok(custom.includes('<time,range=120>'));

console.log('randomizer tests passed');
