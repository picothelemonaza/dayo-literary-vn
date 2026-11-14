/**
 * Bộ quay chi tiết dạng TAG ẨN — client chỉ cắm tag, AI tự quay.
 *
 * Thay cho danh sách hardcode: mỗi chiều là một tag `<key,range=N>`. `range` là số ứng viên AI phải
 * tự dựng ngầm cho lượt này (AI biết bối cảnh nên dựng được 200 quốc gia, 150 sự kiện... hợp cảnh),
 * rồi tự sinh chỉ số trong [1..N] và lấy ứng viên thứ đó — mọi ứng viên xác suất bằng nhau.
 *
 * Client không giữ danh sách, không giữ lịch sử, không quay hộ: AI tự lo cả bước chọn và bước nhớ
 * (ghi giá trị đã dùng vào <story_state>). Client chỉ có một việc: cắm tag vào prompt và bóc tag nếu
 * model lỡ in ra.
 */

export interface RandomTag {
  key: string;
  label: string;
  /** Số ứng viên AI tự dựng cho lượt này. Không phải giới hạn của thế giới thật. */
  range: number;
}

export const RANDOM_TAGS: RandomTag[] = [
  { key: 'region', label: 'Quốc gia/vùng', range: 200 },
  { key: 'time', label: 'Thời điểm', range: 120 },
  { key: 'event', label: 'Sự kiện', range: 150 },
  { key: 'palette', label: 'Màu sắc chủ đạo', range: 80 },
  { key: 'situation', label: 'Tình huống', range: 150 },
  { key: 'location', label: 'Địa điểm', range: 200 },
  { key: 'weather', label: 'Thời tiết', range: 60 },
  { key: 'ambience', label: 'Âm thanh nền', range: 60 },
];

const MIN_RANGE = 2;
const MAX_RANGE = 5000;

export function clampRange(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(MIN_RANGE, Math.min(MAX_RANGE, Math.round(n)));
}

export function tagFor(tag: RandomTag): string {
  return `<${tag.key},range=${clampRange(tag.range, 100)}>`;
}

/** Apply range overrides from the preset (e.g. { region: 300 }) without hardcoding values. */
export function resolveTags(overrides: Record<string, unknown> = {}): RandomTag[] {
  return RANDOM_TAGS.map((tag) => ({
    ...tag,
    range: clampRange(overrides[tag.key], tag.range),
  }));
}

export function buildTagInstruction(tags: RandomTag[] = RANDOM_TAGS): string {
  const lines = [
    '[TAG QUAY NGẪU NHIÊN — TAG ẨN, KHÔNG ĐƯỢC IN RA, KHÔNG NHẮC TỚI]',
    'Các tag dưới đây là lệnh quay cho lượt này, không phải nội dung truyện:',
    ...tags.map((tag) => `${tagFor(tag)}  → ${tag.label}`),
    '',
    'Cách xử lý từng tag:',
    '1. Tự dựng NGẦM đúng `range` ứng viên hợp bối cảnh hiện tại. `range` chỉ là số ứng viên của lượt, không phải giới hạn của thế giới thật và không phải danh sách cố định.',
    '2. Mọi ứng viên xác suất bằng nhau. Tự sinh một chỉ số ngẫu nhiên trong [1..range] TRƯỚC, rồi lấy ứng viên thứ đó. Cấm lấy ứng viên đầu danh sách, cấm ưu tiên cái quen thuộc hay cái vừa nghĩ ra trước.',
    '3. Loại khỏi danh sách ứng viên những giá trị đã xuất hiện trong lịch sử hội thoại hoặc trong <story_state>. Chi tiết nào đề bài/card đã xác lập thì giữ nguyên, không quay lại, không ghi đè.',
    '4. Mỗi lượt chỉ dùng 2-4 chi tiết phù hợp cảnh nhất trong số đã quay; phần còn lại để dành lượt sau. Không nhồi đủ danh sách, không đổi toàn bộ bối cảnh giữa cảnh.',
    '5. Không in tag, không liệt kê ứng viên, không kể việc đã quay. Ghi giá trị đã dùng vào <story_state> dưới dạng fact ngắn (ví dụ: "Bối cảnh: Iceland, đêm tuyết") để lượt sau không lặp lại.',
  ];
  return lines.join('\n');
}

const TAG_PATTERN = /<(?:region|time|event|palette|situation|location|weather|ambience)(?:\s*,\s*range\s*=\s*\d+)?>|<[a-z]+,\s*range\s*=\s*\d+>/gi;

/** Remove any tag the model leaks into the reply. Story tags (<note>, <world>...) are untouched. */
export function stripRandomTags(text: string): string {
  return String(text || '').replace(TAG_PATTERN, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n');
}

/**
 * Insert the tag block right before the output contract. Off, no contract (free chat) or no tags:
 * the prompt comes back byte-identical.
 */
export function applyRandomizerPrompt<T extends { randomizer?: boolean; randomRanges?: Record<string, number> }>(
  prompt: string,
  preset: T,
  options: { contractMarker: string }
): string {
  if (!preset || preset.randomizer !== true) return prompt;
  const text = String(prompt || '');
  const at = text.lastIndexOf(options.contractMarker);
  if (at === -1) return text;
  const tags = resolveTags(preset.randomRanges || {});
  return `${text.slice(0, at)}\n\n${buildTagInstruction(tags)}${text.slice(at)}`;
}
