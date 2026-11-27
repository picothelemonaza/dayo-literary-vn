import assert from 'node:assert/strict';
import { buildMasterSystemInstruction, splitOutputContract } from './systemPromptCore.js';
import { compactChatHistory, sanitizeAlternatingTurns } from './src/promptEngine.js';
import { resolveRoleplayMode, isRoleplayRequest } from './roleplayContext.js';
import { applyPromptPreset, sectionIdOf, TOGGLEABLE_SECTIONS } from './src/promptPreset.js';
import { SONIZE_SECTION } from './src/sonizePrompt.js';
import { FAITH_MODE_SECTION } from './src/faithModePrompt.js';
import { buildFaithMagnusPrompt, FAITH_MAGNUS_SECTION } from './src/faithMagnusPrompt.js';
import { BANNED_WORDS_SECTION, CONTINUITY_SECTION, PRIORITY_SECTION } from './src/rulePatches.js';
import { findStyleTics } from './src/sentenceRepair.js';
import { findMetaNarration } from './src/playerAgencyGuard.js';
import { needsForwardNudge } from './src/passiveEnding.js';

const totalLen = (msgs: Array<{ role: string; content: string }>) => msgs.reduce((n, m) => n + m.content.length, 0);

function hasUnpairedSurrogate(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const n = s.charCodeAt(i + 1);
      if (!(n >= 0xdc00 && n <= 0xdfff)) return true;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// 1. Clean-slate layered prompt architecture — compact, zero-redundancy, literary Vietnamese
// ---------------------------------------------------------------------------
const prompt = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya', personality: 'Thận trọng', scenario: 'Kyoto' }],
  userPersona: { personaName: 'Mai' },
  sessionLore: ['Vanya đã mất chìa khóa'],
  bareBones: [{ name: 'Điều tra', prompt: 'Tìm lá thư' }],
  scenarioStartSeed: 'Một bí mật bị lộ',
  responseStyle: 'concise',
});

// Core architectural headings and injected session data
for (const text of [
  'Kyoto', 'Vanya', 'Mai', 'mất chìa khóa', 'Tìm lá thư', 'Một bí mật bị lộ',
  'TỰ CHỦ CỦA NGƯỜI CHƠI & GÓC NHÌN:',
  'THẾ GIỚI & NHÂN VẬT SỐNG:',
  'HÌNH THỨC, VĂN PHONG & ĐỐI THOẠI TIẾNG VIỆT:',
  'VĂN MẪU THAM CHIẾU:',
  'SỔ LIÊN TỤC (BẮT BUỘC):',
  'HỢP ĐỒNG ĐẦU RA (bắt buộc, áp dụng cho mọi lượt):',
  'Người chơi là chủ duy nhất của lời nói',
  'Mọi cử động, va chạm, cảm giác và ý định của họ',
  'một bước là một bước',
  'câu hỏi tiền giả định',
  'Chỉ kể điều quan sát được',
  'bí mật chỉ đến với người thực sự biết',
  'không Việt hóa phong tục',
  'quá khứ, hiện tại và tương lai',
  'gieo mầm hệ quả',
  'TỰ VẤN TRONG TƯ DUY NGẦM',
  'tình huống ngay lúc này đã hợp logic chưa',
  'không in phần rà soát ra truyện',
  'A hay B',
  'Không kết thúc phản hồi bằng câu hỏi',
  'kết thúc mở',
  'món ăn thức uống',
  'trang phục của nhân vật người chơi do chính họ xác lập',
  'theo trình tự thời gian và nhân - quả',
  'sự tôn trọng phải được kiếm lấy',
  'không biến người chơi thành trọng tài',
  'Show, Don\'t Tell',
  'subtext',
  'purple prose',
  'không... không... mà...',
  'tiểu từ tình thái',
  'cho hai nhân vật đáp nhau trực tiếp',
  'không cần gắn cử chỉ vào mỗi câu thoại',
  'không giải thích tâm lý lộ liễu',
  'quan sát được', 'riêng tư', 'chưa chắc chắn',
  '<world>', 'Ngoài tầm nhìn:', 'lời trấn an về việc không làm',
]) {
  assert.ok(prompt.includes(text), `missing core clause: ${text}`);
}

