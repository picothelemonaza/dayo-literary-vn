import assert from 'node:assert/strict';
import { buildMasterSystemInstruction, splitOutputContract } from './systemPromptCore.js';
import { compactChatHistory, sanitizeAlternatingTurns } from './src/promptEngine.js';
import { resolveRoleplayMode, isRoleplayRequest } from './roleplayContext.js';
import { SONIZE_SECTION } from './src/sonizePrompt.js';
import { FAITH_MODE_SECTION } from './src/faithModePrompt.js';
import { BANNED_WORDS_SECTION } from './src/rulePatches.js';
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
      i++; // skip the paired low surrogate
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return true; // low surrogate with no preceding high
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// 1. Core prompt — craft, agency, knowledge boundaries, no blacklist
// ---------------------------------------------------------------------------
const prompt = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya', personality: 'Thận trọng', scenario: 'Kyoto' }],
  userPersona: { personaName: 'Mai' },
  sessionLore: ['Vanya đã mất chìa khóa'],
  bareBones: [{ name: 'Điều tra', prompt: 'Tìm lá thư' }],
  scenarioStartSeed: 'Một bí mật bị lộ',
  responseStyle: 'concise',
});

for (const text of [
  'Kyoto', 'Vanya', 'Mai', 'mất chìa khóa', 'Tìm lá thư', 'Một bí mật bị lộ',
  'MỤC TIÊU, XUNG ĐỘT & HẬU QUẢ', 'xung đột', 'hậu quả',
  'CHỦ ĐỘNG & ĐẤU TRÍ', 'gài bẫy xã hội', 'KIẾN TẠO & VẬT CHẤT', 'CHI TIẾT CỤ THỂ',
  'GIỌNG & NHỊP', 'giọng nói', 'Đa dạng nhịp',
  'Mức miêu tả theo tầm quan trọng',
  'để hành động tự nói', 'người đọc suy ra ý đồ', 'không lướt nhanh qua đối thoại',
  'trang phục của nhân vật người chơi do chính họ xác lập',
  'subtext', 'purple prose', 'Nhịp độ đáng tin',
  'GIỚI HẠN HIỂU BIẾT', 'bí mật chỉ đến với người thực sự biết',
  'TỰ CHỦ CỦA NGƯỜI CHƠI', 'Người chơi là chủ duy nhất của lời nói', 'quyền lựa chọn',
  'một bước là một bước', 'mức nguy hiểm đi theo diễn biến',
  'DỮ LIỆU CÂU CHUYỆN', 'thế giới rộng hơn những gì chúng liệt kê',
  'sự tôn trọng dành cho người chơi phải được kiếm lấy', 'độc lập với mong muốn của người chơi', 'theo trình tự thời gian và nhân - quả',
  'quan sát được', 'riêng tư', 'chưa chắc chắn',
  '<world>', 'độc thoại nội tâm', 'giữ ngoài văn bản',
]) {
  assert.ok(prompt.includes(text), `missing: ${text}`);
}
assert.ok(!prompt.includes('thường 1–3 đoạn ngắn'));
assert.ok(!prompt.includes('Giữ câu trả lời súc tích theo phong cách đã chọn.'));

