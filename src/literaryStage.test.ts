import assert from 'node:assert/strict';
import {
  LITERARY_STAGE_KEY,
  addLiteraryStageItem,
  deleteLiteraryStageItem,
  getActiveLiteraryStageTexts,
  loadLiteraryStageItems,
  moveLiteraryStageItem,
  updateLiteraryStageItem,
} from './literaryStage.js';
import { applyPromptPreset, EMPTY_PRESET, sanitizePreset } from './promptPreset.js';
import { buildMasterSystemInstruction } from '../systemPromptCore.js';

const store = new Map<string, string>();
const fakeStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};

// 1. Add, persist, edit, reorder, and delete Stage of Literary items in storage
let items = addLiteraryStageItem({ content: 'Bớt lặp tên quán cà phê.', scope: 'global' }, fakeStorage);
assert.equal(items.length, 1);
assert.ok(store.has(LITERARY_STAGE_KEY));

items = addLiteraryStageItem(
  {
    content: 'Thoại nhân vật phụ cộc lốc hơn.',
    scope: 'session',
    sessionId: 'sess_1',
    sessionTitle: 'Quán đêm',
    sourceMessageId: 'msg_1',
  },
  fakeStorage
);
assert.equal(items.length, 2);

// Reload simulates opening a tab or regenerating messages — items remain intact
const reloaded = loadLiteraryStageItems(fakeStorage);
assert.equal(reloaded.length, 2);
assert.deepEqual(getActiveLiteraryStageTexts(reloaded, 'sess_1'), [
  'Bớt lặp tên quán cà phê.',
  'Thoại nhân vật phụ cộc lốc hơn.',
]);
assert.deepEqual(getActiveLiteraryStageTexts(reloaded, 'sess_2'), [
  'Bớt lặp tên quán cà phê.',
]);

// Edit & disable
const secondId = reloaded[1].id;
items = updateLiteraryStageItem(secondId, { content: 'Thoại cộc lốc và né tránh hơn.' }, fakeStorage);
assert.equal(items[1].content, 'Thoại cộc lốc và né tránh hơn.');
items = updateLiteraryStageItem(secondId, { enabled: false }, fakeStorage);
assert.deepEqual(getActiveLiteraryStageTexts(items, 'sess_1'), ['Bớt lặp tên quán cà phê.']);

// Reorder & delete
items = moveLiteraryStageItem(secondId, 'up', fakeStorage);
assert.equal(items[0].id, secondId);
items = deleteLiteraryStageItem(secondId, fakeStorage);
assert.equal(items.length, 1);

// 2. PromptPreset integration & EMPTY_PRESET invariance
const basePrompt = buildMasterSystemInstruction({ charList: [{ name: 'Vanya' }], userPersona: { personaName: 'Mai' } });
assert.equal(applyPromptPreset(basePrompt, EMPTY_PRESET), basePrompt);

const withStage = applyPromptPreset(basePrompt, sanitizePreset({
  disabledSections: [],
  extraInstructions: 'Giữ nhịp chậm.',
  literaryStage: ['Bớt lặp màu sắc.', 'Kết thúc mở tự nhiên.'],
}));
assert.ok(withStage.includes('STAGE OF LITERARY'));
assert.ok(withStage.includes('- Bớt lặp màu sắc.'));
assert.ok(withStage.includes('CHỈ THỊ RIÊNG'));
assert.ok(withStage.indexOf('STAGE OF LITERARY') > withStage.indexOf('HỢP ĐỒNG ĐẦU RA'));
assert.ok(withStage.trimEnd().endsWith('và môi trường.'));

console.log('literaryStage tests passed');
