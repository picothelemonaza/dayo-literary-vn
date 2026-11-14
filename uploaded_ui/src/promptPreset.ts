/**
 * Prompt as data — tầng cấu hình mỏng, không chép lại nội dung.
 *
 * SillyTavern thắng vì preset là dữ liệu: người dùng bật/tắt từng mục và chèn chỉ thị riêng mà
 * không cần lập trình viên. Ở đây làm điều tương tự ở mức tối thiểu nhưng an toàn: prompt vẫn do
 * code sinh ra (không chép tay 17k ký tự), rồi được lọc theo `id` của từng mục và ghép thêm phần
 * chỉ thị riêng của người dùng NGAY TRƯỚC hợp đồng đầu ra — vị trí đã đo là có tác dụng nhất.
 */

import { SONIZE_SECTION } from './sonizePrompt.js';
import { FAITH_MODE_SECTION } from './faithModePrompt.js';
import { BANNED_WORDS_SECTION, CONTINUITY_SECTION, PRIORITY_SECTION } from './rulePatches.js';
import { clampVariation } from './variation.js';
import { clampRange, RANDOM_TAGS } from './randomizer.js';

export interface PromptPreset {
  /** Mục bị tắt, theo id lấy từ tiêu đề mục (vd "GHI CHÚ & ĐỘC THOẠI"). */
  disabledSections: string[];
  /** Chỉ thị riêng của người dùng, chèn ngay trước hợp đồng đầu ra. */
  extraInstructions: string;
  /** DLC Sonize (khối văn chương bổ sung). Chỉ có mặt khi người dùng bật, mặc định tắt. */
  sonize?: boolean;
  /**
   * Chế độ Faith: định dạng dấu sao + nội tâm trong *...*, và hợp đồng đầu ra nằm lại trong system
   * thay vì dời xuống cuối danh sách tin nhắn. Mặc định tắt.
   */
  faithMode?: boolean;
  /** Bậc ưu tiên khi các luật trong prompt đá nhau (rút từ remix: <priority_hierarchy>). */
  priority?: boolean;
  /** Danh sách từ rác cụ thể (rút từ remix: các khối bài trừ văn mẫu). */
  bannedWords?: boolean;
  /** Ví dụ liên tục sinh hoạt đời thường (rút từ remix: logic & trí nhớ đời thực). */
  continuity?: boolean;
  /** Mức biến thiên ngẫu nhiên 1-100. Chỉ có mặt khi người dùng kéo lên, mặc định tắt (0). */
  variation?: number;
  /** Bộ quay chi tiết mở rộng (quốc gia, thời điểm, sự kiện, màu, tình huống, địa điểm...). */
  randomizer?: boolean;
  /** Ghi đè `range` cho từng tag quay, vd { region: 300 }. Mặc định dùng bảng range của module. */
  randomRanges?: Record<string, number>;
}

export const EMPTY_PRESET: PromptPreset = { disabledSections: [], extraInstructions: '' };
export const PROMPT_PRESET_KEY = 'dayo_prompt_preset';
export const CONTRACT_MARKER = '\n\nHỢP ĐỒNG ĐẦU RA';

/** Sections a user is allowed to switch off. Anything not listed stays mandatory. */
export const TOGGLEABLE_SECTIONS = [
  'GHI CHÚ & ĐỘC THOẠI',
  'TRẠNG THÁI THẾ GIỚI',
  'KIẾN TẠO & VẬT CHẤT',
  'CHI TIẾT CỤ THỂ',
  'CHỦ ĐỘNG & ĐẤU TRÍ',
  'NHỊP THAY ĐỔI',
];

export function sanitizePreset(input: unknown): PromptPreset {
  const raw = (input ?? {}) as Partial<PromptPreset>;
  const allowed = new Set(TOGGLEABLE_SECTIONS);
  const disabled = Array.isArray(raw.disabledSections)
    ? [...new Set(raw.disabledSections.filter((s): s is string => typeof s === 'string' && allowed.has(s.trim())).map((s) => s.trim()))]
    : [];
  const extra = typeof raw.extraInstructions === 'string' ? raw.extraInstructions.slice(0, 2000) : '';
  const preset: PromptPreset = { disabledSections: disabled, extraInstructions: extra };
  // Chỉ ghi khoá khi bật, để preset mặc định vẫn đúng nguyên dạng cũ (đã khoá bằng golden test).
  if (raw.sonize === true) preset.sonize = true;
  if (raw.faithMode === true) preset.faithMode = true;
  if (raw.priority === true) preset.priority = true;
  if (raw.bannedWords === true) preset.bannedWords = true;
  if (raw.continuity === true) preset.continuity = true;
  const variation = clampVariation((raw as { variation?: unknown }).variation);
  if (variation > 0) preset.variation = variation;
  if (raw.randomizer === true) preset.randomizer = true;
  const ranges = (raw as { randomRanges?: unknown }).randomRanges;
  if (ranges && typeof ranges === 'object' && !Array.isArray(ranges)) {
    const clean: Record<string, number> = {};
    const known = new Set(RANDOM_TAGS.map((tag) => tag.key));
    for (const tag of RANDOM_TAGS) {
      const value = (ranges as Record<string, unknown>)[tag.key];
      const n = clampRange(value, 0);
      if (value !== undefined && known.has(tag.key) && n > 0) clean[tag.key] = n;
    }
    if (Object.keys(clean).length > 0) preset.randomRanges = clean;
  }
  return preset;
}