// Memory ledger contract: mandatory, compact, and placed at the very end (recency).
assert.ok(prompt.includes('SỔ LIÊN TỤC (BẮT BUỘC)'), 'ledger section must be mandatory');
assert.ok(prompt.includes('HỢP ĐỒNG ĐẦU RA (bắt buộc, áp dụng cho mọi lượt)'), 'output contract missing');
assert.ok(prompt.trimEnd().endsWith('và môi trường.'), 'output contract must be the last block');
assert.ok(prompt.lastIndexOf('<story_state>') > prompt.lastIndexOf('NHÂN VẬT:'), 'ledger contract must come after the cards');
assert.ok(prompt.includes('Mọi cử động, va chạm, cảm giác và ý định của họ'), 'player body protection missing');
assert.ok(prompt.includes('lời trấn an về việc không làm'), 'anti-meta-narration rule missing from the tail');
assert.ok(!prompt.includes('hậu quả vật lý'), 'physics consequences must not authorize writing the player body');
assert.ok(!prompt.includes('800–1.100 từ'), 'length band must stay at 600–800 words');
assert.ok(prompt.includes('không bắt buộc tả toàn cảnh hay giới thiệu lần lượt mọi người'), 'scene entry must stay flexible');
const withExample = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya', exampleDialogue: 'Vanya: "Đừng hỏi. Đi theo tôi."' }],
  userPersona: { personaName: 'Mai' },
  responseStyle: 'novel',
});
assert.ok(withExample.includes('Ví dụ hội thoại'), 'mes_example must reach the prompt');
assert.ok(withExample.includes('không chép nội dung'), 'example must be labelled as style-only');
assert.ok(prompt.includes('không theo số lượt cố định'), 'novelty must follow the scene, not a quota');
assert.ok(prompt.includes('Ngoài tầm nhìn:'), 'offscreen thread must be recorded in events');
assert.ok(prompt.includes('Nhân vật phụ không phải phông nền'));
assert.ok(prompt.includes('ảnh hưởng tới lựa chọn và hướng đi của cốt truyện'));
assert.ok(prompt.includes('cho hai nhân vật đáp nhau trực tiếp'));
assert.ok(prompt.includes('Có thể để câu đáp đứng một mình'));
assert.ok(prompt.includes('Đưa tôi cái hộp đó.'));
assert.ok(prompt.includes('cần phân biệt hai thứ'));
assert.ok(!prompt.includes('Thoại phải có EQ và IQ'));
assert.ok(prompt.includes('Không Việt hóa phong tục'));
assert.ok(prompt.includes('nghề nghiệp, tầng lớp, quan hệ, sở thích và mâu thuẫn'));
assert.ok(prompt.includes('trong cảnh đang diễn ra, nối tiếp thay vì khởi động lại'));
assert.ok(prompt.includes('Không tự áp đặt bí mật, quá khứ hay hành động của nhân vật người chơi'));
assert.ok(prompt.includes('Tiến triển có thể là thông tin mới, thay đổi quan hệ'));
assert.ok(prompt.includes('không để tả vật lấn át con người'));
for (const obsolete of ['boxing ngầm', '4–8 lượt', 'duy trì nhịp kể chậm', 'Chi tiết vi mô chỉ dành', 'xe đã nổ máy thì chuyển bánh', 'mỗi câu đều là việc đã làm']) {
  assert.ok(!prompt.includes(obsolete), `obsolete constraint: ${obsolete}`);
}
assert.ok(!prompt.includes('Độ dài tối thiểu 9 đoạn văn'));
assert.ok(!prompt.includes('Nhân vật mới xuất hiện tối đa một người'));
assert.ok(!prompt.includes('tối thiểu 1.400 từ phần truyện'));
assert.ok(!prompt.includes('Mỗi lượt phải luôn có ít nhất một biến số ngẫu nhiên'));
assert.ok(!prompt.includes('Luôn cài cắm mưu mẹo'));
assert.ok(prompt.includes('Văn phong súc tích'));
assert.ok(prompt.includes('không tự gán chấn thương'));
assert.ok(prompt.includes('câu hỏi tiền giả định'));
assert.ok(prompt.includes('chỉ hỏi người chơi những lựa chọn thực sự thuộc về họ'));
assert.ok(prompt.includes('Không cần gắn một cử chỉ vào mỗi câu thoại'));
assert.ok(prompt.includes('không khẳng định nội tâm chưa biết hoặc cảm xúc người chơi'));
assert.ok(prompt.includes('theo một việc riêng của nhân vật phụ qua nhiều lượt'));
assert.ok(prompt.includes('không ép ai cũng hiểu nhau'));
assert.ok(prompt.includes('Không in phần rà soát ra truyện'));
assert.ok(prompt.includes('có thể bắt đầu ngay bằng lời đáp'));
assert.ok(!prompt.includes('Mở cảnh bằng việc họ đang làm dở:'));
assert.ok(prompt.includes('không mặc định lấy khuôn quen thuộc của nghề nghiệp làm cốt truyện'));
assert.ok(prompt.includes('rồi mới nói phần cần để họ đáp'));
assert.ok(prompt.includes('giờ kết thúc trừ giờ bắt đầu'));
assert.ok(prompt.includes('kế hoạch chưa phải việc đã làm'));
assert.ok(prompt.includes('Chỉ kể điều quan sát được'), 'narration must stay observable-only');
assert.ok(!prompt.includes('Nhân vật có thể tự gọi tên cảm xúc'), 'no permission to name inner feelings');
assert.ok(prompt.includes('không biến người chơi thành trọng tài'));
assert.ok(prompt.includes('bằng động từ cụ thể thay vì tính từ trang trí'));
assert.ok(prompt.includes('không dùng lại một khuôn cho mọi cảnh'));

