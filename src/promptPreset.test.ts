import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildMasterSystemInstruction, weaveTurnReminder } from '../systemPromptCore.js';
import {
  applyPromptPreset,
  sectionIdOf,
  loadPromptPreset,
  loadRoleplayPromptPreset,
  savePromptPreset,
  EMPTY_PRESET,
  PROMPT_PRESET_KEY,
  TOGGLEABLE_SECTIONS,
} from './promptPreset.js';

const build = () => buildMasterSystemInstruction({
  charList: [{ id: 'char_1', name: 'Lục Cảnh Thần', title: 'Nhân vật độc lập', category: 'Đời thường', personality: 'Giả ngoan, toan tính', scenario: 'Đêm ở quán nhậu ven đường', firstMessage: 'Chị Linh?' }],
  userPersona: { personaName: 'Trúc Linh', personaBio: 'Cô gái say rượu' },
  sessionLore: ['Trúc Linh đã uống quá nhiều', 'Cảnh Thần giấu chuyện về mẹ Trâm'],
  storyState: 'Nhân vật & hiện diện:\n- Lục Cảnh Thần có mặt',
  responseStyle: 'novel',
  maxTokens: 64000,
  currentWorld: { currentLocation: 'ven đường', currentTime: 'đêm muộn', weather: 'gió lạnh' },
  isFreeChat: false,
  bareBones: [{ name: 'Điều tra', prompt: 'Tìm lý do' }],
  scenarioStartSeed: 'Một cơn mưa bất chợt',
  preConfigMode: 'chat_rp',
  pureRandom: false,
});

// 1. Empty preset must not change a single byte of the prompt.
const prompt = build();
const golden = fs.readFileSync(new URL('./fixtures/prompt.golden.txt', import.meta.url), 'utf8');
assert.equal(prompt.trimEnd(), golden.trimEnd(), 'builder output drifted from the captured golden');
assert.equal(applyPromptPreset(prompt, EMPTY_PRESET), prompt, 'empty preset must be a no-op');

// 2. Section ids are readable and only toggleable ones are exposed.
assert.equal(sectionIdOf('GHI CHÚ & ĐỘC THOẠI:\nnội dung'), 'GHI CHÚ & ĐỘC THOẠI');
assert.equal(sectionIdOf('Bạn là người kể chuyện...'), '');
assert.equal(sectionIdOf('MỤC TIÊU, XUNG ĐỘT & HẬU QUẢ:\nnội dung'), 'MỤC TIÊU, XUNG ĐỘT & HẬU QUẢ');
for (const id of TOGGLEABLE_SECTIONS) {
  assert.ok(prompt.includes(`${id}:`), `toggleable section missing from prompt: ${id}`);
}

// 3. Disabling a section removes it and nothing else.
const withoutNotes = applyPromptPreset(prompt, { disabledSections: ['GHI CHÚ & ĐỘC THOẠI'], extraInstructions: '' });
assert.ok(!withoutNotes.includes('GHI CHÚ & ĐỘC THOẠI:'), 'disabled section must be gone');
assert.ok(withoutNotes.includes('CHI TIẾT CỤ THỂ:'), 'other sections must survive');
assert.ok(withoutNotes.includes('HỢP ĐỒNG ĐẦU RA'), 'output contract must survive');
assert.ok(withoutNotes.length < prompt.length);

// 4. Extra instructions must ride INSIDE the contract block, because that block is relocated to the
// end of the message list (depth injection). Outside it, they stay in the system prompt and lose.
const withExtra = applyPromptPreset(prompt, { disabledSections: [], extraInstructions: 'Viết câu ngắn hơn.' });
assert.ok(withExtra.includes('CHỈ THỊ RIÊNG'));
assert.ok(withExtra.indexOf('Viết câu ngắn hơn.') > withExtra.indexOf('HỢP ĐỒNG ĐẦU RA'), 'extra must sit inside the contract block');
assert.ok(withExtra.trimEnd().endsWith('và môi trường.'), 'contract must stay last');

// 5. Storage round-trip and corrupt-input safety.
const store = new Map<string, string>();
const fake = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
savePromptPreset({ disabledSections: ['CHI TIẾT CỤ THỂ'], extraInstructions: 'x' }, fake);
assert.deepEqual(loadPromptPreset(fake), { disabledSections: ['CHI TIẾT CỤ THỂ'], extraInstructions: 'x' });
store.set(PROMPT_PRESET_KEY, '{not json');
assert.deepEqual(loadPromptPreset(fake), EMPTY_PRESET, 'corrupt preset falls back to empty');
store.set(PROMPT_PRESET_KEY, '{"disabledSections":[1,"CHI TIẾT CỤ THỂ"]}');
assert.deepEqual(loadPromptPreset(fake).disabledSections, ['CHI TIẾT CỤ THỂ'], 'non-strings dropped');

// 6. Roleplay preset persistence across tab/panel reloads (including explicit false and variation=0).
store.delete(PROMPT_PRESET_KEY);
assert.deepEqual(loadRoleplayPromptPreset(false, fake), {
  disabledSections: [],
  extraInstructions: '',
  faithMagnus: true,
  variation: 65,
  randomizer: true,
  bannedWords: true,
});
savePromptPreset({
  disabledSections: ['NHỊP THAY ĐỔI'],
  extraInstructions: 'Giữ nhịp chậm.',
  faithMagnus: false,
  interactionStyle: 'stoic',
  sonize: true,
  faithMode: true,
  variation: 0,
  randomizer: false,
  bannedWords: false,
  disabledLifeAspects: ['weather_microclimate', 'tiny_hobbies'],
  pronounLock: 'Cảnh Thần xưng em - gọi chị',
}, fake);
assert.deepEqual(loadRoleplayPromptPreset(false, fake), {
  disabledSections: ['NHỊP THAY ĐỔI'],
  extraInstructions: 'Giữ nhịp chậm.',
  faithMagnus: false,
  interactionStyle: 'stoic',
  sonize: true,
  faithMode: true,
  variation: 0,
  randomizer: false,
  bannedWords: false,
  disabledLifeAspects: ['weather_microclimate', 'tiny_hobbies'],
  pronounLock: 'Cảnh Thần xưng em - gọi chị',
});

console.log('prompt preset tests passed');

const turns = [
  { role: 'user', content: 'Earlier turn' },
  { role: 'model', content: 'Earlier reply' },
  { role: 'user', content: 'Current turn' },
];
const reminded = weaveTurnReminder(turns);
assert.deepEqual(reminded.slice(0, 2), turns.slice(0, 2));
assert.ok(reminded[2].content.endsWith('Current turn'));
assert.ok(reminded[2].content.length > turns[2].content.length);
assert.deepEqual(weaveTurnReminder(turns, false), turns);

const memoryPrompt = buildMasterSystemInstruction({
  charList: [],
  isFreeChat: false,
  recentContext: 'compass',
  sessionLore: ['unrelated old haystack', 'borrowed compass returns Friday', 'recent one', 'recent two', 'recent three', 'recent four'],
});
assert.ok(memoryPrompt.includes('borrowed compass returns Friday'));
assert.ok(memoryPrompt.includes('recent four'));
assert.ok(!memoryPrompt.includes('unrelated old haystack'));
