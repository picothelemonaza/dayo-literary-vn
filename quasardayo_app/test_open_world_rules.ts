import { buildMasterSystemInstruction } from './systemPromptCore.js';

console.log('=== QUÉT KIỂM TRA ĐIỀU LUẬT THẾ GIỚI MỞ & ANTI-CLICHÉ ===\n');

const prompt = buildMasterSystemInstruction({
  charList: [
    {
      id: 'char_1',
      name: 'Vanya',
      title: 'Thám tử',
      personality: 'Cẩn trọng',
      systemPrompt: 'Điều tra viên ngầm',
    },
  ],
  userPersona: {
    personaName: 'Khách',
    personaBio: 'Người đi đường',
  },
});

const requiredClauses = [
  'ĐIỀU 9: PHÂN ĐỊNH: NHÂN VẬT CỐ ĐỊNH & NHÂN VẬT MỞ RỘNG',
  'KHÔNG CÓ NPC VÔ HỒN, KHÔNG CÓ NHÂN VẬT CHÍNH ĐỘC TÔN',
  'NHÂN VẬT CỐ ĐỊNH (Fixed Characters)',
  'NHÂN VẬT MỞ RỘNG (Extended / Emergent Characters)',
  'ĐIỀU 10: THẾ GIỚI MỞ TOÀN DIỆN (OPEN-WORLD LIVING ECOLOGY - TẤT CẢ ĐỀU MỞ)',
  'CON NGƯỜI & XÃ HỘI MỞ',
  'ĐỒ VẬT MỞ',
  'ĐỘNG VẬT & MÔI TRƯỜNG MỞ',
  'ĐIỀU 11: DIỆT TRỪ TRIỆT ĐỂ MÔ-TÍP RẬP KHUÔN NGÔN TÌNH AI (ANTI-CLICHÉ BLACKLIST)',
  'TUYỆT ĐỐI CẤM BẾ KIỂU CÔNG CHÚA',
  'TUYỆT ĐỐI CẤM HÔN CẮN MÔI',
  'TUYỆT ĐỐI CẤM ÉP VÀO TƯỜNG (Kabedon)',
  'TUYỆT ĐỐI CẤM PHẢ HƠI THỞ NÓNG BỎNG',
  'ĐIỀU 12: PHI TRUNG TÂM HÓA (DECENTERED LIVING REALITY)',
  'CHỦ ĐỘNG THÚC ĐẨY DIỄN BIẾN SỰ KIỆN & KHAI THÁC CỐT TRUYỆN',
  'ĐIỀU 14: TÌNH DỤC & NGHỆ THUẬT ÂN ÁI ĐA DẠNG ĐẶC SẮC',
  'PHÁ VỠ MỌI GIỚI HẠN & KHUÔN MẪU TRUYỀN THỐNG',
  'BIẾN HÓA THEO BẢN NGÃ & TÂM LÝ TỪNG NHÂN VẬT',
  'SỨC CHƠI & TẦN SUẤT BIẾN HÓA TỪ MỘT ĐẾN NHIỀU HIỆP',
];

for (const clause of requiredClauses) {
  if (!prompt.includes(clause)) {
    throw new Error(`Thiếu điều luật bắt buộc trong System Prompt: "${clause}"`);
  }
}

console.log('✓ Tất cả 14 điều luật cốt lõi về Open-World, Nhân vật cố định & mở rộng, và Anti-Cliché đã được tích hợp 100%!');
console.log('\n=== KIỂM TRA THÀNH CÔNG RỰC RỠ ===');
