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

export type LifeAspectId =
  | 'weather_microclimate'
  | 'work_schedule'
  | 'finance_cost'
  | 'health_fatigue'
  | 'basic_needs_food'
  | 'clothing_traces'
  | 'objects_wear'
  | 'tiny_hobbies'
  | 'social_gossip'
  | 'emotional_inertia'
  | 'imperfection_mishaps'
  | 'hidden_world_flow';

export interface LifeAspectModule {
  id: LifeAspectId;
  label: string;
  shortLabel: string;
  description: string;
  antiRepeatPattern: RegExp;
  variants: readonly string[];
}

export const LIFE_ASPECT_MODULES: ReadonlyArray<LifeAspectModule> = [
  {
    id: 'weather_microclimate',
    label: 'Thời tiết & Vi khí hậu',
    shortLabel: 'Thời tiết',
    description: 'Mưa gió, hơi ẩm, nắng xiên, nhiệt độ tác động thật lên bề mặt và nhịp sinh hoạt.',
    antiRepeatPattern: /mưa tạt|gió lùa|oi bức|sương lạnh|nắng xiên|nồm ẩm/iu,
    variants: [
      'Gió lùa qua khe cửa hoặc hành lang mang theo hơi lạnh, mùi ẩm hay bụi đường làm người trong cảnh phải khép cổ áo, nheo mắt hoặc đổi chỗ ngồi.',
      'Nhiệt độ và độ ẩm chuyển thật theo giờ (hơi nóng bốc từ mặt đường, nồm ẩm bám mặt bàn, sương lạnh đêm muộn) khiến việc đi lại và đồ đạc đổi trạng thái.',
      'Một đợt mưa tạt nhẹ hoặc nắng gắt xiên thẳng qua ô cửa buộc nhân vật kéo rèm, lau vệt nước hay thu dọn đồ đang phơi dở.',
      'Không khí oi nồng trước cơn giông hoặc hanh khô cuối chiều ảnh hưởng trực tiếp đến giọng nói, mồ hôi và nhịp thở.',
    ],
  },
  {
    id: 'work_schedule',
    label: 'Công việc & Ca kíp',
    shortLabel: 'Công việc',
    description: 'Lịch trực, hạn bàn giao, tin nhắn sếp/khách hàng và áp lực nghề nghiệp thật.',
    antiRepeatPattern: /ca trực|bàn giao|hạn chót|tăng ca|tin nhắn công việc/iu,
    variants: [
      'Một nhân vật vừa tan ca hoặc sắp đến giờ vào ca mới, vẫn còn mang tâm lý vội vã, sổ sách, thẻ nhân viên hay áp lực chỉ tiêu chưa xong.',
      'Tin nhắn hoặc cuộc gọi công việc chen ngang đúng lúc bận tay (báo đổi lịch, hối nộp giấy tờ, khách hẹn sớm), buộc họ phải cân nhắc ở lại hay đi.',
      'Sự mệt mỏi hoặc bực dọc tích tụ từ mâu thuẫn với đồng nghiệp, cấp trên hay khách hàng ngoài giờ làm còn vương lại trong cách trả lời.',
      'Giờ giấc hành chính, giờ đóng cửa quầy hoặc hạn bàn giao thực tế tạo sức ép thời gian tự nhiên cho việc đang bàn.',
    ],
  },
  {
    id: 'finance_cost',
    label: 'Tài chính & Chi tiêu',
    shortLabel: 'Tài chính',
    description: 'Tiền lẻ, hóa đơn, giá cả thực tế và thói quen chi tiêu theo túi tiền nhân vật.',
    antiRepeatPattern: /hóa đơn|tiền lẻ|thanh toán|tiền thuê|túi tiền|giá cả/iu,
    variants: [
      'Chi tiết thanh toán thực tế xuất hiện tự nhiên: đếm tiền lẻ, kiểm hóa đơn, tính phí gửi xe, hay cân nhắc mức giá hợp với hoàn cảnh từng người.',
      'Áp lực chi phí sinh hoạt (tiền thuê chỗ, tiền điện nước, khoản nợ lặt vặt hoặc chi phí phát sinh) chi phối ngầm quyết định của nhân vật.',
      'Sự khác biệt túi tiền giữa các nhân vật lộ qua cách chọn quán, gọi món, trả tiền hoặc giữ biên lai cẩn thận.',
      'Một khoản thu chi nhỏ bị ghi nhầm, thiếu tiền thối hoặc cần ứng trước tạo cớ trao đổi có qua có lại.',
    ],
  },
  {
    id: 'health_fatigue',
    label: 'Thể trạng & Mệt mỏi',
    shortLabel: 'Thể trạng',
    description: 'Thiếu ngủ, mỏi cơ, cảm lạnh nhẹ sau mưa hoặc vết đau cũ ảnh hưởng cử động.',
    antiRepeatPattern: /thiếu ngủ|ngáp|hắt hơi|cảm lạnh|mỏi vai|vết bầm/iu,
    variants: [
      'Dấu hiệu thiếu ngủ hoặc làm việc quá sức (mí mắt nặng, bóp gáy, uống thêm nước lọc, động tác chậm hơn nửa nhịp) lộ ra qua cử chỉ.',
      'Một cơn hắt hơi, giọng hơi khàn vì dầm gió lạnh hoặc cổ họng khô rát khiến nhân vật phải tìm khăn giấy, áo khoác hay cốc nước ấm.',
      'Vết đau nhẹ, phồng rộp chân do đi bộ nhiều hoặc vết xước cũ chưa lành hẳn làm nhân vật né tránh động tác mạnh.',
      'Nhịp cơ thể xuống sức vào cuối ngày khiến phản ứng của nhân vật bớt kiên nhẫn và thực tế hơn.',
    ],
  },
  {
    id: 'basic_needs_food',
    label: 'Ăn uống & Sinh hoạt',
    shortLabel: 'Ăn uống',
    description: 'Bữa ăn lỡ cữ, món quà vặt, thức uống địa phương và độ nguội nóng hợp giờ giấc.',
    antiRepeatPattern: /bữa lỡ|quà vặt|nước nguội|hộp cơm|món địa phương/iu,
    variants: [
      'Món ăn lỡ cữ hoặc đồ uống hợp đúng vùng miền và giờ giấc (tránh lặp lại trà đặc hay cà phê đắng), kèm độ nóng nguội và cách bày biện thật.',
      'Nhân vật tranh thủ ăn vội hoặc gói phần ăn mang đi giữa lúc bận việc, vừa nói vừa dọn gọn bao bì thừa.',
      'Mùi thức ăn từ quầy gần đó hoặc món đặc sản địa phương xuất hiện thoáng qua tạo cảm giác đời sống tại chỗ.',
      'Ly nước đá tan dần hoặc đĩa đồ ăn nguội bớt theo thời lượng trò chuyện để đo dòng thời gian thực.',
    ],
  },
  {
    id: 'clothing_traces',
    label: 'Trang phục & Dấu vết',
    shortLabel: 'Trang phục',
    description: 'Chất vải, nếp nhăn, gấu quần ẩm, giày dép của nhân vật khác (không đổi đồ người chơi).',
    antiRepeatPattern: /nếp áo|gấu quần|tay áo xắn|tạp dề|giày đi mưa/iu,
    variants: [
      'Dấu vết việc vừa làm còn trên đồ mặc của nhân vật khác: tay áo xắn lệch, gấu quần dính nước mưa, bụi phấn hay mùi khói bếp (tuyệt đối không đổi trang phục người chơi).',
      'Chất liệu vải, độ dày mỏng hoặc đôi giày mòn gót khớp với thời tiết và thu nhập nhân vật, phát ra tiếng sột soạt hay lẹt quẹt thật khi bước.',
      'Phụ kiện nghề nghiệp của nhân vật khác (thẻ tên, dây buộc tóc, găng tay mỏng, túi vải đeo chéo) vướng víu hoặc cần tháo cất đúng lúc.',
      'Nhân vật khác chỉnh lại cổ áo, phủi vết bụi hoặc cởi áo khoác ướt treo đúng chỗ để giữ logic vật lý.',
    ],
  },
  {
    id: 'objects_wear',
    label: 'Đồ vật & Vết thời gian',
    shortLabel: 'Đồ vật',
    description: 'Chùm chìa khóa, biên nhận cũ, sạc pin, đồ có vết sứt mang dấu ấn trước - sau.',
    antiRepeatPattern: /biên nhận|chìa khóa|sạc pin|vết sứt|túi đồ/iu,
    variants: [
      'Một món đồ quen thuộc mang dấu thời gian (tờ biên nhận gấp tư, chìa khóa phụ đánh dấu, mép sổ sờn, ổ cắm lỏng) đóng vai trò nhỏ trong thao tác.',
      'Túi đồ vừa mua hoặc tập hồ sơ mang theo khiến nhân vật chỉ còn một tay rảnh, phải đặt xuống bàn hay kẹp dưới khuỷu tay.',
      'Pin điện thoại yếu, đèn hành lang chập chờn hoặc dây kéo kẹt tạo rắc rối nhỏ đòi hỏi xử lý bằng tay.',
      'Vị trí đặt đồ vật được giữ nhất quán từ lượt trước hoặc đổi chủ có lý do rõ ràng.',
    ],
  },
  {
    id: 'tiny_hobbies',
    label: 'Thói quen nhỏ & Sở thích',
    shortLabel: 'Thói quen',
    description: 'Cử chỉ tay chân quen thuộc khi chờ đợi, nghĩ ngợi hay giữ bình tĩnh.',
    antiRepeatPattern: /lau kính|tỉa cây|xếp lại|vặn nắp|ghi chép ngắn/iu,
    variants: [
      'Nhân vật bộc lộ thói quen cá nhân nhỏ khi rảnh tay: lau mắt kính bằng vạt áo, xoay nắp bút, vuốt thẳng mép tiền lẻ hay xếp lại chồng giấy.',
      'Một sở thích đời thường lộ ra thoáng qua (chú ý chậu cây khô nước, chỉnh khung ảnh lệch, nhận xét loại giấy hay mùi gia vị).',
      'Phản xạ vô thức khi suy tính: bấm khớp tay, nhẩm đếm đầu ngón, hoặc gõ nhẹ mũi giày xuống nền.',
      'Cách sắp xếp đồ quanh chỗ ngồi phản ánh tính cách ngăn nắp hay bừa bộn của chính nhân vật đó.',
    ],
  },
  {
    id: 'social_gossip',
    label: 'Xã hội, Người qua đường & Tin đồn',
    shortLabel: 'Xã hội',
    description: 'Nhân vật quần chúng có tên và việc riêng, lời bàn tán hoặc cuộc tụ tập gần đó.',
    antiRepeatPattern: /bàn bên|người giao|hàng xóm|bảo vệ|xì xào|tụ tập/iu,
    variants: [
      'Một người xung quanh (người giao hàng, nhân viên thu ngân, bảo vệ, hàng xóm) với tên gọi độc bản tự nhiên ghé qua làm đúng phần việc của họ rồi rời đi.',
      'Tiếng bàn tán nhỏ hoặc tin đồn quanh khu vực (chuyện tăng giá, sự cố mới xảy ra gần đó, tiệc liên hoan bàn bên) lọt vào tầm nghe.',
      'Nhân vật trong cảnh có mối quen biết xã giao sẵn với người địa phương, tạo ra vài câu chào hỏi hay nhờ vả ngắn rất đời.',
      'Nhịp sinh hoạt chung quanh không dừng lại: khách mới bước vào, xe thu gom rác đi qua, hoặc nhóm bạn bàn bên nâng ly ồn ào rồi tản đi.',
    ],
  },
  {
    id: 'emotional_inertia',
    label: 'Quán tính cảm xúc & Nhớ dai',
    shortLabel: 'Cảm xúc',
    description: 'Dư âm giận dỗi, tự ái, đề phòng hay biết ơn từ chuyện trước vẫn còn vương lại.',
    antiRepeatPattern: /dư âm|còn giận|giữ kẽ|tự ái|ngượng/iu,
    variants: [
      'Cảm xúc từ va chạm hoặc lời nói ở lượt trước không tan biến ngay: nhân vật vẫn giữ kẽ, trả lời nhát gừng hoặc né ánh mắt thêm một đoạn.',
      'Lòng tự trọng khiến nhân vật ngoài miệng làm ra vẻ bình thường nhưng hành động lại thận trọng hoặc sòng phẳng quá mức.',
      'Sự biết ơn hoặc áy náy âm ỉ từ việc cũ khiến nhân vật lặng lẽ làm giúp việc nhỏ thay cho lời cảm ơn lộ liễu.',
      'Mỗi người mang tâm trạng riêng từ chuyện ngoài cảnh trước khi gặp nhau, không ai bước vào cảnh với tâm lý trống rỗng.',
    ],
  },
  {
    id: 'imperfection_mishaps',
    label: 'Giới hạn kỹ năng & Vấp váp',
    shortLabel: 'Vấp váp',
    description: 'Thao tác nhỏ có thể trục trặc thật: kẹt khóa, bấm nhầm, quên đồ, không hoàn hảo.',
    antiRepeatPattern: /kẹt khóa|trượt tay|quên mang|bấm nhầm|trục trặc/iu,
    variants: [
      'Một thao tác thường ngày trục trặc nhẹ: ổ khóa rít phải lắc hai lần, nắp hộp bật mạnh quá tay, hoặc bấm nhầm số tầng thang máy.',
      'Nhân vật chợt nhận ra mình quên mang theo một món nhỏ (bút, khăn giấy, chìa phụ, kính đọc chữ) và phải xoay xở tại chỗ.',
      'Kỹ năng không hoàn hảo 100%: giải thích hơi lúng túng, pha nước hơi nhạt, hoặc tính nhẩm nhầm rồi tự sửa lại.',
      'Một sự chậm trễ khách quan (đèn đỏ, thang máy kẹt tầng, người phía trước trả tiền lâu) làm kế hoạch lệch vài phút.',
    ],
  },
  {
    id: 'hidden_world_flow',
    label: 'Việc ngoài tầm nhìn',
    shortLabel: 'Ngoài cảnh',
    description: 'Người vắng mặt vẫn hành động độc lập và chỉ để lại dấu vết thực tế.',
    antiRepeatPattern: /ngoài tầm nhìn|tin nhắn đến|lời nhắn lại|biên lai|dấu vết/iu,
    variants: [
      'Một việc diễn ra ngoài tầm nhìn từ trước gửi dấu vết thực tế về cảnh (tin nhắn báo trễ, đồ gửi lại quầy lễ tân, hóa đơn đã thanh toán hộ).',
      'Nhân vật vắng mặt vẫn tiếp tục lịch trình riêng, khiến nhân vật có mặt phải tự xử lý phần việc bỏ dở hoặc giải thích thiếu thông tin.',
      'Ai không có mặt trong cảnh trước hoàn toàn không biết chi tiết đã xảy ra, dẫn tới độ vênh thông tin tự nhiên khi gặp lại.',
      'Dấu vết nhỏ còn sót lại tại hiện trường gợi ý có người đã ghé qua nơi này trước đó không lâu.',
    ],
  },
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
    'region',
    'Một nếp sinh hoạt hoặc quy tắc ngầm tại địa phương tác động trực tiếp đến việc đang bàn',
    '',
  ],
  [
    'time',
    'Một lịch hẹn, hạn chót hoặc việc làm dở từ trước bắt đầu kéo theo hệ quả ở hiện tại',
    'lịch hẹn|hạn chót|đến giờ',
  ],
  [
    'event',
    'Một việc đang diễn ra ngoài tầm nhìn để lại dấu vết thực tế (tin nhắn, hóa đơn, vết bẩn, người nhắn lại) mở hướng cho lượt sau',
    'điện thoại reo|tiếng gõ cửa|chuông reo|cửa bật mở',
  ],
  [
    'palette',
    'Một đồ vật đã xuất hiện từ trước đổi chủ, lộ vết tích cũ hoặc phát sinh công dụng mới trong tình huống này',
    'phát hiện.*(?:chiếc|món)|lộ ra.*(?:chiếc|món)',
  ],
  [
    'situation',
    'Một nhân vật đứng trước thế kẹt giữa hai lợi ích, lời hứa cũ hoặc nghĩa vụ trái chiều và phải tự chọn hướng xử lý',
    'tối hậu thư|buộc phải chọn',
  ],
  [
    'location',
    'Việc tại chỗ mở ra lý do hợp lý để chuyển sang một không gian khác gắn với quá khứ hoặc công việc sắp tới',
    'vừa bước vào|bất ngờ xuất hiện',
  ],
  [
    'weather',
    'Thời tiết, nhiệt độ hoặc điều kiện môi trường biến chuyển thật, tác động lên trang phục của nhân vật khác, đồ ăn thức uống và nhịp hành động',
    'mất điện|cúp điện|mưa đột ngột',
  ],
  [
    'ambience',
    'Một người qua đường, nhân viên phục vụ, hàng xóm hoặc thói quen sinh hoạt nhỏ tạo ra tương tác đời thường có hệ quả tiếp nối',
    '',
  ],
] as const;