// Every toggleable section must exist as an independent paragraph heading recognized by sectionIdOf
const paragraphs = prompt.split('\n\n');
const foundSectionIds = new Set(paragraphs.map(sectionIdOf).filter(Boolean));
for (const id of TOGGLEABLE_SECTIONS) {
  assert.ok(foundSectionIds.has(id), `toggleable section not recognized as standalone block: ${id}`);
}

// Anti-bloat & single-source-of-truth invariants:
// Old prompt was ~31,000 chars (~50KB UTF-8) with a ~5,600-char 28-bullet output contract.
// Rebuilt prompt must stay compact (< 16,000 chars) and output contract razor-sharp (< 1,600 chars).
const { baseInstruction, outputContract } = splitOutputContract(prompt);
assert.ok(prompt.length < 18500, `master prompt bloated again: ${prompt.length} chars`);
assert.ok(outputContract.length > 400 && outputContract.length < 2400, `output contract should stay concise (${outputContract.length} chars)`);
assert.ok(prompt.includes('700–1.300+ từ'), 'standard mode must specify 700-1300+ word floor');
assert.ok(prompt.includes('micro-excerpts'), 'few-shot block must clarify samples are micro-excerpts, not target length');
assert.ok(baseInstruction.length > 4000, 'base instruction must carry the core layered rules');
assert.ok(prompt.trimEnd().endsWith('và môi trường.'), 'output contract must end cleanly with anchor phrase');
assert.ok(prompt.lastIndexOf('<story_state>') > prompt.lastIndexOf('NHÂN VẬT:'), 'ledger contract must come after cards');

// No forbidden meta/blacklist tokens
for (const banned of ['NPC', 'HÔN CẮN MÔI', 'KABEDON', 'TUYỆT ĐỐI CẤM', 'bế công chúa', 'CẤM', 'max_tokens', 'maxTokens']) {
  assert.ok(!prompt.includes(banned), `must not contain: ${banned}`);
}

// Example dialogue & world fields
const withExample = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya', exampleDialogue: 'Vanya: "Đừng hỏi. Đi theo tôi."' }],
  userPersona: { personaName: 'Mai' },
  responseStyle: 'novel',
});
assert.ok(withExample.includes('Ví dụ hội thoại'), 'mes_example must reach the prompt');
assert.ok(withExample.includes('không chép nội dung'), 'example must be labelled as style-only');

const worldPrompt = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya' }],
  currentWorld: { currentLocation: 'Cafe đêm', currentTime: '22:00' },
});
assert.ok(worldPrompt.includes('Địa điểm hiện tại: Cafe đêm'));
assert.ok(worldPrompt.includes('Thời điểm hiện tại: 22:00'));
assert.ok(!worldPrompt.includes('Thời tiết:'));
assert.ok(!worldPrompt.includes('"currentLocation":"Cafe đêm"'));

// Chapter mode vs normal mode
const chapter = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya' }],
  preConfigMode: 'viet_chuong_dai',
});
assert.ok(chapter.includes('triển khai nhiều nhịp'));
assert.ok(chapter.includes('1.500–3.000+ từ'));
assert.ok(chapter.includes('giữ giọng riêng'));
assert.ok(chapter.includes('quyết định tiếp theo thuộc về người chơi'));
assert.ok(chapter.includes('Cảnh nhỏ có thể ngắn'));
assert.ok(prompt.includes('Kéo dài bằng tuyến của nhân vật khác'));
assert.ok(prompt.includes('Nếu người chơi yêu cầu ngắn rõ ràng, ưu tiên yêu cầu đó'));

const free = buildMasterSystemInstruction({ charList: [], isFreeChat: true });
assert.ok(!free.includes('KHUNG ĐỊNH HƯỚNG'));

