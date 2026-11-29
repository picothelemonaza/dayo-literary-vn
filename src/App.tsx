import React, { useState, useEffect, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  arrayUnion,
} from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import {
  Send,
  Plus,
  Trash2,
  Sun,
  Moon,
  LogIn,
  LogOut,
  MessageSquare,
  RotateCcw,
  RefreshCw,
  Check,
  Edit3,
  Search,
  Wand2,
  AlertCircle,
  ShieldCheck,
  Terminal,
  Share2,
  Copy,
  Cloud,
  Cat,
  Dog,
  Heart,
  Upload,
  FileText,
  Sliders,
  Wrench,
  Square,
  Users,
  UserCheck,
  ChevronUp,
  ChevronDown,
  Sparkles,
  X,
  Menu,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  Key,
  Layers,
  Zap,
  ExternalLink,
  RotateCw,
  Palette,
  Type,
  ArrowDownToLine,
  Maximize2,
  Minimize2,
  Play,
} from 'lucide-react';
import {
  auth,
  db,
  firebaseConfig,
  OperationType,
  handleFirestoreError,
  recordDbOperation,
  subscribeDbLogs,
  clearDbLogs,
  testFirestoreConnection,
  DbOperationLog,
} from './firebase';
import {
  AiConfig,
  ApiProviderType,
  ApiKeyItem,
  UserProfileData,
  PersonaData,
  CharacterData,
  BareBoneData,
  ChatSessionData,
  ChatMessageData,
  MessageVariant,
  getEffectiveMessageText,
  getEffectiveMessageEmotion,
  getMessageSortTime,
  compareChatMessages,
  RoleplayFormatConfig,
  DEFAULT_ROLEPLAY_FORMAT_CONFIG,
} from './types';
import {
  DEFAULT_AI_CONFIG,
  DEFAULT_BAREBONES,
  SUPPORTED_AI_MODELS,
  SUPPORTED_PROVIDERS,
  ProviderMeta,
  AVATAR_OPTIONS,
  CharacterPortrait,
  CloudBackdropSvg,
} from './presets';
import {
  calculateDetailedModelCost,
  formatCostDisplay,
  getModelPricing,
  APIZ_MODEL_PRICING,
} from './pricing';
import { ApiProviderKeyManager } from './ApiProviderKeyManager';
import { RoleplayFormatSettings } from './RoleplayFormatSettings';
import { GatekeeperLogin } from './GatekeeperLogin';
import { AccountSettings } from './AccountSettings';
import { fetchCurrentSession, logoutSession, AccessSession } from './accessControl';
import { fetchRoleplayStream, rewriteSentences } from './directChatService';
import { setAccountStorageScope } from './accountStorage';
import { extractStoryMetadata, mergeMemoryItems, mergeWorld } from './storyMemory';
import {
  extractStoryState,
  mergeStoryStates,
  stripStoryStateFromText,
  formatStoryStateForPrompt,
  checkStoryConsistency,
} from './storyLedger';
import { PromptPresetPanel } from './PromptPresetPanel';
import {
  buildLogicalScenarioStartMessage,
  LOGICAL_SCENARIO_STARTERS,
  rollLogicalScenarioSeed,
  SCENARIO_CATEGORIES,
  type ScenarioCategory,
} from './scenarioGenerator';
import { PromptPreview } from './PromptPreview';
import { loadPromptPreset, loadRoleplayPromptPreset, type PromptPreset } from './promptPreset';
import { LiteraryStageTab, LiteraryStageQuickModal } from './LiteraryStageTab';
import {
  type LiteraryStageItem,
  addLiteraryStageItem,
  getActiveLiteraryStageTexts,
  loadLiteraryStageItems,
  updateLiteraryStageItem,
} from './literaryStage';
import {
  workspaceStorage as localStorage,
  persistWorkspaceMessages,
  getAllHydratedSessionMessages,
  onLocalDbError,
} from './localDb';
import { needsSummary, summarizeHistory, DEFAULT_SUMMARY_WINDOW, SUMMARY_MARKER } from './historySummary';
import { needsDigest, generateDigest, DIGEST_MARKER } from './storyDigest';
import { parseLorebook, selectLoreEntries } from './worldInfo';
import { repairStyleTics } from './sentenceRepair';
import { groundVisibleNarration } from './pointOfView';
import { needsForwardNudge, FORWARD_NUDGE_INSTRUCTION } from './passiveEnding';
import { stripRandomTags } from './randomizer';

type MainTab = 'workspace' | 'characters' | 'literary_stage' | 'ai_settings' | 'profile' | 'database';

export const isNoDbMode = true;
if (typeof window !== 'undefined') {
  setAccountStorageScope('local-guest');
}

const maskApiKeyDisplay = (key: string): string => {
  if (!key) return '';
  if (key.length <= 8) return '****';
  return `${key.slice(0, 5)}...${key.slice(-4)}`;
};

function safeDocId(val: string): string {
  return String(val || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function ensureCleanStorySentenceEnd(text: string): string {
  if (!text || typeof text !== 'string') return '';
  let trimmed = text.trim();
  if (!trimmed) return '';

  // 1. Tự động đóng các thẻ bị dang dở
  if (trimmed.includes('<thought>') && !trimmed.includes('</thought>')) {
    trimmed += '</thought>';
  }
  if (trimmed.includes('<note>') && !trimmed.includes('</note>')) {
    trimmed += '</note>';
  }

  // 2. Tự động đóng ngoặc kép thẳng "..." nếu số lượng dấu ngoặc bị lẻ
  const straightQuotes = (trimmed.match(/"/g) || []).length;
  if (straightQuotes % 2 !== 0) {
    if (/[a-zA-Z0-9\u00C0-\u1EF9]$/.test(trimmed)) {
      trimmed += '."';
    } else if (/[,;\-–—]$/.test(trimmed)) {
      trimmed = trimmed.slice(0, -1).trim() + '."';
    } else {
      trimmed += '"';
    }
  }

  // 3. Tự động đóng ngoặc kép cong “...” nếu thiếu ngoặc đóng
  const openCurved = (trimmed.match(/“/g) || []).length;
  const closeCurved = (trimmed.match(/”/g) || []).length;
  if (openCurved > closeCurved) {
    if (/[a-zA-Z0-9\u00C0-\u1EF9]$/.test(trimmed)) {
      trimmed += '.”';
    } else if (/[,;\-–—]$/.test(trimmed)) {
      trimmed = trimmed.slice(0, -1).trim() + '.”';
    } else {
      trimmed += '”';
    }
  }

  // 4. Tự động đóng ngoặc vuông 「...」 nếu thiếu ngoặc đóng
  const openCorner = (trimmed.match(/「/g) || []).length;
  const closeCorner = (trimmed.match(/」/g) || []).length;
  if (openCorner > closeCorner) {
    if (/[a-zA-Z0-9\u00C0-\u1EF9]$/.test(trimmed)) {
      trimmed += '.」';
    } else {
      trimmed += '」';
    }
  }

  // 5. Tự động đóng sao hành động *...* nếu số lượng bị lẻ
  const asterisks = (trimmed.match(/\*/g) || []).length;
  if (asterisks % 2 !== 0) {
    if (/[a-zA-Z0-9\u00C0-\u1EF9]$/.test(trimmed)) {
      trimmed += '.*';
    } else if (/[,;\-–—]$/.test(trimmed)) {
      trimmed = trimmed.slice(0, -1).trim() + '.*';
    } else {
      trimmed += '*';
    }
  }

  // 6. Kiểm tra ký tự kết thúc thực tế của câu:
  // Nếu câu kết thúc lửng lơ bằng chữ cái hoặc dấu phẩy/chấm phẩy/gạch ngang -> Hoàn thiện dấu chấm câu!
  if (/[,;\-–—]$/.test(trimmed)) {
    trimmed = trimmed.slice(0, -1).trim() + '.';
  } else if (/[a-zA-Z0-9\u00C0-\u1EF9]$/.test(trimmed)) {
    trimmed += '.';
  }

  return trimmed;
}

export function stripChapterMarkers(text: string): string {
  if (!text || typeof text !== 'string') return '';
  try {
    return text
      .replace(/<hết\s*phần[^>]*>/gi, '')
      .replace(/<hết\s*chương[^>]*>/gi, '')
      .replace(/<hết\s*hồi[^>]*>/gi, '')
      .replace(/\[hết\s*phần[^\]]*\]/gi, '')
      .replace(/\[hết\s*chương[^\]]*\]/gi, '')
      .replace(/\[hết\s*hồi[^\]]*\]/gi, '')
      .replace(/\(hết\s*phần[^\)]*\)/gi, '')
      .replace(/\(hết\s*chương[^\)]*\)/gi, '')
      .replace(/\(còn\s*tiếp[^\)]*\)/gi, '')
      .replace(/<[^>]*phần\s*\d+[^>]*>/gi, '')
      .replace(/<[^>]*chương\s*\d+[^>]*>/gi, '')
      .replace(/<phần\s*\d+>[\s\S]*?<\/phần\s*\d+>/gi, '')
      .replace(/(?:^|\n)\s*(?:#+\s*)?(?:hết\s*phần\s*\d*|hết\s*chương\s*\d*|hết\s*hồi\s*\d*|còn\s*tiếp(?:\.\.\.)?)\s*$/gim, '')
      .replace(/(?:--+|\*\*+)?\s*(?:hết\s*phần\s*\d*|hết\s*chương\s*\d*|hết\s*hồi\s*\d*|còn\s*tiếp(?:\.\.\.)?)\s*(?:--+|\*\*+)?$/gim, '')
      .replace(/[,;]\s*(?:như\s+đang\s+|chỉ\s+|lẳng\s+lặng\s+|im\s+lặng\s+)?(?:chờ\s*đợi|chờ|đợi)\s+(?:xem|để xem|phản ứng|điều tiếp theo|hành động tiếp theo|câu trả lời|lời đáp|bước tiếp)[^.!?\n]*[.!?]*\s*$/i, '.')
      .replace(/(?<=[.!?])\s*(?:[A-Z\u00C0-\u1EF9][^.!?\n]*\s*)?(?:chờ\s*đợi|chờ|đợi)\s+(?:xem|để xem|phản ứng|điều tiếp theo|hành động tiếp theo|câu trả lời|lời đáp)[^.!?\n]*[.!?]*\s*$/i, '')
      .replace(/\s*\((?:nếu|khi)\s+(?:có|tồn tại|xuất hiện)\)/gi, '')
      .replace(/([a-z\u00C0-\u1EF9])\s*,\s*nếu\s+có\s*,\s*/gi, '$1 ')
      .replace(/([a-z\u00C0-\u1EF9])\s*,\s*nếu\s+có(?=[\s.!?]|$)/gi, '$1')
      .replace(/(?:\r?\n\s*[-*_]{3,}\s*)+$/g, '')
      .trim();
  } catch {
    return text.trim();
  }
}

// --- Story memory (world + notes) & roleplay mode resolution ---
const ACTION_MARKER_RE = /\*[^*]+\*/;

const resolveRoleplayMode = (
  storedStoryMode: 'roleplay' | 'chat' | undefined,
  chars: CharacterData[],
  bareBonesList: BareBoneData[] | undefined,
  scenarioSeed: string | undefined,
  messages: Array<{ role: string; content: string }>
): 'roleplay' | 'chat' => {
  // Once roleplay starts it stays active; ordinary chat can still become roleplay.
  if (storedStoryMode === 'roleplay') return storedStoryMode;
  const hasChars = Array.isArray(chars) && chars.length > 0;
  const hasBones = Array.isArray(bareBonesList) && bareBonesList.length > 0;
  const hasSeed = Boolean(scenarioSeed && scenarioSeed.trim());
  const hasActionMarker = Array.isArray(messages) && messages.some((m) => ACTION_MARKER_RE.test(String(m.content || '')));
  return hasChars || hasBones || hasSeed || hasActionMarker ? 'roleplay' : 'chat';
};

function deriveStoryContext(messages: readonly ChatMessageData[]) {
  let notes: string[] = [];
  let world: ReturnType<typeof mergeWorld> = undefined;
  for (const message of messages) {
    if (message.role !== 'model') continue;
    const metadata = extractStoryMetadata(getEffectiveMessageText(message));
    notes = mergeMemoryItems(notes, metadata.notes);
    world = mergeWorld(world, metadata.world);
  }
  return { notes, world };
}

function visibleStoryText(text: string): string {
  return stripChapterMarkers(text
    .replace(/<(thought|note|profile_note|world_state|world|story_state)>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(?:thought|note|profile_note|world_state|world|story_state)>[\s\S]*$/gi, ''));
}

function renderRoleplayContent(
  text: string,
  formatConfig: RoleplayFormatConfig = DEFAULT_ROLEPLAY_FORMAT_CONFIG,
  isDark: boolean = false
) {
  try {
    const raw = String(text || '');
    const safeConfig: RoleplayFormatConfig = {
      ...DEFAULT_ROLEPLAY_FORMAT_CONFIG,
      ...(formatConfig || {}),
      action: { ...DEFAULT_ROLEPLAY_FORMAT_CONFIG.action, ...(formatConfig?.action || {}) },
      dialogue: { ...DEFAULT_ROLEPLAY_FORMAT_CONFIG.dialogue, ...(formatConfig?.dialogue || {}) },
      normal: { ...DEFAULT_ROLEPLAY_FORMAT_CONFIG.normal, ...(formatConfig?.normal || {}) },
    };

    // Ẩn 100% thought, note, và các thẻ phân chia chương hồi khỏi giao diện của user
    const sanitized = visibleStoryText(raw);

    if (!sanitized.trim()) {
      if (raw.trim()) {
        // Nếu thẻ <thought> chưa đóng -> AI đang streaming suy nghĩ -> Hiển thị chỉ báo tư duy
        if (raw.includes('<thought>') && !raw.includes('</thought>')) {
          return (
            <div className="roleplay-rendered-wrapper w-full flex items-center gap-2 py-1.5 text-xs text-[#B85D82]/75 dark:text-[#F4B8D1]/75 italic animate-pulse">
              <Sparkles className="w-3.5 h-3.5 text-[#E58BB1] animate-spin shrink-0" />
              <span>Đang lập luận diễn biến & xây dựng bối cảnh...</span>
            </div>
          );
        }
        // Không bao giờ hiển thị nội dung <thought> ra giao diện, kể cả khi model chỉ trả về thought.
      }
    }

    // Nếu vẫn hoàn toàn trống (đang chờ token đầu tiên hoặc đang truyền)
    if (!sanitized.trim()) {
      return (
        <div className="roleplay-rendered-wrapper w-full flex items-center gap-2 py-1 text-xs text-[#B85D82]/75 dark:text-[#F4B8D1]/75 italic animate-pulse">
          <Sparkles className="w-3.5 h-3.5 text-[#E58BB1] animate-spin shrink-0" />
          <span>Đang kết nối & khởi tạo câu chuyện...</span>
        </div>
      );
    }

    // Regex nhận diện phân tách 3 thành phần:
    // 1. *hành động* (Action)
    // 2. "thoại" hoặc “thoại” hoặc 「thoại」 (Dialogue)
    // 3. Chữ thường (Normal)
    const tokenRegex = /(\*[^*]+\*|"[^"]+"|“[^”]+”|「[^」]+」)/g;
    const parts = sanitized.split(tokenRegex);

    return (
      <div className="roleplay-rendered-wrapper w-full flex flex-col gap-1.5">
        {sanitized ? (
          <span
            className="roleplay-rendered-container inline"
            style={{
              lineHeight: safeConfig.baseLineHeight || 1.65,
            }}
          >
            {parts.map((part, idx) => {
              if (!part) return null;

              // 1. Hành động (*...*)
              if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
                const actionText = part.slice(1, -1);
                return (
                  <em
                    key={idx}
                    className="roleplay-action transition-colors"
                    style={{
                      color: isDark ? safeConfig.action.colorDark : safeConfig.action.colorLight,
                      fontSize: `${safeConfig.action.fontSize || safeConfig.baseFontSize}px`,
                      fontStyle: safeConfig.action.isItalic ? 'italic' : 'normal',
                      fontWeight: safeConfig.action.isBold ? 700 : 400,
                    }}
                  >
                    {actionText}
                  </em>
                );
              }

              // 2. Lời thoại ("..." hoặc “...” hoặc 「...」)
              if (
                (part.startsWith('"') && part.endsWith('"') && part.length >= 2) ||
                (part.startsWith('“') && part.endsWith('”') && part.length >= 2) ||
                (part.startsWith('「') && part.endsWith('」') && part.length >= 2)
              ) {
                return (
                  <span
                    key={idx}
                    className="roleplay-dialogue transition-colors"
                    style={{
                      color: isDark ? safeConfig.dialogue.colorDark : safeConfig.dialogue.colorLight,
                      fontSize: `${safeConfig.dialogue.fontSize || safeConfig.baseFontSize}px`,
                      fontStyle: safeConfig.dialogue.isItalic ? 'italic' : 'normal',
                      fontWeight: safeConfig.dialogue.isBold ? 700 : 400,
                    }}
                  >
                    {part}
                  </span>
                );
              }

              // 3. Chữ thường (Dẫn truyện / Narrative)
              return (
                <span
                  key={idx}
                  className="roleplay-normal transition-colors"
                  style={{
                    color: isDark ? safeConfig.normal.colorDark : safeConfig.normal.colorLight,
                    fontSize: `${safeConfig.normal.fontSize || safeConfig.baseFontSize}px`,
                    fontStyle: safeConfig.normal.isItalic ? 'italic' : 'normal',
                    fontWeight: safeConfig.normal.isBold ? 700 : 400,
                  }}
                >
                  {part}
                </span>
              );
            })}
          </span>
        ) : null}
      </div>
    );
  } catch (err) {
    console.warn('Render roleplay error:', err);
    return <span className="inline whitespace-pre-wrap">{visibleStoryText(String(text || ''))}</span>;
  }
}

function extractCleanStoryText(raw: string, fallbackName: string = 'AI'): { reply: string; emotion: string; speakerName: string } {
  let text = (raw || '').trim();
  if (text.startsWith('```json')) text = text.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  else if (text.startsWith('```')) text = text.replace(/^```\s*/, '').replace(/```\s*$/, '').trim();
  if (text.startsWith('{') && text.includes('"reply"')) {
    try {
      const obj = JSON.parse(text);
      if (obj && obj.reply) return { reply: ensureCleanStorySentenceEnd(stripChapterMarkers(obj.reply)), emotion: obj.emotion || 'Tự nhiên', speakerName: obj.speakerName || fallbackName };
    } catch {
      const m = text.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (m && m[1]) {
        return {
          reply: ensureCleanStorySentenceEnd(stripChapterMarkers(m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"'))),
          emotion: 'Tự nhiên',
          speakerName: fallbackName,
        };
      }
    }
  }
  return { reply: ensureCleanStorySentenceEnd(stripChapterMarkers(text)), emotion: 'Tự nhiên', speakerName: fallbackName };
}

// --- Story ledger contiguous-state preservation ------------------------------------------------
// The model may emit a structured <story_state>{...json...}</story_state> block for continuity
// tracking. This helper separates exactly that metadata from the prose so prose clean-up (which
// counts quote characters to balance dialogue) never corrupts the JSON, then hands back the exact
// complete blocks so they can be re-attached verbatim AFTER cleaning. Only recognized version-1
// metadata (validated by the ledger module) is kept, capped to a small total size; malformed or
// still-open (streaming) blocks are dropped — never interpolated, never given a fabricated closing.
const STORY_STATE_MAX_ATTACHED_CHARS = 8000;
function splitStoryStateBlocks(raw: string): { prose: string; blocks: string[] } {
  const text = typeof raw === 'string' ? raw : '';
  if (!text) return { prose: '', blocks: [] };

  // Remove well-formed tags from prose, plus a trailing still-open fragment (the model emits this
  // as terminal metadata, so no visible prose follows it). This also prevents
  // ensureCleanStorySentenceEnd from counting the JSON's quote characters. <note>/<world> are kept.
  const prose = stripRandomTags(text
    .replace(/<story_state>[\s\S]*?<\/story_state>/gi, '')
    .replace(/<story_state>[\s\S]*$/gi, ''));

  const blocks: string[] = [];
  let total = 0;
  for (const match of text.matchAll(/<story_state>[\s\S]*?<\/story_state>/gi)) {
    const block = match[0];
    // Validate through the ledger module (version gate + schema whitelist), not raw JSON.parse:
    // only attach REAL recognized version-1 metadata, and never a fabricated or opt-in shape.
    const parsed = extractStoryState(block);
    const hasData =
      parsed.facts.length > 0 ||
      parsed.events.length > 0 ||
      parsed.actors.length > 0 ||
      parsed.locations.length > 0 || Boolean(parsed.threads?.length);
    if (!hasData) continue;
    if (total + block.length > STORY_STATE_MAX_ATTACHED_CHARS) break;
    total += block.length;
    blocks.push(block);
  }
  return { prose, blocks };
}

// A completed short turn is valid. Continue only truncation or a passive ending.
const AUTO_CONTINUE_MAX = 1;
const AUTO_CONTINUE_INSTRUCTION =
  'Viết tiếp ngay từ đúng chỗ văn bản vừa dừng, cùng mạch và cùng cảnh. Không tóm tắt lại, không nhắc lại câu đã viết, không mở cảnh mới, không đặt câu hỏi chọn lựa kiểu A hay B cho người chơi và không kết thúc bằng câu hỏi; hãy khép lại bằng kết thúc mở qua hành động của nhân vật hoặc biến đổi của môi trường, đồng thời giữ nguyên quy tắc không viết thay lời, suy nghĩ, cảm xúc, trang phục hay hành động của người chơi. Kết thúc bằng khối <story_state> như hợp đồng đầu ra.';

type LoreStateMap = Record<string, { activeUntil: number; cooldownUntil: number }>;

/**
 * World Info for one turn: merge every participating character's lorebook, then let the engine
 * decide what may enter the prompt and how the timers advance. Entry ids are namespaced per
 * character so two characters can both use `e0` without fighting over the same timer.
 */
function computeLoreForTurn(
  chars: CharacterData[],
  history: Array<{ role: string; content: string }>,
  state: LoreStateMap | undefined,
  messageCount: number
): { injections: string[]; nextState: LoreStateMap } {
  const entries = (chars || []).flatMap((c, index) =>
    parseLorebook(c.lore || '').map((entry) => ({ ...entry, id: `${index}:${entry.id}` }))
  );
  if (entries.length === 0) return { injections: [], nextState: state || {} };
  const scanText = (history || [])
    .slice(-4)
    .map((m) => String(m.content || ''))
    .join('\n');
  return selectLoreEntries({ entries, scanText, turnIndex: Math.max(0, messageCount), state });
}

/** A chat may open with any of the character's suggested lines; the chosen one replaces firstMessage. */
function applyOpeningLine(chars: CharacterData[], opening?: string): CharacterData[] {
  const line = String(opening || '').trim();
  if (!line || chars.length === 0) return chars;
  return chars.map((c, i) => (i === 0 ? { ...c, firstMessage: line } : c));
}

/** Read a Dayo-shaped SSE stream to plain text plus the provider usage report. */
async function readSseText(response: Response): Promise<{ text: string; usage: any | null; finishReason: string | null }> {
  if (!response.body) return { text: '', usage: null, finishReason: null };
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let usage: any = null;
  let finishReason: string | null = null;
  let done = false;
  const handle = (line: string) => {
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    if (payload === '[DONE]') { done = true; return; }
    try {
      const parsed = JSON.parse(payload);
      // fetchRoleplayStream đã chuẩn hoá SSE về dạng Dayo ({text}) — đọc đúng dạng đó trước,
      // chỉ rơi về dạng OpenAI gốc khi gọi thẳng provider.
      const normalizedText = typeof parsed?.text === 'string' ? parsed.text : '';
      const delta = parsed?.choices?.[0]?.delta?.content;
      if (normalizedText) text += normalizedText;
      else if (typeof delta === 'string') text += delta;
      if (parsed?.usage) usage = parsed.usage;
      if (typeof parsed?.finishReason === 'string') finishReason = parsed.finishReason;
    } catch {}
  };
  while (!done) {
    const chunk = await reader.read();
    if (chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) { handle(line.trim()); if (done) break; }
  }
  buffer += decoder.decode();
  for (const line of buffer.split('\n')) handle(line.trim());
  try { await reader.cancel(); } catch {}
  return { text, usage, finishReason };
}

interface ClassifiedAiError {
  type: 'demand' | 'quota' | 'auth' | 'safety' | 'network' | 'aborted' | 'unknown';
  badge: string;
  message: string;
  hint: string;
}

export function fixMojibake(str: string): string {
  if (!str || typeof str !== 'string') return '';
  if (/[\u00C0-\u00DF][\u0080-\u00BF]|Ã|áº|vá»|ná»/.test(str)) {
    try {
      const bytes = Uint8Array.from([...str].map(ch => ch.charCodeAt(0) & 0xff));
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return str;
    }
  }
  return str;
}

const classifyAiError = (raw: unknown): ClassifiedAiError => {
  if ((raw instanceof DOMException && raw.name === 'AbortError') || (raw instanceof Error && (raw.name === 'AbortError' || raw.message.includes('aborted')))) {
    return {
      type: 'aborted',
      badge: 'Đã ngắt kết nối',
      message: 'Kết nối mạng tới máy chủ AI bị gián đoạn hoặc quá thời gian chờ.',
      hint: 'Bạn có thể thử bấm tạo lại hoặc kiểm tra lại kết nối mạng.',
    };
  }

  let text = '';
  if (raw instanceof Error) {
    text = raw.message;
  } else if (typeof raw === 'string') {
    text = raw;
  } else {
    try {
      text = JSON.stringify(raw);
    } catch {
      text = String(raw);
    }
  }
  text = fixMojibake(text);

  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      if (parsed.error && typeof parsed.error === 'object') {
        text += ` ${parsed.error.message || ''} ${parsed.error.status || ''} ${parsed.error.code || ''}`;
      } else if (typeof parsed.error === 'string') {
        text += ` ${parsed.error}`;
      }
    }
  } catch {
    // không phải JSON
  }

  const lower = text.toLowerCase();

  // 1. Quá tải tạm thời (503 / UNAVAILABLE / high demand)
  if (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('spikes in demand') ||
    lower.includes('overloaded')
  ) {
    return {
      type: 'demand',
      badge: 'Quá tải tạm thời (503)',
      message: 'Mô hình Google Gemini đang quá tải lượt truy cập từ máy chủ Google.',
      hint: 'Tình trạng này thường giảm sau 5 - 15 giây. Bạn hãy thử lại sau giây lát hoặc đổi sang mô hình khác (3.5 flash lite / 3.1 flash lite) trong Cấu hình AI.',
    };
  }

  // 2. Hết hạn mức Quota / Giới hạn tốc độ (429 / RESOURCE_EXHAUSTED / Rate Limit)
  if (
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('rate-limited') ||
    lower.includes('too many requests')
  ) {
    const isOpenRouter = lower.includes('openrouter');
    return {
      type: 'quota',
      badge: isOpenRouter ? 'OpenRouter Nghẽn Lượt Truy Cập (429)' : 'Hết Quota / Giới hạn tốc độ (429)',
      message: isOpenRouter
        ? 'Mô hình miễn phí trên OpenRouter đang bị nghẽn lượt truy cập chung toàn cầu.'
        : 'Đã chạm trần số lượng yêu cầu miễn phí cho phép trong phút này.',
      hint: isOpenRouter
        ? 'Hãy đổi sang Google Gemini hoặc Groq Cloud trong Cấu hình AI để có hạn mức riêng biệt không bị đụng hàng với cộng đồng.'
        : 'Vui lòng chờ khoảng 30 - 60 giây để hệ thống hồi phục Quota, hoặc thêm key dự phòng trong Cấu hình AI để tự động xoay key.',
    };
  }

  // 3. API Key không hợp lệ (400 / API_KEY_INVALID / API key not valid)
  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('permission_denied') ||
    lower.includes('chưa có gemini api key')
  ) {
    return {
      type: 'auth',
      badge: 'API Key không hợp lệ',
      message: 'Gemini API Key đang cấu hình không chính xác hoặc đã bị vô hiệu hóa.',
      hint: 'Vui lòng nhấn vào biểu tượng Cờ lê để kiểm tra hoặc nhập lại API Key mới từ Google AI Studio.',
    };
  }

  // 4. Bộ lọc an toàn (Safety Filter / Harm / Blocked)
  if (
    lower.includes('safety') ||
    lower.includes('blocked') ||
    lower.includes('harm') ||
    lower.includes('sexually_explicit') ||
    lower.includes('hate_speech') ||
    lower.includes('dangerous_content') ||
    lower.includes('content_filter') ||
    lower.includes('bộ lọc') ||
    lower.includes('từ chối phản hồi')
  ) {
    return {
      type: 'safety',
      badge: 'Bộ lọc an toàn (Safety Filter)',
      message: 'Nội dung phản hồi bị bộ lọc an toàn của mô hình AI kiểm duyệt hoặc từ chối.',
      hint: 'Hãy thử điều chỉnh lại lời thoại hoặc tình huống nhập vai nhẹ nhàng hơn để vượt qua bộ lọc.',
    };
  }

  // 5. Lỗi kết nối mạng / Server offline
  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('econnrefused') ||
    lower.includes('offline') ||
    lower.includes('mất kết nối')
  ) {
    return {
      type: 'network',
      badge: 'Lỗi kết nối mạng',
      message: 'Không thể kết nối đến máy chủ API local (Port 3003).',
      hint: 'Vui lòng kiểm tra đường truyền mạng và đảm bảo server Express vẫn đang chạy bình thường.',
    };
  }

  // 6. Không có dữ liệu phản hồi / Luồng bị ngắt / Quá thời gian chờ
  if (
    lower.includes('504') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('không trả về nội dung') ||
    lower.includes('không phản hồi dữ liệu') ||
    lower.includes('luồng bị ngắt') ||
    lower.includes('this operation was aborted') ||
    lower.includes('aborterror') ||
    lower.includes('quá thời gian chờ') ||
    lower.includes('timeout')
  ) {
    return {
      type: 'demand',
      badge: 'Quá thời gian / Ngắt kết nối',
      message: 'Phản hồi AI bị ngắt kết nối hoặc vượt quá thời gian chờ xử lý.',
      hint: 'Bạn hãy bấm Tạo lại câu trả lời hoặc thử chuyển sang model phản hồi nhanh hơn trong Cấu hình AI.',
    };
  }

  return {
    type: 'unknown',
    badge: 'Lỗi phát sinh',
    message: text.replace(/^Error:\s*/, '').slice(0, 200) || 'Đã xảy ra lỗi không xác định.',
    hint: 'Bạn có thể thử bấm tạo lại câu trả lời hoặc kiểm tra lại thông số trong Cấu hình AI.',
  };
};

const GUEST_SESSION: AccessSession = {
  uid: 'local-guest',
  username: 'guest',
  role: 'admin',
  loginAt: Date.now(),
};

export default function App() {
  const [session, setSession] = useState<AccessSession | null>(() => {
    if (isNoDbMode) {
      setAccountStorageScope(GUEST_SESSION.uid);
      return GUEST_SESSION;
    }
    return null;
  });
  const [checked, setChecked] = useState(() => isNoDbMode);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('rp_theme') === 'dark');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('rp_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);
  useEffect(() => {
    if (isNoDbMode) return;
    let cancelled = false;
    fetchCurrentSession().then((restored) => {
      if (cancelled) return;
      setAccountStorageScope(restored?.uid ?? null);
      setSession(restored);
      setChecked(true);
    }).catch(() => {
      // Transient network/server failure on startup: show login instead of hanging.
      if (cancelled) return;
      setAccountStorageScope(null);
      setSession(null);
      setChecked(true);
    });
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (isNoDbMode || !session) return;
    let cancelled = false;
    let locking = false;
    const lock = async () => {
      if (cancelled || locking) return;
      locking = true;
      setAccountStorageScope(null);
      setSession(null);
      alert('Session expired. Please sign in again.');
      try { await logoutSession(); } catch (error) { alert(String(error)); }
    };
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user?.uid !== session.uid) void lock();
    });
    const validate = async () => {
      try {
        const current = await fetchCurrentSession();
        if (!cancelled && (!current || current.uid !== session.uid)) void lock();
      } catch {
        // Transient network error: ignore until the next validation tick; never sign out.
      }
    };
    const timer = window.setInterval(() => { void validate(); }, 60000);
    const onFocus = () => { void validate(); };
    window.addEventListener('focus', onFocus);
    return () => {
      cancelled = true;
      unsubscribe();
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [session?.uid]);
  if (!checked) return null;
  if (!session) return <GatekeeperLogin
    onLoginSuccess={(next) => { setAccountStorageScope(next.uid); setSession(next); }}
    isDarkTheme={darkMode} onToggleTheme={() => setDarkMode(!darkMode)}
  />;
  return <WorkspaceApp key={session.uid} initialAccessSession={session} onLocked={() => setSession(null)} />;
}