function fnv1aHash(text: string): number {
  let hash = 0x811c9dc5;
  for (const ch of text) {
    hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193);
  }
  return hash >>> 0;
}

export interface RolledLifeAspect {
  id: LifeAspectId;
  label: string;
  detail: string;
}

export interface RandomizerRegenOptions {
  regenNonce?: number;
  rejectedVariants?: ReadonlyArray<string>;
}

/**
 * Deterministically roll up to `count` enabled life aspects for the current turn,
 * deprioritizing aspects whose motif appeared in the most recent model replies
 * or in rejected variants during Regenerate.
 */
export function pickLifeAspectsForTurn(
  messages: ReadonlyArray<{ role: string; content: string }> = [],
  disabledLifeAspects: ReadonlyArray<string> = [],
  count: number = 2,
  regenOptions?: RandomizerRegenOptions,
): RolledLifeAspect[] {
  const disabled = new Set(disabledLifeAspects);
  const enabled = LIFE_ASPECT_MODULES.filter((mod) => !disabled.has(mod.id));
  if (enabled.length === 0 || count <= 0) return [];

  const recent = Array.isArray(messages)
    ? messages.slice(-10).filter((m) => m && typeof m.content === 'string')
    : [];
  const recentReplies = recent
    .filter(({ role }) => role === 'model' || role === 'assistant')
    .slice(-3)
    .map(({ content }) => content.replace(/<(thought|note|world|story_state)>[\s\S]*?<\/\1>/gi, ''));
  const rejected = Array.isArray(regenOptions?.rejectedVariants)
    ? regenOptions.rejectedVariants
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.replace(/<(thought|note|world|story_state)>[\s\S]*?<\/\1>/gi, ''))
    : [];

  let pool = enabled;
  if (rejected.length > 0) {
    const zeroRejected = enabled.filter(
      (mod) => rejected.every((v) => !mod.antiRepeatPattern.test(v)),
    );
    if (zeroRejected.length >= Math.min(count, enabled.length)) {
      pool = zeroRejected;
    }
  }
  const freshPool = pool.filter(
    (mod) => recentReplies.filter((reply) => mod.antiRepeatPattern.test(reply)).length < 2,
  );
  if (freshPool.length >= Math.min(count, pool.length)) {
    pool = freshPool;
  }

  const noncePart =
    typeof regenOptions?.regenNonce === 'number' && Number.isFinite(regenOptions.regenNonce)
      ? `:regen:${Math.trunc(regenOptions.regenNonce)}:${rejected.length}`
      : '';
  const seedText =
    `life:${recent.length}${noncePart}:` +
    recent.map(({ role, content }) => `${role}:${content.slice(-240)}`).join('|');
  const baseHash = fnv1aHash(seedText);

  const picked: RolledLifeAspect[] = [];
  const usedIds = new Set<LifeAspectId>();
  const targetCount = Math.min(count, pool.length);

  for (let slot = 0; slot < targetCount; slot++) {
    const remaining = pool.filter((mod) => !usedIds.has(mod.id));
    if (remaining.length === 0) break;
    const stepHash = fnv1aHash(`${baseHash}:slot:${slot}`);
    const mod = remaining[stepHash % remaining.length];
    usedIds.add(mod.id);
    const variantIdx = fnv1aHash(`${baseHash}:var:${mod.id}`) % mod.variants.length;
    picked.push({
      id: mod.id,
      label: mod.label,
      detail: mod.variants[variantIdx],
    });
  }

  return picked;
}

