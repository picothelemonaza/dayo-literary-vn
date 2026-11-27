import { workspaceStorage } from './localDb.js';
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
import {
  buildFaithMagnusPrompt,
  isValidInteractionStyle,
  type InteractionStyleId,
} from './faithMagnusPrompt.js';
import { BANNED_WORDS_SECTION, CONTINUITY_SECTION, PRIORITY_SECTION } from './rulePatches.js';
import { clampVariation } from './variation.js';
import { clampRange, LIFE_ASPECT_MODULES, RANDOM_TAGS } from './randomizer.js';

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
  /** Bộ prompt FaithMagnus: tâm lý thực chiến, tương tác đa nhân vật, xưng hô & phòng thủ 3 nấc. */
  faithMagnus?: boolean;
  /** Phong cách tương tác nhân vật của FaithMagnus (natural/reserved/dramatic/casual/stoic). */
  interactionStyle?: InteractionStyleId;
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
  /** Các khía cạnh đời sống bị người chơi tắt khỏi bộ quay Life Randomizer. */
  disabledLifeAspects?: string[];
  /** Khóa xưng hô cố định do người chơi đặt (vd: "Cảnh Thần xưng em - gọi chị"). */
  pronounLock?: string;
  /** Danh sách ghi chú cải thiện văn phong/roleplay từ Stage of Literary (lưu trong IndexedDB). */
  literaryStage?: string[];
}

export const EMPTY_PRESET: PromptPreset = { disabledSections: [], extraInstructions: '' };
export const DEFAULT_ROLEPLAY_PRESET: PromptPreset = {
  disabledSections: [],
  extraInstructions: '',
  faithMagnus: true,
  variation: 65,
  randomizer: true,
  bannedWords: true,
};
export const PROMPT_PRESET_KEY = 'dayo_prompt_preset';
export const CONTRACT_MARKER = '\n\nHỢP ĐỒNG ĐẦU RA';

let inMemoryPresetRaw: string | null = null;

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
  // Chỉ ghi khoá khi được đặt tường minh, để preset rỗng vẫn đúng nguyên dạng cũ (đã khoá bằng golden test)
  // nhưng vẫn giữ nguyên lựa chọn tắt (false / 0) của người dùng khi tải lại tab.
  if (raw.sonize === true) preset.sonize = true;
  if (raw.faithMode === true) preset.faithMode = true;
  if (typeof raw.faithMagnus === 'boolean') preset.faithMagnus = raw.faithMagnus;
  if (isValidInteractionStyle(raw.interactionStyle)) preset.interactionStyle = raw.interactionStyle;
  if (raw.priority === true) preset.priority = true;
  if (typeof raw.bannedWords === 'boolean') preset.bannedWords = raw.bannedWords;
  if (raw.continuity === true) preset.continuity = true;
  const rawVariation = (raw as { variation?: unknown }).variation;
  if (typeof rawVariation === 'number' || (typeof rawVariation === 'string' && rawVariation.trim() !== '')) {
    const variation = clampVariation(rawVariation);
    preset.variation = variation;
  }
  if (typeof raw.randomizer === 'boolean') preset.randomizer = raw.randomizer;
  const rawDisabledAspects = (raw as { disabledLifeAspects?: unknown }).disabledLifeAspects;
  if (Array.isArray(rawDisabledAspects)) {
    const knownAspects = new Set<string>(LIFE_ASPECT_MODULES.map((m) => m.id));
    const cleanAspects = [
      ...new Set(
        rawDisabledAspects
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim())
          .filter((s) => knownAspects.has(s)),
      ),
    ];
    if (cleanAspects.length > 0) preset.disabledLifeAspects = cleanAspects;
  }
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
  const rawPronounLock = (raw as { pronounLock?: unknown }).pronounLock;
  if (typeof rawPronounLock === 'string' && rawPronounLock.trim()) {
    preset.pronounLock = rawPronounLock.trim().slice(0, 400);
  }
  const rawStage = (raw as { literaryStage?: unknown }).literaryStage;
  if (Array.isArray(rawStage)) {
    const cleanStage = rawStage
      .filter((s): s is string => typeof s === 'string')
      .map((s) => s.trim().slice(0, 600))
      .filter(Boolean)
      .slice(0, 30);
    if (cleanStage.length > 0) preset.literaryStage = cleanStage;
  }
  return preset;
}

export function readRawPromptPreset(storage?: Pick<Storage, 'getItem'> | null): string | null {
  try {
    if (storage === undefined) {
      return inMemoryPresetRaw ?? workspaceStorage?.getItem(PROMPT_PRESET_KEY) ?? null;
    }
    return storage?.getItem(PROMPT_PRESET_KEY) ?? null;
  } catch {
    return null;
  }
}

