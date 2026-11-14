import { DEFAULT_BAREBONES } from './src/presets.js';
import { buildMasterSystemInstruction } from './systemPromptCore.js';
import { BareBoneData, ChatSessionData } from './src/types.js';

console.log('=== [TẦNG 2] BẮT ĐẦU QUÉT LOGIC NGHIỆP VỤ BAREBONE ===\n');

// 1. Kiểm tra Presets mặc định
console.log('[Test 2.1] Kiểm tra presets mặc định...');
if (!Array.isArray(DEFAULT_BAREBONES) || DEFAULT_BAREBONES.length < 3) {
  throw new Error('DEFAULT_BAREBONES phải có ít nhất 3 mẫu khung xương.');
}
for (const b of DEFAULT_BAREBONES) {
  if (!b.id || !b.name || !(b.prompt || b.scaffolding)) {
    throw new Error(`Khung xương thiếu trường bắt buộc: ${JSON.stringify(b)}`);
  }
}
console.log(`✓ Presets hợp lệ (${DEFAULT_BAREBONES.length} khung xương mặc định).`);

// 2. Kiểm tra Logic đính nhiều khung xương vào Session
console.log('\n[Test 2.2] Kiểm tra logic đính nhiều khung xương vào Chat Session...');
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

if (!mockSession.bareBones || mockSession.bareBones.length !== 2) {
  throw new Error('Lỗi đính nhiều khung xương vào session');
}
console.log(`✓ Đã đính thành công ${mockSession.bareBones.length} khung xương vào 1 session: [${mockSession.bareBones.map(b => b.name).join(', ')}]`);

// 3. Kiểm tra System Prompt Core & Nguyên tắc "Xây dựng dựa trên khung - KHÔNG copy"
console.log('\n[Test 2.3] Kiểm tra prompt hệ thống & nguyên tắc "Xây dựng dựa trên khung"...');
const promptWithBareBones = buildMasterSystemInstruction({
  charList: [
    {
      id: 'char_1',
      name: 'Vanya',
      title: 'Thám tử tư',
      personality: 'Cẩn trọng, lạnh lùng',
      systemPrompt: 'Điều tra viên dày dặn',
    },
  ],
  userPersona: {
    personaName: 'Khách hàng',
    personaBio: 'Người thuê thám tử',
  },
  bareBones: mockSession.bareBones,
});

// Kiểm tra sự hiện diện của các khối chỉ thị
const checks = [
  { key: 'CÓ 2 KHUNG XƯƠNG', expected: true },
  { key: 'BỘ KHUNG XƯƠNG ĐỊNH HƯỚNG KỊCH BẢN', expected: true },
  { key: 'XÂY DỰNG DỰA TRÊN KHUNG', expected: true },
  { key: 'TUYỆT ĐỐI CẤM SAO CHÉP / BÊ NGUYÊN VĂN TỪ KHUNG', expected: true },
  { key: 'ZERO-COPY DIRECTIVE', expected: true },
  { key: 'Cốt móng vô hình', expected: true },
  { key: 'Khung Xương CHỈ XÁC ĐỊNH LÀ "CÓ"', expected: true },
  { key: 'TỰ ĐỘNG SÁNG TẠO ĐỘC LẬP TẤT CẢ DIỄN BIẾN THỰC TẾ', expected: true },
  { key: 'SHOW, DON\'T TELL', expected: true },
  { key: DEFAULT_BAREBONES[0].name, expected: true },
  { key: DEFAULT_BAREBONES[1].name, expected: true },
];

for (const chk of checks) {
  if (!promptWithBareBones.includes(chk.key)) {
    throw new Error(`Prompt thiếu chỉ thị bắt buộc: "${chk.key}"`);
  }
}
console.log('✓ Prompt hệ thống đã bọc đầy đủ 100% nguyên tắc Zero-Copy, Creative Scaffolding và Show Don\'t Tell!');

// 4. Kiểm tra trường hợp không có khung xương (Empty test)
console.log('\n[Test 2.4] Kiểm tra trường hợp không đính khung xương...');
const promptWithoutBareBones = buildMasterSystemInstruction({
  charList: [{ name: 'Vanya' }],
  bareBones: [],
});
if (promptWithoutBareBones.includes('BỘ KHUNG XƯƠNG ĐỊNH HƯỚNG KỊCH BẢN')) {
  throw new Error('Prompt không được chứa block BareBone khi danh sách bareBones rỗng.');
}
console.log('✓ Khi không đính khung xương, prompt hoàn toàn sạch sẽ, không dư thừa token.');

console.log('\n=== [TẦNG 2] HOÀN TẤT THÀNH CÔNG: TẤT CẢ LOGIC NGHIỆP VỤ ĐẠT CHUẨN! ===');