export function buildSceneOpportunity(
  messages: ReadonlyArray<{ role: string; content: string }> = [],
  overrides: Record<string, number> = {},
  regenOptions?: RandomizerRegenOptions,
): string {
  const recent = Array.isArray(messages)
    ? messages.slice(-12).filter((message) => message && typeof message.content === 'string')
    : [];
  const hasNonce =
    typeof regenOptions?.regenNonce === 'number' && Number.isFinite(regenOptions.regenNonce);
  const rejected = Array.isArray(regenOptions?.rejectedVariants)
    ? regenOptions.rejectedVariants
        .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
        .map((v) => v.replace(/<(thought|note|world|story_state)>[\s\S]*?<\/\1>/gi, ''))
    : [];
  const nonceSuffix = hasNonce ? `\n[regen:${Math.trunc(regenOptions!.regenNonce!)}:${rejected.length}]` : '';
  const seedText = recent.map(({ role, content }) => role + content.slice(-600)).join('\n') + nonceSuffix;
  let seed = 2166136261;
  for (const character of seedText) seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
  const roll = seed >>> 0;
  if (!hasNonce && roll % 4 === 0) return '';
  const replies = recent
    .filter(({ role }) => role === 'model' || role === 'assistant')
    .slice(-4)
    .map(({ content }) => content.replace(/<(thought|note|world|story_state)>[\s\S]*?<\/\1>/gi, ''));
  let available = SCENE_CUES.filter(
    ([, , pattern]) =>
      !pattern || replies.filter((reply) => new RegExp(pattern, 'iu').test(reply)).length < 2,
  );
  if (rejected.length > 0) {
    const notInRejected = available.filter(
      ([, , pattern]) =>
        !pattern || rejected.every((v) => !new RegExp(pattern, 'iu').test(v)),
    );
    if (notInRejected.length > 0) available = notInRejected;
  }
  const weighted = available.map(([key, label]) => ({
    label,
    weight:
      overrides[key] === undefined
        ? 1
        : Math.max(0.25, Math.min(4, clampRange(overrides[key], 100) / 100)),
  }));
  const total = weighted.reduce((sum, cue) => sum + cue.weight, 0);
  let draw = (roll / 2 ** 32) * total;
  const cue = weighted.find(({ weight }) => (draw -= weight) < 0);
  return cue?.label ?? '';
}

