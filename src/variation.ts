/**
 * Biến thiên ngẫu nhiên theo % + chống lặp ý tưởng.
 *
 * Hai phần tách biệt có chủ đích:
 *   1. Mức % đổi *độ lệch* của lượt kế tiếp (từ "giữ nguyên hiện trường" đến "phải có thứ chưa
 *      từng xuất hiện"), để người chơi tự chỉnh độ bất ngờ thay vì bật/tắt thô.
 *   2. Danh sách mô-típ đã dùng được rút *tất định* từ chính các phản hồi gần nhất (mở cảnh trùng,
 *      từ lặp, câu mở đầu lặp) — không đoán, không gọi model phụ. Không có gì lặp thì không chèn gì.
 *
 * Với percent = 0 hàm trả lại prompt y nguyên, nên preset cũ và golden test không đổi.
 */

export interface VariationMessage {
  role: string;
  content: string;
}

export interface RepeatedMotifs {
  /** Cụm mở đầu cảnh lặp, kèm số lượt đã dùng. */
  openings: Array<{ text: string; count: number }>;
  /** Từ đặc trưng lặp ở nhiều lượt. */
  words: Array<{ text: string; count: number }>;
  /** Từ đứng đầu câu chiếm quá nhiều câu. */
  starters: Array<{ text: string; share: number }>;
}

const STOP_WORDS = new Set([
  'của', 'và', 'một', 'những', 'các', 'có', 'không', 'được', 'trong', 'khi', 'đã', 'là', 'cho',
  'với', 'này', 'đó', 'thì', 'mà', 'để', 'ra', 'lên', 'xuống', 'lại', 'rồi', 'như', 'nhưng',
  'rất', 'cũng', 'vẫn', 'chỉ', 'đang', 'sẽ', 'từ', 'đến', 'về', 'phía', 'bên', 'trên', 'trước',
  'dưới', 'sau', 'giữa', 'người', 'cái', 'con', 'thứ', 'việc', 'điều', 'nó', 'hắn', 'cô', 'anh',
  'chị', 'em', 'tôi', 'mình', 'bạn', 'chúng', 'ai', 'gì', 'sao', 'nào', 'ở', 'tại', 'bằng',
  'theo', 'qua', 'tới', 'rằng', 'nên', 'hay', 'hoặc', 'vì', 'do', 'nếu', 'chứ', 'nhé', 'vậy',
  'thế', 'đâu', 'đấy', 'kia', 'nữa', 'luôn', 'thật', 'quá', 'hơn', 'kém', 'cùng', 'mỗi', 'vào',
  'nhìn', 'thấy', 'nghe', 'nói', 'hỏi', 'đáp', 'bước', 'đứng', 'ngồi', 'đặt', 'cầm', 'lấy', 'đưa',
  'quay', 'giữ', 'mở', 'đóng', 'kéo', 'đẩy', 'chưa', 'vừa', 'mới', 'còn', 'hết', 'xong', 'lúc',
  'khiến', 'phải', 'cần', 'muốn', 'biết', 'nghĩ', 'làm', 'sang', 'ngoài', 'cạnh', 'gần', 'xa',
]);

const COLOR_WORDS = new Set([
  'đỏ', 'vàng', 'xanh', 'trắng', 'đen', 'xám', 'nâu', 'tím', 'hồng', 'cam', 'bạc', 'lục', 'lam', 'chàm',
]);

const BLOCK_TAGS = /<(story_state|world|note|thought)>[\s\S]*?<\/\1>/gi;