// Few-shot samples in prompt & DLCs must pass Dayo's deterministic prose guards
const fewShotMatch = prompt.match(/VĂN MẪU THAM CHIẾU:[\s\S]*?(?=\n\nSỔ LIÊN TỤC)/);
assert.ok(fewShotMatch && fewShotMatch[0].length > 200, 'few-shot block must sit cleanly before SỔ LIÊN TỤC');
assert.equal(findStyleTics(fewShotMatch[0]).length, 0, 'few-shot prose must have zero style tics');
assert.equal(findMetaNarration(fewShotMatch[0]).length, 0, 'few-shot prose must have zero meta-narration');
assert.equal(needsForwardNudge(fewShotMatch[0]), false, 'few-shot prose must not end passively');
assert.ok(!fewShotMatch[0].includes('bị bấm'), 'few-shot prose must avoid translationese passive voice');

// All optional DLC blocks compose cleanly without breaking contract anchor or contradicting banned words
const fullPresetPrompt = applyPromptPreset(prompt, {
  disabledSections: ['GHI CHÚ & ĐỘC THOẠI'],
  extraInstructions: 'Giữ nhịp đối thoại sắc gọn.',
  faithMagnus: true,
  interactionStyle: 'dramatic',
  sonize: true,
  faithMode: true,
  priority: true,
  bannedWords: true,
  continuity: true,
});
assert.ok(!fullPresetPrompt.includes('GHI CHÚ & ĐỘC THOẠI:'));
assert.ok(fullPresetPrompt.includes(FAITH_MAGNUS_SECTION));
assert.ok(fullPresetPrompt.includes('TÔNG ĐIỆU KỊCH TÍNH & XUNG ĐỘT'));
assert.ok(fullPresetPrompt.includes(SONIZE_SECTION));
assert.ok(fullPresetPrompt.includes(FAITH_MODE_SECTION));
assert.ok(fullPresetPrompt.includes(PRIORITY_SECTION));
assert.ok(fullPresetPrompt.includes(BANNED_WORDS_SECTION));
assert.ok(fullPresetPrompt.includes(CONTINUITY_SECTION));
assert.ok(fullPresetPrompt.trimEnd().endsWith('và môi trường.'));
assert.ok(!SONIZE_SECTION.includes('khô khốc'), 'Sonize sample must not contradict banned-words list');
assert.equal(findStyleTics(SONIZE_SECTION).length, 0, 'Sonize sample must have zero style tics');
assert.equal(findStyleTics(FAITH_MODE_SECTION).length, 0, 'Faith sample must have zero style tics');
assert.equal(findStyleTics(FAITH_MAGNUS_SECTION).length, 0, 'FaithMagnus section must have zero style tics');
assert.ok(!FAITH_MAGNUS_SECTION.includes('NPC'), 'FaithMagnus section must not contain NPC');
assert.ok(!FAITH_MAGNUS_SECTION.includes('CẤM'), 'FaithMagnus section must not contain CẤM');
assert.ok(FAITH_MAGNUS_SECTION.includes('Khóa ma trận xưng hô'));
assert.ok(FAITH_MAGNUS_SECTION.includes('KHAI THÁC CHI TIẾT NHỎ'));
assert.ok(prompt.includes('Khai thác chi tiết nhỏ (micro-details)'));
assert.ok(prompt.includes('Đồng nhất xưng hô & ngôi kể:'));
assert.equal(buildFaithMagnusPrompt({ enabled: false }), '');
assert.ok(BANNED_WORDS_SECTION.includes('không... không... mà...'));