function WorkspaceApp({ initialAccessSession, onLocked }: {
  initialAccessSession: AccessSession; onLocked: () => void;
}) {
  const { getItem: getLocalItem, setItem: setLocalItem } = localStorage;

  const [literaryStageItems, setLiteraryStageItems] = useState<LiteraryStageItem[]>(() => loadLiteraryStageItems());
  const [stageModalTargetMsgId, setStageModalTargetMsgId] = useState<string | null>(null);

  const getEffectiveRoleplayPreset = (pureRandomMode: boolean): PromptPreset => {
    const base = loadRoleplayPromptPreset(pureRandomMode);
    const activeStage = getActiveLiteraryStageTexts(loadLiteraryStageItems(), activeSessionId);
    return activeStage.length > 0 ? { ...base, literaryStage: activeStage } : base;
  };

  // Bound to this account's storage (with fallback to window.localStorage).
  const getPersistedApiKey = (): string => {
    if (typeof window === 'undefined') return '';
    return getLocalItem('dayo_user_gemini_api_key') || '';
  };

  const getPersistedKeysPool = (): ApiKeyItem[] => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = getLocalItem('dayo_api_keys_pool');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn('Failed to parse api keys pool', e);
    }
    return [];
  };

  const savePersistedKeysPool = (pool: ApiKeyItem[]) => {
    if (typeof window === 'undefined') return;
    setLocalItem('dayo_api_keys_pool', JSON.stringify(pool));
  };

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return getLocalItem('rp_theme') === 'dark';
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      setLocalItem('rp_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      setLocalItem('rp_theme', 'light');
    }
  }, [darkMode]);

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<MainTab>('workspace');
  const [searchQuery, setSearchQuery] = useState('');

  // Firebase Auth & permanent Device ID
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [accessSession, setAccessSession] = useState<AccessSession>(initialAccessSession);

  // Multi-Device Unified Master Sync ID (để localhost và Cloudflare web cùng trỏ vào 1 Firebase ID)
  const [syncInputUid, setSyncInputUid] = useState<string>('');
  const [copiedSyncId, setCopiedSyncId] = useState(false);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  const effectiveUid = accessSession.uid;

  // Completely blank initial UserProfile with localStorage persistence & Personas
  const [userProfile, setUserProfile] = useState<UserProfileData>(() => {
    try {
      const saved = getLocalItem('dayo_user_profile');
      const savedAiConfigRaw = getLocalItem('dayo_ai_config');
      const savedStandaloneConfig = savedAiConfigRaw ? JSON.parse(savedAiConfigRaw) : null;
      const savedProvider = (getLocalItem('dayo_ai_provider') as ApiProviderType) || savedStandaloneConfig?.provider;
      const savedModel = getLocalItem('dayo_ai_model') || (savedProvider ? getLocalItem(`dayo_ai_model_${savedProvider}`) : null) || savedStandaloneConfig?.model;

      if (saved) {
        const parsed = JSON.parse(saved);
        const personas: PersonaData[] = Array.isArray(parsed.personas) && parsed.personas.length > 0
          ? parsed.personas
          : [{
              id: 'p_default',
              name: parsed.personaName || 'Tôi',
              bio: parsed.personaBio || '',
              avatar: parsed.avatarTheme || 'sakura',
            }];
        const mergedRawConfig = {
          ...DEFAULT_AI_CONFIG,
          ...(parsed.aiConfig || {}),
          ...(savedStandaloneConfig || {}),
        };
        // Nâng cấp thông số sáng tạo mặc định nếu đang ở mức mặc định cũ (0.85 / 0.92 / 40)
        if (mergedRawConfig.temperature === 0.85 && mergedRawConfig.topP === 0.92 && mergedRawConfig.topK === 40) {
          mergedRawConfig.temperature = DEFAULT_AI_CONFIG.temperature;
          mergedRawConfig.topP = DEFAULT_AI_CONFIG.topP;
          mergedRawConfig.topK = DEFAULT_AI_CONFIG.topK;
        }
        const loadedAiConfig: AiConfig = {
          ...mergedRawConfig,
          model: String(savedModel || mergedRawConfig.model || DEFAULT_AI_CONFIG.model || 'gemini-3.8-flash').replace(/^req\//, ''),
          provider: (savedProvider || mergedRawConfig.provider || 'gemini') as ApiProviderType,
          apiKey: getPersistedApiKey() || mergedRawConfig.apiKey || '',
          apiKeysPool: (Array.isArray(mergedRawConfig.apiKeysPool) && mergedRawConfig.apiKeysPool.length > 0)
            ? mergedRawConfig.apiKeysPool
            : getPersistedKeysPool(),
          autoRotateKeys: mergedRawConfig.autoRotateKeys !== undefined ? mergedRawConfig.autoRotateKeys : (getLocalItem('dayo_auto_rotate_keys') !== 'false'),
          customBaseUrl: mergedRawConfig.customBaseUrl || getLocalItem('dayo_custom_base_url') || '',
        };
        return {
          ...parsed,
          personas,
          selectedPersonaId: parsed.selectedPersonaId || personas[0].id,
          aiConfig: loadedAiConfig,
        };
      }
      return {
        uid: 'guest',
        displayName: '',
        personaName: 'Tôi',
        personaBio: '',
        avatarTheme: 'sakura',
        personas: [{ id: 'p_default', name: 'Tôi', bio: '', avatar: 'sakura' }],
        selectedPersonaId: 'p_default',
        aiConfig: {
          ...DEFAULT_AI_CONFIG,
          ...(savedStandaloneConfig || {}),
          model: String(savedModel || savedStandaloneConfig?.model || DEFAULT_AI_CONFIG.model || 'gemini-3.8-flash').replace(/^req\//, ''),
          provider: (savedProvider || savedStandaloneConfig?.provider || DEFAULT_AI_CONFIG.provider || 'gemini') as ApiProviderType,
          apiKey: getPersistedApiKey(),
          apiKeysPool: getPersistedKeysPool(),
        },
      };
    } catch {
      return {
        uid: 'guest',
        displayName: '',
        personaName: 'Tôi',
        personaBio: '',
        avatarTheme: 'sakura',
        personas: [{ id: 'p_default', name: 'Tôi', bio: '', avatar: 'sakura' }],
        selectedPersonaId: 'p_default',
        aiConfig: {
          ...DEFAULT_AI_CONFIG,
          apiKeysPool: getPersistedKeysPool(),
        },
      };
    }
  });
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [keyRotatedToast, setKeyRotatedToast] = useState<string | null>(null);

  // Unified Toast Notification Queue (Tự động đóng sau 5 giây)
  interface AppToast {
    id: string;
    message: string;
    type?: 'info' | 'success' | 'warning' | 'error';
  }
  const [toasts, setToasts] = useState<AppToast[]>([]);

  const showToast = (message: string, type: 'info' | 'success' | 'warning' | 'error' = 'info') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Characters & Sessions with permanent localStorage backup
  const [customCharacters, setCustomCharacters] = useState<CharacterData[]>(() => {
    try {
      const saved = localStorage.getItem('dayo_characters');
      if (!saved) return [];
      const parsed: CharacterData[] = JSON.parse(saved);
      return Array.isArray(parsed)
        ? parsed.map((c) => ({
            ...c,
            scenario: (c.scenario || '').replace(/thế giới\s*(đời thực\s*)?hiện đại/gi, '').trim(),
          }))
        : [];
    } catch {
      return [];
    }
  });
  const [selectedCharacterId, setSelectedCharacterId] = useState<string | null>(
    null
  );

  // BareBone (Khung Xương) state with permanent localStorage backup
  const [bareBones, setBareBones] = useState<BareBoneData[]>(() => {
    try {
      const deletedIds: string[] = JSON.parse(localStorage.getItem('dayo_deleted_barebones') || '[]');
      const saved = localStorage.getItem('dayo_barebones');
      if (saved !== null) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((b: BareBoneData) => !deletedIds.includes(b.id));
        }
      }
      return DEFAULT_BAREBONES.filter((b) => !deletedIds.includes(b.id));
    } catch {
      return DEFAULT_BAREBONES;
    }
  });

  const [isBareBoneModalOpen, setIsBareBoneModalOpen] = useState(false);
  const [editingBareBone, setEditingBareBone] = useState<BareBoneData | null>(null);
  const [bareBoneForm, setBareBoneForm] = useState({
    name: '',
    prompt: '',
  });

  const [isAttachBareBoneModalOpen, setIsAttachBareBoneModalOpen] = useState(false);
  const [bareBoneSearchQuery, setBareBoneSearchQuery] = useState('');

  const [sessions, setSessions] = useState<ChatSessionData[]>(() => {
    try {
      const saved = localStorage.getItem('dayo_sessions');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [activeSessionId, setActiveSessionId] = useState<string | null>(() => {
    try {
      const saved = localStorage.getItem('dayo_active_session_id');
      if (saved) return saved;
      const savedSessions = localStorage.getItem('dayo_sessions');
      if (savedSessions) {
        const parsed: ChatSessionData[] = JSON.parse(savedSessions);
        if (parsed.length > 0) return parsed[0].id;
      }
      return null;
    } catch {
      return null;
    }
  });
  const [cloudSessionIds, setCloudSessionIds] = useState<Set<string>>(new Set());
  const [pendingCharIds, setPendingCharIds] = useState<string[]>([]);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingSessionTitle, setEditingSessionTitle] = useState('');
  const [messages, setMessages] = useState<ChatMessageData[]>([]);

  // Permanent Local Messages fallback
  const [guestMessagesMap, setGuestMessagesMap] = useState<
    Record<string, ChatMessageData[]>
  >(() => {
    try {
      return getAllHydratedSessionMessages<ChatMessageData>();
    } catch {
      return {};
    }
  });

  // Chat composer & message action state
  const [inputPrompt, setInputPrompt] = useState('');
  const [generatingSessionId, setGeneratingSessionId] = useState<string | null>(null);
  const isGenerating = Boolean(generatingSessionId);
  const [currentEmotion, setCurrentEmotion] = useState<string>('');
  const [chatError, setChatError] = useState<ClassifiedAiError | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const workspaceActiveRef = useRef(true);
  useEffect(() => {
    workspaceActiveRef.current = true;
    const unsubDbError = onLocalDbError((err) => {
      showToast(err.message || 'Lỗi lưu dữ liệu cục bộ (IndexedDB).', 'error');
    });
    return () => {
      unsubDbError();
      workspaceActiveRef.current = false;
      abortControllerRef.current?.abort();
      clearActiveAiTimers();
    };
  }, []);
  const isUserInitiatedAbortRef = useRef<boolean>(false);
  const startGeneratingTsRef = useRef<number>(0);
  const watchdogTimerRef = useRef<NodeJS.Timeout | null>(null);
  const timeoutTimerRef = useRef<NodeJS.Timeout | null>(null);

  const clearActiveAiTimers = () => {
    if (watchdogTimerRef.current) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
    if (timeoutTimerRef.current) {
      clearTimeout(timeoutTimerRef.current);
      timeoutTimerRef.current = null;
    }
  };

  const handleStopGenerating = () => {
    isUserInitiatedAbortRef.current = true;
    clearActiveAiTimers();
    abortControllerRef.current?.abort();
  };
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgContent, setEditingMsgContent] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [deleteConfirmMsgId, setDeleteConfirmMsgId] = useState<string | null>(null);
  const [deleteFromHereConfirmId, setDeleteFromHereConfirmId] = useState<string | null>(null);
  const deleteTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Tự động đóng thông báo lỗi chat sau 5 giây
  useEffect(() => {
    if (chatError) {
      const timer = setTimeout(() => {
        setChatError(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [chatError]);

  // Tự động đóng thông báo xoay key sau 5 giây
  useEffect(() => {
    if (keyRotatedToast) {
      const timer = setTimeout(() => {
        setKeyRotatedToast(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [keyRotatedToast]);

  // Tự động đóng thông báo lưu hồ sơ sau 5 giây
  useEffect(() => {
    if (profileSavedToast) {
      const timer = setTimeout(() => {
        setProfileSavedToast(false);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [profileSavedToast]);

  // Roleplay Typography & Formatting Configuration
  const [roleplayFormatConfig, setRoleplayFormatConfig] = useState<RoleplayFormatConfig>(() => {
    try {
      const saved = localStorage.getItem('dayo_roleplay_format_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_ROLEPLAY_FORMAT_CONFIG,
          ...parsed,
          action: { ...DEFAULT_ROLEPLAY_FORMAT_CONFIG.action, ...(parsed.action || {}) },
          dialogue: { ...DEFAULT_ROLEPLAY_FORMAT_CONFIG.dialogue, ...(parsed.dialogue || {}) },
          normal: { ...DEFAULT_ROLEPLAY_FORMAT_CONFIG.normal, ...(parsed.normal || {}) },
        };
      }
    } catch {}
    return DEFAULT_ROLEPLAY_FORMAT_CONFIG;
  });
  const [isRoleplayFormatModalOpen, setIsRoleplayFormatModalOpen] = useState(false);

  const handleUpdateRoleplayFormatConfig = (newConfig: RoleplayFormatConfig) => {
    setRoleplayFormatConfig(newConfig);
    try {
      localStorage.setItem('dayo_roleplay_format_config', JSON.stringify(newConfig));
    } catch {}
  };

  // Quy đổi chi phí API sang VNĐ dựa trên bảng giá APIZ và token thực tế (input, output, cache)
  const calculateVndCost = (
    model: string,
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
      prompt_tokens_details?: { cached_tokens?: number };
      cache_read_input_tokens?: number;
    } | null,
    textLength?: number
  ): number => {
    const detailed = calculateDetailedModelCost(
      model,
      usage,
      textLength ? ' '.repeat(textLength) : undefined,
      textLength ? ' '.repeat(Math.round(textLength * 0.4)) : undefined
    );
    return detailed.totalCostVnd;
  };

  // Pre-config Mode ('chat_rp' vs 'viet_chuong_dai')
  // PureRandom toggle (mọi thứ ngẫu nhiên, bám rất nhẹ vào card, không mớm mẫu prompt, tự do brainstorm)
  const [isPureRandom, setIsPureRandom] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dayo_pure_random') === 'true';
    } catch {
      return false;
    }
  });

  const [preConfigMode, setPreConfigMode] = useState<'chat_rp' | 'viet_chuong_dai'>(() => {
    try {
      const saved = localStorage.getItem('dayo_preconfig_mode');
      if (saved === 'viet_chuong_dai' || saved === 'chat_rp') return saved;
    } catch {}
    return 'chat_rp';
  });

  // Debug API Quota & Usage (Stali / Provider headers & tokens)
  const [apiQuotaDebug, setApiQuotaDebug] = useState<Record<string, any>>({});
  const [apiUsageDebug, setApiUsageDebug] = useState<{ prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | null>(null);
  const [lastTurnCostVnd, setLastTurnCostVnd] = useState<number>(0);
  const [sessionCostVnd, setSessionCostVnd] = useState<number>(() => {
    try {
      const val = Number(localStorage.getItem('dayo_session_cost_vnd'));
      return Number.isFinite(val) ? val : 0;
    } catch {
      return 0;
    }
  });
  const [budgetLimitVnd, setBudgetLimitVnd] = useState<number>(() => {
    try {
      const stored = localStorage.getItem('dayo_budget_limit_vnd');
      if (stored === null) return 50000;
      const val = Number(stored);
      return Number.isFinite(val) ? val : 50000;
    } catch {
      return 50000;
    }
  });
  const [isQuotaModalOpen, setIsQuotaModalOpen] = useState(false);
  const [tempBudgetInput, setTempBudgetInput] = useState<string>('50000');

  // Gatekeeper App Protection Session (Cần nhập tài khoản mật khẩu bạn cấp để vào app)
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);

  const handleLogoutAccess = async () => {
    if (confirm('Bạn có muốn khóa ứng dụng và đăng xuất không?')) {
      try {
        await logoutSession();
        onLocked();
      } catch (error) {
        onLocked();
        alert(String(error));
      }
    }
  };

  // Character Creator Form state (Blank by default)
  const [isCreatingChar, setIsCreatingChar] = useState(false);
  const [editingCharId, setEditingCharId] = useState<string | null>(null);
  const [aiConceptInput, setAiConceptInput] = useState('');
  const [isGeneratingConcept, setIsGeneratingConcept] = useState(false);
  const [isAiConfigDrawerOpen, setIsAiConfigDrawerOpen] = useState(false);
  const [directorEnabled, setDirectorEnabled] = useState<boolean>(() => {
    return getLocalItem('dayo_director_enabled') === 'true';
  });
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isScenarioStartModalOpen, setIsScenarioStartModalOpen] = useState(false);
  const [scenarioStartInput, setScenarioStartInput] = useState('');
  const [scenarioCategory, setScenarioCategory] = useState<ScenarioCategory>('all');
  const [selectedScenarioBareBoneIds, setSelectedScenarioBareBoneIds] = useState<string[]>([]);
  const [isChatInputExpanded, setIsChatInputExpanded] = useState(false);

  // Đảm bảo khi thoát hoặc chuyển về Chat thì tự động đóng sạch các drawer (đặc biệt là drawer Cờ lê / Cấu hình AI)
  const handleExitToChat = () => {
    try {
      handleSaveProfileAndConfig(userProfile);
    } catch {}
    setIsAiConfigDrawerOpen(false);
    setIsMobileDrawerOpen(false);
    setIsRoleplayFormatModalOpen(false);
    setIsAttachBareBoneModalOpen(false);
    setIsPersonaModalOpen(false);
    setIsPersonaPickerOpen(false);
    setIsAccountModalOpen(false);
    setIsCreatingChar(false);
    setIsScenarioStartModalOpen(false);
    setActiveTab('workspace');
  };

  useEffect(() => {
    if (activeTab !== 'workspace') {
      setIsAiConfigDrawerOpen(false);
      setIsMobileDrawerOpen(false);
    }
  }, [activeTab]);
  const [isCharsSectionOpen, setIsCharsSectionOpen] = useState(true);
  const [isBareBonesSectionOpen, setIsBareBonesSectionOpen] = useState(true);
  const [isPersonasSectionOpen, setIsPersonasSectionOpen] = useState(true);
  const [isHistorySectionOpen, setIsHistorySectionOpen] = useState(true);
  // Source text for the lorebook generator; kept outside charForm because it is a scratchpad,
  // not part of the saved character.
  const [loreSource, setLoreSource] = useState('');
  const [loreGenState, setLoreGenState] = useState<{ loading: boolean; error: string }>({
    loading: false,
    error: '',
  });
  const [charForm, setCharForm] = useState({
    name: '',
    title: '',
    category: '',
    personality: '',
    scenario: '',
    firstMessage: '',
    systemPrompt: '',
    avatarKey: 'sakura',
    tagsInput: '',
    lore: '',
    postHistoryInstructions: '',
    alternateFirstMessagesInput: '',
  });

  // Database Window Inspector state
  const [dbLogs, setDbLogs] = useState<DbOperationLog[]>([]);
  const [dbConnStatus, setDbConnStatus] = useState<{
    connected: boolean;
    latencyMs: number;
    checking: boolean;
  }>({ connected: true, latencyMs: 0, checking: false });
  const [copiedProjectId, setCopiedProjectId] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);
  const isUserScrolledUpRef = useRef<boolean>(false);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState<boolean>(false);
  const wasGeneratingRef = useRef<boolean>(false);

  useEffect(() => {
    handleProbeDatabase();
    return subscribeDbLogs((logs) => setDbLogs(logs));
  }, []);

  // Permanent Local Auto-Save
  useEffect(() => {
    try {
      setLocalItem('dayo_characters', JSON.stringify(customCharacters));
    } catch (e) {
      console.warn('Error saving characters to localStorage', e);
    }
  }, [customCharacters]);

  useEffect(() => {
    try {
      setLocalItem('dayo_barebones', JSON.stringify(bareBones));
    } catch (e) {
      console.warn('Error saving barebones to localStorage', e);
    }
  }, [bareBones]);

  useEffect(() => {
    try {
      setLocalItem('dayo_sessions', JSON.stringify(sessions));
    } catch (e) {
      console.warn('Error saving sessions to localStorage', e);
    }
  }, [sessions]);

  useEffect(() => {
    try {
      if (activeSessionId) {
        setLocalItem('dayo_active_session_id', activeSessionId);
      } else {
        localStorage.removeItem('dayo_active_session_id');
      }
    } catch (e) {
      console.warn('Error saving activeSessionId to localStorage', e);
    }
  }, [activeSessionId]);

  useEffect(() => {
    try {
      void persistWorkspaceMessages(guestMessagesMap, generatingSessionId);
    } catch (e) {
      console.warn('Error saving guest messages to localStorage', e);
    }
  }, [guestMessagesMap, generatingSessionId]);

  useEffect(() => {
    try {
      if (userProfile?.aiConfig) {
        const cleanModel = String(userProfile.aiConfig.model || DEFAULT_AI_CONFIG.model || 'gemini-3.8-flash').replace(/^req\//, '');
        const cleanProvider = userProfile.aiConfig.provider || 'gemini';
        setLocalItem('dayo_ai_model', cleanModel);
        setLocalItem(`dayo_ai_model_${cleanProvider}`, cleanModel);
        setLocalItem('dayo_ai_provider', cleanProvider);
        const { apiKeysPool: _pool, ...compactAiConfig } = userProfile.aiConfig;
        setLocalItem('dayo_ai_config', JSON.stringify({ ...compactAiConfig, model: cleanModel, provider: cleanProvider }));
      }
      setLocalItem('dayo_user_profile', JSON.stringify(userProfile));
    } catch (e) {
      console.warn('Error saving profile to localStorage', e);
    }
  }, [userProfile]);

  // Listen to custom characters in Firestore (synchronized via effectiveUid)
  useEffect(() => {
    if (isNoDbMode || !authReady || currentUser?.uid !== accessSession.uid) {
      return;
    }
    const q = query(collection(db, 'characters'), where('ownerId', '==', effectiveUid));
    const t0 = performance.now();
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        recordDbOperation({
          operation: OperationType.LIST,
          path: 'characters',
          status: 'success',
          latencyMs: Math.round(performance.now() - t0),
          detail: `Synced ${snapshot.docs.length} characters`,
        });
        const list: CharacterData[] = snapshot.docs.map((d) => {
          const raw = d.data() as Omit<CharacterData, 'id'>;
          return {
            ...raw,
            scenario: (raw.scenario || '').replace(/thế giới\s*(đời thực\s*)?hiện đại/gi, '').trim(),
            id: d.id,
          };
        });
        setCustomCharacters(list);
        localStorage.setItem('dayo_characters', JSON.stringify(list));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'characters');
      }
    );
    return () => unsub();
  }, [authReady, currentUser?.uid, effectiveUid, accessSession]);

  // Listen to user's ChatSessions in Firestore
  useEffect(() => {
    if (isNoDbMode || !authReady || currentUser?.uid !== accessSession.uid) {
      return;
    }
    const q = query(
      collection(db, 'sessions'),
      where('ownerId', '==', effectiveUid)
    );
    const t0 = performance.now();
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        recordDbOperation({
          operation: OperationType.LIST,
          path: 'sessions',
          status: 'success',
          latencyMs: Math.round(performance.now() - t0),
          detail: `Synced ${snapshot.docs.length} sessions`,
        });
        let deletedBoneIds: string[] = [];
        try {
          deletedBoneIds = JSON.parse(localStorage.getItem('dayo_deleted_barebones') || '[]');
        } catch {}

        const list: ChatSessionData[] = snapshot.docs.map((d) => {
          const sData = d.data() as Omit<ChatSessionData, 'id'>;
          return {
            ...sData,
            id: d.id,
            bareBones: (sData.bareBones || []).filter((b) => !deletedBoneIds.includes(b.id)),
            bareBoneIds: (sData.bareBoneIds || []).filter((bid) => !deletedBoneIds.includes(bid)),
          };
        });
        {
          setSessions((prevLocal) => {
            const cloudIds = new Set(list.map((s) => s.id));
            const localOnly = prevLocal.filter((s) => !cloudIds.has(s.id));
            const merged = [...list, ...localOnly];
            return merged.length > 0 ? merged : prevLocal;
          });
          setCloudSessionIds((prev) => {
            const next = new Set(list.map((s) => s.id));
            if (prev.size === next.size && [...prev].every((id) => next.has(id))) return prev;
            return next;
          });
          setActiveSessionId((curr) => {
            if (curr) return curr;
            const saved = localStorage.getItem('dayo_active_session_id');
            if (saved) return saved;
            return list[0]?.id || null;
          });
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'sessions');
      }
    );
    return () => unsub();
  }, [authReady, currentUser?.uid, effectiveUid, accessSession]);

  // Listen to messages of activeSessionId in Firestore
  useEffect(() => {
    if (!activeSessionId) {
      setMessages([]);
      return;
    }

    const localMsgs = guestMessagesMap[activeSessionId] || [];
    setMessages((curr) => (curr.length > 0 && curr[0]?.sessionId === activeSessionId ? curr : localMsgs));

    if (!accessSession) return;
    if (isNoDbMode) {
      setMessages(localMsgs);
      return;
    }
    if (!authReady || currentUser?.uid !== accessSession.uid || !cloudSessionIds.has(activeSessionId)) {
      setMessages(localMsgs);
      return;
    }
    const path = `sessions/${activeSessionId}/messages`;
    const q = query(collection(db, 'sessions', activeSessionId, 'messages'), where('ownerId', '==', effectiveUid));
    const t0 = performance.now();
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        recordDbOperation({
          operation: OperationType.LIST,
          path,
          status: 'success',
          latencyMs: Math.round(performance.now() - t0),
          detail: `Loaded ${snapshot.docs.length} messages`,
        });
        const rawList: ChatMessageData[] = snapshot.docs.map((d) => {
          const data = d.data({ serverTimestamps: 'estimate' }) as Omit<ChatMessageData, 'id'>;
          const variants: MessageVariant[] =
            Array.isArray(data.variants) && data.variants.length > 0
              ? data.variants
              : [{ text: data.content || '', emotion: data.emotion || 'Tự nhiên' }];
          const activeVariantIndex = typeof data.activeVariantIndex === 'number'
            ? Math.max(0, Math.min(variants.length - 1, data.activeVariantIndex))
            : variants.length - 1;
          return {
            ...data,
            id: d.id,
            variants,
            activeVariantIndex,
            content: variants[activeVariantIndex]?.text || data.content || '',
            emotion: variants[activeVariantIndex]?.emotion || data.emotion || 'Tự nhiên',
          };
        });
        rawList.sort(compareChatMessages);
        setMessages((curr) => {
          const rawIds = new Set(rawList.map((m) => m.id));
          // Giữ lại tất cả các tin nhắn local chưa kịp sync lên Firestore (tin AI đang stream, tin user vừa gửi)
          const pendingLocalMsgs = curr.filter((m) => m.sessionId === activeSessionId && m.ownerId === effectiveUid && !rawIds.has(m.id));

          // Nếu có tin nhắn đang stream/regenerate trong curr, bảo lưu nội dung live của nó thay vì để Firestore ghi đè bằng snapshot cũ
          const mergedList = rawList.map((remoteMsg) => {
            const localMatch = curr.find((m) => m.id === remoteMsg.id);
            if (localMatch) {
              const localVariantsLen = localMatch.variants?.length || 0;
              const remoteVariantsLen = remoteMsg.variants?.length || 0;
              if (
                localVariantsLen > remoteVariantsLen ||
                (localMatch.content && localMatch.content.length > (remoteMsg.content || '').length)
              ) {
                return localMatch;
              }
            }
            return remoteMsg;
          });

          return [...mergedList, ...pendingLocalMsgs].sort(compareChatMessages);
        });
        if (rawList.length > 0) {
          setGuestMessagesMap((prev) => {
            const currentLocal = prev[activeSessionId] || [];
            const rawIds = new Set(rawList.map((m) => m.id));
            const pendingLocal = currentLocal.filter((m) => m.sessionId === activeSessionId && m.ownerId === effectiveUid && !rawIds.has(m.id));
            const mergedList = rawList.map((remoteMsg) => {
              const localMatch = currentLocal.find((m) => m.id === remoteMsg.id);
              if (localMatch) {
                const localVariantsLen = localMatch.variants?.length || 0;
                const remoteVariantsLen = remoteMsg.variants?.length || 0;
                if (
                  localVariantsLen > remoteVariantsLen ||
                  (localMatch.content && localMatch.content.length > (remoteMsg.content || '').length)
                ) {
                  return localMatch;
                }
              }
              return remoteMsg;
            });
            const nextList = [...mergedList, ...pendingLocal].sort(compareChatMessages);
            const next = {
              ...prev,
              [activeSessionId]: nextList,
            };
            try {
            } catch {}
            return next;
          });
          const last = rawList[rawList.length - 1];
          if (last.role === 'model' && last.emotion) {
            setCurrentEmotion(last.emotion);
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
        const localMsgs = (activeSessionId ? guestMessagesMap[activeSessionId as string] : undefined) || [];
        setMessages((curr) => (curr.length > 0 ? curr : localMsgs));
      }
    );
    return () => unsub();
  }, [authReady, currentUser?.uid, effectiveUid, activeSessionId, accessSession, cloudSessionIds]);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;
  const currentSessionChars = activeSession
    ? (Array.isArray(activeSession.characters)
        ? activeSession.characters
        : (Array.isArray(activeSession.characterIds)
            ? customCharacters.filter((c) => activeSession.characterIds!.includes(c.id))
            : (activeSession.characterId
                ? customCharacters.filter((c) => c.id === activeSession.characterId)
                : [])))
    : customCharacters.filter((c) => pendingCharIds.includes(c.id));

  const currentSessionBareBones: BareBoneData[] = activeSession
    ? (Array.isArray(activeSession.bareBones) && activeSession.bareBones.length > 0
        ? activeSession.bareBones.filter((b) => bareBones.some((bb) => bb.id === b.id))
        : (Array.isArray(activeSession.bareBoneIds)
            ? bareBones.filter((b) => activeSession.bareBoneIds!.includes(b.id))
            : []))
    : [];

  const activeCharacter =
    currentSessionChars.find((c) => c.id === selectedCharacterId) ||
    currentSessionChars[0] ||
    null;

  const userPersonas: PersonaData[] =
    Array.isArray(userProfile.personas) && userProfile.personas.length > 0
      ? userProfile.personas
      : [
          {
            id: 'p_default',
            name: userProfile.personaName || 'Tôi',
            bio: userProfile.personaBio || '',
            avatar: userProfile.avatarTheme || 'sakura',
          },
        ];

  const activeSessionPersona: PersonaData = activeSession
    ? (userPersonas.find((p) => p.id === activeSession.personaId) || {
        id: activeSession.personaId || 'p_current',
        name: activeSession.personaName || userProfile.personaName || 'Tôi',
        bio: activeSession.personaBio || userProfile.personaBio || '',
        avatar: activeSession.personaAvatar || userProfile.avatarTheme || 'sakura',
      })
    : (userPersonas.find((p) => p.id === userProfile.selectedPersonaId) || userPersonas[0]);

  const [isPersonaModalOpen, setIsPersonaModalOpen] = useState(false);
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null);
  const [personaForm, setPersonaForm] = useState<{
    name: string;
    bio: string;
    avatar: string;
  }>({
    name: '',
    bio: '',
    avatar: 'sakura',
  });
  const [isPersonaPickerOpen, setIsPersonaPickerOpen] = useState(false);

  const activeMessages: ChatMessageData[] = activeSessionId
    ? (isNoDbMode ? (guestMessagesMap[activeSessionId] || []) : (messages.length > 0 && messages[0]?.sessionId === activeSessionId)
        ? messages
        : (guestMessagesMap[activeSessionId] || []))
    : [];

  const visibleMessages = activeMessages;

  const scrollToChatBottom = (behavior: ScrollBehavior = 'smooth') => {
    isUserScrolledUpRef.current = false;
    setShowScrollBottomBtn(false);
    const performScroll = () => {
      const container = messagesContainerRef.current;
      if (container) {
        container.scrollTo({ top: container.scrollHeight, behavior });
      }
      chatEndRef.current?.scrollIntoView({ behavior, block: 'end' });
    };
    performScroll();
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => {
        performScroll();
        setTimeout(performScroll, 80);
      });
    }
  };

  const handleMessagesScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const scrolledUp = distanceToBottom > 160;
    isUserScrolledUpRef.current = scrolledUp;
    setShowScrollBottomBtn(scrolledUp);
  };

  useEffect(() => {
    const justFinishedGenerating = wasGeneratingRef.current && !isGenerating;
    wasGeneratingRef.current = isGenerating;
    if (justFinishedGenerating) {
      scrollToChatBottom('smooth');
      return;
    }
    if (!isUserScrolledUpRef.current) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [visibleMessages.length, isGenerating]);

  useEffect(() => {
    scrollToChatBottom('auto');
  }, [activeSessionId]);


  const createSessionWithChars = async (
    chars: CharacterData[],
    customTitle?: string,
    initialPreview: string = '',
    initialCount: number = 0
  ): Promise<string> => {
    const sessionId = `sess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const sessionPath = `sessions/${sessionId}`;
    const t0 = performance.now();

    const sessionTitle =
      customTitle ||
      (chars.length > 0
        ? `Đoạn chat: ${chars.map((c) => c.name).join(' & ')}`
        : `Đoạn chat #${sessions.length + 1}`);

    // Alternate openings: pick one per chat so two chats with the same card do not start alike.
    const openings = [
      chars[0]?.firstMessage,
      ...(chars[0]?.alternateFirstMessages || []),
    ]
      .map((line) => String(line || '').trim())
      .filter(Boolean)
      .slice(0, 6);
    const openingLine = openings.length > 1 ? openings[Math.floor(Math.random() * openings.length)] : '';

    const newSessionPayload: Record<string, any> = {
      ownerId: effectiveUid,
      characterId: chars[0]?.id || '',
      characterName: chars[0]?.name?.slice(0, 80) || 'Đoạn chat',
      characterAvatar: chars[0]?.avatarKey || '',
      characters: chars,
      characterIds: chars.map((c) => c.id),
      discoveredTraits: [],
      narrativeMemory: [],
      title: sessionTitle.slice(0, 120),
      lastMessagePreview: initialPreview.replace(/\*/g, '').slice(0, 200),
      messageCount: initialCount,
      personaId: activeSessionPersona.id,
      personaName: activeSessionPersona.name,
      personaAvatar: activeSessionPersona.avatar,
      personaBio: activeSessionPersona.bio,
      ...(openingLine ? { openingLine } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    // Only store an explicit storyMode when there is concrete roleplay evidence at
    // creation time; an empty session leaves it unset so the first send can derive
    // it from the incoming message (avoiding an accidental sticky "chat").
    if (chars.length > 0) {
      newSessionPayload.storyMode = 'roleplay';
    }

    const localSess: ChatSessionData = {
      id: sessionId,
      ownerId: effectiveUid,
      characterId: chars[0]?.id || '',
      characterName: chars[0]?.name || 'Đoạn chat',
      characterAvatar: chars[0]?.avatarKey || '',
      characters: chars,
      characterIds: chars.map((c) => c.id),
      discoveredTraits: [],
      narrativeMemory: [],
      storyMode: chars.length > 0 ? 'roleplay' : undefined,
      title: sessionTitle.slice(0, 120),
      lastMessagePreview: initialPreview.replace(/\*/g, '').slice(0, 200),
      messageCount: initialCount,
      personaId: activeSessionPersona.id,
      personaName: activeSessionPersona.name,
      personaAvatar: activeSessionPersona.avatar,
      personaBio: activeSessionPersona.bio,
      ...(openingLine ? { openingLine } : {}),
    };

    setSessions((prev) => {
      const nextSessions = [localSess, ...prev];
      try {
        localStorage.setItem('dayo_sessions', JSON.stringify(nextSessions));
      } catch {}
      return nextSessions;
    });
    setActiveSessionId(sessionId);
    try {
      localStorage.setItem('dayo_active_session_id', sessionId);
    } catch {}

    if (chars.length > 0) {
      setSelectedCharacterId(chars[0].id);
    } else {
      setSelectedCharacterId(null);
    }

    if (!isNoDbMode) {
      setDoc(doc(db, 'sessions', sessionId), newSessionPayload)
        .then(() => {
          recordDbOperation({
            operation: OperationType.CREATE,
            path: sessionPath,
            status: 'success',
            latencyMs: Math.round(performance.now() - t0),
            detail: `Created session ${newSessionPayload.title}`,
          });
        })
        .catch((error) => {
          console.warn('Firestore session create fallback to local:', error);
        });
    }
    return sessionId;
  };

  const handleStartNewChat = async () => {
    setInputPrompt('');
    setChatError(null);
    setScenarioStartInput('');
    const chars = currentSessionChars;
    const autoTitle =
      chars.length > 0
        ? `Đoạn chat: ${chars.map((c) => c.name).join(' & ')}`
        : `Đoạn chat #${sessions.length + 1}`;
    const newSessionId = await createSessionWithChars(chars, autoTitle);
    setMessages([]);
    setGuestMessagesMap((prev) => {
      const next = {
        ...prev,
        [newSessionId]: [],
      };
      try {
      } catch {}
      return next;
    });
    try {
      localStorage.setItem('dayo_active_session_id', newSessionId);
    } catch {}
    return newSessionId;
  };

  const handleStartRenameSession = (sess: ChatSessionData, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingSessionId(sess.id);
    setEditingSessionTitle(sess.title || 'Đoạn chat');
  };

  const handleSaveRenameSession = async (sessionId: string) => {
    const trimmed = editingSessionTitle.trim();
    if (!trimmed) {
      setEditingSessionId(null);
      return;
    }
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, title: trimmed } : s))
    );
    setEditingSessionId(null);
    if (isNoDbMode) return;
    try {
      await updateDoc(doc(db, 'sessions', sessionId), {
        title: trimmed,
        updatedAt: serverTimestamp(),
      });
      recordDbOperation({
        operation: OperationType.UPDATE,
        path: `sessions/${sessionId}`,
        status: 'success',
        latencyMs: 10,
        detail: `Đổi tên đoạn chat thành: ${trimmed}`,
      });
    } catch (err) {
      console.warn('Firestore rename session fallback:', err);
    }
  };

  const handleDuplicateSession = async (sourceSessionId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const sourceSess = sessions.find((s) => s.id === sourceSessionId);
    if (!sourceSess) return;

    const newSessionId = `sess_${Date.now()}_dup_${Math.random().toString(36).slice(2, 6)}`;
    const newTitle = `${sourceSess.title || 'Đoạn chat'} (Bản sao)`.slice(0, 120);
    const chars = sourceSess.characters || [];

    // Get all messages from source session
    let sourceMsgs: ChatMessageData[] = [];
    if (sourceSessionId === activeSessionId && activeMessages.length > 0) {
      sourceMsgs = activeMessages;
    } else if (guestMessagesMap[sourceSessionId]) {
      sourceMsgs = guestMessagesMap[sourceSessionId];
    } else if (!isNoDbMode) {
      try {
        const snap = await getDocs(
          query(
            collection(db, 'sessions', sourceSessionId, 'messages'),
            where('ownerId', '==', effectiveUid)
          )
        );
        sourceMsgs = snap.docs.map((d) => ({
          ...(d.data() as Omit<ChatMessageData, 'id'>),
          id: d.id,
        }));
      } catch (err) {
        console.warn('Fetch source msgs error:', err);
      }
    }

    const newSessPayload: Record<string, any> = {
      ownerId: effectiveUid,
      characterId: sourceSess.characterId || '',
      characterName: sourceSess.characterName || '',
      characterAvatar: sourceSess.characterAvatar || '',
      characters: chars,
      characterIds: sourceSess.characterIds || chars.map((c) => c.id),
      discoveredTraits: sourceSess.discoveredTraits || [],
      narrativeMemory: sourceSess.narrativeMemory || [],
      title: newTitle,
      lastMessagePreview: sourceSess.lastMessagePreview || '',
      messageCount: sourceMsgs.length,
      personaId: sourceSess.personaId,
      personaName: sourceSess.personaName,
      personaAvatar: sourceSess.personaAvatar,
      personaBio: sourceSess.personaBio,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (sourceSess.storyMode) newSessPayload.storyMode = sourceSess.storyMode;
    if (sourceSess.currentWorld && Object.keys(sourceSess.currentWorld).length > 0) {
      newSessPayload.currentWorld = sourceSess.currentWorld;
    }

    const localDupSess: ChatSessionData = {
      id: newSessionId,
      ownerId: effectiveUid,
      characterId: sourceSess.characterId || '',
      characterName: sourceSess.characterName || '',
      characterAvatar: sourceSess.characterAvatar || '',
      characters: chars,
      characterIds: sourceSess.characterIds || chars.map((c) => c.id),
      discoveredTraits: sourceSess.discoveredTraits || [],
      narrativeMemory: sourceSess.narrativeMemory || [],
      storyMode: sourceSess.storyMode,
      currentWorld: sourceSess.currentWorld,
      title: newTitle,
      lastMessagePreview: sourceSess.lastMessagePreview || '',
      messageCount: sourceMsgs.length,
      personaId: sourceSess.personaId,
      personaName: sourceSess.personaName,
      personaAvatar: sourceSess.personaAvatar,
      personaBio: sourceSess.personaBio,
    };

    setSessions((prev) => [localDupSess, ...prev]);
    const baseCloneTime = Date.now();
    const clonedMsgs = sourceMsgs.map((m, idx) => {
      const msgTime = baseCloneTime + idx * 25;
      return {
        ...m,
        id: `msg_${msgTime}_${m.role === 'user' ? 'u' : 'm'}_${Math.random().toString(36).slice(2, 6)}`,
        sessionId: newSessionId,
        createdAt: msgTime,
      };
    });
    setGuestMessagesMap((prev) => ({
      ...prev,
      [newSessionId]: clonedMsgs,
    }));
    setActiveSessionId(newSessionId);

    if (isNoDbMode) return;
    try {
      await setDoc(doc(db, 'sessions', newSessionId), newSessPayload);
      for (const msg of clonedMsgs) {
        await setDoc(doc(db, 'sessions', newSessionId, 'messages', msg.id), {
          sessionId: newSessionId,
          ownerId: effectiveUid,
          role: msg.role,
          content: msg.content,
          emotion: msg.emotion || 'Tự nhiên',
          characterName: msg.characterName || '',
          characterAvatar: msg.characterAvatar || '',
          variants: msg.variants || [{ text: msg.content, emotion: msg.emotion || 'Tự nhiên', createdAt: msg.createdAt }],
          activeVariantIndex: msg.activeVariantIndex || 0,
          createdAt: serverTimestamp(),
        });
      }
      recordDbOperation({
        operation: OperationType.CREATE,
        path: `sessions/${newSessionId}`,
        status: 'success',
        latencyMs: 30,
        detail: `Sao chép đoạn chat: ${newTitle}`,
      });
    } catch (err) {
      console.warn('Firestore duplicate session fallback:', err);
    }
  };

  const handleDeleteSession = async (
    sessionId: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    if (generatingSessionId === sessionId) return;
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    setGuestMessagesMap((prev) => {
      const copy = { ...prev };
      delete copy[sessionId];
      return copy;
    });
    if (activeSessionId === sessionId) {
      setActiveSessionId(null);
    }

    if (isNoDbMode) return;
    const path = `sessions/${sessionId}`;
    const t0 = performance.now();
    try {
      await deleteDoc(doc(db, 'sessions', sessionId));
      recordDbOperation({
        operation: OperationType.DELETE,
        path,
        status: 'success',
        latencyMs: Math.round(performance.now() - t0),
        detail: 'Deleted chat session',
      });
    } catch (error) {
      console.warn('Firestore session delete fallback to local:', error);
    }
  };

  const handleClearCharacterFromSession = async () => {
    setSelectedCharacterId(null);
    setPendingCharIds([]);
    if (activeSessionId) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSessionId
            ? {
                ...s,
                characters: [],
                characterIds: [],
                characterId: '',
                characterName: '',
                characterAvatar: '',
              }
            : s
        )
      );
      if (!isNoDbMode) try {
        await updateDoc(doc(db, 'sessions', activeSessionId), {
          characters: [],
          characterIds: [],
          // Empty strings, not null: the validator requires strings and rejects the whole write.
          characterId: '',
          characterName: '',
          characterAvatar: '',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        // Keep the UI honest: the session still has its characters in the database.
        const previous = sessions.find((s) => s.id === activeSessionId);
        if (previous) {
          setSessions((prev) => prev.map((s) => (s.id === activeSessionId ? previous : s)));
          setSelectedCharacterId(previous.characters?.[0]?.id || null);
        }
        console.warn('Clear session character error:', err);
      }
    }
  };

  const handleToggleCharacterInSession = async (char: CharacterData) => {
    // If not in any active session, just toggle in pendingCharIds without creating or opening anything!
    if (!activeSessionId) {
      setPendingCharIds((prev) =>
        prev.includes(char.id) ? prev.filter((id) => id !== char.id) : [...prev, char.id]
      );
      return;
    }

    const targetSession = sessions.find((s) => s.id === activeSessionId);
    if (!targetSession) return;

    const currentChars: CharacterData[] =
      Array.isArray(targetSession.characters)
        ? targetSession.characters
        : (Array.isArray(targetSession.characterIds)
            ? customCharacters.filter((c) => targetSession.characterIds!.includes(c.id))
            : (targetSession.characterId
                ? customCharacters.filter((c) => c.id === targetSession.characterId)
                : []));

    const exists = currentChars.some((c) => c.id === char.id);
    const updatedChars = exists
      ? currentChars.filter((c) => c.id !== char.id)
      : [...currentChars, char];

    const updatedIds = updatedChars.map((c) => c.id);
    const updatedTitle = targetSession.title || 'Đoạn chat';

    // Update local state immediately
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSessionId
          ? {
              ...s,
              characters: updatedChars,
              characterIds: updatedIds,
              characterId: updatedChars[0]?.id || '',
              characterName: updatedChars[0]?.name || '',
              characterAvatar: updatedChars[0]?.avatarKey || '',
              title: updatedTitle,
            }
          : s
      )
    );

    if (!isNoDbMode) try {
      const sessionRef = doc(db, 'sessions', activeSessionId);
      // Empty strings, never null: the session validator requires strings for these three fields,
      // so a null here makes the whole write fail and the UI snaps back to the old selection.
      await updateDoc(sessionRef, {
        characters: updatedChars,
        characterIds: updatedIds,
        characterId: updatedChars[0]?.id || '',
        characterName: updatedChars[0]?.name || '',
        characterAvatar: updatedChars[0]?.avatarKey || '',
        title: updatedTitle,
        updatedAt: serverTimestamp(),
      });
      recordDbOperation({
        operation: OperationType.UPDATE,
        path: `sessions/${activeSessionId}`,
        status: 'success',
        latencyMs: 10,
        detail: exists ? `Bỏ ${char.name} khỏi đoạn chat` : `Thêm ${char.name} vào đoạn chat`,
      });
    } catch (error) {
      // If the write is still refused, roll the UI back to what the database actually holds, so an
      // impossible selection is never shown as saved.
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSessionId
            ? {
                ...s,
                characters: currentChars,
                characterIds: currentChars.map((c) => c.id),
                characterId: currentChars[0]?.id || '',
                characterName: currentChars[0]?.name || '',
                characterAvatar: currentChars[0]?.avatarKey || '',
              }
            : s
        )
      );
      setSelectedCharacterId(currentChars[0]?.id || null);
      console.warn('Firestore toggle character fallback:', error);
    }

    setSelectedCharacterId(updatedChars.length > 0 ? (exists ? updatedChars[0].id : char.id) : null);
  };

  const handleSendMessage = async (
    e?: React.FormEvent,
    overridePromptText?: string,
    scenarioSeed?: string,
    isHiddenMsg?: boolean
  ) => {
    if (e) e.preventDefault();
    const rawText = typeof overridePromptText === 'string' ? overridePromptText : inputPrompt;
    const trimmed = rawText.trim();
    if (!trimmed || isGenerating || abortControllerRef.current) return;

    if (!overridePromptText) {
      setInputPrompt('');
      if (chatInputRef.current && !isChatInputExpanded) {
        chatInputRef.current.style.height = 'auto';
      }
    }
    setChatError(null);

    let targetSessionId = activeSessionId;
    let aiMsgId = '';
    let accumulatedText = '';
    clearActiveAiTimers();
    let hasReceivedFirstChunk = false;
    let watchdogTimedOut = false;
    let isTimedOut = false;
    let lastParsedUsage: any = null;
    let lastFinishReason: string | null = null;
    let upfrontCost = 0;
    const controller = new AbortController();
    isUserInitiatedAbortRef.current = false;
    abortControllerRef.current = controller;

    try {
      if (!targetSessionId) {
        // Auto-create new session when sending a message with no active session!
        const charsToUse = currentSessionChars;
        const autoTitle = trimmed.slice(0, 30) || (charsToUse[0] ? `Đoạn chat: ${charsToUse[0].name}` : `Đoạn chat #${sessions.length + 1}`);
        targetSessionId = await createSessionWithChars(charsToUse, autoTitle, trimmed, 1);
      } else {
        // Update lastMessagePreview and messageCount immediately for existing session!
        setSessions((prev) =>
          prev.map((s) =>
            s.id === targetSessionId
              ? {
                  ...s,
                  lastMessagePreview: trimmed.replace(/\*/g, '').slice(0, 200),
                  messageCount: (s.messageCount || 0) + 1,
                }
              : s
          )
        );
        if (!isNoDbMode) updateDoc(doc(db, 'sessions', targetSessionId), {
          lastMessagePreview: trimmed.replace(/\*/g, '').slice(0, 200),
          messageCount: (sessions.find((s) => s.id === targetSessionId)?.messageCount || 0) + 1,
          updatedAt: serverTimestamp(),
        }).catch((e) => console.warn('Update session preview err:', e));
      }
      if (!targetSessionId) {
        throw new Error('Không thể khởi tạo phiên chat.');
      }

      setGeneratingSessionId(targetSessionId);

      const userMsgId = `msg_${Date.now()}_u`;
      const msgPath = `sessions/${targetSessionId}/messages/${userMsgId}`;
      const t0 = performance.now();

      // Optimistic local update
      const nowTs = Date.now();
      const userVariant: MessageVariant = {
        text: trimmed,
        emotion: 'Tự nhiên',
        createdAt: nowTs,
      };
      const userMsg: ChatMessageData = {
        id: userMsgId,
        sessionId: targetSessionId,
        ownerId: effectiveUid,
        role: 'user',
        content: trimmed,
        emotion: 'Tự nhiên',
        variants: [userVariant],
        activeVariantIndex: 0,
        isHidden: Boolean(isHiddenMsg),
        createdAt: nowTs as any,
      };
      const currentMsgs = (targetSessionId === activeSessionId && activeMessages.length > 0)
        ? activeMessages
        : (guestMessagesMap[targetSessionId] || []);
      const updatedList = [...currentMsgs, userMsg];
      setGuestMessagesMap((prev) => {
        const next = {
          ...prev,
          [targetSessionId!]: updatedList,
        };
        try {
        } catch {}
        return next;
      });
      setMessages(updatedList);

      // Fire-and-forget sync user message to Firestore (truly non-blocking)
      if (!isNoDbMode) {
        setDoc(doc(db, 'sessions', targetSessionId, 'messages', userMsgId), {
          sessionId: targetSessionId,
          ownerId: effectiveUid,
          role: 'user',
          content: trimmed.slice(0, 8000),
          emotion: 'Tự nhiên',
          variants: [{ text: trimmed.slice(0, 8000), emotion: 'Tự nhiên', createdAt: Date.now() }],
          activeVariantIndex: 0,
          isHidden: Boolean(isHiddenMsg),
          createdAt: serverTimestamp(),
        })
          .then(() => {
            recordDbOperation({
              operation: OperationType.CREATE,
              path: msgPath,
              status: 'success',
              latencyMs: Math.round(performance.now() - t0),
              detail: 'Saved user message',
            });
          })
          .catch((fErr) => {
            console.warn('Firestore write user msg fallback:', fErr);
          });
      }

      const selectedStory = deriveStoryContext(updatedList);
      const historyForApi = updatedList.map((m) => ({
        role: m.role,
        content: getEffectiveMessageText(m),
      }));

      // Story ledger: derive the prior continuity state from the SELECTED variant of each
      // model message, in chronological order (future/abandoned variants and user text excluded).
      let priorStoryState = mergeStoryStates(historyForApi);
      let storyStateForRequest = formatStoryStateForPrompt(priorStoryState);

      // Transport only: strip <story_state> from the message history so the ledger reaches the
      // model solely through the formatted `storyState` system-prompt field (survives compaction).
      let transportHistory = historyForApi.map((m) => ({
        role: m.role,
        content: stripStoryStateFromText(m.content),
      }));

      const currentSess = sessions.find((s) => s.id === targetSessionId);
      const sessionChars: CharacterData[] = Array.isArray(currentSess?.characters)
        ? currentSess.characters
        : (currentSessionChars || []);

      // Luôn đọc cấu hình AI tươi mới nhất từ state & localStorage để không bao giờ bị dính config cũ
      let effectiveAiConfig: AiConfig = { ...userProfile.aiConfig };
      try {
        const savedProfile = getLocalItem('dayo_user_profile');
        if (savedProfile) {
          const parsed = JSON.parse(savedProfile);
          if (parsed.aiConfig) {
            effectiveAiConfig = { ...effectiveAiConfig, ...parsed.aiConfig };
          }
        }
        const savedStandaloneConfig = getLocalItem('dayo_ai_config');
        if (savedStandaloneConfig) {
          effectiveAiConfig = { ...effectiveAiConfig, ...JSON.parse(savedStandaloneConfig) };
        }
      } catch {}
      const persistedModel = getLocalItem('dayo_ai_model') || effectiveAiConfig.model || userProfile.aiConfig.model || DEFAULT_AI_CONFIG.model;
      if (persistedModel) {
        effectiveAiConfig.model = persistedModel.replace(/^req\//, '');
      }

      let currentProvider = (getLocalItem('dayo_ai_provider') as ApiProviderType) || effectiveAiConfig.provider || 'gemini';

      let poolKeys = (effectiveAiConfig.apiKeysPool || []).filter(
        (k) => k.isActive !== false && (!k.provider || k.provider === currentProvider)
      );
      let activeApiKey = (effectiveAiConfig.apiKey || '').trim() || (poolKeys[0]?.key || '').trim() || (currentProvider === 'gemini' ? getPersistedApiKey() : '');

      // Tự động nhận diện Stali CHỈ KHI key đang dùng bắt đầu bằng sk-stali-
      const allPoolKeys = effectiveAiConfig.apiKeysPool || [];
      if (activeApiKey.startsWith('sk-stali-')) {
        if (currentProvider !== 'stali') {
          currentProvider = 'stali';
          setLocalItem('dayo_ai_provider', 'stali');
        }
        poolKeys = allPoolKeys.filter(k => k.isActive !== false && (!k.provider || k.provider === 'stali' || String(k.key || '').startsWith('sk-stali-')));
      }

      effectiveAiConfig.provider = currentProvider;
      effectiveAiConfig.apiKey = activeApiKey;

      // [ĐÃ GỠ THEO YÊU CẦU] Lazy ledger repair: không tự gọi model để trích <story_state> nữa.
      // Thiếu sổ thì lượt đó được giữ nguyên văn, không sửa lại lịch sử.

      if (!activeApiKey && poolKeys.length === 0 && currentProvider !== 'gemini' && currentProvider !== 'agy') {
        setChatError({
          type: 'auth',
          badge: '401 Chưa Cấu Hình API Key',
          message: `Vui lòng mở Cấu hình AI và nhập API Key cho ${currentProvider.toUpperCase()} để bắt đầu trò chuyện.`,
          hint: 'Bấm biểu tượng Cờ lê ở góc trên bên phải để thêm API Key miễn phí.',
        });
        setIsAiConfigDrawerOpen(true);
        setGeneratingSessionId(null);
        return;
      }

      // Kiểm tra số dư ngân sách VND của user trước khi bắn request
      const estimatedCost = calculateVndCost(effectiveAiConfig?.model || '', null) || 500;
      if (budgetLimitVnd > 0 && budgetLimitVnd < estimatedCost) {
        setChatError({
          type: 'quota',
          badge: 'Hết Ngân Sách API',
          message: `Số dư ngân sách (${budgetLimitVnd.toLocaleString('vi-VN')} VND) không đủ để thực hiện lượt chat này (cần ~${estimatedCost.toLocaleString('vi-VN')} VND).`,
          hint: 'Vui lòng bấm vào số tiền VND trên thanh công cụ để nạp thêm hoặc mở rộng ngân sách.',
        });
        setIsQuotaModalOpen(true);
        setGeneratingSessionId(null);
        return;
      }

      // Trừ ngân sách VNĐ NGAY LẬP TỨC khi phát lệnh bắn request lên provider
      const modelForTurn = (effectiveAiConfig?.model || userProfile?.aiConfig?.model || 'claude-sonnet-5-5').replace(/^req\//, '');
      upfrontCost = calculateVndCost(modelForTurn, null, 1000) || 500;
      setLastTurnCostVnd(upfrontCost);
      setSessionCostVnd((prev) => {
        const next = (Number.isFinite(prev) ? prev : 0) + upfrontCost;
        try { localStorage.setItem('dayo_session_cost_vnd', String(next)); } catch {}
        return next;
      });
      setBudgetLimitVnd((prev) => {
        const currentBudget = (Number.isFinite(prev) && prev > 0) ? prev : 50000;
        const next = Math.max(0, currentBudget - upfrontCost);
        try { localStorage.setItem('dayo_budget_limit_vnd', String(next)); } catch {}
        return next;
      });
      console.info(`💸 [UPFRONT DEDUCT]: -${upfrontCost} VND for ${modelForTurn}`);

      startGeneratingTsRef.current = Date.now();

      aiMsgId = `msg_${Date.now()}_m`;
      const aiMsgPath = `sessions/${targetSessionId}/messages/${aiMsgId}`;
      const defaultSpeaker = sessionChars[0] ? sessionChars[0].name : 'AI';

      const aiVariant: MessageVariant = {
        text: '',
        emotion: 'Tự nhiên',
        createdAt: Date.now(),
      };
      const aiMsg: ChatMessageData = {
        id: aiMsgId,
        sessionId: targetSessionId,
        ownerId: effectiveUid,
        role: 'model',
        content: '',
        emotion: 'Tự nhiên',
        variants: [aiVariant],
        activeVariantIndex: 0,
        characterName: defaultSpeaker,
        createdAt: Date.now() as any,
      };
      setGuestMessagesMap((prev) => ({
        ...prev,
        [targetSessionId!]: [...(prev[targetSessionId!] || []), aiMsg],
      }));
      if (targetSessionId === activeSessionId) {
        setMessages((prev) => [...prev, aiMsg]);
      }

      isTimedOut = false;
      clearActiveAiTimers();
      timeoutTimerRef.current = setTimeout(() => {
        if (abortControllerRef.current === controller) {
          isTimedOut = true;
          controller.abort(new Error('AI phản hồi quá thời gian chờ.'));
        }
      }, 300000);

      // Dual Watchdog có chốt an toàn kiểm tra active controller
      hasReceivedFirstChunk = false;
      watchdogTimedOut = false;

      const resetWatchdog = (timeoutMs?: number) => {
        if (watchdogTimerRef.current) {
          clearTimeout(watchdogTimerRef.current);
          watchdogTimerRef.current = null;
        }
        const actualTimeout = typeof timeoutMs === 'number'
          ? timeoutMs
          : (hasReceivedFirstChunk ? 60000 : 120000);
        watchdogTimerRef.current = setTimeout(() => {
          if (abortControllerRef.current === controller) {
            watchdogTimedOut = true;
            controller.abort(new Error('AI tạm ngưng gửi dữ liệu quá thời gian chờ.'));
          }
        }, actualTimeout);
      };

      resetWatchdog(120000);

      let response: Response;
      accumulatedText = '';
      lastParsedUsage = null;
      const usageTotals = { prompt: 0, completion: 0, total: 0, cached: 0 };
      const roleplayMode = resolveRoleplayMode(
        currentSess?.storyMode,
        sessionChars,
        currentSess?.bareBones,
        scenarioSeed,
        historyForApi
      );
      const autoContinueEnabled = roleplayMode === 'roleplay' && effectiveAiConfig?.autoContinue !== false;
      let continuationCount = 0;
      // Set when the previous pass ended on a waiting beat, so the extra pass is asked to move the
      // scene forward instead of repeating the generic "keep writing" instruction.
      let continuationInstruction: string | null = null;
      // World Info is resolved once per player turn: every continuation of the same reply must
      // see the same lore and must not advance the sticky/cooldown clocks a second time.
      const loreTurn = computeLoreForTurn(
        sessionChars,
        transportHistory,
        currentSess?.loreState,
        (currentSess?.messageCount || 0) + 1
      );
      const promptChars = applyOpeningLine(sessionChars, currentSess?.openingLine);
      try {
        for (;;) {
        resetWatchdog(120000);
        const continuationHistory = continuationCount > 0
          ? [
              ...transportHistory,
              { role: 'assistant', content: splitStoryStateBlocks(accumulatedText).prose.trim() },
              { role: 'user', content: continuationInstruction ?? AUTO_CONTINUE_INSTRUCTION },
            ]
          : transportHistory;
        response = await fetchRoleplayStream({
          directorEnabled,
          stream: true,
          preConfigMode,
          pureRandom: isPureRandom,
          character: promptChars[0] || null,
          characters: promptChars,
          loreInjections: loreTurn.injections,
          sessionLore: selectedStory.notes,
          currentWorld: selectedStory.world,
          roleplayMode,
          bareBones: currentSess?.bareBones || [],
          scenarioStartSeed: scenarioSeed || undefined,
          userPersona: {
            personaName: activeSessionPersona.name,
            personaBio: activeSessionPersona.bio,
          },
          messages: continuationHistory,
          storyState: roleplayMode === 'roleplay' ? storyStateForRequest : undefined,
          promptPreset: roleplayMode === 'roleplay' ? getEffectiveRoleplayPreset(isPureRandom) : loadPromptPreset(),
          aiConfig: {
            ...effectiveAiConfig,
            provider: currentProvider,
            apiKey: activeApiKey,
            apiKeysPool: effectiveAiConfig.apiKeysPool || [],
            autoRotateKeys: effectiveAiConfig.autoRotateKeys !== false,
          },
        }, controller.signal);

        if (!workspaceActiveRef.current) return;
        if (!response.ok) {
          clearActiveAiTimers();
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `Lỗi phản hồi từ máy chủ AI (${response.status})`);
        }

        // Bắt và log toàn bộ RateLimit & Quota Headers từ Stali / AI Server
        try {
          const capturedRateLimit: Record<string, string> = {};
          response.headers.forEach((value, key) => {
            const k = key.toLowerCase();
            if (k.includes('ratelimit') || k.includes('limit') || k.includes('remaining') || k.includes('reset') || k.includes('usage') || k.includes('request-id')) {
              capturedRateLimit[k] = value;
            }
          });
          if (Object.keys(capturedRateLimit).length > 0) {
            console.info('📊 [STALI / API RATE LIMIT HEADERS]:', capturedRateLimit);
            setApiQuotaDebug((prev) => ({ ...prev, ...capturedRateLimit, updatedAt: Date.now() }));
          }
        } catch (hErr) {
          console.warn('Không đọc được response headers:', hErr);
        }

        if (response.body) {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let streamBuffer = '';
          let streamCompleted = false;
          lastParsedUsage = null;

          const processSendStreamLine = (trimmed: string) => {
            if (!trimmed || trimmed.startsWith(':')) return;
            if (trimmed === 'data: [DONE]' || trimmed === '[DONE]') {
              streamCompleted = true;
              return;
            }
            if (trimmed.startsWith('data: ')) {
              const rawData = trimmed.slice(6).trim();
              if (rawData === '[DONE]') {
                streamCompleted = true;
                return;
              }
              let parsed: any;
              try {
                parsed = JSON.parse(rawData);
              } catch {
                return;
              }
              if (parsed.error) {
                const errorMsg = typeof parsed.error === 'string' ? parsed.error : (parsed.error?.message || JSON.stringify(parsed.error));
                throw new Error(errorMsg);
              }

              // Nhận metadata rateLimit hoặc usage từ stream
              if (parsed.rateLimit && typeof parsed.rateLimit === 'object') {
                console.info('📊 [STALI / API RATE LIMIT EVENT]:', parsed.rateLimit);
                setApiQuotaDebug((prev) => ({ ...prev, ...parsed.rateLimit, updatedAt: Date.now() }));
              }
              if (parsed.usage && typeof parsed.usage === 'object') {
                lastParsedUsage = parsed.usage;
                if (typeof parsed.finishReason === 'string') lastFinishReason = parsed.finishReason;
                console.info('💰 [STALI / API TOKEN USAGE]:', parsed.usage);
                setApiUsageDebug(parsed.usage);
              }

              const deltaText = parsed.text || '';
              const heartbeatActive = parsed.heartbeat === true || Boolean(parsed.thought);

              // Reasoning from the provider is carried purely as a liveness heartbeat;
              // it must never be persisted or rendered as story/history content.
              if (heartbeatActive) {
                resetWatchdog(hasReceivedFirstChunk ? 60000 : 90000);
              }

              if (deltaText) {
                hasReceivedFirstChunk = true;
                resetWatchdog(60000);
                accumulatedText += deltaText;
              }

              if (deltaText) {
                const liveText = accumulatedText;
                if (isNoDbMode) {
                  setGuestMessagesMap((prev) => ({
                    ...prev,
                    [targetSessionId!]: (prev[targetSessionId!] || []).map((m) => m.id === aiMsgId
                      ? { ...m, content: liveText, variants: [{ ...(m.variants?.[0] || { emotion: 'Tự nhiên', createdAt: Date.now() }), text: liveText }] }
                      : m),
                  }));
                }
                setMessages((prev) =>
                  prev.map((m) =>
                    m && m.id === aiMsgId
                      ? {
                          ...m,
                          content: liveText,
                          variants: Array.isArray(m.variants) && m.variants[0]
                            ? [{ ...m.variants[0], text: liveText }]
                            : [{ text: liveText, emotion: 'Tự nhiên', createdAt: Date.now() }],
                        }
                      : m
                  )
                );
              }
            }
          };

          while (!streamCompleted) {
            const { done, value } = await reader.read();
            if (!workspaceActiveRef.current) return;
            if (done) break;

            const textChunk = decoder.decode(value, { stream: true });
            streamBuffer += textChunk;
            const lines = streamBuffer.split('\n');
            streamBuffer = lines.pop() || '';

            for (const line of lines) {
              processSendStreamLine(line.trim());
              if (streamCompleted) break;
            }
          }

          // BẮT BUỘC: Xả toàn bộ buffer SSE còn sót lại và decoder multibyte UTF-8 để không mất chữ cuối
          streamBuffer += decoder.decode();
          if (streamBuffer.trim()) {
            const remainingLines = streamBuffer.split('\n');
            for (const line of remainingLines) {
              processSendStreamLine(line.trim());
            }
            streamBuffer = '';
          }

          try { await reader.cancel(); } catch {}

          if (!accumulatedText.trim()) {
            throw new Error('AI không phản hồi dữ liệu (kết quả trả về trống hoặc bị chặn bởi bộ lọc an toàn). Vui lòng thử lại.');
          }
        } else {
          const fallbackData = await response.json();
          accumulatedText = fallbackData.reply || '';
          if (accumulatedText) {
            hasReceivedFirstChunk = true;
          }
        }

        // Accumulate billed usage from every attempt before deciding whether to continue.
        if (lastParsedUsage) {
          usageTotals.prompt += Number(lastParsedUsage.prompt_tokens ?? lastParsedUsage.input_tokens ?? 0) || 0;
          usageTotals.completion += Number(lastParsedUsage.completion_tokens ?? lastParsedUsage.output_tokens ?? 0) || 0;
          usageTotals.total += Number(lastParsedUsage.total_tokens ?? 0) || 0;
          usageTotals.cached += Number(lastParsedUsage.prompt_tokens_details?.cached_tokens ?? lastParsedUsage.cache_read_input_tokens ?? 0) || 0;
        }

        if (!autoContinueEnabled || continuationCount >= AUTO_CONTINUE_MAX) break;
        if (!workspaceActiveRef.current) break;
        const proseSoFar = splitStoryStateBlocks(accumulatedText).prose;
        const truncated = lastFinishReason === 'length' || lastFinishReason === 'max_tokens' || lastFinishReason === 'MAX_TOKENS';
        const passiveTail = needsForwardNudge(proseSoFar);
        if (!truncated && !passiveTail) break;
        if (passiveTail) console.info('[FORWARD NUDGE] reply ended on a waiting beat; continuing once');
        continuationCount += 1;
        continuationInstruction = passiveTail ? FORWARD_NUDGE_INSTRUCTION : AUTO_CONTINUE_INSTRUCTION;
        // Drop the finished turn's ledger so only the newest <story_state> survives on the message.
        accumulatedText = proseSoFar;
        }
      } finally {
        clearActiveAiTimers();
      }
      if (continuationCount > 0 && (usageTotals.prompt > 0 || usageTotals.completion > 0)) {
        lastParsedUsage = {
          prompt_tokens: usageTotals.prompt,
          completion_tokens: usageTotals.completion,
          total_tokens: usageTotals.total || (usageTotals.prompt + usageTotals.completion),
          prompt_tokens_details: { cached_tokens: usageTotals.cached },
        };
      }

      // [ĐÃ GỠ THEO YÊU CẦU] Corrective pass: không tự gọi model lần hai để viết lại lượt khi phát
      // hiện viết thay người chơi, bị safety filter hoặc thiếu <story_state>. Lượt đầu tiên được
      // giữ nguyên và chỉ ghi cảnh báo ra console.

      // Giữ trạng thái generating đến khối finally để đảm bảo cleanup hoàn tất.

      // [ĐÃ TẮT THEO YÊU CẦU] Quét sửa câu trả lời (repairStyleTics)

      // [ĐÃ TẮT THEO YÊU CẦU] Quét sửa rò rỉ kiến thức (knowledgeGuard)

      // Điều chỉnh phần chênh lệch nếu chi phí token thực tế lớn hơn phí tạm trừ ban đầu
      const currentModelName = effectiveAiConfig?.model || userProfile?.aiConfig?.model || 'claude-sonnet-5-5';
      const detailedCost = calculateDetailedModelCost(
        currentModelName,
        lastParsedUsage,
        messages,
        accumulatedText
      );
      const finalCostVnd = detailedCost.totalCostVnd;
      const diffVnd = finalCostVnd - upfrontCost;
      setLastTurnCostVnd(finalCostVnd);
      if (diffVnd !== 0) {
        setSessionCostVnd((prev) => {
          const next = Math.max(0, (Number.isFinite(prev) ? prev : 0) + diffVnd);
          try { localStorage.setItem('dayo_session_cost_vnd', String(next)); } catch {}
          return next;
        });
        setBudgetLimitVnd((prev) => {
          const currentBudget = (Number.isFinite(prev) && prev > 0) ? prev : 50000;
          const next = Math.max(0, currentBudget - diffVnd);
          try { localStorage.setItem('dayo_budget_limit_vnd', String(next)); } catch {}
          return next;
        });
      }

      const storyLedger = splitStoryStateBlocks(accumulatedText);
      const parsedStory = extractCleanStoryText(storyLedger.prose, defaultSpeaker);
      if (!workspaceActiveRef.current || (!isNoDbMode && auth.currentUser?.uid !== effectiveUid)) return;
      const aiReply = roleplayMode === 'roleplay'
        ? groundVisibleNarration(parsedStory.reply)
        : parsedStory.reply;
      if (!visibleStoryText(aiReply).trim()) throw new Error('AI returned no visible story text.');
      const aiEmotion = parsedStory.emotion || 'Tự nhiên';
      setCurrentEmotion(aiEmotion);

      // Story ledger: re-attach the model's exact, complete <story_state> blocks to the persisted
      // reply so continuity survives per-variant. Only explicit warning-severity signals surface a
      // toast (arrival/departure presence flips are informational) — never claim certainty.
      const persistedAiContent = storyLedger.blocks.length > 0
        ? `${aiReply}\n${storyLedger.blocks.join('\n')}`
        : aiReply;

      const messageVariants: MessageVariant[] = [
        { text: persistedAiContent, emotion: aiEmotion, createdAt: Date.now() },
      ];
      const continuityWarnings = checkStoryConsistency(accumulatedText, priorStoryState);
      if (continuityWarnings.some((w) => w.severity === 'warning')) {
        showToast('Possible continuity issue; review reply.', 'warning');
      }

      const tokenUsageData = {
        promptTokens: detailedCost.promptTokens,
        completionTokens: detailedCost.completionTokens,
        cachedTokens: detailedCost.cachedTokens,
        totalTokens: detailedCost.totalTokens,
        model: currentModelName,
      };

      // Cập nhật lại bản hoàn chỉnh sau khi stream xong
      setMessages((prev) =>
        prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                content: persistedAiContent,
                rawText: accumulatedText || persistedAiContent,
                emotion: aiEmotion,
                costVnd: finalCostVnd,
                tokenUsage: tokenUsageData,
                variants: messageVariants,
              }
            : m
        )
      );
      setGuestMessagesMap((prev) => {
        const list = prev[targetSessionId!] || [];
        const nextList = list.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                content: persistedAiContent,
                rawText: accumulatedText || persistedAiContent,
                emotion: aiEmotion,
                costVnd: finalCostVnd,
                tokenUsage: tokenUsageData,
                variants: messageVariants,
              }
            : m
        );
        const nextMap = {
          ...prev,
          [targetSessionId!]: nextList,
        };
        try {
        } catch {}
        return nextMap;
      });
      scrollToChatBottom('smooth');

      const extractedNotesInMsg = Array.from(accumulatedText.matchAll(/<note>([\s\S]*?)<\/note>/gi)).map((m) => m[1].trim());
      const newTraits: string[] = extractedNotesInMsg.length > 0 ? extractedNotesInMsg : [];
      const existingTraits = currentSess?.discoveredTraits || [];
      const mergedTraits = Array.from(new Set([...existingTraits, ...newTraits])).slice(-10);

      const storyMeta = extractStoryMetadata(accumulatedText);
      const mergedMemory = mergeMemoryItems(selectedStory.notes, storyMeta.notes);
      const mergedWorld = mergeWorld(selectedStory.world, storyMeta.world);

      const cleanPreview = aiReply
        .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
        .replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, '')
        .replace(/\*/g, '')
        .trim()
        .slice(0, 280);

      // Calculate current ledger turn index (Paper Sheet Architecture)
      const currentTurn = Math.floor((activeMessages.length + 1) / 2) + 1;

      // Local session title & preview update
      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                lastMessagePreview: cleanPreview,
                messageCount: Math.min(10000, updatedList.length + 1),
                discoveredTraits: mergedTraits,
                narrativeMemory: mergedMemory,
                currentWorld: mergedWorld,
                loreState: loreTurn.nextState,
                storyMode: roleplayMode,
              }
            : s
        )
      );

      // Save AI message and update session in Firestore (chạy nền bất đồng bộ, không bao giờ block UI hay giữ nút Generating)
      if (!isNoDbMode) {
        (async () => {
          try {
            await setDoc(doc(db, 'sessions', targetSessionId, 'messages', aiMsgId), {
              sessionId: targetSessionId,
              ownerId: effectiveUid,
              role: 'model',
              content: persistedAiContent,
              rawText: accumulatedText || persistedAiContent,
              emotion: aiEmotion,
              costVnd: finalCostVnd,
              tokenUsage: tokenUsageData,
              variants: messageVariants,
              activeVariantIndex: 0,
              characterName: parsedStory.speakerName || (sessionChars[0] ? sessionChars[0].name : 'AI'),
              turnIndex: currentTurn,
              createdAt: serverTimestamp(),
            });
            recordDbOperation({
              operation: OperationType.CREATE,
              path: aiMsgPath,
              status: 'success',
              latencyMs: Math.round(performance.now() - t0),
              detail: `Saved AI response (${aiEmotion})`,
            });
            const sessRef = doc(db, 'sessions', targetSessionId);
            const sessUpdatePayload: Record<string, any> = {
              lastMessagePreview: cleanPreview,
              messageCount: Math.min(10000, updatedList.length + 1),
              discoveredTraits: mergedTraits,
              narrativeMemory: mergedMemory,
              storyMode: roleplayMode,
              loreState: loreTurn.nextState,
              updatedAt: serverTimestamp(),
            };
            if (mergedWorld && Object.keys(mergedWorld).length > 0) {
              sessUpdatePayload.currentWorld = mergedWorld;
            }
            await updateDoc(sessRef, sessUpdatePayload);

            // Memory upkeep, fire-and-forget: the reply is already on screen, and a failure here
            // just means the next turn retries. Both jobs share one memory array and one write so
            // a summary cannot be overwritten by a digest computed from the older snapshot.
            void (async () => {
              try {
                const fullHistory = [
                  ...updatedList.map((m) => ({ role: m.role, content: getEffectiveMessageText(m) })),
                  { role: 'model', content: accumulatedText || persistedAiContent },
                ];
                let memory: string[] = Array.isArray(mergedMemory) ? [...mergedMemory] : [];
                let changed = false;

                // 1. Recap: once the thread passes the verbatim window, compress older turns.
                if (needsSummary(fullHistory.length, memory)) {
                  const throughIndex = fullHistory.length - DEFAULT_SUMMARY_WINDOW;
                  const previous = memory.find(
                    (item) => typeof item === 'string' && item.startsWith(SUMMARY_MARKER)
                  );
                  const recap = await summarizeHistory({
                    messages: fullHistory,
                    throughIndex,
                    previousSummary: previous,
                    config: effectiveAiConfig,
                  });
                  if (recap) {
                    memory = [
                      ...memory.filter(
                        (item) => !(typeof item === 'string' && item.startsWith(SUMMARY_MARKER))
                      ),
                      recap.summary,
                    ].slice(-40);
                    changed = true;
                    console.info('[SUMMARY] recap stored:', recap.summary.slice(0, 100));
                  }
                }

                // 2. Digest: one call every DIGEST_EVERY messages, carrying advisory next beats
                // with rough probabilities. Stored as a marked memory line, never as fact.
                if (needsDigest(fullHistory.length, memory)) {
                  const entry = await generateDigest({
                    messages: fullHistory,
                    throughTurn: currentTurn,
                    config: effectiveAiConfig,
                  });
                  if (entry) {
                    memory = [
                      ...memory.filter(
                        (item) => !(typeof item === 'string' && item.startsWith(DIGEST_MARKER))
                      ),
                      entry,
                    ].slice(-40);
                    changed = true;
                    console.info('[DIGEST] stored:', entry.slice(0, 100));
                  }
                }

                if (changed) {
                  await updateDoc(sessRef, { narrativeMemory: memory, updatedAt: serverTimestamp() });
                }
              } catch (memoryErr) {
                console.warn('[MEMORY] skipped:', memoryErr);
              }
            })();

            const safeSessionId = safeDocId(targetSessionId);

            const extractedThoughts = Array.from(aiReply.matchAll(/<thought>([\s\S]*?)<\/thought>/gi)).map((m: any) => m[1].trim());
            const extractedNotes = Array.from(aiReply.matchAll(/<note>([\s\S]*?)<\/note>/gi)).map((m: any) => m[1].trim());

            const charsToUpdate = sessionChars.length > 0 ? sessionChars : [{ id: 'ai_assistant', name: 'AI' }];
            for (const char of charsToUpdate) {
              const charId = safeDocId(char.id || 'ai_assistant');
              const charDocRef = doc(db, 'session_characters', `${safeSessionId}_${charId}`);

              const belongsToChar = (text: string) => sessionChars.length <= 1 || text.toLocaleLowerCase().startsWith(`${char.name.toLocaleLowerCase()}:`);
              const matchedThought = extractedThoughts.find(belongsToChar) || '';
              const matchedNotes = extractedNotes.filter(belongsToChar);

              const charUpdatePayload: Record<string, any> = {
                sessionId: targetSessionId,
                characterId: charId,
                name: char.name,
                updatedAt: serverTimestamp(),
              };

              if (matchedThought) {
                charUpdatePayload.thoughtsTimeline = arrayUnion({
                  turn: currentTurn,
                  thought: matchedThought,
                  timestamp: new Date().toISOString(),
                });
              }

              if (matchedNotes.length > 0) {
                charUpdatePayload.discoveredNotes = arrayUnion(...matchedNotes);
              }

              try {
                await setDoc(charDocRef, charUpdatePayload, { merge: true });
              } catch {
                // Optional timeline must not prevent saving the chat and its metadata.
                continue;
              }
              recordDbOperation({
                operation: OperationType.UPDATE,
                path: `session_characters/${safeSessionId}_${charId}`,
                status: 'success',
                latencyMs: 15,
                detail: `Character thoughts & notes updated (Turn ${currentTurn})`,
              });
            }

          } catch (fErr) {
            console.warn('Firestore write AI response fallback:', fErr);
          }
        })();
      }
    } catch (error: unknown) {
      if (!workspaceActiveRef.current) return;
      if (upfrontCost > 0 && !hasReceivedFirstChunk && !accumulatedText.trim()) {
        // Hoàn tiền tạm trừ upfrontCost vì AI chưa sinh được chữ nào
        setSessionCostVnd((prev) => {
          const next = Math.max(0, (Number.isFinite(prev) ? prev : 0) - upfrontCost);
          try { localStorage.setItem('dayo_session_cost_vnd', String(next)); } catch {}
          return next;
        });
        setBudgetLimitVnd((prev) => {
          const currentBudget = (Number.isFinite(prev) && prev > 0) ? prev : 50000;
          const next = currentBudget + upfrontCost;
          try { localStorage.setItem('dayo_budget_limit_vnd', String(next)); } catch {}
          return next;
        });
        setLastTurnCostVnd(0);

      }
      if (aiMsgId && targetSessionId) {
        setMessages((prev) => prev.filter((m) => m.id !== aiMsgId));
        setGuestMessagesMap((prev) => {
          const list = prev[targetSessionId!] || [];
          return {
            ...prev,
            [targetSessionId!]: list.filter((m) => m.id !== aiMsgId),
          };
        });
      }
      if (isUserInitiatedAbortRef.current) {
        setChatError({
          type: 'aborted',
          badge: 'Đã dừng',
          message: 'Đã dừng phản hồi AI theo yêu cầu của bạn.',
          hint: 'Bạn có thể tiếp tục trò chuyện hoặc gửi tin nhắn mới bất kỳ lúc nào.',
        });
      } else if (watchdogTimedOut && abortControllerRef.current === controller) {
        if (!hasReceivedFirstChunk) {
          setChatError({
            type: 'demand',
            badge: 'Không phản hồi',
            message: 'AI không phản hồi sau 120 giây (quá thời gian chờ). Vui lòng thử lại hoặc chọn model khác.',
            hint: 'Bạn có thể bấm Tạo lại câu trả lời hoặc kiểm tra lại đường truyền mạng.',
          });
        } else {
          setChatError({
            type: 'network',
            badge: 'Đứt kết nối giữa chừng',
            message: 'AI bị dừng gửi dữ liệu quá 60 giây (nghẽn mạng hoặc hết hạn mức token).',
            hint: 'Bạn có thể bấm nút "Viết tiếp" trên tin nhắn để AI viết nối tiếp phần còn dang dở.',
          });
        }
      } else if (isTimedOut && abortControllerRef.current === controller) {
        setChatError({
          type: 'network',
          badge: 'Hết thời gian chờ (Timeout)',
          message: 'AI mất quá 3 phút để xử lý nên kết nối tạm ngắt.',
          hint: 'Bạn có thể bấm Tạo lại câu trả lời hoặc kiểm tra lại đường truyền mạng.',
        });
      } else {
        setChatError(classifyAiError(error));
      }
    } finally {
      clearActiveAiTimers();
      setGeneratingSessionId(null);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const handleTriggerScenarioStart = (customScenario?: string) => {
    setIsScenarioStartModalOpen(false);
    setScenarioStartInput('');

    const { cleanSeed, displayMessage } = buildLogicalScenarioStartMessage(
      customScenario ?? scenarioStartInput,
      {
        category: scenarioCategory,
        characterName: activeCharacter?.name,
      },
    );
    handleSendMessage(undefined, displayMessage, cleanSeed, false);
  };

  // --- QUẢN LÝ TIN NHẮN: XÓA (DOUBLE CLICK), SỬA, REGENERATE, COPY ---
  const refreshEditedStory = (sessionId: string, nextMessages: ChatMessageData[], storyMode?: ChatSessionData['storyMode']) => {
    const { notes, world } = deriveStoryContext(nextMessages);
    const lastMessage = nextMessages.at(-1);
    setSessions((previous) => previous.map((session) => session.id === sessionId ? {
      ...session,
      narrativeMemory: notes,
      discoveredTraits: notes.slice(-10),
      currentWorld: world,
      loreState: undefined,
      storyMode: storyMode ?? session.storyMode,
      messageCount: nextMessages.length,
      lastMessagePreview: lastMessage ? visibleStoryText(getEffectiveMessageText(lastMessage)).slice(0, 150) : '',
    } : session));
  };

  const executeDeleteMessage = async (msgId: string) => {
    if (!activeSessionId || generatingSessionId === activeSessionId) return;
    setDeleteConfirmMsgId(null);
    if (deleteTimeoutRef.current) {
      clearTimeout(deleteTimeoutRef.current);
      deleteTimeoutRef.current = null;
    }

    // 1. Cập nhật state local ngay
    setGuestMessagesMap((prev) => {
      const currentList = prev[activeSessionId] || [];
      return {
        ...prev,
        [activeSessionId]: currentList.filter((m) => m.id !== msgId),
      };
    });
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    refreshEditedStory(activeSessionId, activeMessages.filter((m) => m.id !== msgId));

    // 2. Xóa khỏi Firestore
    if (isNoDbMode) return;
    try {
      await deleteDoc(doc(db, 'sessions', activeSessionId, 'messages', msgId));
      recordDbOperation({
        operation: OperationType.DELETE,
        path: `sessions/${activeSessionId}/messages/${msgId}`,
        status: 'success',
        latencyMs: 5,
        detail: 'Deleted chat message',
      });
    } catch (err) {
      console.warn('Delete message from firestore err:', err);
    }
  };

  const executeDeleteFromHereDown = async (msgId: string) => {
    if (!activeSessionId || generatingSessionId === activeSessionId) return;
    setDeleteFromHereConfirmId(null);

    const currentList = guestMessagesMap[activeSessionId] || activeMessages;
    const targetIndex = currentList.findIndex((m) => m.id === msgId);
    if (targetIndex === -1) return;

    const messagesToDelete = currentList.slice(targetIndex);
    const messagesToKeep = currentList.slice(0, targetIndex);

    // 1. Cập nhật state local ngay lập tức
    setGuestMessagesMap((prev) => ({
      ...prev,
      [activeSessionId]: messagesToKeep,
    }));
    setMessages(messagesToKeep);

    const lastMsg = messagesToKeep[messagesToKeep.length - 1];
    const preview = lastMsg ? getEffectiveMessageText(lastMsg).slice(0, 150) : '';
    refreshEditedStory(activeSessionId, messagesToKeep);

    // 2. Xóa hàng loạt khỏi Firestore (nếu không phải chế độ No-DB)
    if (!isNoDbMode) {
      try {
        const batchPromises = messagesToDelete.map((m) =>
          deleteDoc(doc(db, 'sessions', activeSessionId, 'messages', m.id)).catch(() => {})
        );
        await Promise.all(batchPromises);
        await updateDoc(doc(db, 'sessions', activeSessionId), {
          lastMessagePreview: preview,
          messageCount: messagesToKeep.length,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        showToast(`Đã xóa ${messagesToDelete.length} tin nhắn từ vị trí này xuống hết.`, 'info');
      } catch (err) {
        console.warn('Delete messages downwards err:', err);
      }
    } else {
      showToast(`Đã xóa ${messagesToDelete.length} tin nhắn từ vị trí này xuống hết.`, 'info');
    }
  };

  const handleDeleteMessageClick = (msgId: string) => {
    if (deleteConfirmMsgId === msgId) {
      if (deleteTimeoutRef.current) clearTimeout(deleteTimeoutRef.current);
      setDeleteConfirmMsgId(null);
      executeDeleteMessage(msgId);
    } else {
      setDeleteConfirmMsgId(msgId);
      if (deleteTimeoutRef.current) clearTimeout(deleteTimeoutRef.current);
      deleteTimeoutRef.current = setTimeout(() => {
        setDeleteConfirmMsgId(null);
      }, 2500);
    }
  };

  const handleStartEditMessage = (msg: ChatMessageData) => {
    setEditingMsgId(msg.id);
    setEditingMsgContent(visibleStoryText(getEffectiveMessageText(msg)));
  };

  const handleSaveEditMessage = async (msgId: string) => {
    if (!activeSessionId || generatingSessionId === activeSessionId) return;
    const trimmed = editingMsgContent.trim();
    if (!trimmed) {
      showToast('Nội dung tin nhắn không được để trống.', 'warning');
      return;
    }

    const currentList = guestMessagesMap[activeSessionId] || activeMessages;
    const targetMsg = currentList.find((m) => m.id === msgId);
    if (!targetMsg) return;

    const currentVariants = Array.isArray(targetMsg.variants) && targetMsg.variants.length > 0
      ? targetMsg.variants
      : [{ text: targetMsg.content, emotion: targetMsg.emotion }];
    const activeIdx = Math.max(0, Math.min(currentVariants.length - 1, targetMsg.activeVariantIndex || 0));
    const updatedVariants = currentVariants.map((v, i) =>
      i === activeIdx ? { text: trimmed, emotion: v.emotion } : v
    );

    // 1. Cập nhật state local
    setGuestMessagesMap((prev) => {
      const list = prev[activeSessionId] || [];
      return {
        ...prev,
        [activeSessionId]: list.map((m) =>
          m.id === msgId ? { ...m, content: trimmed, rawText: trimmed, variants: updatedVariants } : m
        ),
      };
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, content: trimmed, rawText: trimmed, variants: updatedVariants } : m))
    );
    refreshEditedStory(activeSessionId, currentList.map((message) => message.id === msgId
      ? { ...message, content: trimmed, rawText: trimmed, variants: updatedVariants }
      : message));
    setEditingMsgId(null);

    // 2. Cập nhật Firestore (dùng setDoc merge để an toàn nếu doc chưa tồn tại)
    if (isNoDbMode) return;
    try {
      await setDoc(
        doc(db, 'sessions', activeSessionId, 'messages', msgId),
        {
          content: trimmed,
          variants: updatedVariants,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      console.warn('Update message content err:', err);
    }
  };

  const handleSwitchMessageVariant = async (msgId: string, delta: -1 | 1) => {
    if (!activeSessionId || generatingSessionId === activeSessionId) return;
    const currentList = guestMessagesMap[activeSessionId] || activeMessages;
    const targetMsg = currentList.find((m) => m.id === msgId);
    if (!targetMsg || !Array.isArray(targetMsg.variants) || targetMsg.variants.length <= 1) return;
    const currentIdx = Math.max(0, Math.min(targetMsg.variants.length - 1, targetMsg.activeVariantIndex || 0));
    const nextIdx = (currentIdx + delta + targetMsg.variants.length) % targetMsg.variants.length;
    const chosen = targetMsg.variants[nextIdx];
    if (!chosen) return;

    const updatedMsg: ChatMessageData = {
      ...targetMsg,
      activeVariantIndex: nextIdx,
      content: chosen.text,
      emotion: chosen.emotion || targetMsg.emotion || 'Tự nhiên',
    };
    const nextList = currentList.map((m) => (m.id === msgId ? updatedMsg : m));
    setGuestMessagesMap((prev) => ({ ...prev, [activeSessionId]: nextList }));
    setMessages(nextList);
    refreshEditedStory(activeSessionId, nextList);

    if (!isNoDbMode) {
      try {
        await setDoc(
          doc(db, 'sessions', activeSessionId, 'messages', msgId),
          {
            activeVariantIndex: nextIdx,
            content: chosen.text,
            emotion: updatedMsg.emotion,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        console.warn('Switch variant err:', err);
      }
    }
  };

  const handleRegenerateMessage = async (targetMsgId: string, scenarioSeed?: string) => {
    if (!activeSessionId || isGenerating || abortControllerRef.current) return;

    // Ưu tiên activeMessages đang hiển thị trên màn hình
    const currentList = (activeMessages && activeMessages.length > 0)
      ? activeMessages
      : (guestMessagesMap[activeSessionId] || []);
    const targetIdx = currentList.findIndex((m) => m.id === targetMsgId);
    if (targetIdx === -1) return;

    const targetMsg = currentList[targetIdx];
    let historyBefore: ChatMessageData[] = [];
    let afterMsgs: ChatMessageData[] = [];
    let isRegeneratingExistingModelMsg = false;
    let targetModelMsg: ChatMessageData | null = null;

    if (targetMsg.role === 'model') {
      // Regenerate trực tiếp trên tin nhắn Model: giữ lại toàn bộ lịch sử trước tin nhắn này (bao gồm tin nhắn User liền trước)
      historyBefore = currentList.slice(0, targetIdx);
      targetModelMsg = targetMsg;
      isRegeneratingExistingModelMsg = true;
      // Bảo tồn các tin nhắn phía sau (nếu có), tuyệt đối không xóa tin nhắn của người dùng
      afterMsgs = currentList.slice(targetIdx + 1);
    } else {
      // Regenerate từ tin nhắn User: lấy lịch sử gồm cả tin nhắn User này
      historyBefore = currentList.slice(0, targetIdx + 1);
      if (targetIdx + 1 < currentList.length && currentList[targetIdx + 1]?.role === 'model') {
        targetModelMsg = currentList[targetIdx + 1];
        isRegeneratingExistingModelMsg = true;
        afterMsgs = currentList.slice(targetIdx + 2);
      } else {
        afterMsgs = currentList.slice(targetIdx + 1);
      }
    }

    if (historyBefore.length === 0) {
      showToast('Không có nội dung tin nhắn trước đó để AI tạo lại.', 'warning');
      return;
    }

    // Danh sách cơ sở hiển thị trong lúc chờ AI phản hồi: giữ nguyên toàn bộ tin nhắn User và Model
    const baseList = isRegeneratingExistingModelMsg && targetModelMsg
      ? [...historyBefore, targetModelMsg, ...afterMsgs]
      : [...historyBefore, ...afterMsgs];

    setGuestMessagesMap((prev) => ({
      ...prev,
      [activeSessionId]: baseList,
    }));
    setMessages(baseList);

    // Luôn đọc cấu hình AI tươi mới nhất từ state & localStorage khi bấm Regenerate
    let effectiveAiConfig: AiConfig = { ...userProfile.aiConfig };
    try {
      const savedProfile = getLocalItem('dayo_user_profile');
      if (savedProfile) {
        const parsed = JSON.parse(savedProfile);
        if (parsed.aiConfig) {
          effectiveAiConfig = { ...effectiveAiConfig, ...parsed.aiConfig };
        }
      }
      const savedStandaloneConfig = getLocalItem('dayo_ai_config');
      if (savedStandaloneConfig) {
        effectiveAiConfig = { ...effectiveAiConfig, ...JSON.parse(savedStandaloneConfig) };
      }
    } catch {}
    const persistedModel = getLocalItem('dayo_ai_model') || effectiveAiConfig.model || userProfile.aiConfig.model || DEFAULT_AI_CONFIG.model;
    if (persistedModel) {
      effectiveAiConfig.model = persistedModel.replace(/^req\//, '');
    }

    let currentProvider = (getLocalItem('dayo_ai_provider') as ApiProviderType) || effectiveAiConfig.provider || 'gemini';

    let poolKeys = (effectiveAiConfig.apiKeysPool || []).filter(
      (k) => k.isActive !== false && (!k.provider || k.provider === currentProvider)
    );
    let activeApiKey = (effectiveAiConfig.apiKey || '').trim() || (poolKeys[0]?.key || '').trim() || (currentProvider === 'gemini' ? getPersistedApiKey() : '');

    // Tự động nhận diện Stali CHỈ KHI key đang dùng bắt đầu bằng sk-stali-
    const allPoolKeys = effectiveAiConfig.apiKeysPool || [];
    if (activeApiKey.startsWith('sk-stali-')) {
      if (currentProvider !== 'stali') {
        currentProvider = 'stali';
        setLocalItem('dayo_ai_provider', 'stali');
      }
      poolKeys = allPoolKeys.filter(k => k.isActive !== false && (!k.provider || k.provider === 'stali' || String(k.key || '').startsWith('sk-stali-')));
    }

    effectiveAiConfig.provider = currentProvider;
    effectiveAiConfig.apiKey = activeApiKey;

    if (!activeApiKey && poolKeys.length === 0 && currentProvider !== 'gemini' && currentProvider !== 'agy') {
      setChatError({
        type: 'auth',
        badge: '401 Chưa Cấu Hình API Key',
        message: `Vui lòng mở Cấu hình AI và nhập API Key cho ${currentProvider.toUpperCase()} để tạo lại phản hồi.`,
        hint: 'Bấm biểu tượng Cờ lê ở góc trên bên phải để thêm API Key miễn phí.',
      });
      setIsAiConfigDrawerOpen(true);
      return;
    }

    // Kiểm tra số dư ngân sách VND của user trước khi bắn request
    const estimatedCost = calculateVndCost(effectiveAiConfig?.model || '', null) || 500;
    if (budgetLimitVnd > 0 && budgetLimitVnd < estimatedCost) {
      setChatError({
        type: 'quota',
        badge: 'Hết Ngân Sách API',
        message: `Số dư ngân sách (${budgetLimitVnd.toLocaleString('vi-VN')} VND) không đủ để tạo lại phản hồi (cần ~${estimatedCost.toLocaleString('vi-VN')} VND).`,
        hint: 'Vui lòng bấm vào số tiền VND trên thanh công cụ để nạp thêm hoặc mở rộng ngân sách.',
      });
      setIsQuotaModalOpen(true);
      return;
    }

    // Kích hoạt sinh câu trả lời mới
    setChatError(null);
    clearActiveAiTimers();
    setGeneratingSessionId(activeSessionId);
    let accumulatedText = '';
    let hasReceivedFirstChunk = false;
    let watchdogTimedOut = false;
    let isTimedOut = false;
    let lastParsedUsage: any = null;
    let upfrontCost = 0;
    const controller = new AbortController();
    isUserInitiatedAbortRef.current = false;
    abortControllerRef.current = controller;

    try {
      const historyForApi = historyBefore.map((m) => ({
        role: m.role,
        content: getEffectiveMessageText(m),
      }));

      // Story ledger: prior state from SELECTED variants of messages before the target,
      // excluding the (abandoned) variant being regenerated and any future messages.
      const priorStoryState = mergeStoryStates(historyForApi);
      const storyStateForRequest = formatStoryStateForPrompt(priorStoryState);

      // Transport only: strip <story_state> from the message history so the ledger reaches the
      // model solely through the formatted `storyState` system-prompt field (survives compaction).
      const transportHistory = historyForApi.map((m) => ({
        role: m.role,
        content: stripStoryStateFromText(m.content),
      }));

      const currentSess = sessions.find((s) => s.id === activeSessionId);
      const sessionChars: CharacterData[] = Array.isArray(currentSess?.characters)
        ? currentSess.characters
        : (currentSessionChars || []);

      // Trừ ngân sách VNĐ NGAY LẬP TỨC khi phát lệnh bắn request lên provider
      const modelForTurn = (effectiveAiConfig?.model || userProfile?.aiConfig?.model || 'claude-sonnet-5-5').replace(/^req\//, '');
      upfrontCost = calculateVndCost(modelForTurn, null, 1000) || 500;
      setLastTurnCostVnd(upfrontCost);
      setSessionCostVnd((prev) => {
        const next = (Number.isFinite(prev) ? prev : 0) + upfrontCost;
        try { localStorage.setItem('dayo_session_cost_vnd', String(next)); } catch {}
        return next;
      });
      setBudgetLimitVnd((prev) => {
        const currentBudget = (Number.isFinite(prev) && prev > 0) ? prev : 50000;
        const next = Math.max(0, currentBudget - upfrontCost);
        try { localStorage.setItem('dayo_budget_limit_vnd', String(next)); } catch {}
        return next;
      });
      console.info(`💸 [UPFRONT DEDUCT]: -${upfrontCost} VND for ${modelForTurn}`);

      startGeneratingTsRef.current = Date.now();

      isTimedOut = false;
      clearActiveAiTimers();
      timeoutTimerRef.current = setTimeout(() => {
        if (abortControllerRef.current === controller) {
          isTimedOut = true;
          controller.abort(new Error('AI phản hồi quá thời gian chờ.'));
        }
      }, 300000);

      // Dual Watchdog khi Regenerate có chốt an toàn
      hasReceivedFirstChunk = false;
      watchdogTimedOut = false;

      const resetWatchdog = (timeoutMs?: number) => {
        if (watchdogTimerRef.current) {
          clearTimeout(watchdogTimerRef.current);
          watchdogTimerRef.current = null;
        }
        const actualTimeout = typeof timeoutMs === 'number'
          ? timeoutMs
          : (hasReceivedFirstChunk ? 60000 : 120000);
        watchdogTimerRef.current = setTimeout(() => {
          if (abortControllerRef.current === controller) {
            watchdogTimedOut = true;
            controller.abort(new Error('AI tạm ngưng gửi dữ liệu quá thời gian chờ.'));
          }
        }, actualTimeout);
      };

      resetWatchdog(120000);

      let response: Response;
      accumulatedText = '';
      lastParsedUsage = null;
      const roleplayMode = resolveRoleplayMode(
        currentSess?.storyMode,
        sessionChars,
        currentSess?.bareBones,
        scenarioSeed,
        historyForApi
      );

      // Thiết lập hiển thị variant mới ngay lập tức để stream
      const { notes: requestMemory, world: requestWorld } = deriveStoryContext(historyBefore);
      let updatedVariants: MessageVariant[] = [];
      let newActiveIndex = 0;
      let newAiMsgId = `msg_${Date.now()}_m`;

      // Same World Info pass as a normal turn, resolved against the history the regenerated
      // reply is allowed to see.
      const loreTurn = computeLoreForTurn(
        sessionChars,
        historyForApi,
        undefined,
        historyForApi.length
      );
      const promptChars = applyOpeningLine(sessionChars, currentSess?.openingLine);

      let rejectedVariants: string[] = [];
      if (isRegeneratingExistingModelMsg && targetModelMsg) {
        const existingVariants: MessageVariant[] = Array.isArray(targetModelMsg.variants) && targetModelMsg.variants.length > 0
          ? targetModelMsg.variants
          : [{ text: targetModelMsg.content, emotion: targetModelMsg.emotion }];
        rejectedVariants = existingVariants
          .map((v) => String(v?.text || '').trim())
          .filter(Boolean);

        const newVariant: MessageVariant = {
          text: '',
          emotion: 'Tự nhiên',
          createdAt: Date.now(),
        };
        updatedVariants = [...existingVariants, newVariant];
        newActiveIndex = updatedVariants.length - 1;

        const updatedModelMsg: ChatMessageData = {
          ...targetModelMsg,
          variants: updatedVariants,
          activeVariantIndex: newActiveIndex,
          content: '',
        };
        const liveList = [...historyBefore, updatedModelMsg, ...afterMsgs];
        setGuestMessagesMap((prev) => ({ ...prev, [activeSessionId]: liveList }));
        setMessages(liveList);
      } else {
        const initialVariant: MessageVariant = {
          text: '',
          emotion: 'Tự nhiên',
          createdAt: Date.now(),
        };
        const initialMsg: ChatMessageData = {
          id: newAiMsgId,
          sessionId: activeSessionId,
          ownerId: effectiveUid,
          role: 'model',
          content: '',
          emotion: 'Tự nhiên',
          variants: [initialVariant],
          activeVariantIndex: 0,
          characterName: sessionChars[0] ? sessionChars[0].name : 'AI',
          createdAt: Date.now() as any,
        };
        const liveList = [...historyBefore, initialMsg, ...afterMsgs];
        setGuestMessagesMap((prev) => ({ ...prev, [activeSessionId]: liveList }));
        setMessages(liveList);
      }

      const regenNonce = Date.now() + Math.floor(Math.random() * 1_000_000) + rejectedVariants.length * 7919;
      let effectiveScenarioSeed = scenarioSeed;
      let effectiveTransportHistory = transportHistory;
      if (
        transportHistory.length === 1 &&
        transportHistory[0]?.role === 'user' &&
        transportHistory[0].content.includes('[KHỞI TẠO TÌNH HUỐNG HỢP LOGIC') &&
        transportHistory[0].content.includes('Tiền đề trước cảnh:') &&
        transportHistory[0].content.includes('Hiện trường:') &&
        transportHistory[0].content.includes('Vướng mắc mở:')
      ) {
        const freshScenario = buildLogicalScenarioStartMessage('', {
          category: scenarioCategory,
          characterName: activeCharacter?.name,
        });
        effectiveScenarioSeed = freshScenario.cleanSeed;
        effectiveTransportHistory = [{ ...transportHistory[0], content: freshScenario.displayMessage }];
      }

      try {
        response = await fetchRoleplayStream({
          directorEnabled,
          stream: true,
          preConfigMode,
          pureRandom: isPureRandom,
          character: promptChars[0] || null,
          characters: promptChars,
          loreInjections: loreTurn.injections,
          sessionLore: requestMemory,
          currentWorld: requestWorld,
          roleplayMode,
          bareBones: currentSess?.bareBones || [],
          scenarioStartSeed: effectiveScenarioSeed || undefined,
          userPersona: {
            personaName: activeSessionPersona.name,
            personaBio: activeSessionPersona.bio,
          },
          messages: effectiveTransportHistory,
          storyState: roleplayMode === 'roleplay' ? storyStateForRequest : undefined,
          promptPreset: roleplayMode === 'roleplay' ? getEffectiveRoleplayPreset(isPureRandom) : loadPromptPreset(),
          regenNonce,
          rejectedVariants,
          aiConfig: {
            ...effectiveAiConfig,
            provider: currentProvider,
            apiKey: activeApiKey,
            apiKeysPool: effectiveAiConfig.apiKeysPool || [],
            autoRotateKeys: effectiveAiConfig.autoRotateKeys !== false,
          },
        }, controller.signal);

        if (!workspaceActiveRef.current) return;
        if (!response.ok) {
          clearActiveAiTimers();
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData.error || `Lỗi phản hồi từ máy chủ AI (${response.status})`);
        }

        // Bắt và log toàn bộ RateLimit & Quota Headers từ Stali / AI Server
        try {
          const capturedRateLimit: Record<string, string> = {};
          response.headers.forEach((value, key) => {
            const k = key.toLowerCase();
            if (k.includes('ratelimit') || k.includes('limit') || k.includes('remaining') || k.includes('reset') || k.includes('usage') || k.includes('request-id')) {
              capturedRateLimit[k] = value;
            }
          });
          if (Object.keys(capturedRateLimit).length > 0) {
            console.info('📊 [STALI / API RATE LIMIT HEADERS]:', capturedRateLimit);
            setApiQuotaDebug((prev) => ({ ...prev, ...capturedRateLimit, updatedAt: Date.now() }));
          }
        } catch (hErr) {
          console.warn('Không đọc được response headers:', hErr);
        }

        if (response.body) {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let streamBuffer = '';
          let streamCompleted = false;
          lastParsedUsage = null;

          const processRegenStreamLine = (trimmed: string) => {
            if (!trimmed || trimmed.startsWith(':')) return;
            if (trimmed === 'data: [DONE]' || trimmed === '[DONE]') {
              streamCompleted = true;
              return;
            }
            if (trimmed.startsWith('data: ')) {
              const rawData = trimmed.slice(6).trim();
              if (rawData === '[DONE]') {
                streamCompleted = true;
                return;
              }
              let parsed: any;
              try {
                parsed = JSON.parse(rawData);
              } catch {
                return;
              }
              if (parsed.error) {
                const errorMsg = typeof parsed.error === 'string' ? parsed.error : (parsed.error?.message || JSON.stringify(parsed.error));
                throw new Error(errorMsg);
              }

              // Nhận metadata rateLimit hoặc usage từ stream
              if (parsed.rateLimit && typeof parsed.rateLimit === 'object') {
                console.info('📊 [STALI / API RATE LIMIT EVENT]:', parsed.rateLimit);
                setApiQuotaDebug((prev) => ({ ...prev, ...parsed.rateLimit, updatedAt: Date.now() }));
              }
              if (parsed.usage && typeof parsed.usage === 'object') {
                lastParsedUsage = parsed.usage;
                console.info('💰 [STALI / API TOKEN USAGE]:', parsed.usage);
                setApiUsageDebug(parsed.usage);
              }

              const deltaText = parsed.text || '';
              const heartbeatActive = parsed.heartbeat === true || Boolean(parsed.thought);

              if (heartbeatActive) {
                resetWatchdog(hasReceivedFirstChunk ? 60000 : 90000);
              }

              if (deltaText) {
                hasReceivedFirstChunk = true;
                resetWatchdog(60000);
                accumulatedText += deltaText;
              }

              if (deltaText) {
                const liveText = accumulatedText;
                if (isRegeneratingExistingModelMsg && targetModelMsg) {
                  const applyLiveVariant = (list: ChatMessageData[]) =>
                    list.map((m) =>
                      m && m.id === targetModelMsg.id
                        ? {
                            ...m,
                            content: liveText,
                            activeVariantIndex: newActiveIndex,
                            variants: Array.isArray(m.variants)
                              ? m.variants.map((v, idx) =>
                                  idx === newActiveIndex ? { ...v, text: liveText } : v
                                )
                              : [{ text: liveText, emotion: 'Tự nhiên', createdAt: Date.now() }],
                          }
                        : m
                    );
                  setMessages(applyLiveVariant);
                  setGuestMessagesMap((prev) => ({
                    ...prev,
                    [activeSessionId]: applyLiveVariant(prev[activeSessionId] || []),
                  }));
                } else {
                  const applyLiveNew = (list: ChatMessageData[]) =>
                    list.map((m) =>
                      m && m.id === newAiMsgId
                        ? {
                            ...m,
                            content: liveText,
                            variants: Array.isArray(m.variants) && m.variants[0]
                              ? [{ ...m.variants[0], text: liveText }]
                              : [{ text: liveText, emotion: 'Tự nhiên', createdAt: Date.now() }],
                          }
                        : m
                    );
                  setMessages(applyLiveNew);
                  setGuestMessagesMap((prev) => ({
                    ...prev,
                    [activeSessionId]: applyLiveNew(prev[activeSessionId] || []),
                  }));
                }
              }
            }
          };

          while (!streamCompleted) {
            const { done, value } = await reader.read();
            if (!workspaceActiveRef.current) return;
            if (done) break;

            const textChunk = decoder.decode(value, { stream: true });
            streamBuffer += textChunk;
            const lines = streamBuffer.split('\n');
            streamBuffer = lines.pop() || '';

            for (const line of lines) {
              processRegenStreamLine(line.trim());
              if (streamCompleted) break;
            }
          }

          // BẮT BUỘC: Xả toàn bộ buffer SSE còn sót lại và decoder multibyte UTF-8 để không mất chữ cuối
          streamBuffer += decoder.decode();
          if (streamBuffer.trim()) {
            const remainingLines = streamBuffer.split('\n');
            for (const line of remainingLines) {
              processRegenStreamLine(line.trim());
            }
            streamBuffer = '';
          }

          try { await reader.cancel(); } catch {}

          if (!accumulatedText.trim()) {
            throw new Error('AI không phản hồi dữ liệu (kết quả trả về trống hoặc bị chặn bởi bộ lọc an toàn). Vui lòng thử lại.');
          }
        } else {
          const fallbackData = await response.json();
          accumulatedText = fallbackData.reply || '';
          if (accumulatedText) {
            hasReceivedFirstChunk = true;
          }
        }
      } finally {
        clearActiveAiTimers();
      }

      // Giữ trạng thái generating đến khối finally để đảm bảo cleanup hoàn tất.

      // [ĐÃ TẮT THEO YÊU CẦU] Quét sửa câu trả lời (repairStyleTics)

      // [ĐÃ TẮT THEO YÊU CẦU] Quét sửa rò rỉ kiến thức (knowledgeGuard)

      // Điều chỉnh phần chênh lệch nếu chi phí token thực tế lớn hơn phí tạm trừ ban đầu
      const currentModelName = effectiveAiConfig?.model || userProfile?.aiConfig?.model || 'claude-sonnet-5-5';
      const detailedCost = calculateDetailedModelCost(
        currentModelName,
        lastParsedUsage,
        historyBefore,
        accumulatedText
      );
      const finalCostVnd = detailedCost.totalCostVnd;
      const diffVnd = finalCostVnd - upfrontCost;
      setLastTurnCostVnd(finalCostVnd);
      if (diffVnd !== 0) {
        setSessionCostVnd((prev) => {
          const next = Math.max(0, (Number.isFinite(prev) ? prev : 0) + diffVnd);
          try { localStorage.setItem('dayo_session_cost_vnd', String(next)); } catch {}
          return next;
        });
        setBudgetLimitVnd((prev) => {
          const currentBudget = (Number.isFinite(prev) && prev > 0) ? prev : 50000;
          const next = Math.max(0, currentBudget - diffVnd);
          try { localStorage.setItem('dayo_budget_limit_vnd', String(next)); } catch {}
          return next;
        });
      }

      const defaultSpeaker = sessionChars[0] ? sessionChars[0].name : 'AI';
      const storyLedger = splitStoryStateBlocks(accumulatedText);
      const parsedStory = extractCleanStoryText(storyLedger.prose, defaultSpeaker);
      if (!workspaceActiveRef.current || (!isNoDbMode && auth.currentUser?.uid !== effectiveUid)) return;
      const aiReply = roleplayMode === 'roleplay'
        ? groundVisibleNarration(parsedStory.reply)
        : parsedStory.reply;
      if (!visibleStoryText(aiReply).trim()) throw new Error('AI returned no visible story text.');
      const aiEmotion = parsedStory.emotion || 'Tự nhiên';
      setCurrentEmotion(aiEmotion);

      // Story ledger: re-attach the model's exact, complete <story_state> blocks to the persisted
      // reply so continuity survives per-variant. Only explicit warning-severity signals surface a
      // toast (arrival/departure presence flips are informational) — never claim certainty.
      const persistedAiContent = storyLedger.blocks.length > 0
        ? `${aiReply}\n${storyLedger.blocks.join('\n')}`
        : aiReply;
      const continuityWarnings = checkStoryConsistency(accumulatedText, priorStoryState);
      if (continuityWarnings.some((w) => w.severity === 'warning')) {
        showToast('Possible continuity issue; review reply.', 'warning');
      }

      const tokenUsageData = {
        promptTokens: detailedCost.promptTokens,
        completionTokens: detailedCost.completionTokens,
        cachedTokens: detailedCost.cachedTokens,
        totalTokens: detailedCost.totalTokens,
        model: currentModelName,
      };

      const storyMeta = extractStoryMetadata(accumulatedText);

      const mergedMemory = mergeMemoryItems(requestMemory, storyMeta.notes);
      const mergedWorld = mergeWorld(requestWorld, storyMeta.world);

      if (!isNoDbMode) (async () => {
        try {
          const sessUpdatePayload: Record<string, any> = {
            narrativeMemory: mergedMemory,
            storyMode: roleplayMode,
            loreState: loreTurn.nextState,
            updatedAt: serverTimestamp(),
          };
          if (mergedWorld && Object.keys(mergedWorld).length > 0) {
            sessUpdatePayload.currentWorld = mergedWorld;
          }
          await updateDoc(doc(db, 'sessions', activeSessionId), sessUpdatePayload);
        } catch (dbErr) {
          console.warn('Không thể cập nhật bộ nhớ thế giới vào Firestore (đã lưu local):', dbErr);
        }
      })();

      if (isRegeneratingExistingModelMsg && targetModelMsg) {
        const finalVariants = updatedVariants.map((v, idx) =>
          idx === newActiveIndex ? { ...v, text: persistedAiContent, emotion: aiEmotion } : v
        );
        const updatedModelMsg: ChatMessageData = {
          ...targetModelMsg,
          variants: finalVariants,
          activeVariantIndex: newActiveIndex,
          content: persistedAiContent,
          emotion: aiEmotion,
          costVnd: finalCostVnd,
          tokenUsage: tokenUsageData,
          characterName: targetModelMsg.characterName || defaultSpeaker,
        };

        const finalList = [...historyBefore, updatedModelMsg, ...afterMsgs];
        refreshEditedStory(activeSessionId, finalList, roleplayMode);
        setGuestMessagesMap((prev) => ({
          ...prev,
          [activeSessionId]: finalList,
        }));
        setMessages(finalList);
        scrollToChatBottom('smooth');

        // Cập nhật đa phiên bản trong Firestore an toàn chạy nền
        if (!isNoDbMode) (async () => {
          try {
            await setDoc(
              doc(db, 'sessions', activeSessionId, 'messages', targetModelMsg.id),
              {
                sessionId: activeSessionId,
                ownerId: effectiveUid,
                role: 'model',
                variants: finalVariants,
                activeVariantIndex: newActiveIndex,
                content: persistedAiContent,
                emotion: aiEmotion,
                costVnd: finalCostVnd,
                tokenUsage: tokenUsageData,
                characterName: updatedModelMsg.characterName,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          } catch (dbErr) {
            console.warn('Không thể đồng bộ tin nhắn tái tạo vào Firestore (đã lưu local):', dbErr);
          }
        })();
      } else {
        const aiVariant: MessageVariant = {
          text: persistedAiContent,
          emotion: aiEmotion,
          createdAt: Date.now(),
        };
        const aiMsg: ChatMessageData = {
          id: newAiMsgId,
          sessionId: activeSessionId,
          ownerId: effectiveUid,
          role: 'model',
          content: persistedAiContent,
          emotion: aiEmotion,
          costVnd: finalCostVnd,
          tokenUsage: tokenUsageData,
          variants: [aiVariant],
          activeVariantIndex: 0,
          characterName: defaultSpeaker,
        };

        const finalList = [...historyBefore, aiMsg, ...afterMsgs];
        refreshEditedStory(activeSessionId, finalList, roleplayMode);
        setGuestMessagesMap((prev) => ({
          ...prev,
          [activeSessionId]: finalList,
        }));
        setMessages(finalList);
        scrollToChatBottom('smooth');

        if (!isNoDbMode) (async () => {
          try {
            await setDoc(
              doc(db, 'sessions', activeSessionId, 'messages', newAiMsgId),
              {
                sessionId: activeSessionId,
                ownerId: effectiveUid,
                role: 'model',
                content: persistedAiContent,
                emotion: aiEmotion,
                costVnd: finalCostVnd,
                tokenUsage: tokenUsageData,
                variants: [aiVariant],
                activeVariantIndex: 0,
                characterName: defaultSpeaker,
                createdAt: serverTimestamp(),
              },
              { merge: true }
            );
          } catch (dbErr) {
            console.warn('Không thể lưu tin nhắn tái tạo mới vào Firestore (đã lưu local):', dbErr);
          }
        })();
      }
    } catch (err: unknown) {
      if (!workspaceActiveRef.current) return;
      if (!controller.signal.aborted) console.error('Regenerate error:', err);
      if (upfrontCost > 0 && !hasReceivedFirstChunk && !accumulatedText.trim()) {
        // Hoàn lại tiền tạm trừ upfrontCost vì tạo lại thất bại
        setSessionCostVnd((prev) => {
          const next = Math.max(0, (Number.isFinite(prev) ? prev : 0) - upfrontCost);
          try { localStorage.setItem('dayo_session_cost_vnd', String(next)); } catch {}
          return next;
        });
        setBudgetLimitVnd((prev) => {
          const currentBudget = (Number.isFinite(prev) && prev > 0) ? prev : 50000;
          const next = currentBudget + upfrontCost;
          try { localStorage.setItem('dayo_budget_limit_vnd', String(next)); } catch {}
          return next;
        });
        setLastTurnCostVnd(0);

      }

      setGuestMessagesMap((previous) => ({ ...previous, [activeSessionId]: currentList }));
      setMessages((previous) => previous[0]?.sessionId === activeSessionId ? currentList : previous);

      if (isUserInitiatedAbortRef.current) {
        setChatError({
          type: 'aborted',
          badge: 'Đã dừng',
          message: 'Đã dừng phản hồi AI theo yêu cầu của bạn.',
          hint: 'Bạn có thể tiếp tục trò chuyện hoặc gửi tin nhắn mới bất kỳ lúc nào.',
        });
      } else if (watchdogTimedOut && abortControllerRef.current === controller) {
        setChatError({
          type: 'demand',
          badge: hasReceivedFirstChunk ? 'Đứt kết nối giữa chừng' : 'Không phản hồi',
          message: hasReceivedFirstChunk
            ? 'AI bị dừng gửi dữ liệu quá 60 giây (nghẽn mạng hoặc hết hạn mức token).'
            : 'AI không phản hồi sau 120 giây (quá thời gian chờ). Vui lòng thử lại hoặc chọn model khác.',
          hint: 'Bạn có thể bấm Tạo lại câu trả lời hoặc kiểm tra lại đường truyền mạng.',
        });
      } else if (isTimedOut && abortControllerRef.current === controller) {
        setChatError({
          type: 'network',
          badge: 'Hết thời gian chờ (Timeout)',
          message: 'AI mất quá 3 phút để xử lý nên kết nối tạm ngắt.',
          hint: 'Bạn có thể bấm Tạo lại câu trả lời hoặc kiểm tra lại đường truyền mạng.',
        });
      } else {
        setChatError(classifyAiError(err));
      }
    } finally {
      clearActiveAiTimers();
      setGeneratingSessionId(null);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const handleCopyMessage = (msgId: string, content: string) => {
    const cleanText = visibleStoryText(content).trim();
    if (!cleanText) return;
    navigator.clipboard.writeText(cleanText);
    setCopiedMsgId(msgId);
    setTimeout(() => setCopiedMsgId(null), 1800);
  };

  const handleSaveProfileAndConfig = async (updated: UserProfileData) => {
    setUserProfile(updated);
    setProfileSavedToast(true);
    setTimeout(() => setProfileSavedToast(false), 1800);

    // Lưu bền vững 100% vào localStorage (không dùng Firestore)
    const cleanProvider = updated.aiConfig.provider || 'gemini';
    const cleanModel = String(updated.aiConfig.model || DEFAULT_AI_CONFIG.model || 'gemini-3.8-flash').replace(/^req\//, '');
    setLocalItem('dayo_ai_provider', cleanProvider);
    setLocalItem('dayo_ai_model', cleanModel);
    setLocalItem(`dayo_ai_model_${cleanProvider}`, cleanModel);
    if (cleanProvider === 'gemini' && updated.aiConfig.apiKey) {
      setLocalItem('dayo_user_gemini_api_key', updated.aiConfig.apiKey);
    } else if (cleanProvider !== 'gemini') {
      localStorage.removeItem('dayo_user_gemini_api_key');
    }
    if (Array.isArray(updated.aiConfig.apiKeysPool)) savePersistedKeysPool(updated.aiConfig.apiKeysPool);
    if (updated.aiConfig.autoRotateKeys !== undefined) setLocalItem('dayo_auto_rotate_keys', String(updated.aiConfig.autoRotateKeys));
    if (updated.aiConfig.customBaseUrl !== undefined) setLocalItem('dayo_custom_base_url', updated.aiConfig.customBaseUrl || '');
    const { apiKeysPool: _pool, ...compactAiConfig } = updated.aiConfig;
    setLocalItem('dayo_ai_config', JSON.stringify({ ...compactAiConfig, model: cleanModel, provider: cleanProvider }));
    setLocalItem('dayo_user_profile', JSON.stringify(updated));
  };

  const handlePersonaFormUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = String(event.target?.result || '');
      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(content);
          setPersonaForm((prev) => ({
            ...prev,
            name: parsed.name || prev.name,
            bio: parsed.bio || parsed.personaBio || parsed.description || prev.bio,
            avatar: parsed.avatar || prev.avatar,
          }));
        } catch {
          setPersonaForm((prev) => ({ ...prev, bio: content.slice(0, 2000) }));
        }
      } else {
        setPersonaForm((prev) => ({ ...prev, bio: content.slice(0, 2000) }));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  

  const handleOpenCreatePersonaModal = () => {
    setEditingPersonaId(null);
    setPersonaForm({
      name: '',
      bio: '',
      avatar: 'sakura',
    });
    setIsPersonaModalOpen(true);
  };

  const handleOpenEditPersonaModal = (persona: PersonaData) => {
    setEditingPersonaId(persona.id);
    setPersonaForm({
      name: persona.name,
      bio: persona.bio,
      avatar: persona.avatar,
    });
    setIsPersonaModalOpen(true);
  };

  const handleSavePersonaForm = () => {
    const bioText = personaForm.bio.trim();
    let trimmedName = personaForm.name.trim();
    if (!trimmedName) {
      const match = bioText.match(/(?:Tên|Name|Tôi|Persona)\s*[:=]\s*([^\n\r,.]+)/i);
      if (match && match[1]) {
        trimmedName = match[1].trim().slice(0, 50);
      } else {
        const firstLine = bioText.split('\n')[0]?.replace(/^[#\-*\s:]+/, '').trim() || '';
        trimmedName = firstLine.slice(0, 40) || 'Persona của tôi';
      }
    }

    const currentList = Array.isArray(userProfile.personas) && userProfile.personas.length > 0
      ? userProfile.personas
      : [{ id: 'p_default', name: userProfile.personaName || 'Tôi', bio: userProfile.personaBio || '', avatar: userProfile.avatarTheme || 'sakura' }];

    let updatedList: PersonaData[];
    let updatedSelectedId = userProfile.selectedPersonaId || currentList[0].id;

    if (editingPersonaId) {
      updatedList = currentList.map((p) =>
        p.id === editingPersonaId
          ? { ...p, name: trimmedName, bio: personaForm.bio.trim(), avatar: personaForm.avatar }
          : p
      );
      if (activeSession && activeSession.personaId === editingPersonaId) {
        setSessions((prev) =>
          prev.map((s) =>
            s.id === activeSession.id
              ? { ...s, personaName: trimmedName, personaAvatar: personaForm.avatar, personaBio: personaForm.bio.trim() }
              : s
          )
        );
        if (!isNoDbMode) updateDoc(doc(db, 'sessions', activeSession.id), {
          personaName: trimmedName,
          personaAvatar: personaForm.avatar,
          personaBio: personaForm.bio.trim(),
          updatedAt: serverTimestamp(),
        }).catch((e) => console.warn('Update session persona error:', e));
      }
    } else {
      const newId = `persona_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newPersona: PersonaData = {
        id: newId,
        name: trimmedName,
        bio: personaForm.bio.trim(),
        avatar: personaForm.avatar,
      };
      updatedList = [...currentList, newPersona];
      updatedSelectedId = newId;
    }

    const currentSelected = updatedList.find((p) => p.id === updatedSelectedId) || updatedList[0];
    const updatedProfile: UserProfileData = {
      ...userProfile,
      personas: updatedList,
      selectedPersonaId: currentSelected.id,
      personaName: currentSelected.name,
      personaBio: currentSelected.bio,
      avatarTheme: currentSelected.avatar,
    };

    setUserProfile(updatedProfile);
    handleSaveProfileAndConfig(updatedProfile);
    setIsPersonaModalOpen(false);
  };

  const handleDeletePersona = async (personaId: string) => {
    const currentList = userProfile.personas || [];
    if (currentList.length <= 1) {
      const confirmReset = window.confirm(
        'Đây là Persona duy nhất của bạn. Xóa Persona này sẽ đặt lại hồ sơ Persona về trạng thái mặc định ban đầu. Bạn có muốn tiếp tục?'
      );
      if (!confirmReset) return;

      const defaultResetPersona: PersonaData = {
        id: `p_${Date.now()}`,
        name: 'Tôi',
        bio: '',
        avatar: 'sakura',
      };
      const updatedProfile: UserProfileData = {
        ...userProfile,
        personas: [defaultResetPersona],
        selectedPersonaId: defaultResetPersona.id,
        personaName: defaultResetPersona.name,
        personaBio: defaultResetPersona.bio,
        avatarTheme: defaultResetPersona.avatar,
      };
      setUserProfile(updatedProfile);
      await handleSaveProfileAndConfig(updatedProfile);
      setIsPersonaModalOpen(false);
      return;
    }

    const confirmDel = window.confirm('Bạn có chắc chắn muốn xóa Persona này không?');
    if (!confirmDel) return;

    const updatedList = currentList.filter((p) => p.id !== personaId);
    const updatedSelectedId =
      userProfile.selectedPersonaId === personaId ? updatedList[0].id : userProfile.selectedPersonaId;
    const currentSelected =
      updatedList.find((p) => p.id === updatedSelectedId) || updatedList[0];

    const updatedProfile: UserProfileData = {
      ...userProfile,
      personas: updatedList,
      selectedPersonaId: currentSelected.id,
      personaName: currentSelected.name,
      personaBio: currentSelected.bio,
      avatarTheme: currentSelected.avatar,
    };
    setUserProfile(updatedProfile);
    await handleSaveProfileAndConfig(updatedProfile);
    setIsPersonaModalOpen(false);
  };

  // BareBone (Khung Xương) Management Handlers - Chỉ gồm Tên và Prompt
  const handleOpenCreateBareBone = () => {
    setEditingBareBone(null);
    setBareBoneForm({
      name: '',
      prompt: '',
    });
    setIsBareBoneModalOpen(true);
  };

  const handleOpenEditBareBone = (bone: BareBoneData) => {
    setEditingBareBone(bone);
    setBareBoneForm({
      name: bone.name,
      prompt: bone.prompt || bone.scaffolding || '',
    });
    setIsBareBoneModalOpen(true);
  };

  const handleUploadBareBoneFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = String(event.target?.result || '');
      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(content);
          setBareBoneForm((prev) => ({
            name: parsed.name ? String(parsed.name).slice(0, 80) : (file.name.replace(/\.[^/.]+$/, '') || prev.name),
            prompt: parsed.prompt || parsed.scaffolding || parsed.systemPrompt || parsed.instruction || content,
          }));
        } catch {
          setBareBoneForm((prev) => ({
            ...prev,
            prompt: content,
          }));
        }
      } else {
        const defaultName = file.name.replace(/\.[^/.]+$/, '').slice(0, 80);
        setBareBoneForm((prev) => ({
          name: prev.name.trim() ? prev.name : defaultName,
          prompt: content,
        }));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveBareBoneForm = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmedName = bareBoneForm.name.trim();
    const trimmedPrompt = bareBoneForm.prompt.trim();
    if (!trimmedName || !trimmedPrompt) {
      showToast('Vui lòng nhập tên và prompt của khung xương.', 'warning');
      return;
    }

    if (editingBareBone) {
      const updated: BareBoneData = {
        ...editingBareBone,
        name: trimmedName,
        prompt: trimmedPrompt,
        scaffolding: trimmedPrompt,
        updatedAt: new Date().toISOString(),
      };
      setBareBones((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      setSessions((prev) =>
        prev.map((s) => ({
          ...s,
          bareBones: (s.bareBones || []).map((b) => (b.id === updated.id ? updated : b)),
        }))
      );
      showToast(`Đã cập nhật khung xương "${updated.name}"`, 'success');
    } else {
      const newBone: BareBoneData = {
        id: `bb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: trimmedName,
        prompt: trimmedPrompt,
        scaffolding: trimmedPrompt,
        createdAt: new Date().toISOString(),
      };
      setBareBones((prev) => [newBone, ...prev]);
      showToast(`Đã tạo khung xương "${newBone.name}"`, 'success');
    }
    setIsBareBoneModalOpen(false);
  };

  const handleDeleteBareBone = (id: string) => {
    const target = bareBones.find((b) => b.id === id);
    const updatedBones = bareBones.filter((b) => b.id !== id);
    setBareBones(updatedBones);

    try {
      localStorage.setItem('dayo_barebones', JSON.stringify(updatedBones));
      const deletedIds: string[] = JSON.parse(localStorage.getItem('dayo_deleted_barebones') || '[]');
      if (!deletedIds.includes(id)) {
        deletedIds.push(id);
        localStorage.setItem('dayo_deleted_barebones', JSON.stringify(deletedIds));
      }
    } catch (e) {
      console.warn('Error saving deleted barebone to localStorage:', e);
    }

    const updatedSessions = sessions.map((s) => ({
      ...s,
      bareBones: (s.bareBones || []).filter((b) => b.id !== id),
      bareBoneIds: (s.bareBoneIds || []).filter((bid) => bid !== id),
    }));
    setSessions(updatedSessions);
    try {
      localStorage.setItem('dayo_sessions', JSON.stringify(updatedSessions));
    } catch {}

    // Đồng bộ ngay lập tức sang Firestore cho các phiên chat đang chứa khung xương này
    if (!isNoDbMode) {
      sessions.forEach((s) => {
        if ((s.bareBones || []).some((b) => b.id === id) || (s.bareBoneIds || []).includes(id)) {
          const nextBones = (s.bareBones || []).filter((b) => b.id !== id);
          const nextIds = (s.bareBoneIds || []).filter((bid) => bid !== id);
          updateDoc(doc(db, 'sessions', s.id), {
            bareBones: nextBones,
            bareBoneIds: nextIds,
            updatedAt: serverTimestamp(),
          }).catch((err) => console.warn('Sync delete barebone to session err:', err));
        }
      });
    }

    showToast(`Đã xóa vĩnh viễn khung xương "${target?.name || ''}"`, 'info');
  };

  const handleDuplicateBareBone = (bone: BareBoneData) => {
    const cloned: BareBoneData = {
      ...bone,
      id: `bb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${bone.name} (Bản sao)`,
      isBuiltIn: false,
      createdAt: new Date().toISOString(),
    };
    setBareBones((prev) => [cloned, ...prev]);
    showToast(`Đã nhân bản "${bone.name}"`, 'success');
  };

  const handleToggleBareBoneOnCurrentSession = (bone: BareBoneData) => {
    if (!activeSessionId) {
      showToast('Chưa có cuộc trò chuyện nào để đính khung.', 'warning');
      return;
    }
    let nextBones: BareBoneData[] = [];
    let nextIds: string[] = [];
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSessionId) return s;
        const currentBones = s.bareBones || [];
        const isAttached = currentBones.some((b) => b.id === bone.id);
        nextBones = isAttached
          ? currentBones.filter((b) => b.id !== bone.id)
          : [...currentBones, bone];
        nextIds = nextBones.map((b) => b.id);
        return {
          ...s,
          bareBones: nextBones,
          bareBoneIds: nextIds,
        };
      })
    );
    if (!isNoDbMode) {
      updateDoc(doc(db, 'sessions', activeSessionId), {
        bareBones: nextBones,
        bareBoneIds: nextIds,
        updatedAt: serverTimestamp(),
      }).catch((e) => console.warn('Sync toggle barebone err:', e));
    }
  };

  const handleDetachBareBoneFromCurrentSession = (boneId: string) => {
    if (!activeSessionId) return;
    let nextBones: BareBoneData[] = [];
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSessionId) return s;
        nextBones = (s.bareBones || []).filter((b) => b.id !== boneId);
        return {
          ...s,
          bareBones: nextBones,
          bareBoneIds: nextBones.map((b) => b.id),
        };
      })
    );
    if (!isNoDbMode) {
      updateDoc(doc(db, 'sessions', activeSessionId), {
        bareBones: nextBones,
        bareBoneIds: nextBones.map((b) => b.id),
        updatedAt: serverTimestamp(),
      }).catch((e) => console.warn('Sync detach barebone err:', e));
    }
  };

  const handleUpdateMasterSyncUid = async (newUid: string) => {
    const trimmed = newUid.trim();
    if (trimmed !== effectiveUid) {
      showToast('Use your signed-in account UID.', 'warning');
      return;
    }
    setSyncInputUid(effectiveUid);
    showToast('Account sync uses your signed-in UID.', 'info');
  };

  const handleSyncLocalToCloudNow = async () => {
    if (isNoDbMode) return;
    const targetUid = effectiveUid;
    if (!targetUid) return;
    setIsSyncingCloud(true);
    try {
      let charCount = 0;
      let sessionCount = 0;
      // 1. Đẩy characters local lên Firestore targetUid
      const localCharsRaw = localStorage.getItem('dayo_characters');
      if (localCharsRaw) {
        const chars: CharacterData[] = JSON.parse(localCharsRaw);
        for (const c of chars) {
          const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...character } = c;
          // A non-existent document cannot be read under the owner-only get rule:
          // treat a denied read as a brand-new document instead of failing the import.
          let createdAt: unknown = serverTimestamp();
          try {
            const existing = await getDoc(doc(db, 'characters', c.id));
            if (existing.exists()) createdAt = existing.data().createdAt;
          } catch {
            // Document not found yet (permission-denied): fall through with a fresh timestamp.
          }
          await setDoc(
            doc(db, 'characters', c.id),
            {
              ...character,
              ownerId: targetUid,
              createdAt,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          charCount++;
        }
      }
      // 2. Đẩy sessions local lên Firestore targetUid
      const localSessionsRaw = localStorage.getItem('dayo_sessions');
      if (localSessionsRaw) {
        const sessionsList: ChatSessionData[] = JSON.parse(localSessionsRaw);
        for (const s of sessionsList) {
          const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...session } = s;
          let createdAt: unknown = serverTimestamp();
          try {
            const existing = await getDoc(doc(db, 'sessions', s.id));
            if (existing.exists()) createdAt = existing.data().createdAt;
          } catch {
            // Session not found yet (permission-denied): treat as new.
          }
          await setDoc(
            doc(db, 'sessions', s.id),
            {
              ...session,
              ownerId: targetUid,
              createdAt,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          sessionCount++;
        }
      }
      // 3. Đẩy UserProfile lên Firestore
      const { apiKey: _apiKey, apiKeysPool: _apiKeysPool, ...safeAiConfig } = userProfile.aiConfig;
      const existingProfile = await getDoc(doc(db, 'users', targetUid));
      await setDoc(
        doc(db, 'users', targetUid),
        {
          ...userProfile,
          aiConfig: safeAiConfig,
          uid: targetUid,
          createdAt: existingProfile.exists() ? existingProfile.data().createdAt : serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      showToast(
        `Đã đồng bộ thành công ${charCount} nhân vật và ${sessionCount} đoạn chat lên Firebase!`,
        'success'
      );
    } catch (e) {
      console.error('Error syncing local to cloud:', e);
      showToast('Lỗi khi đồng bộ dữ liệu: ' + String(e), 'error');
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleSelectPersonaForCurrentSession = async (persona: PersonaData) => {
    if (activeSessionId) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSessionId
            ? {
                ...s,
                personaId: persona.id,
                personaName: persona.name,
                personaAvatar: persona.avatar,
                personaBio: persona.bio,
              }
            : s
        )
      );
      if (!isNoDbMode) try {
        await updateDoc(doc(db, 'sessions', activeSessionId), {
          personaId: persona.id,
          personaName: persona.name,
          personaAvatar: persona.avatar,
          personaBio: persona.bio,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Update session persona error:', err);
      }
    } else {
      const updatedProfile = {
        ...userProfile,
        selectedPersonaId: persona.id,
        personaName: persona.name,
        personaBio: persona.bio,
        avatarTheme: persona.avatar,
      };
      setUserProfile(updatedProfile);
      handleSaveProfileAndConfig(updatedProfile);
    }
    setIsPersonaPickerOpen(false);
  };

  const handlePersonaFormAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const minDim = Math.min(img.width, img.height);
          const sx = (img.width - minDim) / 2;
          const sy = (img.height - minDim) / 2;
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          setPersonaForm((prev) => ({ ...prev, avatar: dataUrl }));
        }
      };
      img.src = String(event.target?.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  

  const handleAutoGenerateCharacter = async () => {
    if (!aiConceptInput.trim() || isGeneratingConcept) return;
    setIsGeneratingConcept(true);
    try {
      const res = await fetch('/api/roleplay/generate-character', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          concept: aiConceptInput, 
          apiKey: userProfile.aiConfig.apiKey 
        }),
      });
      const data = await res.json();
      if (res.ok && data.name) {
        setCharForm({
          name: data.name.slice(0, 80),
          title: (data.title || '').slice(0, 120),
          category: (data.category || '').slice(0, 40),
          personality: (data.personality || '').slice(0, 1000),
          scenario: (data.scenario || '').slice(0, 1500),
          firstMessage: (data.firstMessage || '').slice(0, 1500),
          systemPrompt: (data.systemPrompt || '').slice(0, 2000),
          avatarKey: charForm.avatarKey,
          tagsInput: Array.isArray(data.tags)
            ? data.tags.slice(0, 5).join(', ')
            : '',
          lore: charForm.lore,
          postHistoryInstructions: charForm.postHistoryInstructions,
          alternateFirstMessagesInput: charForm.alternateFirstMessagesInput,
        });
      }
    } finally {
      setIsGeneratingConcept(false);
    }
  };

  const handleGenerateLore = async () => {
    const rawText = loreSource.trim();
    if (rawText.length < 20 || loreGenState.loading) return;
    setLoreGenState({ loading: true, error: '' });
    try {
      const config = userProfile.aiConfig;
      const res = await fetch('/api/roleplay/generate-lore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText,
          characterName: charForm.name,
          apiKey: config.apiKey,
          provider: config.provider,
          customBaseUrl: config.customBaseUrl,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.lore) {
        throw new Error(data?.error || 'Generation failed.');
      }
      setCharForm((prev) => ({ ...prev, lore: String(data.lore).slice(0, 8000) }));
      setLoreGenState({ loading: false, error: '' });
    } catch (err) {
      setLoreGenState({
        loading: false,
        error: err instanceof Error ? err.message : 'Generation failed.',
      });
    }
  };

  const handleUploadCharacterFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = String(event.target?.result || '');
      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(content);
          setCharForm((prev) => ({
            ...prev,
            name: parsed.name ? String(parsed.name).slice(0, 80) : prev.name,
            title: parsed.title ? String(parsed.title).slice(0, 120) : prev.title,
            systemPrompt: parsed.systemPrompt || parsed.instruction || parsed.personality || content,
            avatarKey: parsed.avatarKey || prev.avatarKey,
          }));
        } catch {
          setCharForm((prev) => ({ ...prev, systemPrompt: content }));
        }
      } else {
        setCharForm((prev) => ({ ...prev, systemPrompt: content }));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Vui lòng chọn ảnh đại diện có dung lượng dưới 2MB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = String(event.target?.result || '');
      if (dataUrl) {
        setCharForm((prev) => ({ ...prev, avatarKey: dataUrl }));
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUserAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      showToast('Vui lòng chọn ảnh dung lượng dưới 8MB.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const minDim = Math.min(img.width, img.height);
          const sx = (img.width - minDim) / 2;
          const sy = (img.height - minDim) / 2;
          ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          const updated = {
            ...userProfile,
            avatarTheme: dataUrl,
          };
          setUserProfile(updated);
          handleSaveProfileAndConfig(updated);
        }
      };
      img.src = String(event.target?.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUploadPersonaFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = String(event.target?.result || '');
      if (file.name.endsWith('.json')) {
        try {
          const parsed = JSON.parse(content);
          setUserProfile((prev) => ({
            ...prev,
            displayName: parsed.displayName || prev.displayName,
            personaName: parsed.personaName || prev.personaName,
            personaBio: parsed.personaBio || parsed.bio || content,
          }));
        } catch {
          setUserProfile((prev) => ({ ...prev, personaBio: content }));
        }
      } else {
        setUserProfile((prev) => ({ ...prev, personaBio: content }));
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSaveCustomCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    const promptText = (charForm.systemPrompt || '').trim();
    let finalName = charForm.name.trim();
    if (!finalName) {
      const match = promptText.match(/(?:Tên|Name|Nhân vật)\s*[:=]\s*([^\n\r,.]+)/i);
      if (match && match[1]) {
        finalName = match[1].trim().slice(0, 50);
      } else {
        const firstLine = promptText.split('\n')[0]?.replace(/^[#\-*\s:]+/, '').trim() || '';
        finalName = firstLine.slice(0, 40) || 'Nhân vật mới';
      }
    }

    const parsedTags = charForm.tagsInput
      .split(',')
      .map((t) => t.trim().slice(0, 30))
      .filter(Boolean)
      .slice(0, 6);

    // mes_example: card V2 nhúng đoạn hội thoại mẫu trong phần mô tả. Bắt theo nhãn phổ biến.
    const exampleMatch = promptText.match(
      /(?:example dialogue|example messages?|mes[_\s-]?example|ví dụ hội thoại|hội thoại mẫu)\s*[:=]?\s*\n?([\s\S]*?)(?:\n\s*\n\s*(?:[A-ZĐ][^\n:]{2,40}:)|\s*$)/i
    );
    const exampleDialogue = (exampleMatch?.[1] || '').trim().slice(0, 1200);

    const charId =
      editingCharId ||
      `char_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const path = `characters/${charId}`;
    const t0 = performance.now();

    const alternateFirstMessages = (charForm.alternateFirstMessagesInput || '')
      .split(/\r?\n/)
      .map((line) => line.trim().slice(0, 1500))
      .filter(Boolean)
      .slice(0, 4);

    const payload = {
      ownerId: effectiveUid,
      name: finalName.slice(0, 80),
      title: charForm.title.trim().slice(0, 120) || 'Nhân vật độc lập',
      category: charForm.category.trim().slice(0, 40) || 'Đời thường',
      personality: charForm.personality.trim().slice(0, 1000) || promptText.slice(0, 800),
      scenario: charForm.scenario.trim().slice(0, 1500),
      firstMessage: charForm.firstMessage.trim().slice(0, 1500) || '*Lặng lẽ nhìn sang, chờ đợi phản ứng tiếp theo.*',
      exampleDialogue,
      postHistoryInstructions: (charForm.postHistoryInstructions || '').trim().slice(0, 4000),
      lore: (charForm.lore || '').trim().slice(0, 8000),
      ...(alternateFirstMessages.length > 0 ? { alternateFirstMessages } : {}),
      systemPrompt: promptText.slice(0, 8000),
      avatarKey: charForm.avatarKey || 'sakura',
      tags: parsedTags,
      updatedAt: serverTimestamp(),
    };

    // Update local state immediately for instant feedback
    const localUpdatedChar: CharacterData = {
      ...payload,
      id: charId,
      updatedAt: undefined as any,
    };
    setCustomCharacters((prev) =>
      editingCharId
        ? prev.map((c) => (c.id === editingCharId ? localUpdatedChar : c))
        : [localUpdatedChar, ...prev]
    );
    setSelectedCharacterId(charId);
    setIsCreatingChar(false);
    setEditingCharId(null);

    if (isNoDbMode) return;
    try {
      if (editingCharId) {
        await updateDoc(doc(db, 'characters', charId), payload);
        recordDbOperation({
          operation: OperationType.UPDATE,
          path,
          status: 'success',
          latencyMs: Math.round(performance.now() - t0),
          detail: `Cập nhật nhân vật ${payload.name}`,
        });

        // Sync with active session if this character is currently participating
        if (activeSession && activeSession.characters) {
          const updatedChars = activeSession.characters.map((c) =>
            c.id === charId
              ? {
                  ...c,
                  name: payload.name,
                  title: payload.title,
                  systemPrompt: payload.systemPrompt,
                  avatarKey: payload.avatarKey,
                }
              : c
          );
          const sessionRef = doc(db, 'sessions', activeSession.id);
          await updateDoc(sessionRef, {
            characters: updatedChars,
            characterName: activeSession.characterId === charId ? payload.name : activeSession.characterName,
            characterAvatar: activeSession.characterId === charId ? payload.avatarKey : activeSession.characterAvatar,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        await setDoc(doc(db, 'characters', charId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        recordDbOperation({
          operation: OperationType.CREATE,
          path,
          status: 'success',
          latencyMs: Math.round(performance.now() - t0),
          detail: `Tạo nhân vật ${payload.name}`,
        });
      }
    } catch (error) {
      console.warn('Firestore character save fallback to local:', error);
    }
  };

  const handleDeleteCustomCharacter = async (charId: string) => {
    setCustomCharacters((prev) => {
      const updated = prev.filter((c) => c.id !== charId);
      try {
        localStorage.setItem('dayo_characters', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
    setPendingCharIds((prev) => prev.filter((id) => id !== charId));
    if (selectedCharacterId === charId) {
      setSelectedCharacterId(null);
    }
    setSessions((prev) =>
      prev.map((s) => {
        const remainingChars = (s.characters || []).filter((c) => c.id !== charId);
        const remainingIds = (s.characterIds || []).filter((id) => id !== charId);
        return {
          ...s,
          characters: remainingChars,
          characterIds: remainingIds,
          characterId: s.characterId === charId ? (remainingChars[0]?.id || '') : s.characterId,
          characterName: s.characterId === charId ? (remainingChars[0]?.name || '') : s.characterName,
          characterAvatar: s.characterId === charId ? (remainingChars[0]?.avatarKey || '') : s.characterAvatar,
        };
      })
    );

    if (isNoDbMode) return;
    const path = `characters/${charId}`;
    const t0 = performance.now();
    try {
      await deleteDoc(doc(db, 'characters', charId));
      recordDbOperation({
        operation: OperationType.DELETE,
        path,
        status: 'success',
        latencyMs: Math.round(performance.now() - t0),
        detail: 'Deleted character',
      });
    } catch (error) {
      console.warn('Firestore character delete fallback to local:', error);
    }
  };

  const handleProbeDatabase = async () => {
    if (isNoDbMode) {
      setDbConnStatus({ connected: false, latencyMs: 0, checking: false });
      return;
    }
    setDbConnStatus((prev) => ({ ...prev, checking: true }));
    const res = await testFirestoreConnection();
    setDbConnStatus({
      connected: res.connected,
      latencyMs: res.latencyMs,
      checking: false,
    });
  };

  const filteredCharacters = customCharacters.filter((c) => {
    return (
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.systemPrompt || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.personality || '').toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  const openBlankCharModal = () => {
    setEditingCharId(null);
    setCharForm({
      name: '',
      title: '',
      category: '',
      personality: '',
      scenario: '',
      firstMessage: '',
      systemPrompt: '',
      avatarKey: 'sakura',
      tagsInput: '',
      lore: '',
      postHistoryInstructions: '',
      alternateFirstMessagesInput: '',
    });
    setLoreSource('');
    setLoreGenState({ loading: false, error: '' });
    setIsCreatingChar(true);
    setActiveTab('characters');
  };

  const openEditCharModal = (char: CharacterData) => {
    setEditingCharId(char.id);
    setCharForm({
      name: char.name,
      title: char.title || '',
      category: char.category || '',
      personality: char.personality || '',
      scenario: char.scenario || '',
      firstMessage: char.firstMessage || '',
      systemPrompt: char.systemPrompt || '',
      avatarKey: char.avatarKey || 'sakura',
      tagsInput: char.tags ? char.tags.join(', ') : '',
      lore: char.lore || '',
      postHistoryInstructions: char.postHistoryInstructions || '',
      alternateFirstMessagesInput: (char.alternateFirstMessages || []).join('\n'),
    });
    setLoreSource('');
    setLoreGenState({ loading: false, error: '' });
    setIsCreatingChar(true);
    setActiveTab('characters');
  };

  return (
    <div className="dayo-shell min-h-[100dvh] h-[100dvh] max-h-[100dvh] flex flex-col bg-gradient-to-b from-[#FFE8F2] via-[#FFF2F8] to-[#FFF9FC] dark:from-[#1F131B] dark:via-[#261722] dark:to-[#190F16] text-[#5C3A47] dark:text-[#FCEBF2] transition-colors duration-200 overflow-hidden relative">
      {/* Crisp Pastel Pink Cloud, Cat & Dog Sky Background */}
      <CloudBackdropSvg className="dayo-backdrop absolute inset-0 z-0" />

      {/* Global Floating Toast Notifications (Tự động đóng sau 5 giây) */}
      <div className="fixed top-3 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-md z-50 pointer-events-none flex flex-col gap-2">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className={`pointer-events-auto p-3 sm:p-3.5 rounded-2xl shadow-xl border flex items-center justify-between gap-3 backdrop-blur-md ${
                t.type === 'success'
                  ? 'bg-emerald-50/95 dark:bg-emerald-950/90 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                  : t.type === 'error'
                  ? 'bg-rose-50/95 dark:bg-rose-950/90 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-100'
                  : t.type === 'warning'
                  ? 'bg-amber-50/95 dark:bg-amber-950/90 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100'
                  : 'bg-white/95 dark:bg-[#2A1522]/95 border-[#F5C6DA] dark:border-[#523042] text-[#5C3A47] dark:text-[#FCEBF2]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {t.type === 'success' && <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                {t.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />}
                {t.type === 'warning' && <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />}
                {(!t.type || t.type === 'info') && <Sparkles className="w-4 h-4 text-[#C96990] shrink-0" />}
                <span className="text-xs font-semibold leading-snug break-words">{t.message}</span>
              </div>
              <button
                type="button"
                onClick={() => removeToast(t.id)}
                className="p-1 rounded-lg opacity-60 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0 transition-opacity"
                title="Đóng"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Top Navigation Bar (No branding or title) */}
      <header className="dayo-header flex items-center justify-between gap-1.5 sm:gap-4 px-2 sm:px-6 py-1.5 sm:py-2.5 border-b border-[#F7D4E3] dark:border-[#4A2C3B] bg-white/80 dark:bg-[#24151E]/80 backdrop-blur-md shrink-0 z-30">
        {/* Theme Motif Icons (Clouds, Cats, Dogs) + Navigation links */}
        <div className="flex items-center gap-1.5 sm:gap-4 overflow-x-auto no-scrollbar min-w-0 flex-1">
          <div className="dayo-brand hidden md:flex items-center gap-1.5 text-[#E58BB1] dark:text-[#F2A7C6] shrink-0 pr-2 border-r border-[#F7D4E3] dark:border-[#4A2C3B]">
            <span className="dayo-brand-mark"><Cloud className="w-4 h-4" /><Cat className="w-4 h-4" /><Dog className="w-4 h-4" /></span>
            <span className="dayo-brand-name">dayo <small>studio</small></span>
          </div>

          <nav className="flex items-center gap-2 sm:gap-5 text-xs sm:text-sm font-medium text-[#8C5A6E] dark:text-[#E5C5D3] overflow-x-auto no-scrollbar py-0.5 shrink-0 scroll-smooth touch-pan-x">
            <button
              onClick={() => setActiveTab('workspace')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'workspace'
                  ? 'border-[#E895B7] text-[#5C3A47] dark:text-white font-semibold'
                  : 'border-transparent hover:text-[#5C3A47] dark:hover:text-white'
              }`}
            >
              Chat
            </button>
            <button
              onClick={() => setActiveTab('characters')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'characters'
                  ? 'border-[#E895B7] text-[#5C3A47] dark:text-white font-semibold'
                  : 'border-transparent hover:text-[#5C3A47] dark:hover:text-white'
              }`}
            >
              Nhân vật
            </button>
            <button
              onClick={() => setActiveTab('literary_stage')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
                activeTab === 'literary_stage'
                  ? 'border-[#E895B7] text-[#5C3A47] dark:text-white font-semibold'
                  : 'border-transparent hover:text-[#5C3A47] dark:hover:text-white'
              }`}
            >
              <span>Stage of Literary</span>
              {getActiveLiteraryStageTexts(literaryStageItems, activeSessionId).length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#F9BDD7] text-[#5C3244] text-[10px] font-bold">
                  {getActiveLiteraryStageTexts(literaryStageItems, activeSessionId).length}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('ai_settings')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'ai_settings'
                  ? 'border-[#E895B7] text-[#5C3A47] dark:text-white font-semibold'
                  : 'border-transparent hover:text-[#5C3A47] dark:hover:text-white'
              }`}
            >
              Thông số AI
            </button>
            <button
              onClick={() => setActiveTab('profile')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'profile'
                  ? 'border-[#E895B7] text-[#5C3A47] dark:text-white font-semibold'
                  : 'border-transparent hover:text-[#5C3A47] dark:hover:text-white'
              }`}
            >
              Profile
            </button>
            <button
              onClick={() => setActiveTab('database')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'database'
                  ? 'border-[#E895B7] text-[#5C3A47] dark:text-white font-semibold'
                  : 'border-transparent hover:text-[#5C3A47] dark:hover:text-white'
              }`}
            >
              DB
            </button>
          </nav>
        </div>

        {/* Actions */}
        <div className="dayo-header-actions flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            onClick={() => setDarkMode(!darkMode)}
            title={darkMode ? 'Chế độ Sáng' : 'Chế độ Tối'}
            className="p-1.5 sm:p-2 rounded-xl sm:rounded-2xl bg-[#FFF0F6] dark:bg-[#38202E] text-[#9E5A75] dark:text-[#F4C2D7] hover:bg-[#FFE3EE] dark:hover:bg-[#47293B] border border-[#F7D4E3] dark:border-[#523042] transition-colors cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Database / No-DB Status Pill */}
          {isNoDbMode ? (
            <div
              className="dayo-db-status p-1.5 sm:px-2.5 sm:py-1 text-[11px] font-bold rounded-xl sm:rounded-2xl transition-all whitespace-nowrap shrink-0 flex items-center gap-1.5 border bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800 shadow-2xs"
              title="Chế độ Riêng tư (Private No-DB) - Hoàn toàn không liên kết Database chung"
            >
              <span className="w-2 h-2 rounded-full bg-purple-500 animate-pulse shrink-0" />
              <span>IndexedDB</span>
            </div>
          ) : (
            <button
              onClick={() => setActiveTab('database')}
              className={`p-1.5 sm:px-3 sm:py-1.5 text-[11px] font-semibold rounded-xl sm:rounded-2xl transition-all whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1 sm:gap-2 border ${
                dbConnStatus.connected
                  ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border-emerald-300 dark:border-emerald-800 shadow-2xs'
                  : 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 border-amber-300 dark:border-amber-800'
              }`}
              title={`Firebase ${firebaseConfig.projectId}: ${dbConnStatus.connected ? 'Đã kết nối trực tiếp (' + dbConnStatus.latencyMs + 'ms)' : 'Mất kết nối'}. Bấm để xem nhật ký Database.`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  dbConnStatus.connected
                    ? 'bg-emerald-500 animate-pulse'
                    : 'bg-amber-500'
                }`}
              />
              <span className="font-mono-tabular hidden md:inline">
                Firebase: {firebaseConfig.projectId}
              </span>
              <span className="font-mono-tabular hidden sm:inline md:hidden">
                {dbConnStatus.connected ? 'Online' : 'Offline'}
              </span>
            </button>
          )}

          {/* User Account / Admin Badge & Logout */}
          {!isNoDbMode && accessSession && (
            <div className="flex items-center gap-1.5 pl-1 border-l border-[#F7D4E3] dark:border-[#4A2C3B]">
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(true)}
                className="px-2.5 py-1.5 rounded-2xl bg-black/5 dark:bg-white/5 border border-[#F7D4E3] dark:border-[#523042] text-[11px] font-semibold text-[#8C4F6B] dark:text-[#F4C2D7] font-mono"
              >
                Account
              </button>

              {/* Logout / Lock App Button */}
              <button
                type="button"
                onClick={handleLogoutAccess}
                title="Khóa ứng dụng / Đăng xuất"
                className="p-1.5 sm:p-2 rounded-2xl bg-[#FFF0F6] dark:bg-[#38202E] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-[#F7D4E3] dark:border-[#523042] transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="dayo-main flex-1 flex overflow-hidden relative z-10">
        <AnimatePresence mode="wait">
          {/* TAB 1: WORKSPACE */}
          {activeTab === 'workspace' && (
            <motion.div
              key="workspace"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="flex-1 flex overflow-hidden"
            >
              {/* Mobile Drawer Backdrop */}
              {isMobileDrawerOpen && (
                <div
                  className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs md:hidden"
                  onClick={() => setIsMobileDrawerOpen(false)}
                />
              )}

                {/* Left Sidebar: Character Roster, Personas & Saved Chat History */}
              <aside
                className={`dayo-sidebar fixed inset-y-0 left-0 z-50 w-80 max-w-[85vw] bg-white/95 dark:bg-[#21131B]/95 backdrop-blur-md flex flex-col shadow-2xl transition-transform duration-300 md:static md:w-72 lg:w-80 md:shadow-none md:translate-x-0 md:bg-white/70 md:dark:bg-[#21131B]/75 border-r border-[#F7D4E3] dark:border-[#4A2C3B] h-full ${
                  isMobileDrawerOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
                }`}
              >
                <div className="dayo-library-heading"><strong>Thư viện</strong></div>
                {/* Mobile Drawer Header with Close Button */}
                <div className="md:hidden flex items-center justify-between px-4 py-3 border-b border-[#F7D4E3]/80 dark:border-[#4A2C3B]">
                  <span className="text-xs font-bold text-[#5C3A47] dark:text-white flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#E58BB1]" />
                    <span>Menu điều hướng</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsMobileDrawerOpen(false)}
                    className="p-1.5 rounded-xl text-[#A87289] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                    title="Đóng menu"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3.5 border-b border-[#F7D4E3]/80 dark:border-[#4A2C3B]">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#D98CB0] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm kiếm nhân vật..."
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-2xl bg-white/90 dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] focus:outline-none focus:border-[#E58BB1] transition-colors"
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
                  {/* Character List Accordion */}
                  <div className="rounded-2xl border border-[#F7D4E3]/70 dark:border-[#4A2C3B]/60 p-2 bg-white/40 dark:bg-white/[0.01]">
                    <div className="flex items-center justify-between mb-1">
                      <button
                        type="button"
                        onClick={() => setIsCharsSectionOpen(!isCharsSectionOpen)}
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#8C5A6E] dark:text-[#E5C5D3] hover:text-[#5C3A47] dark:hover:text-white transition-colors cursor-pointer p-1"
                      >
                        <Cat className="w-3.5 h-3.5 text-[#E58BB1]" />
                        <span>Nhân vật ({filteredCharacters.length})</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-[#C96990] transition-transform duration-200 ${
                            isCharsSectionOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      <button
                        onClick={openBlankCharModal}
                        className="text-xs font-medium text-[#C96990] dark:text-[#F2A7C6] hover:underline flex items-center gap-1 cursor-pointer pr-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tạo mới</span>
                      </button>
                    </div>

                    {isCharsSectionOpen && (
                      <div className="mt-2 space-y-1.5">
                        {/* Free Chat Option Card */}
                        <div
                          onClick={() => {
                            handleClearCharacterFromSession();
                            setIsMobileDrawerOpen(false);
                          }}
                          className={`w-full text-left p-2 rounded-2xl transition-all flex items-center justify-between gap-2.5 cursor-pointer border ${
                            currentSessionChars.length === 0
                              ? 'bg-[#FFF5F9] dark:bg-[#38202E] shadow-2xs border-[#F3B6CF] dark:border-[#6E4058]'
                              : 'hover:bg-white/60 dark:hover:bg-white/5 border-dashed border-[#F3B6CF]/60 dark:border-[#523042]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#FFE8F2] to-[#FFD1E3] dark:from-[#4A2639] dark:to-[#381B2B] flex items-center justify-center text-[#E58BB1] shrink-0 border border-[#F5C6DA] dark:border-[#523042]">
                              <Sparkles className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-[#5C3A47] dark:text-white truncate">
                                Trò chuyện tự do
                              </div>
                              <div className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0] truncate">
                                Chat với AI (không nhân vật)
                              </div>
                            </div>
                          </div>

                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded-xl transition-all shrink-0 flex items-center gap-1 shadow-2xs ${
                              currentSessionChars.length === 0
                                ? 'bg-[#E58BB1] text-white'
                                : 'bg-[#FFE8F2] dark:bg-[#47293B] text-[#8C4F6B] dark:text-[#F4C2D7]'
                            }`}
                          >
                            {currentSessionChars.length === 0 ? (
                              <>
                                <Check className="w-3 h-3 stroke-[3]" />
                                <span>Đang dùng</span>
                              </>
                            ) : (
                              <span>Chọn</span>
                            )}
                          </span>
                        </div>

                        {filteredCharacters.length === 0 ? (
                          <div className="px-3 py-4 rounded-2xl bg-white/70 dark:bg-white/[0.02] border border-dashed border-[#F3B6CF] dark:border-[#523042] text-center space-y-2">
                            <p className="text-xs text-[#9E6B80] dark:text-[#C79EB0]">
                              Chưa có nhân vật nào
                            </p>
                            <button
                              onClick={openBlankCharModal}
                              className="px-3 py-1 rounded-xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] text-xs font-semibold transition-colors cursor-pointer"
                            >
                              + Tạo nhân vật
                            </button>
                          </div>
                        ) : (
                          filteredCharacters.map((char) => {
                            const isInSession = Boolean(
                              currentSessionChars.some((c) => c.id === char.id)
                            );

                            return (
                              <div
                                key={char.id}
                                onClick={() => {
                                  handleToggleCharacterInSession(char);
                                  setIsMobileDrawerOpen(false);
                                }}
                                className={`w-full text-left p-2 rounded-2xl transition-all flex items-center justify-between gap-2.5 cursor-pointer border ${
                                  isInSession
                                    ? 'bg-[#FFF5F9] dark:bg-[#38202E] shadow-2xs border-[#F3B6CF] dark:border-[#6E4058]'
                                    : 'hover:bg-white/60 dark:hover:bg-white/5 border-transparent'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  <CharacterPortrait
                                    avatarKey={char.avatarKey}
                                    name={char.name}
                                    size="sm"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-semibold text-[#5C3A47] dark:text-white truncate">
                                      {char.name}
                                    </div>
                                    {char.title && (
                                      <div className="text-[10px] text-[#9E6B80] dark:text-[#C79EB0] truncate">
                                        {char.title}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleCharacterInSession(char);
                                    }}
                                    title={isInSession ? 'Bỏ chọn nhân vật này' : 'Chọn nhân vật này'}
                                    className={`px-2 py-0.5 text-[10px] font-semibold rounded-xl transition-all cursor-pointer flex items-center gap-1 shadow-2xs ${
                                      isInSession
                                        ? 'bg-[#E58BB1] text-white'
                                        : 'bg-[#FFE8F2] dark:bg-[#47293B] text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-[#FFD4E7]'
                                    }`}
                                  >
                                    {isInSession ? (
                                      <>
                                        <Check className="w-3 h-3 stroke-[3]" />
                                        <span>{activeSessionId ? 'Đang chat' : 'Đã chọn'}</span>
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="w-3 h-3" />
                                        <span>Chọn</span>
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteCustomCharacter(char.id);
                                    }}
                                    className="p-1 rounded-lg text-[#A87289] hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer transition-colors"
                                    title="Xóa vĩnh viễn nhân vật này"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* Persona Accordion */}
                  <div className="rounded-2xl border border-[#F7D4E3]/70 dark:border-[#4A2C3B]/60 p-2 bg-white/40 dark:bg-white/[0.01]">
                    <div className="flex items-center justify-between mb-1">
                      <button
                        type="button"
                        onClick={() => setIsPersonasSectionOpen(!isPersonasSectionOpen)}
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#8C5A6E] dark:text-[#E5C5D3] hover:text-[#5C3A47] dark:hover:text-white transition-colors cursor-pointer p-1"
                      >
                        <Users className="w-3.5 h-3.5 text-[#E58BB1]" />
                        <span>Persona ({userPersonas.length})</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-[#C96990] transition-transform duration-200 ${
                            isPersonasSectionOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      <button
                        onClick={handleOpenCreatePersonaModal}
                        className="text-xs font-medium text-[#C96990] dark:text-[#F2A7C6] hover:underline flex items-center gap-1 cursor-pointer pr-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tạo mới</span>
                      </button>
                    </div>

                    {isPersonasSectionOpen && (
                      <div className="mt-2 space-y-1.5">
                        {userPersonas.map((persona) => {
                          const isSelected = activeSessionPersona.id === persona.id;

                          return (
                            <div
                              key={persona.id}
                              onClick={() => handleSelectPersonaForCurrentSession(persona)}
                              className={`w-full text-left p-2 rounded-2xl transition-all flex items-center justify-between gap-2.5 cursor-pointer border ${
                                isSelected
                                  ? 'bg-[#FFF5F9] dark:bg-[#38202E] shadow-2xs border-[#F3B6CF] dark:border-[#6E4058]'
                                  : 'hover:bg-white/60 dark:hover:bg-white/5 border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                <CharacterPortrait
                                  avatarKey={persona.avatar}
                                  name={persona.name}
                                  size="sm"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold text-[#5C3A47] dark:text-white truncate">
                                    {persona.name}
                                  </div>
                                  <div className="text-[10px] text-[#9E6B80] dark:text-[#C79EB0] truncate">
                                    {persona.bio ? persona.bio.slice(0, 45) : 'Chưa có mô tả'}
                                  </div>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectPersonaForCurrentSession(persona);
                                }}
                                title={isSelected ? 'Đang dùng Persona này' : 'Chọn Persona này cho đoạn chat'}
                                className={`px-2 py-0.5 text-[10px] font-semibold rounded-xl transition-all cursor-pointer shrink-0 flex items-center gap-1 shadow-2xs ${
                                  isSelected
                                    ? 'bg-[#E58BB1] text-white'
                                    : 'bg-[#FFE8F2] dark:bg-[#47293B] text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-[#FFD4E7]'
                                }`}
                              >
                                {isSelected ? (
                                  <>
                                    <Check className="w-3 h-3 stroke-[3]" />
                                    <span>Đang dùng</span>
                                  </>
                                ) : (
                                  <span>Chọn</span>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Saved Chat Sessions Accordion */}
                  <div className="rounded-2xl border border-[#F7D4E3]/70 dark:border-[#4A2C3B]/60 p-2 bg-white/40 dark:bg-white/[0.01]">
                    <div className="flex items-center justify-between mb-1">
                      <button
                        type="button"
                        onClick={() => setIsHistorySectionOpen(!isHistorySectionOpen)}
                        className="flex items-center gap-1.5 text-xs font-semibold text-[#8C5A6E] dark:text-[#E5C5D3] hover:text-[#5C3A47] dark:hover:text-white transition-colors cursor-pointer p-1"
                      >
                        <Cloud className="w-3.5 h-3.5 text-[#E58BB1]" />
                        <span>Lịch sử chat ({sessions.length})</span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-[#C96990] transition-transform duration-200 ${
                            isHistorySectionOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      <button
                        onClick={() => {
                          handleStartNewChat();
                          setIsMobileDrawerOpen(false);
                        }}
                        className="text-xs font-medium text-[#C96990] dark:text-[#F2A7C6] hover:underline cursor-pointer pr-1"
                      >
                        + Đoạn chat mới
                      </button>
                    </div>

                    {isHistorySectionOpen && (
                      <div className="mt-2 space-y-1.5">
                        {sessions.length === 0 ? (
                          <div className="px-3 py-4 text-xs text-[#9E6B80]/80 dark:text-[#C79EB0]/70 text-center">
                            Chưa có lịch sử trò chuyện
                          </div>
                        ) : (
                          sessions.map((sess) => {
                            const isCurrent = sess.id === activeSessionId;
                            const sessChars: CharacterData[] =
                              Array.isArray(sess.characters) && sess.characters.length > 0
                                ? sess.characters
                                : (sess.characterIds && sess.characterIds.length > 0
                                    ? customCharacters.filter((c) => sess.characterIds!.includes(c.id))
                                    : (sess.characterId
                                        ? customCharacters.filter((c) => c.id === sess.characterId)
                                        : []));
                            const isEditing = editingSessionId === sess.id;
                            return (
                              <div
                                key={sess.id}
                                onClick={() => {
                                  if (isEditing) return;
                                  setActiveSessionId(sess.id);
                                  setIsMobileDrawerOpen(false);
                                  if (sessChars.length > 0) {
                                    setSelectedCharacterId(sessChars[0].id);
                                  } else if (sess.characterId) {
                                    setSelectedCharacterId(sess.characterId);
                                  } else {
                                    setSelectedCharacterId(null);
                                  }
                                }}
                                className={`group p-2 rounded-2xl transition-all flex items-center justify-between gap-2 cursor-pointer border ${
                                  isCurrent
                                    ? 'bg-[#FFF5F9] dark:bg-[#38202E] border-[#F3B6CF] dark:border-[#6E4058]'
                                    : 'border-transparent hover:bg-white/50 dark:hover:bg-white/5'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  {isEditing ? (
                                    <div
                                      className="flex items-center gap-1.5"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <input
                                        type="text"
                                        autoFocus
                                        value={editingSessionTitle}
                                        onChange={(e) => setEditingSessionTitle(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') handleSaveRenameSession(sess.id);
                                          if (e.key === 'Escape') setEditingSessionId(null);
                                        }}
                                        className="w-full text-xs font-semibold px-2 py-1 rounded-lg bg-white dark:bg-[#20121B] border border-[#F3B6CF] dark:border-[#6E4058] text-[#5C3A47] dark:text-[#FCEBF2] outline-none"
                                      />
                                      <button
                                        onClick={() => handleSaveRenameSession(sess.id)}
                                        className="p-1 text-emerald-600 hover:text-emerald-700 cursor-pointer"
                                        title="Lưu tên"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        onClick={() => setEditingSessionId(null)}
                                        className="p-1 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                                        title="Hủy"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  ) : (
                                    <>
                                      <div className="text-xs font-semibold text-[#5C3A47] dark:text-[#FCEBF2] truncate">
                                        {sess.title || 'Đoạn chat'}
                                      </div>
                                      <div className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0] truncate mt-0.5">
                                        {sess.lastMessagePreview || 'Chưa có tin nhắn'}
                                      </div>
                                      <div className="text-[10px] text-[#C985A1] font-mono-tabular mt-0.5">
                                        {sess.messageCount} tin nhắn
                                      </div>
                                    </>
                                  )}
                                </div>

                                {!isEditing && (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => handleStartRenameSession(sess, e)}
                                      title="Đổi tên đoạn chat"
                                      className="p-1.5 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleDuplicateSession(sess.id, e)}
                                      title="Sao chép đoạn chat"
                                      className="p-1.5 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white rounded-lg hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleDeleteSession(sess.id, e)}
                                      title="Xóa đoạn chat này"
                                      className="p-1.5 text-[#A87289] hover:text-rose-600 rounded-lg hover:bg-rose-500/10 transition-colors cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Active Persona Summary Footer & Switcher */}
                <div className="relative p-2.5 border-t border-[#F7D4E3] dark:border-[#4A2C3B] bg-white/75 dark:bg-white/[0.02]">
                  {/* Persona Quick Picker Popover */}
                  {isPersonaPickerOpen && (
                    <div
                      className="absolute bottom-full left-2 right-2 mb-2 p-3 bg-white dark:bg-[#281622] border border-[#F5C6DA] dark:border-[#523042] rounded-3xl shadow-xl z-50 space-y-2 backdrop-blur-md"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-bold text-[#5C3A47] dark:text-white">
                          Chọn Persona cho đoạn chat
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsPersonaPickerOpen(false)}
                          className="p-1 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="max-h-48 overflow-y-auto space-y-1.5 pr-0.5">
                        {userPersonas.map((p) => {
                          const isSelected = p.id === activeSessionPersona.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleSelectPersonaForCurrentSession(p)}
                              className={`w-full text-left p-2 rounded-2xl flex items-center justify-between gap-2.5 transition-all cursor-pointer border ${
                                isSelected
                                  ? 'bg-[#FFF5F9] dark:bg-[#38202E] border-[#F3B6CF] dark:border-[#6E4058] shadow-2xs font-semibold'
                                  : 'border-transparent hover:bg-white/50 dark:hover:bg-white/5 text-[#7A4B5D] dark:text-[#E5C5D3]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <CharacterPortrait
                                  avatarKey={p.avatar}
                                  name={p.name}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs text-[#5C3A47] dark:text-white truncate">
                                    {p.name}
                                  </div>
                                  {p.bio && (
                                    <div className="text-[10px] text-[#9E6B80] dark:text-[#C79EB0] truncate">
                                      {p.bio}
                                    </div>
                                  )}
                                </div>
                              </div>
                              {isSelected && (
                                <span className="px-2 py-0.5 rounded-lg bg-[#E58BB1] text-white text-[10px] font-bold shrink-0">
                                  Đang chọn
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <div className="pt-2 border-t border-[#F7D4E3] dark:border-[#4A2C3B] flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            setIsPersonaPickerOpen(false);
                            handleOpenCreatePersonaModal();
                          }}
                          className="text-xs font-semibold text-[#C96990] dark:text-[#F2A7C6] hover:underline cursor-pointer flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tạo Persona mới</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsPersonaPickerOpen(false);
                            setActiveTab('profile');
                          }}
                          className="text-[11px] text-[#A87289] hover:underline cursor-pointer"
                        >
                          Quản lý ({userPersonas.length})
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Persona Bar in Footer */}
                  <div
                    onClick={() => setIsPersonaPickerOpen(!isPersonaPickerOpen)}
                    className="flex items-center justify-between gap-2.5 cursor-pointer p-1.5 rounded-2xl hover:bg-white/50 dark:hover:bg-white/5 transition-all"
                    title="Nhấp để đổi Persona cho đoạn chat này"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CharacterPortrait
                        avatarKey={activeSessionPersona.avatar}
                        name={activeSessionPersona.name}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#5C3A47] dark:text-white truncate flex items-center gap-1.5">
                          <span>{activeSessionPersona.name || 'Tôi'}</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded-md bg-[#FFE8F2] dark:bg-[#47293B] text-[#C96990] dark:text-[#F2A7C6] font-normal">
                            {activeSession ? 'Persona chat' : 'Mặc định'}
                          </span>
                        </div>
                        <div className="text-[10px] text-[#9E6B80] dark:text-[#C79EB0] truncate">
                          {activeSessionPersona.bio || 'Chưa có tiểu sử'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0 text-[#C96990]">
                      <ChevronUp className="w-4 h-4" />
                    </div>
                  </div>
                </div>
              </aside>

              {/* Center Stage: Roleplay Chat Canvas */}
              <section className="dayo-chat flex-1 flex flex-col bg-transparent min-w-0 relative h-full">
                {/* Mobile Chat Header Bar */}
                <div className="md:hidden flex items-center justify-between px-2.5 py-1.5 border-b border-[#F7D4E3] dark:border-[#4A2C3B] bg-white/90 dark:bg-[#24151E]/90 backdrop-blur-md shrink-0 z-20 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsMobileDrawerOpen(true)}
                    className="flex items-center gap-1.5 text-xs font-semibold text-[#8C4F6B] dark:text-[#F4C2D7] py-1.5 px-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer border border-[#F5C6DA] dark:border-[#523042] bg-white/60 dark:bg-white/5 shrink-0"
                    title="Mở menu danh sách"
                  >
                    <Menu className="w-4 h-4 stroke-[2.5]" />
                    <span>Menu</span>
                  </button>

                  <div className="flex items-center gap-1.5 min-w-0 flex-1 px-1">
                    <span className="w-2 h-2 rounded-full bg-[#E58BB1] shrink-0 animate-pulse" />
                    <span className="text-xs font-bold text-[#5C3A47] dark:text-[#FCEBF2] truncate">
                      {activeCharacter ? activeCharacter.name : (activeSession?.title || 'Trò chuyện tự do')}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsRoleplayFormatModalOpen(true)}
                      title="Định dạng Roleplay"
                      className="p-1.5 rounded-xl border transition-all cursor-pointer bg-white/70 dark:bg-[#281722]/80 border-[#F5C6DA] dark:border-[#523042] text-[#8C4F6B] dark:text-[#F4C2D7]"
                    >
                      <Palette className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAiConfigDrawerOpen(!isAiConfigDrawerOpen)}
                      title="Cấu hình AI"
                      className={`p-1.5 rounded-xl border transition-all cursor-pointer ${
                        isAiConfigDrawerOpen
                          ? 'bg-[#E58BB1] text-white border-[#E58BB1]'
                          : 'bg-white/70 dark:bg-[#281722]/80 border-[#F5C6DA] dark:border-[#523042] text-[#8C4F6B] dark:text-[#F4C2D7]'
                      }`}
                    >
                      <Wrench className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Floating Buttons on Desktop */}
                <div className="hidden md:flex items-center gap-2 absolute top-3.5 right-4 z-20">
                  <button
                    type="button"
                    onClick={() => setIsRoleplayFormatModalOpen(true)}
                    title="Định dạng Roleplay (*hành động*, &quot;thoại&quot;, chữ thường)"
                    className="p-2.5 rounded-2xl border transition-all cursor-pointer shadow-2xs backdrop-blur-xs bg-white/75 dark:bg-[#281722]/80 hover:bg-[#FFE8F2] dark:hover:bg-[#3D2230] border-[#F5C6DA] dark:border-[#523042] text-[#8C4F6B] dark:text-[#F4C2D7] flex items-center gap-1.5 text-xs font-semibold"
                  >
                    <Palette className="w-4 h-4 text-[#E58BB1]" />
                    <span>Định dạng</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAiConfigDrawerOpen(!isAiConfigDrawerOpen)}
                    title="Cấu hình AI"
                    className={`p-2.5 rounded-2xl border transition-all cursor-pointer shadow-2xs backdrop-blur-xs ${
                      isAiConfigDrawerOpen
                        ? 'bg-[#E58BB1] text-white border-[#E58BB1]'
                        : 'bg-white/75 dark:bg-[#281722]/80 hover:bg-[#FFE8F2] dark:hover:bg-[#3D2230] border-[#F5C6DA] dark:border-[#523042] text-[#8C4F6B] dark:text-[#F4C2D7]'
                    }`}
                  >
                    <Wrench className="w-4 h-4" />
                  </button>
                </div>

                    {/* Messages Stream */}
                    <div
                      ref={messagesContainerRef}
                      onScroll={handleMessagesScroll}
                      className="dayo-messages flex-1 overflow-y-auto px-3 sm:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6 relative"
                    >
                      {visibleMessages.length === 0 && !isGenerating ? (
                        <div className="dayo-empty h-full flex flex-col items-center justify-center gap-2.5 text-xs text-[#9E6B80] dark:text-[#C79EB0] text-center px-4">
                          <svg className="dayo-illustration" viewBox="0 0 320 200" fill="none" aria-hidden="true">
                            <path className="dayo-illustration-cloud" d="M67 158h186c15 0 27-9 27-21 0-11-9-20-22-21-3-22-21-35-43-32-11-22-36-34-59-27-18 5-30 19-34 36-22-8-43 5-47 24-16 0-27 9-27 21 0 11 10 20 19 20Z" />
                            <g className="dayo-illustration-line" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M76 111c-3-10-3-26 0-37 11 2 20 7 26 13 11-4 24-4 35 0 7-6 16-11 26-13 3 11 3 27 0 37 3 20-14 34-43 34s-47-14-44-34Z" />
                              <path d="M91 104c2-2 5-2 7 0m42 0c2-2 5-2 7 0m-31 12 4 3 4-3m-4 3c0 4-3 6-6 6m6-6c0 4 3 6 6 6m-37-9-13-2m13 8-13 2m75-10 13-2m-13 8 13 2" />
                              <path d="M185 105c0-18 12-29 31-29s31 11 31 29v8c0 20-12 32-31 32s-31-12-31-32v-8Z" />
                              <path d="M187 87c-8-5-15-2-18 6-4 10-2 21 4 24 4 2 8 0 12-4m60-26c8-5 15-2 18 6 4 10 2 21-4 24-4 2-8 0-12-4" />
                              <path d="M198 105c2-2 5-2 7 0m23 0c2-2 5-2 7 0m-23 11 4 3 4-3m-4 3v4m-5 2c3 3 7 3 10 0" />
                              <path d="M64 76c0-6-5-10-10-10 5 0 10-5 10-10 0 5 5 10 10 10-5 0-10 4-10 10Zm192-7c0-5-4-9-9-9 5 0 9-4 9-9 0 5 4 9 9 9-5 0-9 4-9 9Z" />
                            </g>
                          </svg>
                          <strong className="dayo-empty-title">{activeCharacter ? activeCharacter.name : 'Trò chuyện tự do'}</strong>
                        </div>
                      ) : (
                        visibleMessages.map((msg: ChatMessageData) => {
                          const isModel = msg.role === 'model';
                          return (
                            <motion.div
                              key={msg.id}
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.16 }}
                              className={`message-viewport-item flex gap-2 sm:gap-3.5 max-w-[94vw] sm:max-w-3xl ${
                                isModel ? 'mr-auto' : 'ml-auto flex-row-reverse'
                              }`}
                            >
                              {!isModel && (
                                <CharacterPortrait
                                  avatarKey={activeSessionPersona.avatar}
                                  name={activeSessionPersona.name}
                                  size="md"
                                  className="mt-1 shrink-0"
                                />
                              )}

                              <div
                                className={`flex flex-col ${
                                  isModel ? 'items-start' : 'items-end'
                                } min-w-0`}
                              >
                                {!isModel && (
                                    <div className="flex items-center gap-2 mb-1 px-1 text-xs text-[#9E6B80] dark:text-[#C79EB0]">
                                      <span className="font-semibold text-[#5C3A47] dark:text-[#FCEBF2]">
                                        {activeSessionPersona.name || 'Bạn'}
                                      </span>
                                    </div>
                                  )}

                                  {editingMsgId === msg.id ? (
                                  <div className="w-full min-w-[260px] sm:min-w-[340px] space-y-2 p-1">
                                    <textarea
                                      rows={4}
                                      value={editingMsgContent}
                                      onChange={(e) => setEditingMsgContent(e.target.value)}
                                      className="w-full p-3 rounded-2xl text-xs sm:text-sm bg-white dark:bg-[#1E1119] border border-[#E58BB1] focus:outline-hidden text-[#5C3A47] dark:text-white resize-y"
                                    />
                                    <div className="flex items-center justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setEditingMsgId(null)}
                                        className="px-3 py-1 rounded-xl bg-black/5 dark:bg-white/5 text-[11px] font-semibold text-[#8C4F6B] dark:text-[#E8D4DD] hover:bg-black/10 cursor-pointer"
                                      >
                                        Hủy
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveEditMessage(msg.id)}
                                        className="px-3.5 py-1 rounded-xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[11px] font-semibold text-[#5C3244] border border-[#F2A7C6] cursor-pointer shadow-2xs"
                                      >
                                        Lưu
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex flex-col w-fit max-w-full">
                                    <div
                                      className={`px-3.5 py-2.5 sm:px-5 sm:py-4 rounded-2xl sm:rounded-3xl text-[14px] sm:text-[15px] leading-relaxed whitespace-pre-wrap break-words ${
                                        isModel
                                          ? 'bg-white/95 dark:bg-[#281722] text-[#5C3A47] dark:text-[#FCEBF2] border border-[#F5C6DA] dark:border-[#523042] shadow-2xs'
                                          : 'bg-[#F9C6DC] dark:bg-[#4A2538] text-[#52293A] dark:text-[#FFF0F6] border border-[#F3B2CE] dark:border-[#6E3B54] shadow-2xs'
                                      }`}
                                    >
                                      {(() => {
                                        const effText = String(getEffectiveMessageText(msg) || '');
                                        return effText.startsWith('[YÊU CẦU SCENARIO START]:') || effText.includes('Khởi tạo phân cảnh') ? (
                                          <div className="space-y-1 text-left">
                                            <div className="font-bold text-xs text-[#8C4F6B] dark:text-[#FFC2DD] flex items-center gap-1.5">
                                              <span>🎬 Khởi tạo phân cảnh (Scenario Start)</span>
                                            </div>
                                            <div className="text-[12px] opacity-90 italic font-sans whitespace-pre-wrap">
                                              {effText.match(/kịch bản:\s*"([^"]+)"/)?.[1] ||
                                               effText.match(/khác nhau mỗi lần:\*\s*([\s\S]+)$/)?.[1]?.trim() ||
                                               effText.replace(/^\*Khởi tạo phân cảnh[^*]*\*\s*:?\s*/i, '').trim() ||
                                               'Bắt đầu phân cảnh câu chuyện mới'}
                                            </div>
                                          </div>
                                        ) : (
                                          renderRoleplayContent(effText, roleplayFormatConfig, darkMode)
                                        );
                                      })()}
                                    </div>

                                    {/* Message Action Toolbar (Version < >, Copy, Edit, Regenerate, Delete) */}
                                    <div
                                      className={`inline-flex items-center gap-1 mt-1.5 px-2 py-1 rounded-xl bg-white/90 dark:bg-[#281722]/95 border border-[#F5C6DA] dark:border-[#523042] shadow-2xs w-fit ${
                                        isModel ? 'self-start' : 'self-end'
                                      }`}
                                    >
                                      {/* Bộ đếm giá theo model đã chọn qua tổng giá token của tin vừa rồi (input, output, cache) */}
                                      {isModel && (() => {
                                        try {
                                          const modelName = String(msg?.tokenUsage?.model || userProfile?.aiConfig?.model || 'claude-sonnet-5-5').replace(/^req\//, '');
                                          const effText = String(getEffectiveMessageText(msg) || '');
                                          const cost = (typeof msg?.costVnd === 'number' && Number.isFinite(msg.costVnd))
                                            ? msg.costVnd
                                            : (calculateDetailedModelCost(
                                                modelName,
                                                msg?.tokenUsage ? {
                                                  prompt_tokens: msg.tokenUsage.promptTokens,
                                                  completion_tokens: msg.tokenUsage.completionTokens,
                                                  total_tokens: msg.tokenUsage.totalTokens,
                                                  prompt_tokens_details: { cached_tokens: msg.tokenUsage.cachedTokens },
                                                } : null,
                                                undefined,
                                                effText
                                              )?.totalCostVnd || 0);

                                          const inTok = Number(msg?.tokenUsage?.promptTokens ?? Math.round(effText.length * 0.8)) || 0;
                                          const outTok = Number(msg?.tokenUsage?.completionTokens ?? Math.round(effText.length / 3.2)) || 0;
                                          const cacheTok = Number(msg?.tokenUsage?.cachedTokens ?? 0) || 0;

                                          return (
                                            <div
                                              className="hidden px-1.5 py-0.5 rounded-lg bg-pink-500/10 dark:bg-pink-400/10 text-[10px] font-mono-tabular font-medium text-[#8C4F6B] dark:text-[#F4C2D7] mr-1 select-none cursor-help border border-pink-400/20"
                                              title={`Chi phí lượt này: ${formatCostDisplay(cost)}\nModel: ${modelName}\nĐầu vào: ${inTok.toLocaleString()} tok\nĐầu ra: ${outTok.toLocaleString()} tok\nĐã cache: ${cacheTok.toLocaleString()} tok`}
                                            >
                                              {formatCostDisplay(cost)}
                                            </div>
                                          );
                                        } catch (err) {
                                          console.warn('Error in message cost badge:', err);
                                          return null;
                                        }
                                      })()}

                                      <button
                                        type="button"
                                        onClick={() => handleCopyMessage(msg.id, getEffectiveMessageText(msg))}
                                        className="p-1 rounded-lg text-[#8C4F6B] dark:text-[#F4C2D7] hover:text-[#5C3A47] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors"
                                        title="Sao chép tin nhắn"
                                      >
                                        {copiedMsgId === msg.id ? (
                                          <Check className="w-3.5 h-3.5 text-emerald-500 stroke-[3]" />
                                        ) : (
                                          <Copy className="w-3.5 h-3.5" />
                                        )}
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleStartEditMessage(msg)}
                                        className="p-1 rounded-lg text-[#8C4F6B] dark:text-[#F4C2D7] hover:text-[#5C3A47] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors"
                                        title="Chỉnh sửa tin nhắn"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>

                                      {Array.isArray(msg.variants) && msg.variants.length > 1 && (() => {
                                        const vIdx = Math.max(0, Math.min(msg.variants.length - 1, msg.activeVariantIndex || 0));
                                        return (
                                          <div className="inline-flex items-center gap-0.5 pr-1 mr-0.5 border-r border-[#F5C6DA] dark:border-[#523042] text-[10px] font-mono-tabular text-[#8C4F6B] dark:text-[#F4C2D7]">
                                            <button
                                              type="button"
                                              onClick={() => handleSwitchMessageVariant(msg.id, -1)}
                                              disabled={isGenerating}
                                              className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                                              title="Phiên bản trước"
                                            >
                                              <ChevronLeft className="w-3 h-3" />
                                            </button>
                                            <span className="px-0.5 select-none">{vIdx + 1}/{msg.variants.length}</span>
                                            <button
                                              type="button"
                                              onClick={() => handleSwitchMessageVariant(msg.id, 1)}
                                              disabled={isGenerating}
                                              className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                                              title="Phiên bản sau"
                                            >
                                              <ChevronRight className="w-3 h-3" />
                                            </button>
                                          </div>
                                        );
                                      })()}

                                      <button
                                        type="button"
                                        onClick={() => handleRegenerateMessage(msg.id)}
                                        disabled={isGenerating}
                                        className="p-1 rounded-lg text-[#C96990] dark:text-[#F2A7C6] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors disabled:opacity-40"
                                        title={
                                          isModel
                                            ? 'Tạo lại câu trả lời này (Regenerate)'
                                            : 'Yêu cầu AI trả lời lại cho tin nhắn này (Regenerate)'
                                        }
                                      >
                                        <RotateCcw className="w-3.5 h-3.5" />
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => setStageModalTargetMsgId(msg.id)}
                                        className="px-1.5 py-0.5 rounded-lg text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-[#FFF0F6] dark:hover:bg-white/10 cursor-pointer transition-colors inline-flex items-center gap-1 text-[11px] font-semibold"
                                        title="Stage of Literary: Nhập điểm muốn cải thiện (lưu Index, không mất khi Regenerate)"
                                      >
                                        <Wand2 className="w-3.5 h-3.5 text-[#E58BB1]" />
                                        <span className="hidden sm:inline">Stage</span>
                                        {getActiveLiteraryStageTexts(literaryStageItems, activeSessionId).length > 0 && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-[#E58BB1]" />
                                        )}
                                      </button>

                                      {isModel && (
                                        <button
                                          type="button"
                                          onClick={() => handleSendMessage(undefined, '*Viết tiếp diễn biến ngay từ câu bị ngắt...*')}
                                          disabled={isGenerating}
                                          className="px-1.5 py-0.5 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer transition-colors disabled:opacity-40 flex items-center gap-1 text-[11px] font-semibold"
                                          title="Yêu cầu AI viết tiếp ngay đoạn vừa bị ngắt"
                                        >
                                          <Play className="w-3 h-3 fill-current" />
                                          <span className="hidden sm:inline">Viết tiếp</span>
                                        </button>
                                      )}

                                      <button
                                        type="button"
                                        onClick={() => handleDeleteMessageClick(msg.id)}
                                        className={`p-1 rounded-lg cursor-pointer transition-all ${
                                          deleteConfirmMsgId === msg.id
                                            ? 'bg-rose-500 text-white animate-pulse'
                                            : 'text-[#8C4F6B] dark:text-[#F4C2D7] hover:text-rose-600 hover:bg-rose-500/10'
                                        }`}
                                        title={
                                          deleteConfirmMsgId === msg.id
                                            ? 'Bấm lần nữa để xóa'
                                            : 'Double click để xóa'
                                        }
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (deleteFromHereConfirmId === msg.id) {
                                            executeDeleteFromHereDown(msg.id);
                                          } else {
                                            setDeleteFromHereConfirmId(msg.id);
                                            setTimeout(() => setDeleteFromHereConfirmId(null), 3000);
                                          }
                                        }}
                                        className={`p-1 rounded-lg cursor-pointer transition-all flex items-center gap-1 ${
                                          deleteFromHereConfirmId === msg.id
                                            ? 'bg-rose-600 text-white animate-pulse px-2 text-[10px] font-bold'
                                            : 'text-[#8C4F6B] dark:text-[#F4C2D7] hover:text-rose-600 hover:bg-rose-500/10'
                                        }`}
                                        title={
                                          deleteFromHereConfirmId === msg.id
                                            ? 'Bấm lần nữa để xác nhận xóa từ tin này xuống hết'
                                            : 'Xóa từ tin nhắn này xuống hết bên dưới'
                                        }
                                      >
                                        <ArrowDownToLine className="w-3.5 h-3.5" />
                                        {deleteFromHereConfirmId === msg.id && <span>Xóa xuống hết?</span>}
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </motion.div>
                          );
                        })
                      )}

                      {Boolean(
                        activeSessionId &&
                        generatingSessionId === activeSessionId &&
                        (() => {
                          const currentList = activeMessages;
                          const lastMsg = currentList[currentList.length - 1];
                          // Chỉ hiển thị "Đang phản hồi..." khi AI đang chuẩn bị nhả chữ (tin nhắn chưa có nội dung hoặc vừa gửi)
                          return !lastMsg || lastMsg.role === 'user' || !lastMsg.content;
                        })()
                      ) && (
                        <div className="max-w-2xl mr-auto flex items-center">
                          <div className="px-5 py-3 rounded-3xl bg-white/80 dark:bg-[#281722]/80 backdrop-blur-md border border-[#F5C6DA]/70 dark:border-[#523042]/70 text-xs text-[#B85D82] dark:text-[#F4B8D1] italic font-display flex items-center gap-2 shadow-2xs">
                            <Cloud className="w-4 h-4 animate-bounce" />
                            <span>Đang phản hồi...</span>
                          </div>
                        </div>
                      )}

                      {chatError && (
                        <div
                          className={`max-w-2xl mx-auto p-4 rounded-3xl border shadow-2xs transition-all text-xs ${
                            chatError.type === 'demand'
                              ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                              : chatError.type === 'quota'
                              ? 'bg-fuchsia-50 dark:bg-fuchsia-950/40 border-fuchsia-300 dark:border-fuchsia-800 text-fuchsia-900 dark:text-fuchsia-200'
                              : chatError.type === 'auth'
                              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
                              : chatError.type === 'safety'
                              ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                              : chatError.type === 'aborted'
                              ? 'bg-zinc-100 dark:bg-zinc-800/60 border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800/60 text-red-800 dark:text-red-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-current" />
                              <div className="space-y-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wider bg-black/10 dark:bg-white/10 shrink-0">
                                    {chatError.badge}
                                  </span>
                                  <span className="font-semibold text-sm leading-tight">
                                    {chatError.message}
                                  </span>
                                </div>
                                {chatError.hint && (
                                  <p className="text-[11px] opacity-85 leading-relaxed pt-0.5">
                                    💡 {chatError.hint}
                                  </p>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setChatError(null)}
                              className="p-1 rounded-lg opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer shrink-0"
                              title="Đóng thông báo"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Banner thông báo xoay key tự động khi Rate Limit */}
                      {keyRotatedToast && (
                        <div className="max-w-2xl mx-auto p-3 rounded-2xl bg-gradient-to-r from-amber-50 to-rose-50 dark:from-amber-950/40 dark:to-rose-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex items-center justify-between gap-2 shadow-xs">
                          <div className="flex items-center gap-2">
                            <RotateCw className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span className="font-medium">{keyRotatedToast}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setKeyRotatedToast(null)}
                            className="p-1 rounded-lg opacity-70 hover:opacity-100 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {showScrollBottomBtn && visibleMessages.length > 0 && (
                        <div className="sticky bottom-3 left-0 right-0 flex justify-center pointer-events-none z-20">
                          <button
                            type="button"
                            onClick={() => scrollToChatBottom('smooth')}
                            className="pointer-events-auto px-3.5 py-1.5 rounded-full bg-[#FFE8F2]/95 dark:bg-[#3D2230]/95 hover:bg-[#F9BDD7] dark:hover:bg-[#523042] text-[#7A3654] dark:text-[#FAD2E1] border border-[#E58BB1] shadow-md text-xs font-bold transition-all cursor-pointer active:scale-95"
                            title="Kéo xuống cuối đoạn chat"
                          >
                            ↓ Cuối đoạn chat
                          </button>
                        </div>
                      )}

                      <div ref={chatEndRef} />
                    </div>

                    {/* Composer Bar */}
                    <div className="dayo-composer p-2.5 sm:p-4 md:px-8 border-t border-[#F7D4E3] dark:border-[#4A2C3B] bg-white/80 dark:bg-[#24151E]/80 backdrop-blur-md pb-[max(env(safe-area-inset-bottom),0.625rem)]">
                      <form
                        onSubmit={handleSendMessage}
                        className="max-w-4xl mx-auto flex flex-col gap-1.5"
                      >
                        <div className="flex items-center justify-between text-[11px] sm:text-xs text-[#9E6B80] dark:text-[#C79EB0] px-1 gap-2 flex-wrap">
                          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                            {/* 2 Pre-configs: CHAT RP & VIẾT CHƯƠNG DÀI */}
                            <div className="flex items-center p-0.5 rounded-full bg-[#FFE8F2] dark:bg-[#3D2230] border border-[#F5C6DA] dark:border-[#523042]">
                              <button
                                type="button"
                                onClick={() => {
                                  setPreConfigMode('chat_rp');
                                  try {
                                    localStorage.setItem('dayo_preconfig_mode', 'chat_rp');
                                  } catch {}
                                }}
                                className={`px-2.5 py-0.5 rounded-full font-bold transition-all text-[10px] sm:text-[11px] cursor-pointer ${
                                  preConfigMode === 'chat_rp'
                                    ? 'bg-[#B85D82] text-white shadow-2xs'
                                    : 'text-[#9E6B80] dark:text-[#C79EB0] hover:text-[#7A3654] dark:hover:text-[#FAD2E1]'
                                }`}
                                title="Chat RP: Mặc định. TTFT nhanh, prose dày, giọng ổn định"
                              >
                                CHAT RP
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPreConfigMode('viet_chuong_dai');
                                  try {
                                    localStorage.setItem('dayo_preconfig_mode', 'viet_chuong_dai');
                                  } catch {}
                                }}
                                className={`px-2.5 py-0.5 rounded-full font-bold transition-all text-[10px] sm:text-[11px] cursor-pointer ${
                                  preConfigMode === 'viet_chuong_dai'
                                    ? 'bg-[#B85D82] text-white shadow-2xs'
                                    : 'text-[#9E6B80] dark:text-[#C79EB0] hover:text-[#7A3654] dark:hover:text-[#FAD2E1]'
                                }`}
                                title="Viết chương dài: Plot coherence, nhiều nhân vật, twist, 1 req ra cả chương"
                              >
                                VIẾT CHƯƠNG DÀI
                              </button>
                            </div>

                            {/* PureRandom Toggle Button */}
                            <button
                              type="button"
                              onClick={() => {
                                setIsPureRandom((prev) => {
                                  const next = !prev;
                                  try {
                                    localStorage.setItem('dayo_pure_random', String(next));
                                  } catch {}
                                  return next;
                                });
                              }}
                              className={`px-2.5 py-0.5 rounded-full font-bold transition-all text-[10px] sm:text-[11px] cursor-pointer border ${
                                isPureRandom
                                  ? 'bg-[#B85D82] text-white border-[#B85D82] shadow-2xs'
                                  : 'bg-[#FFE8F2] dark:bg-[#3D2230] text-[#9E6B80] dark:text-[#C79EB0] border-[#F5C6DA] dark:border-[#523042] hover:text-[#7A3654] dark:hover:text-[#FAD2E1]'
                              }`}
                              title="PureRandom: Ngẫu nhiên toàn diện, bám rất nhẹ vào card, không mớm mẫu prompt, tự do brainstorm sáng tạo"
                            >
                              PureRandom
                            </button>

                            {/* Chỉ hiện khi ngân sách gần cạn; ẩn để header gọn. */}
                            {budgetLimitVnd < 1000 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTempBudgetInput(String(budgetLimitVnd || 50000));
                                  setIsQuotaModalOpen(true);
                                }}
                                className={`px-2.5 py-0.5 rounded-full font-mono text-[10px] sm:text-[11px] font-bold transition-all cursor-pointer border ${
                                  budgetLimitVnd < 500
                                    ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-400 dark:border-rose-800 animate-pulse'
                                    : 'bg-[#FFF0F7] dark:bg-[#341C2B] text-[#7A3654] dark:text-[#FAD2E1] border-[#F5C6DA]/80 dark:border-[#523042]/80 hover:bg-[#FFE0EE]'
                                }`}
                                title="Bấm để xem và nạp thêm ngân sách VND"
                              >
                                {(Number.isFinite(budgetLimitVnd) ? budgetLimitVnd : 50000).toLocaleString('vi-VN')} VND
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setDirectorEnabled((prev) => {
                                  const next = !prev;
                                  setLocalItem('dayo_director_enabled', String(next));
                                  return next;
                                })
                              }
                              aria-pressed={directorEnabled}
                              className={`px-2.5 py-0.5 rounded-full border transition-colors cursor-pointer font-semibold ${directorEnabled ? 'bg-[#F9BDD7] text-[#5C3244] border-[#E58BB1]' : 'bg-transparent text-[#6E4253] dark:text-[#F4C2D7] border-[#F5C6DA] dark:border-[#523042]'}`}
                            >
                              Director {directorEnabled ? 'ON' : 'OFF'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setScenarioStartInput((prev) =>
                                  prev.replace(/thế giới\s*(đời thực\s*)?hiện đại/gi, '').trim()
                                );
                                setIsScenarioStartModalOpen(true);
                              }}
                              className="px-2.5 py-0.5 rounded-full bg-[#FFE8F2] dark:bg-[#3D2230] border border-[#F5C6DA] dark:border-[#523042] text-[#B85D82] dark:text-[#F4B8D1] hover:bg-[#FFD4E7] transition-all cursor-pointer font-semibold shadow-2xs text-[10px] sm:text-[11px]"
                              title="Khởi tạo phân cảnh mở đầu mới (Show Don't Tell - Không sao chép đề bài)"
                            >
                              Scenario Start
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsChatInputExpanded((prev) => !prev);
                                if (chatInputRef.current && isChatInputExpanded) {
                                  chatInputRef.current.style.height = 'auto';
                                }
                              }}
                              className="px-2.5 py-0.5 rounded-full bg-[#FFE8F2] dark:bg-[#3D2230] border border-[#F5C6DA] dark:border-[#523042] text-[#B85D82] dark:text-[#F4B8D1] hover:bg-[#FFD4E7] transition-all cursor-pointer font-semibold shadow-2xs text-[10px] sm:text-[11px] flex items-center gap-1"
                              title={isChatInputExpanded ? 'Thu gọn ô nhập' : 'Mở rộng ô nhập để viết dài'}
                            >
                              {isChatInputExpanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                              <span>{isChatInputExpanded ? 'Thu gọn' : 'Mở rộng'}</span>
                            </button>
                          </div>
                          <span className="font-mono-tabular">
                            {inputPrompt.length > 0 ? `${inputPrompt.length} ký tự` : ''}
                          </span>
                        </div>

                        <div className="flex items-end gap-2">
                          <textarea
                            ref={chatInputRef}
                            rows={isChatInputExpanded ? 6 : 1}
                            value={inputPrompt}
                            onChange={(e) => {
                              setInputPrompt(e.target.value);
                              const el = e.target;
                              if (!isChatInputExpanded) {
                                el.style.height = 'auto';
                                el.style.height = `${Math.min(Math.max(el.scrollHeight, 42), 260)}px`;
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                                e.preventDefault();
                                if (isGenerating) return;
                                handleSendMessage();
                              }
                            }}
                            placeholder="Nhập tin nhắn... (Shift+Enter để xuống dòng)"
                            className={`flex-1 overflow-y-auto px-3.5 py-2.5 sm:px-4 sm:py-3 text-xs sm:text-sm rounded-2xl sm:rounded-3xl bg-[#FFF7FA] dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] focus:outline-none focus:border-[#E58BB1] transition-all leading-relaxed ${
                              isChatInputExpanded
                                ? 'min-h-[140px] max-h-[380px] resize-y'
                                : 'min-h-[42px] max-h-48 resize-y'
                            }`}
                          />
                          {isGenerating ? (
                            <button
                              type="button"
                              onClick={handleStopGenerating}
                              className="px-3.5 sm:px-4 py-2.5 sm:py-3.5 rounded-2xl sm:rounded-3xl bg-[#F9BDD7]/85 hover:bg-[#F5ACC9] dark:bg-[#F9BDD7]/20 dark:hover:bg-[#F9BDD7]/30 border border-[#F2A7C6]/80 dark:border-[#F2A7C6]/40 backdrop-blur-md text-[#5C3244] dark:text-[#FFD6E7] font-semibold text-xs sm:text-sm transition-all flex items-center gap-1.5 sm:gap-2 cursor-pointer shrink-0 shadow-2xs active:scale-95"
                              title="Ngắt phản hồi AI"
                            >
                              <Square className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-[#C96990] dark:fill-[#FFAECE] text-[#C96990] dark:text-[#FFAECE]" />
                              <span>Dừng</span>
                            </button>
                          ) : (
                            <button
                              type="submit"
                              disabled={!inputPrompt.trim() || isGenerating}
                              className="px-3.5 sm:px-5 py-2.5 sm:py-3.5 rounded-2xl sm:rounded-3xl bg-[#F9BDD7] hover:bg-[#F5ACC9] disabled:opacity-45 text-[#5C3244] border border-[#F2A7C6] font-semibold text-xs sm:text-sm transition-colors flex items-center gap-1.5 sm:gap-2 cursor-pointer shrink-0 shadow-2xs"
                            >
                              <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                              <span className="hidden sm:inline">Gửi</span>
                            </button>
                          )}
                        </div>
                      </form>
                    </div>
              </section>

              {/* Right Sidebar: Collapsible AI Settings / Config (Đóng ra đóng vào) */}
              {isAiConfigDrawerOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs md:hidden"
                    onClick={() => setIsAiConfigDrawerOpen(false)}
                  />
                  <aside className="fixed inset-y-0 right-0 z-50 w-full sm:w-96 md:relative md:w-80 xl:w-88 md:inset-auto md:z-20 border-l border-[#F7D4E3] dark:border-[#4A2C3B] bg-white/95 dark:bg-[#21131B]/95 backdrop-blur-md flex flex-col shrink-0 shadow-2xl md:shadow-lg">
                  <div className="p-3.5 border-b border-[#F7D4E3] dark:border-[#4A2C3B] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#5C3A47] dark:text-white flex items-center gap-1.5">
                      <Sliders className="w-4 h-4 text-[#E58BB1]" />
                      <span>Thông số AI (Config)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsAiConfigDrawerOpen(false)}
                      className="px-3 py-1.5 rounded-xl bg-[#F9BDD7]/80 hover:bg-[#F5ACC9] dark:bg-[#F9BDD7]/20 dark:hover:bg-[#F9BDD7]/30 border border-[#F2A7C6]/70 dark:border-[#F2A7C6]/40 backdrop-blur-md text-[#5C3244] dark:text-[#FFD6E7] font-semibold text-xs flex items-center gap-1 cursor-pointer touch-manipulation shadow-2xs transition-all active:scale-95"
                      title="Đóng khay thông số AI"
                    >
                      <X className="w-4 h-4 stroke-[2.2] text-[#8C4F6B] dark:text-[#FFAECE]" />
                      <span>Đóng</span>
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
                    {/* Quản lý Provider, Model & Kho API Key Xoay Vòng */}
                    <ApiProviderKeyManager
                      userProfile={userProfile}
                      onChangeProfile={handleSaveProfileAndConfig}
                      compactMode={true}
                    />

                    {/* Temperature Slider */}
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7]">
                          Nhiệt độ (Temperature)
                        </span>
                        <span className="font-mono-tabular text-[#C96990] dark:text-[#F2A7C6] font-semibold">
                          {userProfile.aiConfig.temperature.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="1.5"
                        step="0.05"
                        value={userProfile.aiConfig.temperature}
                        onChange={(e) =>
                          handleSaveProfileAndConfig({
                            ...userProfile,
                            aiConfig: {
                              ...userProfile.aiConfig,
                              temperature: parseFloat(e.target.value),
                            },
                          })
                        }
                        className="w-full accent-[#E895B7] cursor-pointer"
                      />
                      <span className="text-[10px] text-[#A87289] mt-0.5 block">
                        Mức 0.90 tối ưu tả thực giác quan, tâm lý và drama
                      </span>
                    </div>

                    {/* Top-P Slider */}
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7]">
                          Top-P
                        </span>
                        <span className="font-mono-tabular text-[#C96990] dark:text-[#F2A7C6] font-semibold">
                          {userProfile.aiConfig.topP.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="1.0"
                        step="0.05"
                        value={userProfile.aiConfig.topP}
                        onChange={(e) =>
                          handleSaveProfileAndConfig({
                            ...userProfile,
                            aiConfig: {
                              ...userProfile.aiConfig,
                              topP: parseFloat(e.target.value),
                            },
                          })
                        }
                        className="w-full accent-[#E895B7] cursor-pointer"
                      />
                    </div>

                    {/* Max Tokens Slider */}
                    {(['frequencyPenalty', 'presencePenalty'] as const).map((key) => (
                      <div key={key}>
                        <div className="flex justify-between mb-1">
                          <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7]">
                            {key === 'frequencyPenalty' ? 'Frequency Penalty' : 'Presence Penalty'}
                          </span>
                          <span className="font-mono-tabular text-[#C96990] dark:text-[#F2A7C6] font-semibold">
                            {(userProfile.aiConfig[key] ?? 0).toFixed(2)}
                          </span>
                        </div>
                        <input
                          aria-label={key === 'frequencyPenalty' ? 'Frequency Penalty' : 'Presence Penalty'}
                          type="range"
                          min="-2"
                          max="2"
                          step="0.05"
                          value={userProfile.aiConfig[key] ?? 0}
                          onChange={(e) => handleSaveProfileAndConfig({
                            ...userProfile,
                            aiConfig: { ...userProfile.aiConfig, [key]: parseFloat(e.target.value) },
                          })}
                          className="w-full accent-[#E895B7] cursor-pointer"
                        />
                      </div>
                    ))}

                    <div>
                      {(() => {
                        const isStaliOrLarge = userProfile.aiConfig.provider === 'stali' || userProfile.aiConfig.provider === 'apiz' || userProfile.aiConfig.provider === 'gemini' || userProfile.aiConfig.provider === 'agy' || userProfile.aiConfig.provider === 'openrouter' || userProfile.aiConfig.provider === 'custom_openai';
                        const maxTokensUpperLimit = isStaliOrLarge ? 128000 : 64000;
                        return (
                          <>
                            <div className="flex justify-between items-center mb-1">
                              <span className="font-semibold text-[#6E4253] dark:text-[#F4C2D7] flex items-center gap-1.5">
                                <span>Max Tokens</span>
                                {userProfile.aiConfig.provider === 'stali' && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-normal">
                                    Mở rộng 128k
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min={128}
                                  max={maxTokensUpperLimit}
                                  step={256}
                                  value={userProfile.aiConfig.maxTokens}
                                  onChange={(e) => {
                                    const val = Math.min(maxTokensUpperLimit, Math.max(128, parseInt(e.target.value, 10) || 128));
                                    handleSaveProfileAndConfig({
                                      ...userProfile,
                                      aiConfig: {
                                        ...userProfile.aiConfig,
                                        maxTokens: val,
                                      },
                                    });
                                  }}
                                  className="w-24 px-2 py-0.5 text-right font-mono-tabular font-semibold text-xs rounded-lg border border-[#F5C6DA] dark:border-[#523042] bg-white dark:bg-white/5 text-[#C96990] dark:text-[#F2A7C6] outline-none"
                                />
                              </div>
                            </div>
                            <input
                              type="range"
                              min="128"
                              max={maxTokensUpperLimit}
                              step="256"
                              value={Math.min(maxTokensUpperLimit, userProfile.aiConfig.maxTokens)}
                              onChange={(e) =>
                                handleSaveProfileAndConfig({
                                  ...userProfile,
                                  aiConfig: {
                                    ...userProfile.aiConfig,
                                    maxTokens: parseInt(e.target.value, 10),
                                  },
                                })
                              }
                              className="w-full accent-[#E895B7] cursor-pointer"
                            />
                            <div className="flex justify-between text-[10px] text-[#A87289] mt-0.5">
                              <span>128</span>
                              <span>{isStaliOrLarge ? '32k' : '2k'}</span>
                              <span>{isStaliOrLarge ? '64k' : '4k'}</span>
                              <span>{isStaliOrLarge ? '128k' : '8k'}</span>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <PromptPresetPanel />
                    <PromptPreview />



                    {/* Nút mở nhanh Định Dạng Roleplay */}
                    <div className="pt-2 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
                      <button
                        type="button"
                        onClick={() => setIsRoleplayFormatModalOpen(true)}
                        className="w-full py-2.5 px-3.5 rounded-2xl bg-gradient-to-r from-[#FFF0F6] to-[#FFE4EF] dark:from-[#2F1A28] dark:to-[#381D2F] border border-[#F5C6DA] dark:border-[#523042] text-xs font-semibold text-[#8C4F6B] dark:text-[#F4C2D7] hover:border-[#E58BB1] transition-all cursor-pointer flex items-center justify-between shadow-2xs"
                      >
                        <span className="flex items-center gap-2">
                          <Palette className="w-4 h-4 text-[#E58BB1]" />
                          <span>Định dạng Roleplay (* *, " ")</span>
                        </span>
                        <ChevronRight className="w-4 h-4 opacity-60" />
                      </button>
                    </div>
                    {/* Nút Đóng & Quay lại Chat */}
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => setIsAiConfigDrawerOpen(false)}
                        className="w-full py-2.5 px-3.5 rounded-2xl bg-[#F9BDD7]/80 hover:bg-[#F5ACC9]/95 dark:bg-[#F9BDD7]/20 dark:hover:bg-[#F9BDD7]/30 border border-[#F2A7C6]/70 dark:border-[#F2A7C6]/40 backdrop-blur-md text-[#5C3244] dark:text-[#FFD6E7] font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-all cursor-pointer touch-manipulation active:scale-[0.98]"
                      >
                        <X className="w-4 h-4 stroke-[2.2] text-[#8C4F6B] dark:text-[#FFAECE]" />
                        <span>Đóng cấu hình & Quay lại Chat</span>
                      </button>
                    </div>
                  </div>
                </aside>
              </>
            )}
            </motion.div>
          )}

          {/* TAB 2: CHARACTERS */}
          {activeTab === 'characters' && (
            <motion.div
              key="characters"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="dayo-page flex-1 overflow-y-auto p-3.5 sm:p-10"
            >
              <div className="max-w-5xl mx-auto space-y-4 sm:space-y-6">
                <h1 className="dayo-page-title">Nhân vật</h1>
                {/* Mobile & Desktop Header: Thoát / Quay lại Khung chat (Pill chuẩn ảnh mẫu) */}
                <div className="pb-3.5 border-b border-[#F7D4E3]/60 dark:border-[#4A2C3B]/60 flex items-center">
                  <button
                    type="button"
                    onClick={handleExitToChat}
                    className="inline-flex items-center gap-2.5 px-6 py-2.5 sm:py-3 rounded-full bg-white/85 dark:bg-white/10 border border-[#F5C6DA] dark:border-white/20 text-sm sm:text-base font-semibold text-[#5C3A47] dark:text-[#FCEBF2] hover:bg-[#FFE8F2] dark:hover:bg-white/15 active:scale-95 cursor-pointer shadow-xs hover:shadow-sm transition-all touch-manipulation"
                    title="Quay lại khung chat"
                  >
                    <ChevronLeft className="w-5 h-5 stroke-[2.5] text-[#C96990] dark:text-[#F4C2D7]" />
                    <span>Quay lại khung chat</span>
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3 sm:gap-4">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#A87289]" />
                    <input
                      type="text"
                      placeholder="Tìm kiếm nhân vật..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-4 py-2 text-xs rounded-2xl bg-[#FFEAF3] dark:bg-[#331D2A] border border-[#F7D4E3] dark:border-[#4A2C3B] text-[#5C3A47] dark:text-white placeholder-[#A87289] focus:outline-none focus:ring-1 focus:ring-[#E58BB1]"
                    />
                  </div>

                  <button
                    onClick={() => {
                      setEditingCharId(null);
                      setCharForm({
                        name: '',
                        title: '',
                        category: '',
                        personality: '',
                        scenario: '',
                        firstMessage: '',
                        systemPrompt: '',
                        avatarKey: 'sakura',
                        tagsInput: '',
                        lore: '',
                        postHistoryInstructions: '',
                        alternateFirstMessagesInput: '',
                      });
                      setLoreSource('');
                      setLoreGenState({ loading: false, error: '' });
                      setIsCreatingChar(!isCreatingChar);
                    }}
                    className="px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold transition-colors flex items-center gap-1.5 sm:gap-2 cursor-pointer shrink-0 shadow-2xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isCreatingChar ? 'Đóng' : 'Tạo nhân vật'}</span>
                  </button>
                </div>

                {isCreatingChar && (
                  <div className="p-4 sm:p-6 rounded-3xl bg-white/95 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] space-y-5 sm:space-y-6 shadow-2xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-4 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
                      <div className="flex items-center justify-between w-full sm:w-auto">
                        <span className="text-sm font-semibold flex items-center gap-2">
                          <Cat className="w-4 h-4 text-[#E58BB1]" />
                          <span>{editingCharId ? 'Chỉnh sửa nhân vật' : 'Tạo nhân vật mới'}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsCreatingChar(false)}
                          className="sm:hidden p-1 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white cursor-pointer"
                          title="Đóng form tạo"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          value={aiConceptInput}
                          onChange={(e) => setAiConceptInput(e.target.value)}
                          placeholder="Nhập ý tưởng để AI điền giúp..."
                          className="px-3.5 py-2 text-xs rounded-2xl bg-[#FFF7FA] dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] w-full sm:w-64"
                        />
                        <button
                          type="button"
                          onClick={handleAutoGenerateCharacter}
                          disabled={isGeneratingConcept || !aiConceptInput.trim()}
                          className="px-3.5 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          <span>{isGeneratingConcept ? 'Đang tạo...' : 'AI Gợi ý'}</span>
                        </button>
                      </div>
                    </div>

                    <form
                      onSubmit={handleSaveCustomCharacter}
                      className="space-y-4 text-xs"
                    >
                      {/* One-Block Textarea (1 Cục Văn Bản) */}
                      <div>
                        <div className="flex justify-between items-center mb-2">
                          <label className="block font-bold text-xs text-[#5C3A47] dark:text-[#FCEBF2]">
                            Thông tin nhân vật (1 Cục văn bản duy nhất)
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCharForm({
                                  name: '',
                                  title: '',
                                  category: '',
                                  personality: '',
                                  scenario: '',
                                  firstMessage: '',
                                  systemPrompt: '',
                                  avatarKey: 'sakura',
                                  tagsInput: '',
                                  lore: '',
                                  postHistoryInstructions: '',
                                  alternateFirstMessagesInput: '',
                                });
                                setLoreSource('');
                                setLoreGenState({ loading: false, error: '' });
                                setAiConceptInput('');
                              }}
                              className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-900 text-[11px] font-semibold cursor-pointer transition-colors shadow-2xs"
                              title="Xóa trắng để dán nhân vật mới"
                            >
                              Xóa hết
                            </button>
                            <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-[#FFE8F2] dark:hover:bg-white/20 border border-[#F5C6DA] dark:border-[#523042] text-[11px] font-semibold text-[#C96990] dark:text-[#F2A7C6] cursor-pointer transition-colors shadow-2xs">
                              <Upload className="w-3 h-3" />
                              <span>Nạp file (.txt, .json)</span>
                              <input
                                type="file"
                                accept=".txt,.json,.md"
                                onChange={handleUploadCharacterFile}
                                className="hidden"
                              />
                            </label>
                          </div>
                        </div>

                        <textarea
                          rows={9}
                          required
                          placeholder="Dán toàn bộ thông tin nhân vật vào đây (tên, tính cách, bối cảnh, nghề nghiệp, cách xưng hô, kịch bản...). Khỏi chia trường, khỏi avatar, AI sẽ tự động phân tích và hóa thân."
                          value={charForm.systemPrompt}
                          onChange={(e) => {
                            const val = e.target.value;
                            let autoName = charForm.name;
                            if (!autoName || autoName === 'Nhân vật mới') {
                              const match = val.match(/(?:Tên|Name|Nhân vật)\s*[:=]\s*([^\n\r,.]+)/i);
                              if (match && match[1]) {
                                autoName = match[1].trim().slice(0, 50);
                              } else {
                                const firstLine = val.split('\n')[0]?.replace(/^[#\-*\s:]+/, '').trim() || '';
                                if (firstLine) autoName = firstLine.slice(0, 40);
                              }
                            }
                            setCharForm({
                              ...charForm,
                              systemPrompt: val,
                              personality: val.slice(0, 1000),
                              name: autoName || 'Nhân vật mới',
                            });
                          }}
                          className="w-full px-3.5 py-2.5 rounded-2xl bg-[#FFF7FA] dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] leading-relaxed font-sans text-xs focus:outline-none focus:border-[#E58BB1]"
                        />
                      </div>

                      {/* Tên card hiển thị (Tùy chọn) */}
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[#A87289] font-medium shrink-0">Tên thẻ Card:</span>
                        <input
                          type="text"
                          maxLength={80}
                          placeholder="Tự động trích xuất từ văn bản hoặc tự gõ..."
                          value={charForm.name}
                          onChange={(e) =>
                            setCharForm({ ...charForm, name: e.target.value })
                          }
                          className="flex-1 px-3 py-1.5 rounded-xl bg-[#FFF7FA] dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] font-semibold text-xs"
                        />
                      </div>

                      <details className="rounded-2xl border border-[#F5C6DA] dark:border-[#523042] bg-[#FFF7FA]/60 dark:bg-white/5 px-3 py-2">
                        <summary className="cursor-pointer text-[11px] font-semibold text-[#6E4253] dark:text-[#F4C2D7] select-none">
                          Advanced
                        </summary>
                        <div className="mt-2 space-y-2">
                          <div className="space-y-1.5">
                            <textarea
                              rows={3}
                              value={loreSource}
                              onChange={(e) => setLoreSource(e.target.value)}
                              placeholder="Raw notes. AI turns them into lorebook entries."
                              className="w-full px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] text-[11px] leading-relaxed focus:outline-none focus:border-[#E58BB1] resize-y"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] text-rose-600 dark:text-rose-300">
                                {loreGenState.error}
                              </span>
                              <button
                                type="button"
                                onClick={handleGenerateLore}
                                disabled={loreGenState.loading || loreSource.trim().length < 20}
                                className="px-3 py-1 rounded-xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] font-semibold text-[11px] disabled:opacity-40 cursor-pointer"
                              >
                                {loreGenState.loading ? 'Generating' : 'Generate'}
                              </button>
                            </div>
                          </div>
                          <textarea
                            rows={5}
                            value={charForm.lore}
                            onChange={(e) => setCharForm({ ...charForm, lore: e.target.value })}
                            placeholder={'Lorebook. One block per entry:\n[keys: fog, forest]\ndelay: 4\nsticky: 3\ncooldown: 2\nThe road is gone under the fog.'}
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] font-mono-tabular text-[11px] leading-relaxed focus:outline-none focus:border-[#E58BB1] resize-y"
                          />
                          <textarea
                            rows={2}
                            value={charForm.postHistoryInstructions}
                            onChange={(e) => setCharForm({ ...charForm, postHistoryInstructions: e.target.value })}
                            placeholder="Post-history instructions for this character only"
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] text-[11px] leading-relaxed focus:outline-none focus:border-[#E58BB1] resize-y"
                          />
                          <textarea
                            rows={2}
                            value={charForm.alternateFirstMessagesInput}
                            onChange={(e) => setCharForm({ ...charForm, alternateFirstMessagesInput: e.target.value })}
                            placeholder="Alternate openings, one per line"
                            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] text-[11px] leading-relaxed focus:outline-none focus:border-[#E58BB1] resize-y"
                          />
                        </div>
                      </details>

                      <div className="flex items-center justify-end gap-3 pt-2">
                        <button
                          type="button"
                          onClick={() => setIsCreatingChar(false)}
                          className="px-4 py-2 rounded-2xl border border-[#F5C6DA] dark:border-[#523042] font-semibold cursor-pointer"
                        >
                          Hủy
                        </button>
                        <button
                          type="submit"
                          className="px-5 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] font-semibold cursor-pointer shadow-2xs"
                        >
                          Lưu Card Nhân Vật
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {filteredCharacters.length === 0 ? (
                  <div className="p-16 rounded-3xl bg-white/75 dark:bg-white/[0.02] border border-dashed border-[#F3B6CF] dark:border-[#523042] text-center text-xs text-[#9E6B80] dark:text-[#C79EB0] space-y-3">
                    <div className="flex justify-center gap-3 text-[#E58BB1]">
                      <Cat className="w-6 h-6" />
                      <Cloud className="w-6 h-6" />
                      <Dog className="w-6 h-6" />
                    </div>
                    <div>Chưa có nhân vật nào. Nhấn "Tạo nhân vật" để thêm mới.</div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {filteredCharacters.map((char) => (
                      <div
                        key={char.id}
                        className="p-6 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] flex flex-col justify-between gap-5 shadow-2xs"
                      >
                        <div className="space-y-4">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex items-center gap-3.5 min-w-0 flex-1">
                              <CharacterPortrait
                                avatarKey={char.avatarKey}
                                name={char.name}
                                size="lg"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-base sm:text-lg font-bold font-display text-[#5C3A47] dark:text-white truncate">
                                  {char.name}
                                </div>
                                {char.title && (
                                  <p className="text-xs font-semibold text-[#C96990] dark:text-[#F2A7C6] truncate">
                                    {char.title}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[10px] font-mono text-emerald-700 dark:text-emerald-300 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                              <span>Firestore: characters/{char.id.slice(0, 10)}</span>
                            </div>
                          </div>

                          {/* Full Character Description / System Prompt */}
                          <div className="p-4 rounded-2xl bg-[#FFF7FA] dark:bg-white/[0.03] border border-[#F5C6DA]/80 dark:border-[#523042]/80 space-y-1.5 flex-1">
                            <div className="text-[11px] font-bold text-[#8C4F6B] dark:text-[#F4C2D7] flex items-center justify-between">
                              <span>Mô tả & Hướng dẫn nhân vật (Instruction)</span>
                              <span className="text-[10px] font-normal text-[#A87289]">
                                {(char.systemPrompt || char.personality || '').length} ký tự
                              </span>
                            </div>
                            <p className="text-xs text-[#5C3A47] dark:text-[#E5C5D3] whitespace-pre-line leading-relaxed max-h-44 overflow-y-auto pr-1">
                              {char.systemPrompt || char.personality || 'Chưa có thông tin chi tiết.'}
                            </p>
                          </div>
                        </div>

                        {/* Card Footer: ONLY Edit and Delete */}
                        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
                          <button
                            type="button"
                            onClick={() => openEditCharModal(char)}
                            className="px-4 py-2 rounded-2xl bg-[#FFF5F9] dark:bg-[#38202E] hover:bg-[#FFE8F2] border border-[#F5C6DA] dark:border-[#523042] text-xs font-semibold text-[#6E4253] dark:text-[#FCEBF2] flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#E58BB1]" />
                            <span>Chỉnh sửa</span>
                          </button>
                          
                          <button
                            type="button"
                            onClick={() => handleDeleteCustomCharacter(char.id)}
                            className="px-3.5 py-2 rounded-2xl bg-white/70 dark:bg-white/5 hover:bg-[#FFEAEA] dark:hover:bg-[#4A1E29] border border-[#F5C6DA] dark:border-[#523042] text-xs font-semibold text-[#C96990] hover:text-[#B84A77] flex items-center gap-1.5 cursor-pointer transition-colors"
                            title="Xóa nhân vật"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Xóa</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {/* TAB: STAGE OF LITERARY */}
          {activeTab === 'literary_stage' && (
            <motion.div
              key="literary_stage"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="flex-1 flex overflow-hidden"
            >
              <LiteraryStageTab
                items={literaryStageItems}
                activeSessionId={activeSessionId}
                activeSessionTitle={activeSession?.title || activeCharacter?.name || 'Cuộc chat hiện tại'}
                onChange={setLiteraryStageItems}
                onBackToChat={handleExitToChat}
              />
            </motion.div>
          )}

          {/* TAB 3: AI PARAMETERS */}
          {activeTab === 'ai_settings' && (
            <motion.div
              key="ai_settings"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="dayo-page flex-1 overflow-y-auto p-3.5 sm:p-10"
            >
              <div className="max-w-4xl mx-auto space-y-4 sm:space-y-6">
                <h1 className="dayo-page-title">Thông số AI</h1>
                {/* Mobile & Desktop Header: Thoát / Quay lại Khung chat (Pill chuẩn ảnh mẫu) */}
                <div className="pb-3.5 border-b border-[#F7D4E3]/60 dark:border-[#4A2C3B]/60 flex items-center">
                  <button
                    type="button"
                    onClick={handleExitToChat}
                    className="inline-flex items-center gap-2.5 px-6 py-2.5 sm:py-3 rounded-full bg-white/85 dark:bg-white/10 border border-[#F5C6DA] dark:border-white/20 text-sm sm:text-base font-semibold text-[#5C3A47] dark:text-[#FCEBF2] hover:bg-[#FFE8F2] dark:hover:bg-white/15 active:scale-95 cursor-pointer shadow-xs hover:shadow-sm transition-all touch-manipulation"
                    title="Quay lại khung chat"
                  >
                    <ChevronLeft className="w-5 h-5 stroke-[2.5] text-[#C96990] dark:text-[#F4C2D7]" />
                    <span>Quay lại khung chat</span>
                  </button>
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={() =>
                      handleSaveProfileAndConfig({
                        ...userProfile,
                        aiConfig: DEFAULT_AI_CONFIG,
                      })
                    }
                    className="px-3.5 py-2 rounded-2xl bg-white/85 dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] text-xs font-semibold hover:bg-[#FFF0F6] dark:hover:bg-white/10 cursor-pointer"
                  >
                    Đặt lại mặc định
                  </button>
                </div>

                <div className="dayo-settings-grid grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="dayo-settings-section p-6 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] space-y-5 text-xs">
                    {/* Quản lý Đa Provider, Model & Kho API Key Xoay Vòng */}
                    <ApiProviderKeyManager
                      userProfile={userProfile}
                      onChangeProfile={handleSaveProfileAndConfig}
                      compactMode={false}
                    />


                  </div>

                  <div className="dayo-settings-section p-6 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] space-y-5 text-xs">
                    <h2 className="dayo-section-title">Thông số</h2>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="font-semibold">Temperature</span>
                        <span className="font-mono-tabular font-bold text-[#C96990] dark:text-[#F2A7C6]">
                          {userProfile.aiConfig.temperature.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="2"
                        step="0.05"
                        value={userProfile.aiConfig.temperature}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          const updated = {
                            ...userProfile,
                            aiConfig: {
                              ...userProfile.aiConfig,
                              temperature: val,
                            },
                          };
                          setUserProfile(updated);
                          handleSaveProfileAndConfig(updated);
                        }}
                        className="w-full accent-[#E895B7] cursor-pointer"
                      />
                    </div>

                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="font-semibold">Top-P</span>
                        <span className="font-mono-tabular font-bold text-[#C96990] dark:text-[#F2A7C6]">
                          {userProfile.aiConfig.topP.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0.1"
                        max="1"
                        step="0.05"
                        value={userProfile.aiConfig.topP}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          const updated = {
                            ...userProfile,
                            aiConfig: {
                              ...userProfile.aiConfig,
                              topP: val,
                            },
                          };
                          setUserProfile(updated);
                          handleSaveProfileAndConfig(updated);
                        }}
                        className="w-full accent-[#E895B7] cursor-pointer"
                      />
                    </div>

                    {(['frequencyPenalty', 'presencePenalty'] as const).map((key) => (
                      <div key={key}>
                        <div className="flex justify-between mb-1">
                          <span className="font-semibold">
                            {key === 'frequencyPenalty' ? 'Frequency Penalty' : 'Presence Penalty'}
                          </span>
                          <span className="font-mono-tabular font-bold text-[#C96990] dark:text-[#F2A7C6]">
                            {(userProfile.aiConfig[key] ?? 0).toFixed(2)}
                          </span>
                        </div>
                        <input
                          aria-label={key === 'frequencyPenalty' ? 'Frequency Penalty' : 'Presence Penalty'}
                          type="range"
                          min="-2"
                          max="2"
                          step="0.05"
                          value={userProfile.aiConfig[key] ?? 0}
                          onChange={(e) => {
                            const updated = {
                              ...userProfile,
                              aiConfig: { ...userProfile.aiConfig, [key]: parseFloat(e.target.value) },
                            };
                            setUserProfile(updated);
                            handleSaveProfileAndConfig(updated);
                          }}
                          className="w-full accent-[#E895B7] cursor-pointer"
                        />
                      </div>
                    ))}

                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="font-semibold">Top-K</span>
                        <span className="font-mono-tabular font-bold text-[#C96990] dark:text-[#F2A7C6]">
                          {userProfile.aiConfig.topK}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="100"
                        step="1"
                        value={userProfile.aiConfig.topK}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          const updated = {
                            ...userProfile,
                            aiConfig: {
                              ...userProfile.aiConfig,
                              topK: val,
                            },
                          };
                          setUserProfile(updated);
                          handleSaveProfileAndConfig(updated);
                        }}
                        className="w-full accent-[#E895B7] cursor-pointer"
                      />
                    </div>

                    <div>
                      {(() => {
                        const isStaliOrLarge = userProfile.aiConfig.provider === 'stali' || userProfile.aiConfig.provider === 'apiz' || userProfile.aiConfig.provider === 'gemini' || userProfile.aiConfig.provider === 'agy' || userProfile.aiConfig.provider === 'openrouter' || userProfile.aiConfig.provider === 'custom_openai';
                        const maxTokensUpperLimit = isStaliOrLarge ? 128000 : 64000;
                        return (
                          <>
                            <div className="flex justify-between items-center mb-1">
                              <span className="font-semibold flex items-center gap-1.5">
                                <span>Max Tokens</span>
                                {userProfile.aiConfig.provider === 'stali' && (
                                  <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-normal">
                                    Mở rộng 128k
                                  </span>
                                )}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min={128}
                                  max={maxTokensUpperLimit}
                                  step={256}
                                  value={userProfile.aiConfig.maxTokens}
                                  onChange={(e) => {
                                    const val = Math.min(maxTokensUpperLimit, Math.max(128, parseInt(e.target.value, 10) || 128));
                                    const updated = {
                                      ...userProfile,
                                      aiConfig: {
                                        ...userProfile.aiConfig,
                                        maxTokens: val,
                                      },
                                    };
                                    setUserProfile(updated);
                                    handleSaveProfileAndConfig(updated);
                                  }}
                                  className="w-24 px-2 py-0.5 text-right font-mono-tabular font-bold text-xs rounded-lg border border-[#F5C6DA] dark:border-[#523042] bg-white dark:bg-white/5 text-[#C96990] dark:text-[#F2A7C6] outline-none"
                                />
                                <span className="text-xs text-[#9E6B80]">tokens</span>
                              </div>
                            </div>
                            <input
                              type="range"
                              min="128"
                              max={maxTokensUpperLimit}
                              step="256"
                              value={Math.min(maxTokensUpperLimit, userProfile.aiConfig.maxTokens)}
                              onChange={(e) => {
                                const val = parseInt(e.target.value, 10);
                                const updated = {
                                  ...userProfile,
                                  aiConfig: {
                                    ...userProfile.aiConfig,
                                    maxTokens: val,
                                  },
                                };
                                setUserProfile(updated);
                                handleSaveProfileAndConfig(updated);
                              }}
                              className="w-full accent-[#E895B7] cursor-pointer"
                            />
                            <div className="flex justify-between text-[10px] text-[#A87289] mt-0.5">
                              <span>128</span>
                              <span>{isStaliOrLarge ? '32k' : '2k'}</span>
                              <span>{isStaliOrLarge ? '64k' : '4k'}</span>
                              <span>{isStaliOrLarge ? '128k' : '8k'}</span>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                {/* Section: Tùy Chỉnh Định Dạng Roleplay (* *, " ", chữ thường) */}
                <div className="p-6 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] shadow-2xs">
                  <RoleplayFormatSettings
                    config={roleplayFormatConfig}
                    onChange={handleUpdateRoleplayFormatConfig}
                    isDarkTheme={darkMode}
                  />
                </div>

                <div className="flex items-center justify-end gap-4">
                  {profileSavedToast && (
                    <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Đã lưu!
                    </span>
                  )}
                  <button
                    onClick={() => handleSaveProfileAndConfig(userProfile)}
                    className="px-6 py-3 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold transition-colors cursor-pointer flex items-center gap-2 shadow-2xs"
                  >
                    <Check className="w-4 h-4" />
                    <span>Lưu thông số AI</span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 4: USER PROFILE */}
          {activeTab === 'profile' && (
            <motion.div
              key="profile"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="dayo-page flex-1 overflow-y-auto p-3.5 sm:p-10"
            >
              <div className="max-w-3xl mx-auto space-y-4">
                <h1 className="dayo-page-title">Profile</h1>
                {/* Mobile & Desktop Header: Thoát / Quay lại Khung chat (Pill chuẩn ảnh mẫu) */}
                <div className="pb-3.5 border-b border-[#F7D4E3]/60 dark:border-[#4A2C3B]/60 flex items-center">
                  <button
                    type="button"
                    onClick={handleExitToChat}
                    className="inline-flex items-center gap-2.5 px-6 py-2.5 sm:py-3 rounded-full bg-white/85 dark:bg-white/10 border border-[#F5C6DA] dark:border-white/20 text-sm sm:text-base font-semibold text-[#5C3A47] dark:text-[#FCEBF2] hover:bg-[#FFE8F2] dark:hover:bg-white/15 active:scale-95 cursor-pointer shadow-xs hover:shadow-sm transition-all touch-manipulation"
                    title="Quay lại khung chat"
                  >
                    <ChevronLeft className="w-5 h-5 stroke-[2.5] text-[#C96990] dark:text-[#F4C2D7]" />
                    <span>Quay lại khung chat</span>
                  </button>
                </div>

                <div className="dayo-profile-section p-6 sm:p-8 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] space-y-6 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
                    <div className="flex items-center gap-4">
                      <CharacterPortrait
                        avatarKey={userProfile.avatarTheme}
                        name={userProfile.personaName}
                        size="xl"
                      />
                      <div>
                        <div className="text-sm font-semibold text-[#5C3A47] dark:text-white">
                          {userProfile.displayName || 'Chưa đặt tên hiển thị'}
                        </div>
                        <div className="text-xs text-[#9E6B80] dark:text-[#C79EB0] mt-0.5">
                          {currentUser ? currentUser.email : 'Chưa kết nối tài khoản'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold transition-colors cursor-pointer shadow-2xs">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Tải avatar của bạn</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleUserAvatarUpload}
                          className="hidden"
                        />
                      </label>
                      {userProfile.avatarTheme && (userProfile.avatarTheme.startsWith('data:image') || userProfile.avatarTheme.startsWith('http')) && (
                        <button
                          type="button"
                          onClick={() => {
                            const updated = { ...userProfile, avatarTheme: 'sakura' };
                            setUserProfile(updated);
                            handleSaveProfileAndConfig(updated);
                          }}
                          className="px-3 py-2 rounded-2xl text-xs text-[#C985A1] hover:text-[#B84A77] border border-[#F5C6DA] hover:bg-white/40 cursor-pointer transition-colors"
                          title="Đặt lại biểu tượng mẫu mặc định"
                        >
                          Dùng mẫu
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="text-xs">
                    <div>
                      <label className="block font-semibold mb-1.5">
                        Tên hiển thị tài khoản
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={userProfile.displayName}
                        onChange={(e) =>
                          setUserProfile({
                            ...userProfile,
                            displayName: e.target.value,
                          })
                        }
                        placeholder="Ví dụ: Hoàng Nam..."
                        className="w-full max-w-sm px-3.5 py-2.5 rounded-2xl bg-[#FFF7FA] dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042]"
                      />
                    </div>
                  </div>

                  {/* Card Đồng bộ Đa Thiết bị & Firebase chung */}
                  {!isNoDbMode && <div className="p-4 sm:p-5 rounded-3xl bg-[#FFF7FA] dark:bg-[#2B1825] border border-[#F5C6DA] dark:border-[#523042] space-y-3 shadow-2xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#F7D4E3]/70 dark:border-[#4A2C3B]/60">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                          <Share2 className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-[#5C3A47] dark:text-white flex items-center gap-2">
                            <span>Đồng bộ 1 Firebase chung (Localhost & Web Mobile)</span>
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                              Realtime
                            </span>
                          </div>
                          <p className="text-[10px] text-[#9E6B80] dark:text-[#C79EB0]">
                            Localhost và link Cloudflare tự động dùng chung Mã này để đồng bộ 100% nhân vật, chat và thế giới.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="flex-1">
                        <input
                          type="text"
                          value={syncInputUid}
                          onChange={(e) => setSyncInputUid(e.target.value)}
                          placeholder="Mã Master Sync ID (VD: dayo_master_workspace)"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] text-xs font-mono-tabular text-[#5C3A47] dark:text-white focus:outline-hidden focus:border-[#C96990]"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(effectiveUid);
                            setCopiedSyncId(true);
                            setTimeout(() => setCopiedSyncId(false), 2000);
                          }}
                          className="px-3 py-2 rounded-xl bg-white dark:bg-white/5 border border-[#F5C6DA] dark:border-[#523042] text-[11px] font-semibold text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-[#FFE8F2] dark:hover:bg-white/10 cursor-pointer shadow-2xs flex items-center gap-1 transition-colors"
                        >
                          <Copy className="w-3 h-3" />
                          <span>{copiedSyncId ? 'Đã chép' : 'Chép mã'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateMasterSyncUid(syncInputUid)}
                          className="px-3.5 py-2 rounded-xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Đổi mã</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleSyncLocalToCloudNow}
                          disabled={isSyncingCloud}
                          className="px-3.5 py-2 rounded-xl bg-emerald-100 hover:bg-emerald-200 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800 text-[11px] font-semibold transition-colors cursor-pointer shadow-2xs flex items-center gap-1 disabled:opacity-50"
                          title="Đẩy toàn bộ nhân vật & đoạn chat trong máy tính lên Firebase Master ngay lập tức"
                        >
                          <Upload className="w-3 h-3" />
                          <span>{isSyncingCloud ? 'Đang đồng bộ...' : 'Đẩy Local lên Cloud'}</span>
                        </button>
                      </div>
                    </div>
                  </div>}

                  {/* Danh sách Personas */}
                  <div className="pt-4 border-t border-[#F7D4E3] dark:border-[#4A2C3B] space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-sm font-bold text-[#5C3A47] dark:text-white flex items-center gap-2">
                          <Users className="w-4 h-4 text-[#E58BB1]" />
                          <span>Hồ sơ Persona của bạn ({userPersonas.length})</span>
                        </h4>
                        <p className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0] mt-0.5">
                          Bạn có thể tạo nhiều Persona, mỗi đoạn chat được chọn 1 Persona riêng biệt.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleOpenCreatePersonaModal}
                        className="px-4 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Tạo Persona mới</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {userPersonas.map((p) => {
                        const isDefault = p.id === userProfile.selectedPersonaId;
                        return (
                          <div
                            key={p.id}
                            className={`p-4 rounded-3xl border transition-all flex flex-col justify-between gap-3 ${
                              isDefault
                                ? 'bg-[#FFF7FA] dark:bg-[#331C2A] border-[#E58BB1] shadow-2xs'
                                : 'bg-white/60 dark:bg-white/5 border-[#F5C6DA] dark:border-[#523042]'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <CharacterPortrait
                                avatarKey={p.avatar}
                                name={p.name}
                                size="md"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-[#5C3A47] dark:text-white truncate">
                                    {p.name}
                                  </span>
                                  {isDefault && (
                                    <span className="px-2 py-0.5 rounded-lg bg-[#E58BB1] text-white text-[9px] font-bold">
                                      Mặc định
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0] line-clamp-2 mt-1 leading-relaxed">
                                  {p.bio || 'Chưa có mô tả tiểu sử.'}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-[#F7D4E3]/70 dark:border-[#4A2C3B]/60 text-[11px]">
                              {!isDefault ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updated = {
                                      ...userProfile,
                                      selectedPersonaId: p.id,
                                      personaName: p.name,
                                      personaBio: p.bio,
                                      avatarTheme: p.avatar,
                                    };
                                    setUserProfile(updated);
                                    handleSaveProfileAndConfig(updated);
                                  }}
                                  className="text-[#C96990] hover:underline cursor-pointer font-medium"
                                >
                                  Đặt làm mặc định
                                </button>
                              ) : (
                                <span className="text-[#C96990] font-medium flex items-center gap-1">
                                  <Check className="w-3 h-3" /> Đang dùng mặc định
                                </span>
                              )}

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditPersonaModal(p)}
                                  className="p-1 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white cursor-pointer rounded-lg hover:bg-black/5"
                                  title="Chỉnh sửa Persona"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePersona(p.id)}
                                  className="p-1 text-[#A87289] hover:text-rose-600 cursor-pointer rounded-lg hover:bg-black/5"
                                  title="Xóa Persona này"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-4 pt-2">
                    {profileSavedToast && (
                      <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        Đã lưu!
                      </span>
                    )}
                    <button
                      onClick={() => handleSaveProfileAndConfig(userProfile)}
                      className="px-6 py-2.5 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
                    >
                      Lưu Profile
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* TAB 5: DATABASE WINDOW */}
          {activeTab === 'database' && (
            <motion.div
              key="database"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="dayo-page flex-1 overflow-y-auto p-3.5 sm:p-10"
            >
              <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6">
                <h1 className="dayo-page-title">DB</h1>
                {/* Mobile & Desktop Header: Thoát / Quay lại Khung chat (Pill chuẩn ảnh mẫu) */}
                <div className="pb-3.5 border-b border-[#F7D4E3]/60 dark:border-[#4A2C3B]/60 flex items-center">
                  <button
                    type="button"
                    onClick={handleExitToChat}
                    className="inline-flex items-center gap-2.5 px-6 py-2.5 sm:py-3 rounded-full bg-white/85 dark:bg-white/10 border border-[#F5C6DA] dark:border-white/20 text-sm sm:text-base font-semibold text-[#5C3A47] dark:text-[#FCEBF2] hover:bg-[#FFE8F2] dark:hover:bg-white/15 active:scale-95 cursor-pointer shadow-xs hover:shadow-sm transition-all touch-manipulation"
                    title="Quay lại khung chat"
                  >
                    <ChevronLeft className="w-5 h-5 stroke-[2.5] text-[#C96990] dark:text-[#F4C2D7]" />
                    <span>Quay lại khung chat</span>
                  </button>
                </div>

                <div className="flex justify-end">
                  <button
                    onClick={handleProbeDatabase}
                    disabled={dbConnStatus.checking}
                    className="px-4 py-2.5 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer shadow-2xs"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        dbConnStatus.checking ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Ping Firestore</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-5 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042]">
                    <div className="text-xs text-[#9E6B80] dark:text-[#C79EB0]">
                      Firestore Status
                    </div>
                    <div className="mt-2 flex items-center justify-between">
                      <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <ShieldCheck className="w-5 h-5" />
                        <span>{dbConnStatus.connected ? 'Connected' : 'Offline'}</span>
                      </span>
                      <span className="text-xs font-mono-tabular text-[#C96990]">
                        {dbConnStatus.latencyMs} ms
                      </span>
                    </div>
                  </div>

                  <div className="p-5 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042]">
                    <div className="text-xs text-[#9E6B80] dark:text-[#C79EB0]">
                      Firebase Sync ID
                    </div>
                    <div className="mt-2 text-sm font-bold text-[#5C3A47] dark:text-white truncate font-mono-tabular" title={effectiveUid}>
                      {effectiveUid}
                    </div>
                  </div>

                  <div className="p-5 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042]">
                    <div className="text-xs text-[#9E6B80] dark:text-[#C79EB0]">
                      Records
                    </div>
                    <div className="mt-2 text-lg font-bold font-mono-tabular text-[#5C3A47] dark:text-white">
                      {customCharacters.length} chars · {sessions.length} chats
                    </div>
                  </div>

                  <div className="p-5 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042]">
                    <div className="text-xs text-[#9E6B80] dark:text-[#C79EB0]">
                      Project ID
                    </div>
                    <div className="mt-2 text-sm font-bold font-mono-tabular text-[#5C3A47] dark:text-white truncate">
                      {firebaseConfig.projectId}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="p-6 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] space-y-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold">Firebase Config</span>
                      <button
                        onClick={() => {
                          navigator.clipboard.writeText(firebaseConfig.projectId);
                          setCopiedProjectId(true);
                          setTimeout(() => setCopiedProjectId(false), 1800);
                        }}
                        className="text-[#C96990] hover:text-[#5C3A47] dark:hover:text-white flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedProjectId ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-[#F7D4E3] dark:border-[#4A2C3B] font-mono-tabular">
                      <div>
                        <div className="text-[#C985A1] text-[11px]">Project ID</div>
                        <div className="font-semibold text-[#5C3A47] dark:text-[#FCEBF2]">
                          {firebaseConfig.projectId}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#C985A1] text-[11px]">Database ID</div>
                        <div className="font-semibold text-[#5C3A47] dark:text-[#FCEBF2] break-all">
                          {firebaseConfig.firestoreDatabaseId}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#C985A1] text-[11px]">Auth Domain</div>
                        <div className="font-semibold text-[#5C3A47] dark:text-[#FCEBF2]">
                          {firebaseConfig.authDomain}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-2 p-6 rounded-3xl bg-white/90 dark:bg-[#24151E] border border-[#F5C6DA] dark:border-[#523042] flex flex-col">
                    <div className="flex items-center justify-between pb-4 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
                      <div className="flex items-center gap-2">
                        <Terminal className="w-4 h-4 text-[#D9779B]" />
                        <span className="text-sm font-bold">
                          Firestore Operations ({dbLogs.length})
                        </span>
                      </div>
                      <button
                        onClick={clearDbLogs}
                        className="text-xs text-[#C96990] hover:text-[#9E476B] cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>

                    <div className="overflow-x-auto mt-3">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#F7D4E3] dark:border-[#4A2C3B] text-[#C985A1]">
                            <th className="py-2.5 px-3 font-medium">Time</th>
                            <th className="py-2.5 px-3 font-medium">Op</th>
                            <th className="py-2.5 px-3 font-medium">Path</th>
                            <th className="py-2.5 px-3 font-medium">Detail</th>
                            <th className="py-2.5 px-3 font-medium text-right">Latency</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F7D4E3]/60 dark:divide-[#4A2C3B] font-mono-tabular">
                          {dbLogs.length === 0 ? (
                            <tr>
                              <td
                                colSpan={5}
                                className="py-8 text-center text-[#C985A1] font-sans"
                              >
                                Trống
                              </td>
                            </tr>
                          ) : (
                            dbLogs.map((log) => (
                              <tr
                                key={log.id}
                                className="hover:bg-[#FFF5F9] dark:hover:bg-white/[0.02]"
                              >
                                <td className="py-2.5 px-3 text-[#C96990] whitespace-nowrap">
                                  {log.timestamp}
                                </td>
                                <td className="py-2.5 px-3 font-semibold uppercase whitespace-nowrap">
                                  <span
                                    className={
                                      log.status === 'error'
                                        ? 'text-red-500 dark:text-red-400'
                                        : 'text-emerald-600 dark:text-emerald-400'
                                    }
                                  >
                                    {log.operation}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-[#5C3A47] dark:text-[#FCEBF2] truncate max-w-[180px]">
                                  {log.path}
                                </td>
                                <td className="py-2.5 px-3 text-[#8C5A6E] dark:text-[#C79EB0] font-sans truncate max-w-[220px]">
                                  {log.detail}
                                </td>
                                <td className="py-2.5 px-3 text-right text-[#C96990] whitespace-nowrap">
                                  {log.latencyMs} ms
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* MODAL TẠO / CHỈNH SỬA PERSONA */}
      {isPersonaModalOpen && (
        <div className="dayo-modal fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div
            className="w-full max-w-lg bg-[#FFF9FB] dark:bg-[#251520] border border-[#F5C6DA] dark:border-[#523042] rounded-3xl shadow-2xl p-6 sm:p-7 space-y-5 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-2xl bg-[#FFE4EF] dark:bg-[#3D1E30] flex items-center justify-center text-[#D9779B]">
                  <Users className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#5C3A47] dark:text-white">
                    {editingPersonaId ? 'Chỉnh sửa Persona' : 'Tạo Persona mới'}
                  </h3>
                  <p className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0]">
                    Hồ sơ danh tính và phong cách nhập vai của bạn
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsPersonaModalOpen(false)}
                className="p-1.5 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white rounded-xl hover:bg-black/5 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              {/* One-block Persona Textarea */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-[#5C3A47] dark:text-[#FCEBF2] block">
                    Thông tin Persona của bạn (1 Cục văn bản duy nhất)
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPersonaForm({ name: '', bio: '', avatar: 'sakura' })}
                      className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-900 text-[11px] font-semibold cursor-pointer transition-colors shadow-2xs"
                      title="Xóa trắng để dán Persona khác"
                    >
                      Xóa hết
                    </button>
                    <label className="text-[11px] font-semibold text-[#C96990] hover:underline cursor-pointer flex items-center gap-1">
                      <FileText className="w-3 h-3" />
                      <span>Nạp file</span>
                      <input
                        type="file"
                        accept=".txt,.json"
                        onChange={handlePersonaFormUploadFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
                <textarea
                  rows={8}
                  value={personaForm.bio}
                  onChange={(e) => {
                    const val = e.target.value;
                    let autoName = personaForm.name;
                    if (!autoName || autoName === 'Persona của tôi') {
                      const match = val.match(/(?:Tên|Name|Tôi|Persona)\s*[:=]\s*([^\n\r,.]+)/i);
                      if (match && match[1]) {
                        autoName = match[1].trim().slice(0, 50);
                      } else {
                        const firstLine = val.split('\n')[0]?.replace(/^[#\-*\s:]+/, '').trim() || '';
                        if (firstLine) autoName = firstLine.slice(0, 40);
                      }
                    }
                    setPersonaForm((prev) => ({
                      ...prev,
                      bio: val,
                      name: autoName || 'Persona của tôi',
                    }));
                  }}
                  placeholder="Dán toàn bộ mô tả của bạn vào đây (tên, ngoại hình, tính cách, cách xưng hô, mối quan hệ, vị thế xã hội...). Khỏi chia trường, AI sẽ tự hiểu toàn bộ."
                  className="w-full px-4 py-2.5 rounded-2xl bg-white dark:bg-[#1C1018] border border-[#F5C6DA] dark:border-[#523042] text-xs focus:outline-hidden focus:border-[#C96990] text-[#5C3A47] dark:text-white placeholder-[#C985A1] leading-relaxed resize-none"
                />
              </div>

              {/* Tên Persona (Tùy chọn) */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-[#A87289] font-medium shrink-0">Tên hiển thị:</span>
                <input
                  type="text"
                  value={personaForm.name}
                  onChange={(e) => setPersonaForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Tự động trích xuất từ văn bản hoặc tự gõ..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#1C1018] border border-[#F5C6DA] dark:border-[#523042] text-xs font-semibold text-[#5C3A47] dark:text-white"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
              {editingPersonaId ? (
                <button
                  type="button"
                  onClick={() => handleDeletePersona(editingPersonaId)}
                  className="px-3 py-2 rounded-2xl text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa Persona</span>
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsPersonaModalOpen(false)}
                  className="px-4 py-2 rounded-2xl bg-black/5 dark:bg-white/5 hover:bg-black/10 text-[#5C3A47] dark:text-[#E8D4DD] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSavePersonaForm}
                  className="px-5 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
                >
                  Lưu Persona
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TÀI KHOẢN */}
      {isAccountModalOpen && accessSession && (
        <div
          className="dayo-modal fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={() => setIsAccountModalOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-[#FFF9FB] dark:bg-[#251520] border border-[#F5C6DA] dark:border-[#523042] rounded-3xl shadow-2xl p-5 sm:p-7 space-y-5 my-auto max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
              <h3 className="text-base font-bold text-[#5C3A47] dark:text-white">
                Account
              </h3>
              <button
                type="button"
                onClick={() => setIsAccountModalOpen(false)}
                className="px-3 py-1 rounded-xl text-xs font-semibold text-[#8C4F6B] dark:text-[#F4C2D7] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>

            <AccountSettings
              username={accessSession.username}
              isAdmin={accessSession.role === 'admin'}
              onUsernameChanged={(name) =>
                setAccessSession((prev) => (prev ? { ...prev, username: name } : prev))
              }
            />
          </div>
        </div>
      )}

      {/* MODAL TÙY CHỈNH ĐỊNH DẠNG ROLEPLAY */}
      {isRoleplayFormatModalOpen && (
        <div
          className="dayo-modal fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          onClick={() => setIsRoleplayFormatModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-[#FFF9FB] dark:bg-[#251520] border border-[#F5C6DA] dark:border-[#523042] rounded-3xl shadow-2xl p-5 sm:p-7 space-y-4 my-auto max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-2xl bg-[#FFE4EF] dark:bg-[#3D1E30] flex items-center justify-center text-[#D9779B]">
                  <Palette className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#5C3A47] dark:text-white">
                    Tùy Chỉnh Định Dạng Roleplay
                  </h3>
                  <p className="text-[11px] text-[#9E6B80] dark:text-[#C79EB0]">
                    * * Hành động &bull; " " Lời thoại &bull; Chữ thường dẫn truyện
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRoleplayFormatModalOpen(false)}
                aria-label="Đóng tùy chỉnh định dạng"
                className="p-1.5 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white rounded-xl hover:bg-black/5 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <RoleplayFormatSettings
              config={roleplayFormatConfig}
              onChange={handleUpdateRoleplayFormatConfig}
              isDarkTheme={darkMode}
            />

            <div className="flex items-center justify-end pt-3 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
              <button
                type="button"
                onClick={() => setIsRoleplayFormatModalOpen(false)}
                className="px-5 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold transition-colors cursor-pointer shadow-2xs"
              >
                Hoàn tất & Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL VND QUOTA & BUDGET */}
      {isQuotaModalOpen && (
        <div className="dayo-modal fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div
            className="w-full max-w-md bg-[#FFF9FB] dark:bg-[#251520] border border-[#F5C6DA] dark:border-[#523042] rounded-3xl shadow-2xl p-6 space-y-4 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
              <span className="text-sm font-bold text-[#5C3A47] dark:text-white">
                VND Quota & Usage
              </span>
              <button
                type="button"
                onClick={() => setIsQuotaModalOpen(false)}
                className="p-1.5 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white rounded-xl hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-2xl bg-white dark:bg-[#1C1018] border border-[#F5C6DA]/60 dark:border-[#523042]/60">
                <span className="text-[10px] text-[#A87289] dark:text-[#C79EB0] block uppercase tracking-wider">Lượt vừa rồi</span>
                <span className="text-base font-bold text-[#7A3654] dark:text-[#FAD2E1]">
                  {(Number.isFinite(lastTurnCostVnd) && lastTurnCostVnd > 0) ? `${lastTurnCostVnd.toLocaleString('vi-VN')} VND` : '0 VND'}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-white dark:bg-[#1C1018] border border-[#F5C6DA]/60 dark:border-[#523042]/60">
                <span className="text-[10px] text-[#A87289] dark:text-[#C79EB0] block uppercase tracking-wider">Đã dùng (Phiên này)</span>
                <span className="text-base font-bold text-[#7A3654] dark:text-[#FAD2E1]">
                  {(Number.isFinite(sessionCostVnd) ? sessionCostVnd : 0).toLocaleString('vi-VN')} VND
                </span>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-[#FFE8F2]/60 dark:bg-[#341C2B]/60 border border-[#F5C6DA] dark:border-[#523042] flex items-center justify-between">
              <div>
                <span className="text-[10px] text-[#A87289] dark:text-[#C79EB0] block uppercase tracking-wider">Số dư ngân sách còn lại</span>
                <span className="text-lg font-bold text-[#B85D82] dark:text-[#F4B8D1]">
                  {(Number.isFinite(budgetLimitVnd) ? budgetLimitVnd : 50000).toLocaleString('vi-VN')} VND
                </span>
              </div>
              {lastTurnCostVnd > 0 && (
                <span className="text-[11px] font-mono text-[#A87289] dark:text-[#C79EB0]">
                  -{lastTurnCostVnd.toLocaleString('vi-VN')}đ lượt vừa rồi
                </span>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold text-[#6E4253] dark:text-[#E5C5D3] block">
                Nạp nhanh số dư ngân sách:
              </label>
              <div className="flex gap-1.5 flex-wrap">
                {[10000, 20000, 50000, 100000].map((addVal) => (
                  <button
                    key={addVal}
                    type="button"
                    onClick={() => {
                      const current = Number.isFinite(budgetLimitVnd) ? budgetLimitVnd : 50000;
                      const next = current + addVal;
                      setBudgetLimitVnd(next);
                      setTempBudgetInput(String(next));
                      try { localStorage.setItem('dayo_budget_limit_vnd', String(next)); } catch {}
                    }}
                    className="px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer transition-all border bg-white dark:bg-[#1C1018] border-[#F5C6DA] dark:border-[#523042] text-[#5C3A47] dark:text-[#E5C5D3] hover:border-[#B85D82]"
                  >
                    +{(addVal / 1000).toLocaleString('vi-VN')}k
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setBudgetLimitVnd(50000);
                    setTempBudgetInput('50000');
                    try { localStorage.setItem('dayo_budget_limit_vnd', '50000'); } catch {}
                  }}
                  className="px-2.5 py-1 rounded-xl text-xs font-medium cursor-pointer border bg-[#FFEAF3] text-[#8C3F62] border-[#F5C6DA]"
                >
                  Reset 50k
                </button>
              </div>
              <input
                type="number"
                value={tempBudgetInput}
                onChange={(e) => setTempBudgetInput(e.target.value)}
                placeholder="Nhập số tiền VND muốn đặt trực tiếp (vd: 50000)"
                className="w-full px-3.5 py-2 rounded-2xl bg-white dark:bg-[#1C1018] border border-[#F5C6DA] dark:border-[#523042] text-xs focus:outline-hidden focus:border-[#E58BB1] text-[#5C3A47] dark:text-white"
              />
            </div>

            {/* Model & Token details */}
            <div className="text-[11px] text-[#A87289] dark:text-[#C79EB0] space-y-1 bg-black/2.5 dark:bg-white/2.5 p-2.5 rounded-xl font-mono">
              <div>Model: {(userProfile?.aiConfig?.model || 'claude-sonnet-5-5').replace(/^req\//, '')}</div>
              <div>Đơn giá: {formatCostDisplay(calculateDetailedModelCost((userProfile?.aiConfig?.model || 'claude-sonnet-5-5').replace(/^req\//, ''), null, ' '.repeat(1000)).totalCostVnd)} / lượt chuẩn</div>
              {Number.isFinite(apiUsageDebug?.total_tokens) && (
                <div>Token lượt trước: {Number(apiUsageDebug?.total_tokens).toLocaleString()} tokens</div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#F7D4E3] dark:border-[#4A2C3B]">
              <button
                type="button"
                onClick={() => {
                  if (confirm('Đặt lại chi phí phiên về 0 VND?')) {
                    setSessionCostVnd(0);
                    try { localStorage.setItem('dayo_session_cost_vnd', '0'); } catch {}
                  }
                }}
                className="text-xs text-[#A87289] hover:underline cursor-pointer"
              >
                Reset phiên về 0đ
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsQuotaModalOpen(false)}
                  className="px-4 py-2 rounded-2xl border border-[#F5C6DA] dark:border-[#523042] text-xs font-semibold cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const parsed = Math.max(0, parseInt(tempBudgetInput, 10) || 0);
                    setBudgetLimitVnd(parsed);
                    try { localStorage.setItem('dayo_budget_limit_vnd', String(parsed)); } catch {}
                    setIsQuotaModalOpen(false);
                  }}
                  className="px-5 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold cursor-pointer shadow-2xs"
                >
                  Lưu hạn mức
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SCENARIO START */}
      {isScenarioStartModalOpen && (
        <div className="dayo-modal fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div
            className="w-full max-w-lg bg-[#FFF9FB] dark:bg-[#251520] border border-[#F5C6DA] dark:border-[#523042] rounded-3xl shadow-2xl p-6 space-y-4 my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#F7D4E3] dark:border-[#4A2C3B]">
              <span className="text-sm font-bold text-[#5C3A47] dark:text-white">
                Khởi tạo phân cảnh (Scenario Start)
              </span>
              <button
                type="button"
                onClick={() => setIsScenarioStartModalOpen(false)}
                aria-label="Đóng khởi tạo phân cảnh"
                className="p-1.5 text-[#A87289] hover:text-[#5C3A47] dark:hover:text-white rounded-xl hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#6E4253] dark:text-[#E5C5D3] block">
                  Ý tưởng & Khung nhân - quả (Tiền đề → Hiện trường → Vướng mắc):
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setScenarioStartInput(
                      rollLogicalScenarioSeed({
                        category: scenarioCategory,
                        characterName: activeCharacter?.name,
                        characterTitle: activeCharacter?.title,
                        characterScenario: activeCharacter?.scenario,
                      }),
                    )
                  }
                  className="px-2.5 py-1 rounded-xl bg-[#FCE7F1] hover:bg-[#F9D5E6] dark:bg-[#4B273A] dark:hover:bg-[#5E3149] border border-[#E895B7] text-[#5C3244] dark:text-[#F7D4E3] text-[11px] font-semibold cursor-pointer transition-colors"
                >
                  🎲 Quay kịch bản logic (Random)
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {SCENARIO_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setScenarioCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] border cursor-pointer transition-colors ${
                      scenarioCategory === cat.id
                        ? 'bg-[#E895B7] text-white border-[#E58BB1] font-semibold'
                        : 'bg-white dark:bg-[#1C1018] border-[#F5C6DA] dark:border-[#523042] text-[#6E4253] dark:text-[#E5C5D3]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={5}
                value={scenarioStartInput}
                onChange={(e) => setScenarioStartInput(e.target.value)}
                placeholder="Nhập khung tình huống hoặc bấm 'Quay kịch bản logic' để tạo ngẫu nhiên tiền đề trước - sau có nhân quả..."
                className="w-full px-3.5 py-2.5 rounded-2xl bg-white dark:bg-[#1C1018] border border-[#F5C6DA] dark:border-[#523042] text-xs leading-relaxed focus:outline-hidden focus:border-[#E58BB1] text-[#5C3A47] dark:text-white placeholder-[#C985A1]"
              />
              <p className="text-[11px] text-[#A87289] dark:text-[#C79EB0] leading-relaxed">
                Tình huống luôn bám <strong>logic trước - sau & nhân - quả</strong>, kết hợp chất liệu thời tiết, công việc, túi tiền, đồ vật và người xung quanh khớp thân thế Card. Để trống rồi bấm <em>Vào ngay ngẫu nhiên</em> nếu muốn AI tự mở cảnh mới hoàn toàn.
              </p>

              <div className="pt-1">
                <span className="text-[11px] font-semibold text-[#8C4E68] dark:text-[#E0B2C7] block mb-1.5">
                  Mẫu tình huống logic có sẵn (chọn để chỉnh sửa hoặc chạy ngay):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {LOGICAL_SCENARIO_STARTERS.filter(
                    (item) => scenarioCategory === 'all' || item.category === scenarioCategory,
                  ).map((item, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setScenarioStartInput(item.seed)}
                      className="px-2.5 py-1 text-[11px] rounded-xl bg-[#FFF2F7] dark:bg-[#2A1622] hover:bg-[#FFE3EF] dark:hover:bg-[#3D1E30] border border-[#F5C6DA] dark:border-[#523042] text-[#6E3B50] dark:text-[#F3CBDD] text-left cursor-pointer transition-colors"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#F7D4E3] dark:border-[#4A2C3B] gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setScenarioStartInput('')}
                className="text-xs text-rose-500 hover:underline cursor-pointer"
              >
                Xóa kịch bản
              </button>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setIsScenarioStartModalOpen(false)}
                  className="px-3.5 py-2 rounded-2xl border border-[#F5C6DA] dark:border-[#523042] text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleTriggerScenarioStart(
                      rollLogicalScenarioSeed({
                        category: scenarioCategory,
                        characterName: activeCharacter?.name,
                        characterTitle: activeCharacter?.title,
                        characterScenario: activeCharacter?.scenario,
                      }),
                    )
                  }
                  className="px-4 py-2 rounded-2xl bg-[#FCE7F1] hover:bg-[#F9D5E6] dark:bg-[#4B273A] dark:hover:bg-[#5E3149] text-[#5C3244] dark:text-[#F7D4E3] border border-[#E895B7] text-xs font-semibold cursor-pointer"
                >
                  ⚡ Vào ngay ngẫu nhiên
                </button>
                <button
                  type="button"
                  onClick={() => handleTriggerScenarioStart()}
                  className="px-5 py-2 rounded-2xl bg-[#F9BDD7] hover:bg-[#F5ACC9] text-[#5C3244] border border-[#F2A7C6] text-xs font-semibold cursor-pointer shadow-2xs"
                >
                  Bắt đầu phân cảnh
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <LiteraryStageQuickModal
        isOpen={stageModalTargetMsgId !== null}
        targetMsgId={stageModalTargetMsgId}
        activeSessionId={activeSessionId}
        activeSessionTitle={activeSession?.title || activeCharacter?.name || 'Cuộc chat hiện tại'}
        items={literaryStageItems}
        isGenerating={isGenerating}
        onClose={() => setStageModalTargetMsgId(null)}
        onSaveOnly={(content, scope, sourceMsgId) => {
          const next = addLiteraryStageItem({
            content,
            scope,
            sessionId: activeSessionId,
            sessionTitle: activeSession?.title || activeCharacter?.name || 'Cuộc chat hiện tại',
            sourceMessageId: sourceMsgId,
          });
          setLiteraryStageItems(next);
          showToast('Đã lưu vào Stage of Literary (IndexedDB)', 'success');
        }}
        onSaveAndRegenerate={(content, scope, targetMsgId) => {
          if (content.trim()) {
            const next = addLiteraryStageItem({
              content,
              scope,
              sessionId: activeSessionId,
              sessionTitle: activeSession?.title || activeCharacter?.name || 'Cuộc chat hiện tại',
              sourceMessageId: targetMsgId,
            });
            setLiteraryStageItems(next);
          }
          void handleRegenerateMessage(targetMsgId);
        }}
        onToggleItem={(id) => {
          const target = literaryStageItems.find((i) => i.id === id);
          if (!target) return;
          setLiteraryStageItems(updateLiteraryStageItem(id, { enabled: !target.enabled }));
        }}
        onOpenFullTab={() => setActiveTab('literary_stage')}
      />
    </div>
  );
}