export function clampVariation(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function variationBand(percent: number): 'off' | 'low' | 'mid' | 'high' | 'max' {
  if (percent <= 0) return 'off';
  if (percent <= 25) return 'low';
  if (percent <= 50) return 'mid';
  if (percent <= 75) return 'high';
  return 'max';
}

export function proseOf(content: string): string {
  return String(content || '').replace(BLOCK_TAGS, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
}

function wordsOf(text: string): string[] {
  return text.split(/\s+/).map(normalizeWord).filter((w) => w.length >= 2);
}

/** Deterministic scan of the last replies. Same input always yields the same list. */
export function detectRepeatedMotifs(
  messages: readonly VariationMessage[],
  options: { window?: number; characterNames?: string[] } = {}
): RepeatedMotifs {
  const window = options.window ?? 8;
  const excluded = new Set((options.characterNames ?? []).map((n) => normalizeWord(String(n || ''))).filter(Boolean));
  const replies = messages
    .filter((m) => m && (m.role === 'model' || m.role === 'assistant'))
    .slice(-window)
    .map((m) => proseOf(m.content))
    .filter((t) => t.length > 0);

  if (replies.length < 2) return { openings: [], words: [], starters: [] };

  const openingCount = new Map<string, { text: string; count: number }>();
  const wordDocs = new Map<string, { text: string; count: number }>();
  const phraseDocs = new Map<string, { text: string; count: number }>();
  const colorDocs = new Map<string, { text: string; count: number }>();
  const starterCount = new Map<string, number>();
  let sentences = 0;

  for (const reply of replies) {
    const tokens = wordsOf(reply);
    const head = tokens.slice(0, 5).join(' ');
    if (head.split(' ').length >= 3) {
      const seen = openingCount.get(head);
      openingCount.set(head, seen ? { ...seen, count: seen.count + 1 } : { text: head, count: 1 });
    }

    // Bắt cả từ đơn >= 3 ký tự (bao phủ tiếng Việt 1 âm tiết: bàn, ghế, đèn, cốc, hẻm, ngõ...) và từ màu sắc (kể cả 2 ký tự như "đỏ").
    const uniqueWords = new Set(
      tokens.filter((w) => !STOP_WORDS.has(w) && !excluded.has(w) && (w.length >= 3 || COLOR_WORDS.has(w)))
    );
    for (const word of uniqueWords) {
      if (COLOR_WORDS.has(word)) {
        const seenColor = colorDocs.get(word);
        colorDocs.set(word, seenColor ? { ...seenColor, count: seenColor.count + 1 } : { text: word, count: 1 });
      }
      const seen = wordDocs.get(word);
      wordDocs.set(word, seen ? { ...seen, count: seen.count + 1 } : { text: word, count: 1 });
    }

    // Bắt cụm 2 âm tiết lặp lại (tên địa điểm, tên đồ vật kép: "bàn gỗ", "ánh đèn", "quán nhậu", "tách trà"...).
    const uniquePhrases = new Set<string>();
    for (let i = 0; i + 1 < tokens.length; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (STOP_WORDS.has(a) || STOP_WORDS.has(b) || excluded.has(a) || excluded.has(b)) continue;
      if (a.length < 2 || b.length < 2) continue;
      uniquePhrases.add(`${a} ${b}`);
    }
    for (const phrase of uniquePhrases) {
      const seen = phraseDocs.get(phrase);
      phraseDocs.set(phrase, seen ? { ...seen, count: seen.count + 1 } : { text: phrase, count: 1 });
    }

    for (const sentence of reply.split(/[.!?…]+/)) {
      const first = wordsOf(sentence)[0];
      if (!first || first.length < 2) continue;
      sentences += 1;
      starterCount.set(first, (starterCount.get(first) ?? 0) + 1);
    }
  }

  const minDocCount = replies.length >= 3 ? 3 : 2;
  const openings = [...openingCount.values()].filter((o) => o.count >= 2).sort((a, b) => b.count - a.count).slice(0, 3);
  const topColors = [...colorDocs.values()].filter((c) => c.count >= 2).sort((a, b) => b.count - a.count).slice(0, 3);
  const topSingleWords = [...wordDocs.values()]
    .filter((w) => w.count >= minDocCount && !COLOR_WORDS.has(w.text))
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);
  const topPhrases = [...phraseDocs.values()].filter((p) => p.count >= 2).sort((a, b) => b.count - a.count).slice(0, 4);
  // Gộp màu sắc + từ đơn + cụm địa điểm/đồ vật vào chung danh sách words để vừa giữ nguyên kiểu dữ liệu vừa quét chính xác tiếng Việt.
  const words = [...topColors, ...topSingleWords, ...topPhrases].slice(0, 10);
  const starters = sentences >= 8
    ? [...starterCount.entries()]
        .filter(([word, count]) => count / sentences >= 0.4 && word.length >= 2)
        .map(([word, count]) => ({ text: word, share: Math.round((count / sentences) * 100) }))
        .sort((a, b) => b.share - a.share)
        .slice(0, 2)
    : [];

  return { openings, words, starters };
}

const BANDS: Record<Exclude<ReturnType<typeof variationBand>, 'off'>, string> = {
  low: 'Nhịp gần: bám sát mạch hiện tại, đào sâu hệ quả trước - sau của tình huống đang diễn ra và làm rõ một vài chi tiết đời thường sẵn có (trang phục của nhân vật khác, đồ vật trong cảnh, thời tiết, món ăn thức uống).',
  mid: 'Nhịp linh hoạt: phát triển tình huống sang bước kế tiếp có nhân - quả (từ việc cũ nảy ra hệ quả mới hoặc gieo mầm cho lượt sau); làm mới không gian quanh cảnh bằng chi tiết cụ thể về thời tiết, con người xung quanh, trang phục của nhân vật khác hoặc đồ vật sinh hoạt.',
  high: 'Biên độ rộng: khai thác một bước ngoặt hoặc tình huống mới khó đoán nhưng nối liền logic quá khứ - hiện tại - tương lai; đồng thời đổi mới rõ nét chất liệu môi trường (ánh sáng, thời tiết, món ăn, trang phục của nhân vật khác, người qua lại, đồ đạc) thay cho các mô-típ quen.',
  max: 'Biên độ tối đa: tự sinh tình huống và phản ứng dây chuyền bất ngờ có căn cứ nhân - quả sâu xa, cho chi tiết hoặc sự việc ở quá khứ quay lại xoay chuyển tương lai; làm giàu toàn diện thế giới vật chất xung quanh (thời tiết, trang phục của nhân vật khác, con người, ẩm thực, đồ vật) mà vẫn giữ nguyên góc nhìn và quyền tự quyết của người chơi.',
};

export function buildVariationSection(percent: number, motifs: RepeatedMotifs): string {
  const p = clampVariation(percent);
  const band = variationBand(p);
  if (band === 'off') return '';

  const lines = [`BIẾN THIÊN NGẪU NHIÊN (${p}%):`, BANDS[band]];

  const repeated: string[] = [];
  for (const opening of motifs.openings) {
    repeated.push(`- Mở cảnh bằng "${opening.text}" đã dùng ${opening.count} lượt: vào cảnh bằng cách khác — hành động đang dở, âm thanh lạc nhịp, hoặc câu thoại giữa chừng.`);
  }
  if (motifs.words.length > 0) {
    repeated.push(`- Địa điểm, đồ vật hoặc màu sắc đang bị lặp lại ở các lượt gần đây: ${motifs.words.map((w) => `"${w.text}"`).join(', ')}. Lượt này KHÔNG gọi lại các cụm/từ/màu sắc này nữa (lược bỏ hẳn tính từ màu, gọi tắt hoặc chuyển điểm nhìn sang hoạt động và chi tiết khác).`);
  }
  for (const starter of motifs.starters) {
    repeated.push(`- ${starter.share}% số câu mở bằng "${starter.text}": đổi chủ thể hoặc đảo trật tự câu.`);
  }

  if (repeated.length > 0) {
    lines.push('ĐÃ DÙNG GẦN ĐÂY — KHÔNG LẶP LẠI:', ...repeated);
  }
  return lines.join('\n');
}

/**
 * Insert the variation section right before the output contract. Returns the prompt untouched when
 * the dial is at 0, when there is no contract (free chat), or when a list has nothing to say.
 */
export function applyVariationPrompt<T extends { variation?: number }>(
  prompt: string,
  preset: T,
  messages: readonly VariationMessage[],
  options: { contractMarker: string; characterNames?: string[] }
): string {
  const percent = clampVariation(preset?.variation);
  if (percent <= 0) return prompt;
  const text = String(prompt || '');
  const at = text.lastIndexOf(options.contractMarker);
  if (at === -1) return text;
  const safeMessages = Array.isArray(messages) ? messages : [];
  const motifs = detectRepeatedMotifs(safeMessages, { characterNames: options.characterNames });
  const section = buildVariationSection(percent, motifs);
  if (!section) return text;
  return `${text.slice(0, at)}\n\n${section}${text.slice(at)}`;
}
