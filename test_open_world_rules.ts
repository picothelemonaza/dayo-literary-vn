import assert from 'node:assert/strict';
import { buildMasterSystemInstruction } from './systemPromptCore.js';

console.log('=== KIỂM TRA THẾ GIỚI MỞ, NHÂN VẬT SỐNG & KHÔNG RẬP KHUÔN ===\n');

const prompt = buildMasterSystemInstruction({
  charList: [
    { id: 'char_1', name: 'Vanya', title: 'Thám tử', personality: 'Cẩn trọng', systemPrompt: 'Điều tra viên ngầm' },
  ],
  userPersona: { personaName: 'Khách', personaBio: 'Người đi đường' },
});

// Open-world / living-characters semantics (assert intent, not obsolete slogans).
const required = [
  'Giữ phong tục, tên gọi, quan hệ và cách ứng xử theo bối cảnh của card',
  'Thế giới vận hành theo quy luật và lợi ích riêng',
  'con người độc lập, đa chiều',
  'mục tiêu, thói quen, năng lực, giới hạn',
  'bất đồng, từ chối, mắc sai lầm',
  'hậu quả',
  'tông tính cách riêng, từ gian xảo',
  // Characters may appear/leave; the world is not a fixed roster.
  'Những người khác xuất hiện, tương tác hoặc vắng mặt',
];

for (const clause of required) {
  assert.ok(prompt.includes(clause), `missing semantic clause: "${clause}"`);
}

// No dismissive "NPC" labeling — characters are living people.
assert.ok(!prompt.includes('NPC'), 'must not dismiss characters as NPC');

// No romance/cliche blacklist: content evolves naturally, never blanket-banned.
for (const banned of ['TUYỆT ĐỐI CẤM', 'HÔN CẮN MÔI', 'KABEDON', 'CẤM', 'công chúa', 'ngôn tình']) {
  assert.ok(!prompt.includes(banned), `must not impose blacklist: "${banned}"`);
}

// Player agency is preserved, never overridden by narration.
assert.ok(prompt.includes('Người chơi là chủ duy nhất của lời nói'));

console.log('✓ Các yêu cầu thế giới mở, nhân vật sống và viết không rập khuôn đã được kiểm tra (theo ngữ nghĩa).');