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

const SCENE_CUES = [
  [
    "region",
    "Một tập quán địa phương ảnh hưởng đến việc đang làm",
    ""
  ],
  [
    "time",
    "Một lịch hẹn hoặc hạn chót đã có bắt đầu ảnh hưởng đến cảnh",
    "lịch hẹn|hạn chót|đến giờ"
  ],
  [
    "event",
    "Một sự kiện ngoài tầm nhìn để lại dấu vết mà người chơi có thể kiểm tra",
    "điện thoại reo|tiếng gõ cửa|chuông reo|cửa bật mở"
  ],
  [
    "palette",
    "Một vật đã xuất hiện đổi công dụng hoặc đổi chủ",
    "phát hiện.*(?:chiếc|món)|lộ ra.*(?:chiếc|món)"
  ],
  [
    "situation",
    "Một NPC phải lựa chọn giữa hai nghĩa vụ hoặc lợi ích đã gieo",
    "tối hậu thư|buộc phải chọn"
  ],
  [
    "location",
    "Một nơi đã có lý do để đến trở thành lựa chọn khả thi",
    "vừa bước vào|bất ngờ xuất hiện"
  ],
  [
    "weather",
    "Một điều kiện môi trường đã có làm thay đổi cách nhân vật hành động",
    "mất điện|cúp điện|mưa đột ngột"
  ],
  [
    "ambience",
    "Một thói quen hoặc quan hệ thường ngày của NPC có hệ quả nhỏ",
    ""
  ]
] as const;

export function buildSceneOpportunity(
  messages: ReadonlyArray<{ role: string; content: string }> = [],
  overrides: Record<string, number> = {},
): string {
  const recent = Array.isArray(messages)
    ? messages.slice(-12).filter((message) => message && typeof message.content === 'string')
    : [];
  const seedText = recent.map(({ role, content }) => role + content.slice(-600)).join('\n');
  let seed = 2166136261;
  for (const character of seedText) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  const roll = seed >>> 0;
  if (roll % 4 === 0) return '';
  const replies = recent
    .filter(({ role }) => role === 'model' || role === 'assistant')
    .slice(-4)
    .map(({ content }) => content.replace(/<(thought|note|world|story_state)>[\s\S]*?<\/\1>/gi, ''));
  const available = SCENE_CUES.filter(([, , pattern]) =>
    !pattern || replies.filter((reply) => new RegExp(pattern, 'iu').test(reply)).length < 2
  );
  const weighted = available.map(([key, label]) => ({
    label,
    weight: overrides[key] === undefined ? 1 : Math.max(0.25, Math.min(4, clampRange(overrides[key], 100) / 100)),
  }));
  const total = weighted.reduce((sum, cue) => sum + cue.weight, 0);
  let draw = (roll / 2 ** 32) * total;
  const cue = weighted.find(({ weight }) => (draw -= weight) < 0);
  return cue?.label ?? '';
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
  options: { contractMarker: string; messages?: ReadonlyArray<{ role: string; content: string }> }
): string {
  if (!preset || preset.randomizer !== true) return prompt;
  const text = String(prompt || '');
  const at = text.lastIndexOf(options.contractMarker);
  if (at === -1) return text;
  const cue = buildSceneOpportunity(options.messages, preset.randomRanges);
  if (!cue) return text;
  return `${text.slice(0, at)}\n\nCƠ HỘI DIỄN BIẾN (tùy chọn, tối đa một): ${cue}. Chỉ dùng khi có căn cứ từ lịch sử hoặc thế giới hiện tại. Có thể trì hoãn hoặc bỏ qua để giữ nhịp. Không nhắc đến gợi ý trong lời kể.${text.slice(at)}`;
}