// No hidden chain-of-thought as a request, no romance/tone blacklist, no NPC dismissal.
for (const banned of ['HÔN CẮN MÔI', 'KABEDON', 'TUYỆT ĐỐI CẤM', 'bế công chúa', 'CẤM', 'max_tokens']) {
  assert.ok(!prompt.includes(banned), `must not contain: ${banned}`);
}

// maxTokens is a technical limit, never prose: not leaked into the instruction.
assert.ok(!prompt.includes('maxTokens'));

// currentWorld rendered as optional textual fields only (no JSON keys, no guesses).
const worldPrompt = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya' }],
  currentWorld: { currentLocation: 'Cafe đêm', currentTime: '22:00' },
});
assert.ok(worldPrompt.includes('Địa điểm hiện tại: Cafe đêm'));
assert.ok(worldPrompt.includes('Thời điểm hiện tại: 22:00'));
assert.ok(!worldPrompt.includes('Thời tiết:')); // unknown field omitted (no guess)
assert.ok(!worldPrompt.includes('"currentLocation":"Cafe đêm"')); // no raw JSON dump of input

// chapter mode: long scene, but concise lexical style and no forced player action.
const chapter = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya' }],
  preConfigMode: 'viet_chuong_dai',
});
assert.ok(chapter.includes('triển khai nhiều nhịp'));
assert.ok(chapter.includes('giữ giọng riêng'));
assert.ok(chapter.includes('quyết định tiếp theo thuộc về người chơi'));
assert.ok(!prompt.includes('tối thiểu 1.400 từ phần truyện mỗi lượt'));
assert.ok(chapter.includes('Cảnh nhỏ có thể ngắn'));
assert.ok(!chapter.includes('2.500'));
assert.ok(!chapter.includes('tối thiểu 1.400 từ'));
assert.ok(!splitOutputContract(prompt).outputContract.includes('tối thiểu 1.400 từ'));
assert.ok(!prompt.includes('Đây là mức sàn chứ không phải mục tiêu lý tưởng'));
assert.ok(prompt.includes('Kéo dài bằng tuyến của nhân vật khác'), 'length must come from other threads, not the player');
assert.ok(prompt.includes('Nếu người chơi yêu cầu ngắn rõ ràng, ưu tiên yêu cầu đó'));

const free = buildMasterSystemInstruction({ charList: [], isFreeChat: true });
assert.ok(!free.includes('KHUNG ĐỊNH HƯỚNG'));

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
// Legacy: any-history action evidence, even when the final turn is ordinary.
assert.equal(resolveRoleplayMode({ messages: [{ role: 'user', content: '*bắt đầu*' }, { role: 'user', content: 'cảm ơn nhé' }] }), true);
assert.equal(resolveRoleplayMode({}), false);
assert.equal(isRoleplayRequest({ characters: [{ name: 'A' }] }), true);
assert.equal(isRoleplayRequest({}), false);

// ---------------------------------------------------------------------------
// 3. compactChatHistory — budget, verbatim tail, excerpts
// ---------------------------------------------------------------------------
// huge recent + short window
const hugeRecent = Array.from({ length: 21 }, (_, i) => ({ role: (i % 2 ? 'model' : 'user') as string, content: `R${i}_${'y'.repeat(10000)}_END${i}` }));
const latest = hugeRecent[20].content;
const rRecent = compactChatHistory(hugeRecent, 14);
assert.equal(rRecent.isCompacted, true);
assert.ok(rRecent.olderCount > 0);
const combinedRecent = rRecent.processedMessages.map((m) => m.content).join('\n');
assert.ok(combinedRecent.includes(latest), 'latest user must be preserved verbatim');
assert.ok(totalLen(rRecent.processedMessages) <= 120000);

// short window
const shortWin = compactChatHistory(hugeRecent, 2);
assert.equal(shortWin.olderCount, 19);
assert.ok(totalLen(shortWin.processedMessages) <= 120000);
assert.ok(shortWin.processedMessages.map((m) => m.content).join('\n').includes(latest));

