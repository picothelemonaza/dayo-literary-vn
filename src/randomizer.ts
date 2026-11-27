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
    "Một nếp sinh hoạt hoặc quy tắc ngầm tại địa phương tác động trực tiếp đến việc đang bàn",
    ""
  ],
  [
    "time",
    "Một lịch hẹn, hạn chót hoặc việc làm dở từ trước bắt đầu kéo theo hệ quả ở hiện tại",
    "lịch hẹn|hạn chót|đến giờ"
  ],
  [
    "event",
    "Một việc đang diễn ra ngoài tầm nhìn để lại dấu vết thực tế (tin nhắn, hóa đơn, vết bẩn, người nhắn lại) mở hướng cho lượt sau",
    "điện thoại reo|tiếng gõ cửa|chuông reo|cửa bật mở"
  ],
  [
    "palette",
    "Một đồ vật đã xuất hiện từ trước đổi chủ, lộ vết tích cũ hoặc phát sinh công dụng mới trong tình huống này",
    "phát hiện.*(?:chiếc|món)|lộ ra.*(?:chiếc|món)"
  ],
  [
    "situation",
    "Một nhân vật đứng trước thế kẹt giữa hai lợi ích, lời hứa cũ hoặc nghĩa vụ trái chiều và phải tự chọn hướng xử lý",
    "tối hậu thư|buộc phải chọn"
  ],
  [
    "location",
    "Việc tại chỗ mở ra lý do hợp lý để chuyển sang một không gian khác gắn với quá khứ hoặc công việc sắp tới",
    "vừa bước vào|bất ngờ xuất hiện"
  ],
  [
    "weather",
    "Thời tiết, nhiệt độ hoặc điều kiện môi trường biến chuyển thật, tác động lên trang phục của nhân vật khác, đồ ăn thức uống và nhịp hành động",
    "mất điện|cúp điện|mưa đột ngột"
  ],
  [
    "ambience",
    "Một người qua đường, nhân viên phục vụ, hàng xóm hoặc thói quen sinh hoạt nhỏ tạo ra tương tác đời thường có hệ quả tiếp nối",
    ""
  ]
] as const;

const DETAIL_TEXTURES = [
  "thời tiết & vi khí hậu khác khuôn quen (nắng xiên gắt, gió lùa hành lang, hơi ẩm sau buổi chợ, oi nồng trước giờ tan tầm, sương sớm hoặc hơi nóng mặt nhựa đường) tác động thật lên cơ thể",
  "trang phục & dấu vết sinh hoạt của nhân vật quanh cảnh (chất vải, nếp gấp tay áo, đôi giày đi nhiều, túi xách, phụ kiện hợp nghề nghiệp, thu nhập và việc họ vừa làm trước khi bước vào cảnh)",
  "đồ ăn, thức uống & vật dụng trên bàn cụ thể theo vùng miền và giờ giấc (món ăn vặt, bữa lỡ, ly nước địa phương, độ nguội nóng, hóa đơn lẻ — tránh lặp lại mãi trà đặc, cà phê đắng hay thuốc lá)",
  "con người xung quanh & nhịp sống nền (người giao hàng, khách bàn bên, bảo vệ, đồng nghiệp lướt qua với một câu nói dở, thao tác nghề nghiệp hoặc thói quen riêng rất thật)",
  "đồ vật đời thường mang dấu ấn thời gian trước - sau (vết sứt, chìa khóa phụ, tờ biên nhận cũ, sạc điện thoại, quạt máy, túi đồ vừa mua còn vướng tay)",
] as const;

function pickDetailTexture(messages: ReadonlyArray<{ role: string; content: string }> = []): string {
  const recent = Array.isArray(messages)
    ? messages.slice(-8).filter((m) => m && typeof m.content === 'string')
    : [];
  const seedText = `texture:${recent.length}:` + recent.map(({ role, content }) => `${role}:${content.slice(0, 240)}`).join('|');
  let hash = 0x811c9dc5;
  for (const ch of seedText) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193);
  return DETAIL_TEXTURES[(hash >>> 0) % DETAIL_TEXTURES.length];
}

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
  const texture = pickDetailTexture(options.messages);
  return `${text.slice(0, at)}\n\nCƠ HỘI DIỄN BIẾN & CHẤT LIỆU ĐỜI SỐNG (tùy chọn, chọn phần hợp logic trước - sau của cảnh):
- Hướng phát triển tình huống: ${cue}.
- Chất liệu xung quanh gợi mở: làm tươi cảnh bằng ${texture} (chỉ chọn 1–2 nét thoáng qua khớp bối cảnh, không gắn màu sắc thừa, không nhai lại tên địa điểm hay đạo cụ cũ, không tự đổi trang phục của người chơi).
Có thể biến tấu, trì hoãn hoặc bỏ qua nếu cảnh đang căng thẳng theo mạch riêng; tuyệt đối không nhắc đến gợi ý này trong lời kể.${text.slice(at)}`;
}