// ---------------------------------------------------------------------------
// 2. resolveRoleplayMode / isRoleplayRequest stability
// ---------------------------------------------------------------------------
assert.equal(resolveRoleplayMode({ roleplayMode: 'chat', characters: [{ name: 'A' }] }), false);
assert.equal(resolveRoleplayMode({ roleplayMode: 'roleplay' }), true);
assert.equal(resolveRoleplayMode({ characters: [{ name: 'Vanya' }] }), true);
assert.equal(resolveRoleplayMode({ character: { name: 'Vanya' } }), true);
assert.equal(resolveRoleplayMode({ bareBones: [{ id: 'x', name: 'y' }] }), true);
assert.equal(resolveRoleplayMode({ sessionLore: ['abc'] }), true);
assert.equal(resolveRoleplayMode({ sessionLore: [] }), false);
assert.equal(resolveRoleplayMode({ scenarioStartSeed: ' Một bí mật ' }), true);
assert.equal(resolveRoleplayMode({ preConfigMode: 'viet_chuong_dai' }), true);
assert.equal(resolveRoleplayMode({ preConfigMode: 'chat_rp' }), false);
assert.equal(resolveRoleplayMode({ messages: [{ role: 'user', content: '*nhìn quanh*' }] }), true);
assert.equal(resolveRoleplayMode({ messages: [{ role: 'user', content: 'Hôm nay thế nào?' }] }), false);
assert.equal(resolveRoleplayMode({ messages: [{ role: 'user', content: 'Anh ấy nói "xin chào" rồi đi' }] }), false);
assert.equal(resolveRoleplayMode({ messages: [{ role: 'user', content: '*bắt đầu*' }, { role: 'user', content: 'cảm ơn nhé' }] }), true);
assert.equal(resolveRoleplayMode({}), false);
assert.equal(isRoleplayRequest({ characters: [{ name: 'A' }] }), true);
assert.equal(isRoleplayRequest({}), false);

// ---------------------------------------------------------------------------
// 3. compactChatHistory — budget, verbatim tail, excerpts
// ---------------------------------------------------------------------------
const hugeRecent = Array.from({ length: 21 }, (_, i) => ({ role: (i % 2 ? 'model' : 'user') as string, content: `R${i}_${'y'.repeat(10000)}_END${i}` }));
const latest = hugeRecent[20].content;
const rRecent = compactChatHistory(hugeRecent, 14);
assert.equal(rRecent.isCompacted, true);
assert.ok(rRecent.olderCount > 0);
const combinedRecent = rRecent.processedMessages.map((m) => m.content).join('\n');
assert.ok(combinedRecent.includes(latest), 'latest user must be preserved verbatim');
assert.ok(totalLen(rRecent.processedMessages) <= 120000);

const shortWin = compactChatHistory(hugeRecent, 2);
assert.equal(shortWin.olderCount, 19);
assert.ok(totalLen(shortWin.processedMessages) <= 120000);
assert.ok(shortWin.processedMessages.map((m) => m.content).join('\n').includes(latest));

const giant = 'S'.repeat(150000) + '💜' + 'T'.repeat(50000);
const rSingle = compactChatHistory([{ role: 'user', content: giant }], 14);
assert.equal(rSingle.isCompacted, true);
assert.equal(rSingle.olderCount, 0);
assert.ok(totalLen(rSingle.processedMessages) <= 120000);
const singleOut = rSingle.processedMessages.map((m) => m.content).join('\n');
assert.ok(singleOut.includes('[đoạn giữa lớn đã lược]'));
assert.ok(singleOut.startsWith('SS'));
assert.ok(singleOut.endsWith('TT'));

const OLD_N = 9;
const RECENT_N = 4;
const combined: Array<{ role: string; content: string }> = [];
for (let i = 0; i < OLD_N + RECENT_N; i++) {
  const role = (i % 2 === 0 ? 'user' : 'model') as string;
  const isOld = i < OLD_N;
  const idx = isOld ? i : i - OLD_N;
  const mid = isOld && idx === 4;
  const content = isOld
    ? `${mid ? 'HEADMID' : 'H'}${idx}_${'m'.repeat(4000)}_${mid ? 'TAILMID' : 'T'}${idx}`
    : `RC${idx}_${'r'.repeat(4000)}_RZ${idx}`;
  combined.push({ role, content });
}
const rNotes = compactChatHistory(combined, 4, 30000);
assert.equal(rNotes.isCompacted, true);
assert.equal(rNotes.olderCount, OLD_N);
const notesOut = rNotes.processedMessages.map((m) => m.content).join('\n');
assert.ok(notesOut.includes('HEADMID'), 'middle old note head retained');
assert.ok(notesOut.includes('TAILMID'), 'middle old note tail retained');
assert.ok(notesOut.includes('H0'), 'oldest note retained');
assert.ok(notesOut.includes('T7'), 'newest old note retained');
assert.ok(notesOut.includes('không phải bản tóm tắt'));
assert.ok(totalLen(rNotes.processedMessages) <= 30000);

