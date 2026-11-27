export const REGEN_INTERACTION_VECTORS: ReadonlyArray<string> = [
  'Mở cảnh từ một sự cố vật lý nhỏ tại chỗ (đổ nước, kẹt cửa, vật rơi, đổi chỗ đứng ngồi) kéo theo phản ứng tức khắc của nhân vật.',
  'Đưa một người xung quanh (nhân viên, hàng xóm, khách qua đường, đồng nghiệp) mang thông tin hoặc việc thực tế chen ngang đúng lúc.',
  'Đổi hẳn nhịp thời tiết/vi khí hậu và âm thanh nền, buộc nhân vật vừa xoay xở việc tay chân vừa đối đáp có ẩn ý (subtext).',
  'Bỏ qua đoạn dạo đầu tả cảnh tĩnh, vào thẳng bằng một câu thoại chạm đúng điểm khuất hoặc mâu thuẫn lợi ích đang treo lơ lửng.',
  'Khai thác một món đồ vật, tờ hóa đơn, chìa khóa hoặc tin nhắn từ tuyến việc ngoài tầm nhìn để xoay hướng cuộc trò chuyện.',
  'Cho hai nhân vật khác hoặc người xung quanh trao đổi, cọ xát trực tiếp với nhau trước mặt người chơi, tạo thế cục mới tự nhiên.',
  'Để nhân vật đang giữ kẽ hoặc che giấu tự lộ sơ hở qua một vi cử chỉ lệch lời nói hoặc món đồ đặt sai vị trí.',
  'Đẩy áp lực giờ giấc, ca trực, lịch hẹn hoặc khoản chi phí thực tế lên sát nút để buộc nhân vật hành động dứt khoát.',
  'Mở cảnh từ thói quen sinh hoạt, bữa ăn/thức uống địa phương hoặc dấu vết mệt mỏi cơ thể làm đổi hẳn thái độ tiếp chuyện.',
  'Cho kế hoạch ban đầu của nhân vật vướng trục trặc đời thực (hết chỗ, kẹt khóa, nhầm giấy tờ, trễ giờ) khiến họ phải đổi phương án tại chỗ.',
  'Khơi lại dư âm ân - oán hoặc chuyện cũ chưa dứt từ quá khứ gần thông qua một dấu vết hữu hình trong không gian.',
  'Dẫn chuyển động không gian tự nhiên (ra hiên, sang gian kế tiếp, xuống cầu thang hoặc ra đầu ngõ) để mở bối cảnh vi mô và tình huống mới.',
];

const BLOCK_TAGS_RE = /<(story_state|world|note|thought)>[\s\S]*?<\/\1>/gi;

const GENERIC_WORDS = new Set([
  'của', 'và', 'một', 'những', 'các', 'có', 'không', 'được', 'trong', 'khi', 'đã', 'là', 'cho',
  'với', 'này', 'đó', 'thì', 'mà', 'để', 'ra', 'lên', 'xuống', 'lại', 'rồi', 'nhưng', 'rất', 'cũng',
  'vẫn', 'chỉ', 'đang', 'sẽ', 'từ', 'đến', 'về', 'phía', 'bên', 'trên', 'trước', 'dưới', 'sau',
  'giữa', 'người', 'cái', 'con', 'thứ', 'việc', 'điều', 'nó', 'hắn', 'cô', 'anh', 'chị', 'em', 'tôi',
  'mình', 'bạn', 'chúng', 'ai', 'gì', 'sao', 'nào', 'tại', 'bằng', 'theo', 'qua', 'tới', 'rằng', 'nên',
  'hay', 'hoặc', 'vì', 'do', 'nếu', 'chứ', 'nhé', 'vậy', 'thế', 'đâu', 'đấy', 'kia', 'nữa', 'luôn',
  'nhìn', 'thấy', 'nghe', 'nói', 'hỏi', 'đáp', 'bước', 'đứng', 'ngồi', 'đặt', 'cầm', 'lấy', 'đưa',
  'quay', 'giữ', 'mở', 'đóng', 'kéo', 'đẩy', 'chưa', 'vừa', 'mới', 'còn', 'hết', 'xong', 'lúc',
  'khiến', 'phải', 'cần', 'muốn', 'biết', 'nghĩ', 'làm', 'sang', 'ngoài', 'cạnh', 'gần', 'xa', 'mắt',
  'tay', 'chân', 'đầu', 'mặt', 'giọng', 'câu', 'lời', 'nhịp', 'hơi', 'chút', 'lần', 'ngay', 'cả',
]);

function stripBlocks(text: string): string {
  return String(text || '').replace(BLOCK_TAGS_RE, ' ').replace(/\s+/g, ' ').trim();
}

function tokenizeWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2);
}

export interface RejectedVariantSummary {
  openingSnippets: string[];
  dialogueSnippets: string[];
  staleTerms: string[];
}

