export type ApiProviderType = 'gemini' | 'agy' | 'groq' | 'openrouter' | 'cerebras' | 'stali' | 'apiz' | 'custom_openai';

export interface ApiKeyItem {
  id: string;
  provider: ApiProviderType;
  key: string;
  label?: string;
  isActive: boolean;
  status?: 'active' | 'rate_limited' | 'error';
  lastUsed?: number;
  lastError?: string;
}

export type SupportedAiModel =
  | 'gemini-3.8-flash'
  | 'gemini-3.7-flash'
  | 'gemini-3.6-flash'
  | 'gemini-3.5-flash'
  | 'gemini-3.5-flash-lite'
  | 'gemini-3.1-flash-lite';

export interface AiConfig {
  model: SupportedAiModel | string;
  provider?: ApiProviderType;
  temperature: number;
  topP: number;
  topK: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  responseStyle: 'novel' | 'cinematic' | 'poetic' | 'concise';
  maxTokens: number;
  apiKey?: string;
  apiKeysPool?: ApiKeyItem[];
  autoRotateKeys?: boolean;
  customBaseUrl?: string;
  autoCompact?: boolean;
  compactWindow?: number;
  autoContinue?: boolean;
}

export interface PersonaData {
  id: string;
  name: string;
  bio: string;
  avatar: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfileData {
  uid: string;
  displayName: string;
  personaName: string;
  personaBio: string;
  avatarTheme: string;
  personas?: PersonaData[];
  selectedPersonaId?: string;
  aiConfig: AiConfig;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BareBoneData {
  id: string;
  name: string;
  prompt: string;
  scaffolding?: string;
  isBuiltIn?: boolean;
  ownerId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CharacterData {
  id: string;
  ownerId: string;
  name: string;
  title: string;
  category: string;
  personality: string;
  scenario: string;
  firstMessage: string;
  /** Đoạn hội thoại mẫu (mes_example): dạy giọng mạnh hơn mọi câu lệnh. */
  exampleDialogue?: string;
  /** Chỉ dẫn riêng của nhân vật, chèn sau hợp đồng đầu ra (tương đương Post-History Instructions). */
  postHistoryInstructions?: string;
  /** Lorebook dạng văn bản, xem src/worldInfo.ts để biết cú pháp. */
  lore?: string;
  /** Lời mở đầu thay thế; mỗi chat chọn ngẫu nhiên một dòng cùng với firstMessage. */
  alternateFirstMessages?: string[];
  systemPrompt: string;
  avatarKey: string;
  tags: string[];
  isBuiltIn?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatSessionData {
  storyMode?: 'roleplay' | 'chat';
  currentWorld?: { currentLocation?: string; currentTime?: string; weather?: string; atmosphere?: string };
  narrativeMemory?: string[];
  id: string;
  ownerId: string;
  characterId?: string;
  characterName: string;
  characterAvatar: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  characters?: CharacterData[];
  characterIds?: string[];
  bareBones?: BareBoneData[];
  bareBoneIds?: string[];
  discoveredTraits?: string[];
  personaId?: string;
  personaName?: string;
  personaAvatar?: string;
  personaBio?: string;
  /** World Info timers, keyed by entry id inside the active lorebook. */
  loreState?: Record<string, { activeUntil: number; cooldownUntil: number }>;
  /** Opening line chosen for this chat when the character offers several. */
  openingLine?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MessageVariant {
  text: string;
  attachments?: string[];
  emotion?: string;
  createdAt?: unknown;
}

export interface ChatMessageData {
  id: string;
  sessionId: string;
  ownerId: string;
  role: 'user' | 'model';
  content: string;
  /** Exact model output, including blocks that `content` strips (world, note, thought). */
  rawText?: string;
  emotion: string;
  variants?: MessageVariant[];
  activeVariantIndex?: number;
  characterName?: string;
  characterAvatar?: string;
  isHidden?: boolean;
  createdAt?: unknown;
  costVnd?: number;
  tokenUsage?: {
    promptTokens: number;
    completionTokens: number;
    cachedTokens?: number;
    totalTokens: number;
    model?: string;
  };
}

export function getEffectiveMessageText(msg: ChatMessageData): string {
  if (!msg) return '';
  if (Array.isArray(msg.variants) && msg.variants.length > 0) {
    const idx = Math.max(0, Math.min(msg.variants.length - 1, msg.activeVariantIndex || 0));
    const txt = msg.variants[idx]?.text;
    if (typeof txt === 'string') return txt;
    if (typeof msg.content === 'string') return msg.content;
    return '';
  }
  return typeof msg.content === 'string' ? msg.content : '';
}

export function getEffectiveMessageEmotion(msg: ChatMessageData): string {
  if (Array.isArray(msg.variants) && msg.variants.length > 0) {
    const idx = Math.max(0, Math.min(msg.variants.length - 1, msg.activeVariantIndex || 0));
    return msg.variants[idx]?.emotion || msg.emotion || 'Tự nhiên';
  }
  return msg.emotion || 'Tự nhiên';
}

/**
 * Trích xuất thời điểm chính xác (mili-giây) phục vụ sắp xếp thứ tự tin nhắn
 */
export function getMessageSortTime(msg: ChatMessageData): number {
  // Ưu tiên 1: Timestamp từ ID được sinh tại máy client (msg_{timestamp}_{suffix}), đảm bảo 100% không bị lệch múi giờ hay mất mili-giây
  const idMatch = msg.id && msg.id.match(/^msg_(\d+)/);
  if (idMatch) {
    const idTime = Number(idMatch[1]);
    if (!isNaN(idTime) && idTime > 0) return idTime;
  }

  // Ưu tiên 2: createdAt (Firestore Timestamp / Date / number / ISO string)
  if (msg.createdAt) {
    if (typeof (msg.createdAt as any).toMillis === 'function') {
      return (msg.createdAt as any).toMillis();
    }
    const sec = (msg.createdAt as any).seconds;
    const nano = (msg.createdAt as any).nanoseconds || 0;
    if (typeof sec === 'number') {
      return sec * 1000 + Math.floor(nano / 1000000);
    }
    if (typeof msg.createdAt === 'number') return msg.createdAt;
    if (typeof msg.createdAt === 'string') {
      const parsed = Date.parse(msg.createdAt);
      if (!isNaN(parsed)) return parsed;
    }
  }
  return 0;
}

/**
 * Hàm so sánh sắp xếp tin nhắn chuẩn xác, bảo tồn thứ tự thời gian và ngữ cảnh hội thoại
 */
export function compareChatMessages(a: ChatMessageData, b: ChatMessageData): number {
  const tA = getMessageSortTime(a);
  const tB = getMessageSortTime(b);
  if (tA !== tB) return tA - tB;

  // Nếu timestamp trùng (ví dụ cùng 1 giây hoặc Firestore cache gán đồng loạt):
  // So sánh timestamp thực tế lúc tạo được lưu trực tiếp trong ID: msg_{timestamp}_{role}
  const idMatchA = a.id && a.id.match(/^msg_(\d+)/);
  const idMatchB = b.id && b.id.match(/^msg_(\d+)/);
  const idTimeA = idMatchA ? Number(idMatchA[1]) : 0;
  const idTimeB = idMatchB ? Number(idMatchB[1]) : 0;
  if (idTimeA !== idTimeB && idTimeA > 0 && idTimeB > 0) {
    return idTimeA - idTimeB;
  }

  // Cùng một mốc mili-giây tuyệt đối: User hỏi trước, Model đáp sau
  if (a.role === 'user' && b.role === 'model') return -1;
  if (a.role === 'model' && b.role === 'user') return 1;

  return (a.id || '').localeCompare(b.id || '');
}

export interface RoleplayTextStyleConfig {
  colorLight: string;
  colorDark: string;
  fontSize: number; // px
  lineHeight: number; // hệ số khoảng cách dòng (ví dụ: 1.6)
  isItalic: boolean;
  isBold: boolean;
}

export interface RoleplayFormatConfig {
  baseFontSize: number;
  baseLineHeight: number;
  action: RoleplayTextStyleConfig; // * * - hành động
  dialogue: RoleplayTextStyleConfig; // " " - thoại
  normal: RoleplayTextStyleConfig; // chữ thường
}

export const DEFAULT_ROLEPLAY_FORMAT_CONFIG: RoleplayFormatConfig = {
  baseFontSize: 15,
  baseLineHeight: 1.65,
  action: {
    colorLight: '#B85D82',
    colorDark: '#F4B8D1',
    fontSize: 14.5,
    lineHeight: 1.6,
    isItalic: true,
    isBold: false,
  },
  dialogue: {
    colorLight: '#8C2550',
    colorDark: '#FFB8D6',
    fontSize: 15.5,
    lineHeight: 1.65,
    isItalic: false,
    isBold: true,
  },
  normal: {
    colorLight: '#4F283B',
    colorDark: '#F7E8EF',
    fontSize: 15,
    lineHeight: 1.65,
    isItalic: false,
    isBold: false,
  },
};
