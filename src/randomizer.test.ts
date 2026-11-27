import assert from 'node:assert/strict';
import {
  applyRandomizerPrompt,
  buildSceneOpportunity,
  clampRange,
  LIFE_ASPECT_MODULES,
  pickLifeAspectsForTurn,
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

const histories = Array.from({ length: 32 }, (_, index) => [{ role: 'user', content: `Turn ${index}` }]);
const outputs = histories.map((messages) => buildSceneOpportunity(messages));
assert.ok(outputs.some(Boolean));
assert.ok(outputs.includes(''), 'some turns should have no opportunity');
assert.ok(new Set(outputs.filter(Boolean)).size > 1, 'opportunity changes with the scene');
const messages = histories[outputs.findIndex(Boolean)];
const injected = applyRandomizerPrompt(prompt, { randomizer: true }, { ...options, messages });
assert.ok(injected.includes(buildSceneOpportunity(messages)));
assert.equal(injected.split(buildSceneOpportunity(messages)).length, 2);
assert.ok(injected.indexOf(buildSceneOpportunity(messages)) < injected.indexOf(options.contractMarker));
assert.equal(injected, applyRandomizerPrompt(prompt, { randomizer: true }, { ...options, messages }));
assert.ok(!injected.includes('range='));

// 7. 12-dimension life-aspects randomizer: full coverage, filtering, anti-repetition, and zero forbidden words.
assert.equal(LIFE_ASPECT_MODULES.length, 12);
const pickedAll = pickLifeAspectsForTurn(messages, [], 2);
assert.equal(pickedAll.length, 2);
assert.notEqual(pickedAll[0].id, pickedAll[1].id);

const onlyWeather = LIFE_ASPECT_MODULES.filter((m) => m.id !== 'weather_microclimate').map((m) => m.id);
const pickedFiltered = pickLifeAspectsForTurn(messages, onlyWeather, 2);
assert.equal(pickedFiltered.length, 1);
assert.equal(pickedFiltered[0].id, 'weather_microclimate');

const allDisabled = LIFE_ASPECT_MODULES.map((m) => m.id);
assert.deepEqual(pickLifeAspectsForTurn(messages, allDisabled, 2), []);

const injectedWithAspects = applyRandomizerPrompt(
  prompt,
  { randomizer: true, disabledLifeAspects: onlyWeather },
  { ...options, messages },
);
assert.ok(injectedWithAspects.includes('[Thời tiết & Vi khí hậu]:'));
for (const mod of LIFE_ASPECT_MODULES) {
  for (const v of mod.variants) {
    assert.ok(!v.includes('NPC'), `life aspect variant must not contain NPC: ${mod.id}`);
    assert.ok(!v.includes('CẤM'), `life aspect variant must not contain CẤM: ${mod.id}`);
  }
}

// 8. Regenerate re-rolls scene opportunity & 3 fresh life aspects, avoiding rejected variants.
const skippedTurn = histories[outputs.findIndex((o) => o === '')];
const regenCue = buildSceneOpportunity(skippedTurn, {}, { regenNonce: 42, rejectedVariants: [] });
assert.ok(regenCue.length > 0, 'regenerate should never silently skip rolling an event');
const regenAspects1 = pickLifeAspectsForTurn(skippedTurn, [], 3, {
  regenNonce: 101,
  rejectedVariants: ['Ngoài cửa mưa tạt gió lùa lạnh buốt, áo khoác ướt sũng.'],
});
const regenAspects2 = pickLifeAspectsForTurn(skippedTurn, [], 3, {
  regenNonce: 20202,
  rejectedVariants: ['Ngoài cửa mưa tạt gió lùa lạnh buốt, áo khoác ướt sũng.'],
});
assert.equal(regenAspects1.length, 3);
assert.equal(regenAspects2.length, 3);
assert.notEqual(
  regenAspects1.map((a) => `${a.id}:${a.detail}`).join('|'),
  regenAspects2.map((a) => `${a.id}:${a.detail}`).join('|'),
);