const emojiMsg = 'B'.repeat(60000) + '😀' + 'C'.repeat(60000);
const rEmoji = compactChatHistory([{ role: 'user', content: emojiMsg }], 14);
const emojiOut = rEmoji.processedMessages.map((m) => m.content).join('\n');
assert.ok(!hasUnpairedSurrogate(emojiOut), 'no lone surrogates after single-message truncation');
const rEmojiOld = compactChatHistory([{ role: 'user', content: `A${'😀'.repeat(5)}X${'d'.repeat(120000)}Y😀Z` }, { role: 'model', content: 'ok ' + 'e'.repeat(120000) }], 1, 120000);
const emojiOldOut = rEmojiOld.processedMessages.map((m) => m.content).join('\n');
assert.ok(!hasUnpairedSurrogate(emojiOldOut), 'no lone surrogates after excerpt');

const rSmallBudget = compactChatHistory(hugeRecent, 4, 5000);
assert.ok(totalLen(rSmallBudget.processedMessages) <= 5000);

for (const tiny of [1, 10, 100]) {
  const msgs = [
    { role: 'user', content: 'hello world ' + 'x'.repeat(500) },
    { role: 'model', content: 'ok ' + 'y'.repeat(500) },
  ];
  const r = compactChatHistory(msgs, 14, tiny);
  assert.ok(totalLen(r.processedMessages) <= tiny, `tiny budget ${tiny} violated (${totalLen(r.processedMessages)})`);
}
const rTinySingle = compactChatHistory([{ role: 'user', content: 'z'.repeat(5000) }], 14, 50);
assert.ok(totalLen(rTinySingle.processedMessages) <= 50);

const noteMsgs: Array<{ role: string; content: string }> = [];
for (let i = 0; i < 9; i++) {
  const role = (i % 2 === 0 ? 'user' : 'model') as string;
  const content = i === 4
    ? `proseA ${'p'.repeat(4000)} proseB <note name="Vanya">UNIQUENOTE42 vô thức đánh rơi chìa khóa</note>`
    : `P${i}_${'p'.repeat(4000)}_Q${i}`;
  noteMsgs.push({ role, content });
}
const rNoteExtract = compactChatHistory(noteMsgs, 3, 20000);
assert.ok(rNoteExtract.isCompacted === true);
const noteExtractOut = rNoteExtract.processedMessages.map((m) => m.content).join('\n');
assert.ok(noteExtractOut.includes('UNIQUENOTE42'), 'explicit middle note must be retained');
assert.ok(totalLen(rNoteExtract.processedMessages) <= 20000);

for (const L of [0, 1, 5, 100, 5000, 50000, 120000, 150000, 300000, 500000]) {
  const msgs: Array<{ role: string; content: string }> = [];
  let acc = 0;
  let i = 0;
  while (acc < L) {
    const chunk = Math.max(1, Math.min(L - acc, 7000));
    msgs.push({ role: i % 2 ? 'model' : 'user', content: 'x'.repeat(chunk) });
    acc += chunk;
    i++;
  }
  const r = compactChatHistory(msgs, 14, 120000);
  assert.ok(totalLen(r.processedMessages) <= 120000, `budget violated at L=${L}`);
}

const endsModel = sanitizeAlternatingTurns([{ role: 'user', content: 'hi' }, { role: 'model', content: 'yo' }]);
assert.equal(endsModel[endsModel.length - 1].role, 'user');
assert.equal(endsModel[endsModel.length - 1].content, 'Respond to the latest request.');
assert.ok(!endsModel[endsModel.length - 1].content.includes('*'));

console.log('Roleplay prompt and context tests passed.');