// huge single message > budget: head+tail kept, explicit truncation marker
const giant = 'S'.repeat(150000) + '💜' + 'T'.repeat(50000);
const rSingle = compactChatHistory([{ role: 'user', content: giant }], 14);
assert.equal(rSingle.isCompacted, true);
assert.equal(rSingle.olderCount, 0);
assert.ok(totalLen(rSingle.processedMessages) <= 120000);
const singleOut = rSingle.processedMessages.map((m) => m.content).join('\n');
assert.ok(singleOut.includes('[đoạn giữa lớn đã lược]'));
assert.ok(singleOut.startsWith('SS'));
assert.ok(singleOut.endsWith('TT'));

// older middle note retained as head/tail excerpt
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

// UTF-16 surrogate safety across truncation and excerpt paths
const emojiMsg = 'B'.repeat(60000) + '😀' + 'C'.repeat(60000);
const rEmoji = compactChatHistory([{ role: 'user', content: emojiMsg }], 14);
const emojiOut = rEmoji.processedMessages.map((m) => m.content).join('\n');
assert.ok(!hasUnpairedSurrogate(emojiOut), 'no lone surrogates after single-message truncation');
const rEmojiOld = compactChatHistory([{ role: 'user', content: `A${'😀'.repeat(5)}X${'d'.repeat(120000)}Y😀Z` }, { role: 'model', content: 'ok ' + 'e'.repeat(120000) }], 1, 120000);
const emojiOldOut = rEmojiOld.processedMessages.map((m) => m.content).join('\n');
assert.ok(!hasUnpairedSurrogate(emojiOldOut), 'no lone surrogates after excerpt');

// custom (3rd argument) budget is respected
const rSmallBudget = compactChatHistory(hugeRecent, 4, 5000);
assert.ok(totalLen(rSmallBudget.processedMessages) <= 5000);

// tiny budgets must terminate and stay within the bound (no infinite clamp loop)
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

// explicit <note> memory is extracted (not stripped) from a middle old message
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

// budget invariant across many input sizes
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

// sanitizeAlternatingTurns no longer auto-advances story with an action filler
const endsModel = sanitizeAlternatingTurns([{ role: 'user', content: 'hi' }, { role: 'model', content: 'yo' }]);
assert.equal(endsModel[endsModel.length - 1].role, 'user');
assert.equal(endsModel[endsModel.length - 1].content, 'Respond to the latest request.');
assert.ok(!endsModel[endsModel.length - 1].content.includes('*'));

console.log('Roleplay prompt and context tests passed.');

assert.ok(prompt.includes('Giữ câu hỏi lựa chọn khi người nghe thực sự có hai phương án'));
assert.ok(prompt.includes('lựa chọn giả và câu kết giải nghĩa điều cảnh vừa cho thấy'));
assert.ok(prompt.includes('không... không... mà...'), 'must prohibit the classic AI contrast trope');
assert.ok(prompt.includes('giải thích tâm lý lộ liễu'), 'must forbid explicit psychology explanations in dialogue');
assert.ok(prompt.includes('VĂN MẪU THAM CHIẾU'), 'must include few-shot literary & dialogue examples');
assert.ok(prompt.includes('Mẫu tả cảnh & hành động'), 'must include descriptive few-shot example');
assert.ok(prompt.includes('Mẫu đối thoại khẩu ngữ'), 'must include natural dialogue few-shot example');
assert.ok(prompt.includes('tiểu từ tình thái'), 'must guide natural Vietnamese speech particles');

// Few-shot samples in prompt & presets must themselves pass Dayo's deterministic prose guards.
const fewShotMatch = prompt.match(/VĂN MẪU THAM CHIẾU[\s\S]*?(?=\n\nNGƯỜI CHƠI:)/);
assert.ok(fewShotMatch && fewShotMatch[0].length > 100, 'few-shot block must be present before NGƯỜI CHƠI');
assert.equal(findStyleTics(fewShotMatch[0]).length, 0, 'few-shot prose must have zero style tics');
assert.equal(findMetaNarration(fewShotMatch[0]).length, 0, 'few-shot prose must have zero meta-narration');
assert.equal(needsForwardNudge(fewShotMatch[0]), false, 'few-shot prose must not end passively');

assert.ok(!SONIZE_SECTION.includes('khô khốc'), 'Sonize sample must not contradict banned-words list');
assert.ok(FAITH_MODE_SECTION.includes('NHỊP MẪU FAITH'), 'Faith mode must include formatting & cadence sample');
assert.ok(BANNED_WORDS_SECTION.includes('không... không... mà...'), 'Banned-words patch must catch AI contrast clichés');
