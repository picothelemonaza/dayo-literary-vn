import assert from 'node:assert/strict';
import { DEFAULT_BAREBONES } from './src/presets.js';
import { buildMasterSystemInstruction } from './systemPromptCore.js';
import { BareBoneData, ChatSessionData } from './src/types.js';

console.log('=== [TẦNG 2] QUÉT LOGIC NGHIỆP VỤ BAREBONE ===\n');

// 1. Presets mặc định phải hợp lệ
if (!Array.isArray(DEFAULT_BAREBONES) || DEFAULT_BAREBONES.length < 3) {
  throw new Error('DEFAULT_BAREBONES phải có ít nhất 3 mẫu khung xương.');
}
for (const b of DEFAULT_BAREBONES) {
  if (!b.id || !b.name || !(b.prompt || b.scaffolding)) {
    throw new Error(`Khung xương thiếu trường bắt buộc: ${JSON.stringify(b)}`);
  }
}
console.log(`✓ Presets hợp lệ (${DEFAULT_BAREBONES.length} khung xương mặc định).`);

// 2. Đính nhiều khung xương vào session
const mockSession: ChatSessionData = {
  id: 'sess_test_1',
  ownerId: 'user_1',
  characterName: 'Hoàng Nam',
  characterAvatar: 'sakura',
  title: 'Phân cảnh điều tra ngầm',
  lastMessagePreview: '',
  messageCount: 0,
  bareBones: [DEFAULT_BAREBONES[0], DEFAULT_BAREBONES[1]],
  bareBoneIds: [DEFAULT_BAREBONES[0].id, DEFAULT_BAREBONES[1].id],
};
assert.equal(mockSession.bareBones!.length, 2);
console.log(`✓ Đã đính ${mockSession.bareBones!.length} khung xương vào 1 session: [${mockSession.bareBones!.map((b: BareBoneData) => b.name).join(', ')}]`);

// 3. Prompt hệ thống: khung xương là dữ liệu tham khảo, không phải kịch bản cứng nhắc
const promptWithBareBones = buildMasterSystemInstruction({
  charList: [{ id: 'char_1', name: 'Vanya', title: 'Thám tử tư', personality: 'Cẩn trọng, lạnh lùng', systemPrompt: 'Điều tra viên dày dặn' }],
  userPersona: { personaName: 'Khách hàng', personaBio: 'Người thuê thám tử' },
  bareBones: mockSession.bareBones,
});

const checks = [
  { key: 'KHUNG ĐỊNH HƯỚNG', expected: true },
  { key: 'dữ liệu tham khảo, không phải kịch bản cứng nhắc', expected: true },
  { key: 'chép nguyên văn', expected: true }, // must NOT copy verbatim
  { key: DEFAULT_BAREBONES[0].name, expected: true },
  { key: DEFAULT_BAREBONES[1].name, expected: true },
];
for (const chk of checks) {
  assert.equal(promptWithBareBones.includes(chk.key), chk.expected, `prompt check failed: "${chk.key}"`);
}
console.log('✓ Prompt hệ thống dùng khung xương đúng nguyên tắc: tham khảo sáng tạo, không sao chép.');

// 4. Không đính khung xương -> prompt hoàn toàn sạch
const promptWithoutBareBones = buildMasterSystemInstruction({ charList: [{ name: 'Vanya' }], bareBones: [] });
assert.ok(!promptWithoutBareBones.includes('KHUNG ĐỊNH HƯỚNG'), 'không được chứa block khung xương khi rỗng');
console.log('✓ Khi không đính khung xương, prompt sạch sẽ, không dư thừa.');

console.log('\n=== [TẦNG 2] HOÀN TẤT THÀNH CÔNG: LOGIC NGHIỆP VỤ ĐẠT CHUẨN! ===');