export function extractRejectedVariantSummary(
  rejectedVariants: ReadonlyArray<string> = [],
  options?: { latestUserMessage?: string; characterNames?: ReadonlyArray<string> },
): RejectedVariantSummary {
  const cleaned = rejectedVariants
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .slice(-4)
    .map(stripBlocks)
    .filter(Boolean);

  if (cleaned.length === 0) {
    return { openingSnippets: [], dialogueSnippets: [], staleTerms: [] };
  }

  const protectedWords = new Set<string>(tokenizeWords(options?.latestUserMessage || ''));
  for (const name of options?.characterNames || []) {
    for (const token of tokenizeWords(String(name || ''))) {
      protectedWords.add(token);
    }
  }

  const openingSnippets: string[] = [];
  const dialogueSnippets: string[] = [];
  const termCounts = new Map<string, number>();

  for (const variant of cleaned) {
    const firstSentence = variant.split(/(?<=[.!?…])\s+/)[0] || variant;
    const open = firstSentence.slice(0, 120).trim();
    if (open && !openingSnippets.includes(open)) {
      openingSnippets.push(open);
    }

    const quoteMatch = variant.match(/["“]([^"”]{6,110})["”]/);
    if (quoteMatch && quoteMatch[1]) {
      const q = quoteMatch[1].trim();
      if (q && !dialogueSnippets.includes(q)) {
        dialogueSnippets.push(q);
      }
    }

    const tokens = tokenizeWords(variant);
    const seenInVariant = new Set<string>();
    for (let i = 0; i + 1 < tokens.length; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (GENERIC_WORDS.has(a) || GENERIC_WORDS.has(b)) continue;
      if (protectedWords.has(a) || protectedWords.has(b)) continue;
      const phrase = `${a} ${b}`;
      if (seenInVariant.has(phrase)) continue;
      seenInVariant.add(phrase);
      termCounts.set(phrase, (termCounts.get(phrase) ?? 0) + 1);
    }
  }

  const staleTerms = [...termCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([phrase]) => phrase);

  return { openingSnippets, dialogueSnippets, staleTerms };
}

export function applyRegenerateDivergencePrompt(
  prompt: string,
  options: {
    contractMarker: string;
    regenNonce?: number;
    rejectedVariants?: ReadonlyArray<string>;
    latestUserMessage?: string;
    characterNames?: ReadonlyArray<string>;
  },
): string {
  const text = String(prompt || '');
  const at = text.lastIndexOf(options.contractMarker);
  if (at === -1) return text;

  const rejected = Array.isArray(options.rejectedVariants)
    ? options.rejectedVariants.filter((v) => typeof v === 'string' && v.trim().length > 0)
    : [];
  const hasNonce = typeof options.regenNonce === 'number' && Number.isFinite(options.regenNonce);
  if (!hasNonce && rejected.length === 0) return text;

  const seed = Math.abs(Math.trunc(options.regenNonce ?? 1)) + rejected.length * 131;
  const idx1 = seed % REGEN_INTERACTION_VECTORS.length;
  const idx2 = (seed + 5) % REGEN_INTERACTION_VECTORS.length;
  const vectors = [REGEN_INTERACTION_VECTORS[idx1]];
  if (idx2 !== idx1) vectors.push(REGEN_INTERACTION_VECTORS[idx2]);

  const summary = extractRejectedVariantSummary(rejected, {
    latestUserMessage: options.latestUserMessage,
    characterNames: options.characterNames,
  });

  const blockLines: string[] = [
    'CHẾ ĐỘ TẠO LẠI PHÂN CẢNH (REGENERATE) — LÀM MỚI SỰ KIỆN, BỐI CẢNH VI MÔ & TƯƠNG TÁC:',
    '- Đây là lượt tạo phương án mới: giữ nguyên dữ kiện đã chốt ở các lượt trước, giữ nguyên xưng hô và lời/hành động của người chơi, nhưng đổi mới cách triển khai sự kiện, chi tiết môi trường và nhịp tương tác:',
    ...vectors.map((v) => `  + Hướng làm mới lượt này: ${v}`),
  ];

  if (summary.openingSnippets.length > 0) {
    blockLines.push(
      `- Tránh lặp lại câu/nhịp mở cảnh của phương án cũ: ${summary.openingSnippets.map((s) => `"${s}"`).join(' | ')}.`,
    );
  }
  if (summary.dialogueSnippets.length > 0) {
    blockLines.push(
      `- Tránh lặp lại câu thoại cũ: ${summary.dialogueSnippets.map((s) => `"${s}"`).join(' | ')}.`,
    );
  }
  if (summary.staleTerms.length > 0) {
    blockLines.push(
      `- Hạn chế dùng lại các chi tiết/sự vật/tình tiết phụ đã xuất hiện ở phương án cũ (trừ thứ do người chơi tự viết): ${summary.staleTerms.join(', ')}.`,
    );
  }

  const preContractBlock = blockLines.join('\n');
  const contractReminder =
    'REGENERATE BẮT BUỘC: Đổi mới sự kiện, góc tiếp cận bối cảnh vi mô và nhịp tương tác so với phương án cũ; không sao chép mở bài hay câu thoại trước đó.';

  const headWithBlock = `${text.slice(0, at)}\n\n${preContractBlock}`;
  const contractWithReminder = text
    .slice(at)
    .replace(options.contractMarker, `${options.contractMarker}\n- ${contractReminder}`);

  return headWithBlock + contractWithReminder;
}