export function loadPromptPreset(storage?: Pick<Storage, 'getItem'> | null): PromptPreset {
  try {
    const raw = (storage ?? (typeof localStorage !== 'undefined' ? localStorage : null))?.getItem(PROMPT_PRESET_KEY);
    if (!raw) return EMPTY_PRESET;
    return sanitizePreset(JSON.parse(raw));
  } catch {
    return EMPTY_PRESET;
  }
}

export function savePromptPreset(preset: PromptPreset, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    (storage ?? (typeof localStorage !== 'undefined' ? localStorage : null))?.setItem(PROMPT_PRESET_KEY, JSON.stringify(preset));
  } catch {
    /* storage full or blocked: preset is optional, never break the chat */
  }
}

/**
 * Chế độ Faith giữ hợp đồng đầu ra trong system prompt; mặc định Dayo dời nó xuống cuối danh sách
 * tin nhắn (Author's Note). Hai hàm gọi khác nhau phải đọc cùng một luật, nên luật nằm ở đây.
 */
export function contractStaysInSystem(preset: PromptPreset = EMPTY_PRESET): boolean {
  return sanitizePreset(preset).faithMode === true;
}

/** Section id of a paragraph: its uppercase heading, or '' for the opening paragraph. */
export function sectionIdOf(paragraph: string): string {
  const firstLine = String(paragraph || '').split('\n')[0].trim();
  const m = firstLine.match(/^([A-ZĐ][A-ZÀ-Ỹ0-9 &_,\-–]+):$/);
  return m ? m[1].trim() : '';
}

/**
 * Drop disabled sections and append the user's extra instructions before the output contract.
 * With an empty preset the output must be byte-identical to the input (locked by a golden test).
 */
export function applyPromptPreset(prompt: string, preset: PromptPreset = EMPTY_PRESET): string {
  const text = String(prompt || '');
  const disabled = new Set(preset.disabledSections.map((s) => s.trim()));
  const extra = String(preset.extraInstructions || '').trim();

  const contractAt = text.lastIndexOf(CONTRACT_MARKER);
  const head = contractAt === -1 ? text : text.slice(0, contractAt);
  const contract = contractAt === -1 ? '' : text.slice(contractAt);

  let body = head;
  if (disabled.size > 0) {
    body = head
      .split('\n\n')
      .filter((paragraph) => !disabled.has(sectionIdOf(paragraph)))
      .join('\n\n');
  }

  // DLC Sonize chỉ có nghĩa với roleplay; prompt trợ lý thường không có hợp đồng đầu ra nên bỏ qua.
  if (preset.sonize && contractAt !== -1) {
    body = `${body}\n\n${SONIZE_SECTION}`;
  }

  // Ba bản vá rút từ remix: bậc ưu tiên, danh sách từ cấm, liên tục sinh hoạt.
  if (preset.priority && contractAt !== -1) {
    body = `${body}\n\n${PRIORITY_SECTION}`;
  }
  if (preset.bannedWords && contractAt !== -1) {
    body = `${body}\n\n${BANNED_WORDS_SECTION}`;
  }
  if (preset.continuity && contractAt !== -1) {
    body = `${body}\n\n${CONTINUITY_SECTION}`;
  }

  // Ghi đè định dạng của Faith đứng sau cùng: nó tuyên bố ưu tiên cao hơn các câu phía trên.
  if (preset.faithMode && contractAt !== -1) {
    body = `${body}\n\n${FAITH_MODE_SECTION}`;
  }

  if (!extra) return body + contract;
  // Chỉ thị riêng phải nằm TRONG khối hợp đồng, vì khối này về sau được chuyển xuống cuối danh
  // sách tin nhắn (depth injection). Đặt trước marker thì nó bị bỏ lại trong system và mất tác dụng.
  const clean = extra.slice(0, 2000);
  const contractWithExtra = contract.replace(
    CONTRACT_MARKER,
    `${CONTRACT_MARKER}\nCHỈ THỊ RIÊNG (ưu tiên cao nhất, không mâu thuẫn với quyền người chơi): ${clean}\n`
  );
  return body + contractWithExtra;
}