const TAG_PATTERN =
  /<(?:region|time|event|palette|situation|location|weather|ambience)(?:\s*,\s*range\s*=\s*\d+)?>|<[a-z]+,\s*range\s*=\s*\d+>/gi;

/** Remove any tag the model leaks into the reply. Story tags (<note>, <world>...) are untouched. */
export function stripRandomTags(text: string): string {
  return String(text || '')
    .replace(TAG_PATTERN, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n');
}

/**
 * Insert the causal scene cue + rolled life-aspect textures right before the output contract.
 * Off, no contract (free chat), or nothing rolled: returns the prompt byte-identical.
 */
export function applyRandomizerPrompt<
  T extends {
    randomizer?: boolean;
    randomRanges?: Record<string, number>;
    disabledLifeAspects?: string[];
  },
>(
  prompt: string,
  preset: T,
  options: {
    contractMarker: string;
    messages?: ReadonlyArray<{ role: string; content: string }>;
    regenNonce?: number;
    rejectedVariants?: ReadonlyArray<string>;
  },
): string {
  if (!preset || preset.randomizer !== true) return prompt;
  const text = String(prompt || '');
  const at = text.lastIndexOf(options.contractMarker);
  if (at === -1) return text;
  const regenOptions =
    options.regenNonce !== undefined || (options.rejectedVariants && options.rejectedVariants.length > 0)
      ? { regenNonce: options.regenNonce, rejectedVariants: options.rejectedVariants }
      : undefined;
  const cue = buildSceneOpportunity(options.messages, preset.randomRanges, regenOptions);
  const aspectCount = options.regenNonce !== undefined ? 3 : 2;
  const aspects = pickLifeAspectsForTurn(
    options.messages,
    preset.disabledLifeAspects,
    aspectCount,
    regenOptions,
  );
  if (!cue && aspects.length === 0) return text;

  const lines: string[] = [
    'CƠ HỘI DIỄN BIẾN & RANDOM KHÍA CẠNH ĐỜI SỐNG (chọn phần khớp logic trước - sau của cảnh):',
  ];
  if (cue) {
    lines.push(`- Hướng phát triển tình huống: ${cue}.`);
  }
  if (aspects.length > 0) {
    lines.push('- Khía cạnh đời sống ngẫu nhiên gợi mở cho lượt này:');
    for (const aspect of aspects) {
      lines.push(`  + [${aspect.label}]: ${aspect.detail}`);
    }
  }
  lines.push(
    'Áp dụng tự nhiên 1–2 nét khớp bối cảnh (không gắn màu thừa, không nhai lại tên địa điểm hay đồ vật cũ, không tự đổi trang phục hay hành động của người chơi, không nhắc lại gợi ý này trong truyện).',
  );

  return `${text.slice(0, at)}\n\n${lines.join('\n')}${text.slice(at)}`;
}