export function loadPromptPreset(storage?: Pick<Storage, 'getItem'> | null): PromptPreset {
  try {
    const raw = readRawPromptPreset(storage);
    if (!raw) return EMPTY_PRESET;
    return sanitizePreset(JSON.parse(raw));
  } catch {
    return EMPTY_PRESET;
  }
}

export function loadRoleplayPromptPreset(
  pureRandomMode: boolean = false,
  storage?: Pick<Storage, 'getItem'> | null,
): PromptPreset {
  const defaultVariation = pureRandomMode ? 100 : (DEFAULT_ROLEPLAY_PRESET.variation ?? 65);
  const raw = readRawPromptPreset(storage);
  if (!raw) {
    return {
      ...DEFAULT_ROLEPLAY_PRESET,
      disabledSections: [...DEFAULT_ROLEPLAY_PRESET.disabledSections],
      variation: defaultVariation,
    };
  }
  const base = loadPromptPreset(storage);
  const hasExplicitVariation = base.variation !== undefined;
  const effectiveVariation = hasExplicitVariation
    ? (pureRandomMode ? Math.max(base.variation ?? 0, 85) : base.variation)
    : defaultVariation;
  return {
    ...base,
    faithMagnus: base.faithMagnus !== undefined ? base.faithMagnus : true,
    variation: effectiveVariation,
    randomizer: base.randomizer !== undefined ? base.randomizer : true,
    bannedWords: base.bannedWords !== undefined ? base.bannedWords : true,
  };
}

export function savePromptPreset(preset: PromptPreset, storage?: Pick<Storage, 'setItem'> | null): void {
  try {
    const serialized = JSON.stringify(preset);
    if (storage === undefined) {
      inMemoryPresetRaw = serialized;
    }
    (storage ?? workspaceStorage)?.setItem(PROMPT_PRESET_KEY, serialized);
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
  const pronounLock = String(preset.pronounLock || '').trim().slice(0, 400);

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

  // FaithMagnus: tâm lý thực chiến, tương tác đa nhân vật & phong cách đối thoại.
  const faithMagnusBlock =
    contractAt !== -1
      ? buildFaithMagnusPrompt({
          enabled: preset.faithMagnus === true,
          interactionStyle: preset.interactionStyle,
        })
      : '';
  if (faithMagnusBlock) {
    body = `${body}\n\n${faithMagnusBlock}`;
  }

  // Ghi đè định dạng của Faith đứng sau cùng: nó tuyên bố ưu tiên cao hơn các câu phía trên.
  if (preset.faithMode && contractAt !== -1) {
    body = `${body}\n\n${FAITH_MODE_SECTION}`;
  }

  const literaryItems = Array.isArray(preset.literaryStage)
    ? preset.literaryStage.map((s) => String(s || '').trim().slice(0, 600)).filter(Boolean).slice(0, 30)
    : [];

  if (!extra && !pronounLock && literaryItems.length === 0) return body + contract;
  if (contractAt === -1) return body + contract;
  // Chỉ thị riêng và Stage of Literary phải nằm TRONG khối hợp đồng, vì khối này về sau được chuyển
  // xuống cuối danh sách tin nhắn (depth injection). Đặt trước marker thì bị bỏ lại trong system.
  const injectedLines: string[] = [];
  if (pronounLock) {
    injectedLines.push(`KHÓA XƯNG HÔ CỐ ĐỊNH DO NGƯỜI CHƠI ĐẶT (bắt buộc giữ đúng 100%): ${pronounLock}`);
  }
  if (extra) {
    const clean = extra.slice(0, 2000);
    injectedLines.push(`CHỈ THỊ RIÊNG (ưu tiên cao nhất, không mâu thuẫn với quyền người chơi): ${clean}`);
  }
  if (literaryItems.length > 0) {
    injectedLines.push(
      `STAGE OF LITERARY — ĐIỂM CẦN CẢI THIỆN TRONG DIỄN XUẤT & VĂN PHONG (người chơi ghi nhận, bắt buộc áp dụng ngay ở lượt này và không mâu thuẫn quyền tự chủ người chơi):\n${literaryItems.map((item) => `- ${item}`).join('\n')}`
    );
  }
  const contractWithExtra = contract.replace(
    CONTRACT_MARKER,
    `${CONTRACT_MARKER}\n${injectedLines.join('\n')}\n`
  );
  return body + contractWithExtra;
}