import 'dotenv/config';
import express from 'express';
import { spawn } from 'node:child_process';
import { GoogleGenAI, Type, HarmCategory, HarmBlockThreshold, ThinkingLevel } from '@google/genai';
import { buildMasterSystemInstruction, compactBudgetWithReminder, splitOutputContract, weaveTurnReminder } from './systemPromptCore.js';
import { applyPromptPreset, contractStaysInSystem, CONTRACT_MARKER, sanitizePreset } from './src/promptPreset.js';
import { applyVariationPrompt } from './src/variation.js';
import { applyRandomizerPrompt } from './src/randomizer.js';
import { applyRegenerateDivergencePrompt } from './src/regenerateDivergence.js';
import { applyPronounContinuityPrompt } from './src/pronounContinuity.js';
import { mergeStoryStates } from './src/storyLedger.js';
import { buildStopSequences } from './src/stopSequences.js';
import { sanitizeGeneratedLore } from './src/worldInfo.js';
import { buildRepairPrompt, parseRepairs } from './src/sentenceRepair.js';
import { buildKnowledgeRepairPrompt } from './src/knowledgeGuard.js';
import { thinkingConfigFor } from './src/thinkingConfig.js';
import { DEFAULT_COMPACT_BUDGET, compactChatHistory as sharedCompactHistory, sanitizeAlternatingTurns as sharedSanitizeTurns, isRoleplayRequest } from './roleplayContext.js';
function resolveGeminiModel(m?: string): string {
  if (m && typeof m === 'string' && m.trim()) {
    const trimmed = m.trim();
    if (/^3\.[1-8]\s*flash/i.test(trimmed)) {
      return `gemini-${trimmed.toLowerCase().replace(/\s+/g, '-')}`;
    }
    return trimmed;
  }
  return 'gemini-3.8-flash';
}

function maskApiKey(key: string): string {
  if (!key || key.length < 8) return '****';
  return `${key.slice(0, 6)}...${key.slice(-4)}`;
}

function isRateLimitOrRotatableError(err: unknown): boolean {
  if (!err) return false;
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  const status = (err as any)?.status;
  return (
    status === 429 ||
    status === 503 ||
    status === 401 ||
    status === 403 ||
    lower.includes('429') ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('ratelimit') ||
    lower.includes('quota') ||
    lower.includes('tokens per minute') ||
    lower.includes('requests per minute') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key') ||
    lower.includes('unauthorized') ||
    lower.includes('401') ||
    lower.includes('403')
  );
}

function extractUpstreamStatusCode(err: unknown): number {
  if (err instanceof Error && err.name === 'TimeoutError') {
    return 504;
  }
  const numericStatus = Number((err as any)?.status ?? (err as any)?.code);
  if ([400, 401, 403, 404, 408, 429, 502, 503, 504].includes(numericStatus)) {
    return numericStatus;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const bracketMatch = msg.match(/\[[A-Z0-9_ -]+?\s+(400|401|403|404|408|429|502|503|504)\]/);
  if (bracketMatch) {
    return Number(bracketMatch[1]);
  }
  const lower = msg.toLowerCase();
  if (lower.includes('429') || lower.includes('resource_exhausted')) return 429;
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand') || lower.includes('overloaded')) return 503;
  if (lower.includes('504') || lower.includes('deadline_exceeded') || lower.includes('quá thời gian chờ')) return 504;
  return 500;
}

function formatRoleplayErrorMessage(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  let msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  if (
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    lower.includes('this operation was aborted') ||
    lower.includes('the operation was aborted due to timeout')
  ) {
    return 'AI phản hồi quá thời gian chờ hoặc kết nối đã bị hủy. Vui lòng thử lại.';
  }
  // Rút gọn chuỗi JSON lồng nhau từ Google ApiError nếu có nhưng giữ lại mã lỗi để client phân loại đúng
  for (let depth = 0; depth < 2; depth++) {
    try {
      const jsonStart = msg.indexOf('{');
      if (jsonStart === -1) break;
      const parsed = JSON.parse(msg.slice(jsonStart));
      const inner = parsed?.error && typeof parsed.error === 'object' ? parsed.error : parsed;
      const innerMsg = typeof inner?.message === 'string' ? inner.message.trim() : '';
      if (!innerMsg) break;
      const innerCode = inner?.code || (err as any)?.status || '';
      const innerStatus = typeof inner?.status === 'string' ? inner.status : '';
      const prefix = [innerCode, innerStatus].filter(Boolean).join(' ');
      if (innerMsg.startsWith('{') && depth === 0) {
        msg = innerMsg;
        continue;
      }
      msg = prefix ? `[GEMINI ${prefix}] ${innerMsg}` : innerMsg;
      break;
    } catch {
      break;
    }
  }
  return msg || 'Lỗi kết nối máy chủ AI';
}

function resolveProviderBaseUrl(provider: string, customBaseUrl?: string, apiKey?: string): string {
  if (apiKey && apiKey.startsWith('sk-stali-')) {
    return 'https://api.stali.vn/v1/chat/completions';
  }
  const p = (provider || '').trim().toLowerCase();
  if (p === 'apiz' || p.includes('apiz')) {
    if (customBaseUrl && customBaseUrl.trim()) {
      const base = customBaseUrl.trim().replace(/\/+$/, '');
      assertSafeCustomBaseUrl(base);
      if (base.endsWith('/chat/completions')) return base;
      return base.endsWith('/v1') ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
    }
    return 'https://api.apiz.vn/v1/chat/completions';
  }
  if (p === 'groq') return 'https://api.groq.com/openai/v1/chat/completions';
  if (p === 'openrouter') return 'https://openrouter.ai/api/v1/chat/completions';
  if (p === 'cerebras') return 'https://api.cerebras.ai/v1/chat/completions';
  if (p === 'stali' || p.includes('stali')) return 'https://api.stali.vn/v1/chat/completions';
  if (p === 'custom_openai') {
    if (customBaseUrl && customBaseUrl.trim() && !customBaseUrl.includes('api.openai.com')) {
      const base = customBaseUrl.trim().replace(/\/+$/, '');
      assertSafeCustomBaseUrl(base);
      return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    }
    const base = (customBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    if (customBaseUrl) assertSafeCustomBaseUrl(base);
    return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  }
  return '';
}

function assertSafeCustomBaseUrl(value: string): void {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Custom Base URL không hợp lệ.');
  }
  const hostname = parsed.hostname.toLowerCase();
  const blocked = new Set(['localhost', 'localhost.localdomain', 'metadata.google.internal', 'metadata.google.com', '169.254.169.254', '0.0.0.0', '127.0.0.1', '::1']);
  if (parsed.protocol !== 'https:' || blocked.has(hostname) || hostname.endsWith('.local')) {
    throw new Error('Custom Base URL phải là HTTPS và không được trỏ tới máy nội bộ.');
  }
}

export function stripChapterAndPartMarkers(text: string): string {
  if (!text) return '';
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
}

/**
 * Chuẩn hóa các lượt đối thoại: gộp các lượt cùng vai liên tiếp và bảo đảm bắt đầu / kết thúc bằng 'user'
 */
export function sanitizeAlternatingTurns(
  messages: Array<{ role: string; content: string }>
): Array<{ role: string; content: string }> {
  return sharedSanitizeTurns(messages);
}

/**
 * Cơ chế Ngầm Tự Động Compact Lịch Sử (Silent Auto-Compaction)
 * Giữ lại `windowSize` tin nhắn gần nhất nguyên vẹn để bảo toàn trọn vẹn nhịp điệu, đối thoại tức thì và văn phong nhân vật.
 * Lược lịch sử theo ngân sách ký tự, giữ ghi chú và trích đoạn; không phải tóm tắt ngữ nghĩa.
 */
export function compactChatHistory(
  messages: Array<{ role: string; content: string }>,
  windowSize: number = 14,
  budget?: number
): { processedMessages: Array<{ role: string; content: string }>; isCompacted: boolean; olderCount: number } {
  return sharedCompactHistory(messages, windowSize, budget);
}


function parseJsonFromText(rawText: string, fallbackCharName: string) {
  let cleaned = rawText.trim();
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/```\s*$/, '').trim();
  }

  // 1. Thử parse JSON trực tiếp
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === 'object' && direct.reply) {
      direct.reply = stripChapterAndPartMarkers(direct.reply);
      return direct;
    }
  } catch {}

  // 2. Thử tự động vá đóng ngoặc khi JSON bị cắt giữa chừng (truncated do maxTokens)
  for (const suffix of ['}', '"}', '"}]}', '"]}', '"}]}']) {
    try {
      const fixed = JSON.parse(cleaned + suffix);
      if (fixed && typeof fixed === 'object' && fixed.reply) {
        fixed.reply = stripChapterAndPartMarkers(fixed.reply);
        return fixed;
      }
    } catch {}
  }

  // 3. Thử tìm khối JSON object đầy đủ { ... }
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const sub = JSON.parse(match[0]);
      if (sub && typeof sub === 'object' && sub.reply) {
        sub.reply = stripChapterAndPartMarkers(sub.reply);
        return sub;
      }
    } catch {}
  }

  // 4. Bóc tách kiên cố bằng REGEX (cực kỳ hiệu quả khi AI trả JSON thiếu ngoặc hoặc lỗi cú pháp)
  let extractedReply = '';
  const replyMatch = cleaned.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (replyMatch && replyMatch[1]) {
    extractedReply = replyMatch[1];
  } else {
    // Trường hợp chuỗi reply chưa đóng dấu ngoặc kép (bị cắt cúp)
    const partialMatch = cleaned.match(/"reply"\s*:\s*"([\s\S]*?)(?:",\s*"\w+"|"[\s\r\n]*\}|$)/);
    if (partialMatch && partialMatch[1]) {
      extractedReply = partialMatch[1];
    }
  }

  if (extractedReply) {
    // Giải mã các ký tự escape trong JSON
    const cleanReply = stripChapterAndPartMarkers(
      extractedReply
        .replace(/\\n/g, '\n')
        .replace(/\\r/g, '\r')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\')
    );

    const emotionMatch = cleaned.match(/"emotion"\s*:\s*"([^"\r\n]*)"/);
    const speakerMatch = cleaned.match(/"speakerName"\s*:\s*"([^"\r\n]*)"/);

    return {
      reply: cleanReply,
      emotion: emotionMatch ? emotionMatch[1].trim() : 'Tự nhiên',
      speakerName: speakerMatch ? speakerMatch[1].trim() : fallbackCharName,
    };
  }

  // 5. Tuyệt đối KHÔNG in chuỗi JSON thô ra cho người dùng: bóc sạch dấu vết json
  if (cleaned.startsWith('{') || cleaned.includes('"reply"')) {
    const stripped = stripChapterAndPartMarkers(
      cleaned
        .replace(/^[\s\S]*?"reply"\s*:\s*"?/i, '')
        .replace(/"\s*,\s*"\w+"\s*:[\s\S]*$/, '')
        .replace(/["}{]/g, '')
        .trim()
    );
    if (stripped) {
      return {
        reply: stripped,
        emotion: 'Tự nhiên',
        speakerName: fallbackCharName,
      };
    }
  }

  return {
    reply: stripChapterAndPartMarkers(rawText) || '*Khẽ nghiêng đầu nhìn sang.*',
    emotion: 'Tự nhiên',
    speakerName: fallbackCharName,
  };
}

// Danh sách 37 model mẫu Stali có sẵn
function getStaticModelsForProvider(provider: string) {
  return [
    // Claude
    { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', isFree: false },
    { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', isFree: false },
    { id: 'claude-fable-5.1', name: 'Claude Fable 5.1', isFree: false },
    { id: 'claude-fable-5', name: 'Claude Fable 5', isFree: false },
    { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', isFree: false },
    { id: 'claude-opus-5', name: 'Claude Opus 5', isFree: false },
    { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', isFree: false },
    { id: 'claude-opus-4-8', name: 'Claude Opus 4.8', isFree: false },
    { id: 'claude-opus-4-6', name: 'Claude Opus 4.6', isFree: false },
    { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', isFree: false },
    { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', isFree: false },

    // OpenAI
    { id: 'gpt-6-astra', name: 'GPT 6 Astra', isFree: false },
    { id: 'gpt-6.1-sol', name: 'GPT 6.1 Sol', isFree: false },
    { id: 'gpt-6-sol', name: 'GPT 6 Sol', isFree: false },
    { id: 'gpt-6-luna', name: 'GPT 6 Luna', isFree: false },
    { id: 'gpt-5.6-sol', name: 'GPT 5.6 Sol', isFree: false },
    { id: 'gpt-5.6-luna', name: 'GPT 5.6 Luna', isFree: false },
    { id: 'gpt-5.5', name: 'GPT 5.5', isFree: false },
    { id: 'gpt-5.6-terra', name: 'GPT 5.6 Terra', isFree: false },

    // Gemini
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', isFree: false },
    { id: 'gemini-3.7-flash-high', name: 'Gemini 3.7 Flash High', isFree: false },
    { id: 'gemini-3.6-flash-high', name: 'Gemini 3.6 Flash High', isFree: false },
    { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash', isFree: false },

    // DeepSeek
    { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', isFree: false },
    { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', isFree: false },
    { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash', isFree: false },

    // Qwen
    { id: 'qwen3.8-max', name: 'Qwen 3.8 Max', isFree: false },
    { id: 'qwen3.7-max', name: 'Qwen 3.7 Max', isFree: false },
    { id: 'qwen3.8-flash', name: 'Qwen 3.8 Flash', isFree: false },

    // GLM
    { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', isFree: false },
    { id: 'glm-5.3', name: 'GLM 5.3', isFree: false },
    { id: 'glm-5.2', name: 'GLM 5.2', isFree: false },

    // Kimi
    { id: 'kimi-k3.1-pro', name: 'Kimi K3.1 Pro', isFree: false },
    { id: 'kimi-k3', name: 'Kimi K3', isFree: false },

    // Grok
    { id: 'grok-4.7', name: 'Grok 4.7', isFree: false },
    { id: 'grok-4.6', name: 'Grok 4.6', isFree: false },
    { id: 'grok-4.5', name: 'Grok 4.5', isFree: false },
  ];
}

async function fetchLiveModelsFromProvider(provider: string, apiKey?: string, customBaseUrl?: string) {
  const p = (provider || 'gemini').toLowerCase();

  if (p === 'openrouter') {
    // OpenRouter công khai danh sách model theo thời gian thực (hơn 200 model, rất nhiều model 0$ free)
    const resp = await fetch('https://openrouter.ai/api/v1/models', {
      headers: {
        'HTTP-Referer': 'https://dayo.chat',
        'X-Title': 'Dayo Roleplay Studio',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      throw new Error(`OpenRouter trả về mã lỗi ${resp.status}`);
    }
    const data = await resp.json() as any;
    const rawList = Array.isArray(data?.data) ? data.data : [];

    return rawList.map((m: any) => {
      const isFree =
        m.id.endsWith(':free') ||
        (m.pricing?.prompt === '0' && m.pricing?.completion === '0') ||
        m.name?.toLowerCase().includes('free');
      return {
        id: m.id,
        name: m.name || m.id,
        description: m.description || '',
        contextLength: m.context_length,
        isFree: Boolean(isFree),
      };
    });
  }

  if (p === 'groq') {
    if (!apiKey) {
      throw new Error('Vui lòng nhập API Key của Groq để làm mới danh sách model.');
    }
    const resp = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Groq lỗi (${resp.status}): ${errText}`);
    }
    const data = await resp.json() as any;
    const rawList = Array.isArray(data?.data) ? data.data : [];
    // Lọc các model chat active (loại bỏ whisper, embed...)
    return rawList
      .filter((m: any) => m.active !== false && !m.id.includes('whisper') && !m.id.includes('guard'))
      .map((m: any) => ({
        id: m.id,
        name: m.id,
        isFree: true,
      }));
  }

  if (p === 'cerebras') {
    if (!apiKey) {
      throw new Error('Vui lòng nhập API Key của Cerebras để làm mới danh sách model.');
    }
    const resp = await fetch('https://api.cerebras.ai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Cerebras lỗi (${resp.status}): ${errText}`);
    }
    const data = await resp.json() as any;
    const rawList = Array.isArray(data?.data) ? data.data : [];
    return rawList.map((m: any) => ({
      id: m.id,
      name: m.id,
      isFree: true,
    }));
  }

  if (p === 'gemini') {
    const key = (apiKey || process.env.GEMINI_API_KEY || '').trim();
    if (key) {
      try {
        const genAi = new GoogleGenAI({
          apiKey: key,
          httpOptions: {
            timeout: 12000,
            headers: { 'User-Agent': 'aistudio-build' },
          },
        });
        const pager = await genAi.models.list();
        const valid: Array<{ id: string; name: string; description?: string; isFree: boolean }> = [];
        for await (const m of pager) {
          const actions = (m as any).supportedActions || (m as any).supportedGenerationMethods || [];
          if (!Array.isArray(actions) || actions.length === 0 || actions.includes('generateContent')) {
            const rawName = String(m.name || '').replace(/^models\//, '');
            if (rawName) {
              valid.push({
                id: rawName,
                name: m.displayName || rawName,
                description: m.description,
                isFree: true,
              });
            }
          }
        }
        if (valid.length > 0) return valid;
      } catch (e) {
        console.warn('Lỗi fetch Google Gemini models live:', e);
      }
    }
    // Fallback danh sách model mặc định
    return [
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash (Khuyên Dùng)', isFree: true },
      { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen (Tư Duy Sâu)', isFree: true },
      { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash-Lite (Siêu Nhẹ)', isFree: true },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash (Ổn Định & Nhanh)', isFree: true },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro (Cao Cấp)', isFree: true },
    ];
  }

  if (p === 'apiz') {
    if (apiKey) {
      try {
        const resp = await fetch('https://api.apiz.vn/v1/models', {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(10000),
        });
        if (resp.ok) {
          const data = (await resp.json()) as any;
          const rawList = Array.isArray(data?.data) ? data.data : [];
          if (rawList.length > 0) {
            return rawList.map((m: any) => ({
              id: m.id,
              name: m.id,
              isFree: false,
            }));
          }
        }
      } catch (e) {
        console.warn('Lỗi fetch live models từ apiz.vn:', e);
      }
    }
    return [
      { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', isFree: false },
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', isFree: false },
      { id: 'claude-opus-5', name: 'Claude Opus 5', isFree: false },
      { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', isFree: false },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', isFree: false },
      { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', isFree: false },
      { id: 'claude-fable-5', name: 'Claude Fable 5', isFree: false },
      { id: 'claude-opus-4-8', name: 'Claude Opus 4.8', isFree: false },
      { id: 'claude-opus-4-7', name: 'Claude Opus 4.7', isFree: false },
      { id: 'gpt-6-astra', name: 'GPT 6 Astra', isFree: false },
      { id: 'gpt-6.1-sol', name: 'GPT 6.1 Sol', isFree: false },
      { id: 'gpt-6.1-terra', name: 'GPT 6.1 Terra', isFree: false },
      { id: 'gpt-5.6-sol', name: 'GPT 5.6 Sol', isFree: false },
      { id: 'gpt-5.6-terra', name: 'GPT 5.6 Terra', isFree: false },
      { id: 'codex-auto-review', name: 'Codex Auto Review', isFree: false },
      { id: 'gpt-6-luna', name: 'GPT 6 Luna', isFree: false },
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', isFree: false },
      { id: 'gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro Preview', isFree: false },
      { id: 'gemini-4-argon', name: 'Gemini 4 Argon', isFree: false },
      { id: 'gemini-3.1-flash-tts-preview', name: 'Gemini 3.1 Flash TTS Preview', isFree: false },
      { id: 'gemini-2.5-flash-image', name: 'Gemini 2.5 Flash Image', isFree: false },
      { id: 'nano-banana-pro', name: 'Nano Banana Pro', isFree: false },
    ];
  }

  if (p === 'stali') {
    // 37 Model Stali chuẩn hóa
    return [
      // Claude
      { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', isFree: false },
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', isFree: false },
      { id: 'claude-fable-5.1', name: 'Claude Fable 5.1', isFree: false },
      { id: 'claude-fable-5', name: 'Claude Fable 5', isFree: false },
      { id: 'claude-sonnet-5', name: 'Claude Sonnet 5', isFree: false },
      { id: 'claude-opus-5', name: 'Claude Opus 5', isFree: false },
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6', isFree: false },
      { id: 'claude-opus-4-8', name: 'Claude Opus 4.8', isFree: false },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6', isFree: false },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', isFree: false },
      { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5', isFree: false },

      // OpenAI
      { id: 'gpt-6-astra', name: 'GPT 6 Astra', isFree: false },
      { id: 'gpt-6.1-sol', name: 'GPT 6.1 Sol', isFree: false },
      { id: 'gpt-6-sol', name: 'GPT 6 Sol', isFree: false },
      { id: 'gpt-6-luna', name: 'GPT 6 Luna', isFree: false },
      { id: 'gpt-5.6-sol', name: 'GPT 5.6 Sol', isFree: false },
      { id: 'gpt-5.6-luna', name: 'GPT 5.6 Luna', isFree: false },
      { id: 'gpt-5.5', name: 'GPT 5.5', isFree: false },
      { id: 'gpt-5.6-terra', name: 'GPT 5.6 Terra', isFree: false },

      // Gemini
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash', isFree: false },
      { id: 'gemini-3.7-flash-high', name: 'Gemini 3.7 Flash High', isFree: false },
      { id: 'gemini-3.6-flash-high', name: 'Gemini 3.6 Flash High', isFree: false },
      { id: 'gemini-3.5-flash', name: 'Gemini 3.5 Flash', isFree: false },

      // DeepSeek
      { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', isFree: false },
      { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', isFree: false },
      { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash', isFree: false },

      // Qwen
      { id: 'qwen3.8-max', name: 'Qwen 3.8 Max', isFree: false },
      { id: 'qwen3.7-max', name: 'Qwen 3.7 Max', isFree: false },
      { id: 'qwen3.8-flash', name: 'Qwen 3.8 Flash', isFree: false },

      // GLM
      { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash', isFree: false },
      { id: 'glm-5.3', name: 'GLM 5.3', isFree: false },
      { id: 'glm-5.2', name: 'GLM 5.2', isFree: false },

      // Kimi
      { id: 'kimi-k3.1-pro', name: 'Kimi K3.1 Pro', isFree: false },
      { id: 'kimi-k3', name: 'Kimi K3', isFree: false },

      // Grok
      { id: 'grok-4.7', name: 'Grok 4.7', isFree: false },
      { id: 'grok-4.6', name: 'Grok 4.6', isFree: false },
      { id: 'grok-4.5', name: 'Grok 4.5', isFree: false },
    ];
  }

  if (p === 'custom_openai') {
    const base = (customBaseUrl || 'https://api.openai.com/v1').replace(/\/chat\/completions$/, '').replace(/\/+$/, '');
    const headers: Record<string, string> = {};
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;
    try {
      const resp = await fetch(`${base}/models`, {
        headers,
        signal: AbortSignal.timeout(12000),
      });
      if (resp.ok) {
        const data = await resp.json() as any;
        const rawList = Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []);
        const live = rawList.map((m: any) => ({
          id: m.id || m.name || String(m),
          name: m.name || m.id || String(m),
          isFree: false,
        }));
        const combined = [...getStaticModelsForProvider('stali')];
        live.forEach((lm: any) => {
          if (!combined.some((c) => c.id === lm.id)) combined.push(lm);
        });
        return combined;
      }
    } catch {}
    return getStaticModelsForProvider('stali');
  }

  return [];
}

export const app = express();

// Path normalizer chỉ dành riêng cho các API endpoint nếu bị thiếu prefix /api
app.use((req, _res, next) => {
  const url = req.url || '';
  if (
    !url.startsWith('/api') &&
    (url.startsWith('/roleplay/') ||
      url.startsWith('/gemini/') ||
      url === '/health' ||
      url.startsWith('/health?') ||
      url === '/models' ||
      url.startsWith('/models/') ||
      url.startsWith('/sync/'))
  ) {
    req.url = '/api' + url;
  }
  next();
});

app.use(express.json({ limit: '10mb' }));
  // Health & API status endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      engine: 'gemini-3.8-flash',
      hasApiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  // Server-side Gemini endpoints for direct/client Gemini operations
  app.post('/api/gemini/test', async (req, res) => {
    try {
      const activeKey = String(req.body?.apiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!activeKey) {
        res.status(400).json({ error: 'Chưa có Gemini API Key trên máy chủ.' });
        return;
      }
      const model = resolveGeminiModel(req.body?.model || 'gemini-3.8-flash');
      const genAi = new GoogleGenAI({
        apiKey: activeKey,
        httpOptions: {
          timeout: 20000,
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });
      await genAi.models.generateContent({
        model,
        contents: 'ping',
      });
      res.json({ ok: true });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/gemini/generate', async (req, res) => {
    try {
      const activeKey = String(req.body?.apiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!activeKey) {
        res.status(400).json({ error: 'Chưa có Gemini API Key trên máy chủ.' });
        return;
      }
      const model = resolveGeminiModel(req.body?.model || 'gemini-3.8-flash');
      const systemInstruction = typeof req.body?.systemInstruction === 'string' ? req.body.systemInstruction : undefined;
      const contents = req.body?.contents || '';
      const temperature = typeof req.body?.temperature === 'number' ? req.body.temperature : 0.85;
      const maxOutputTokens = typeof req.body?.maxOutputTokens === 'number' ? req.body.maxOutputTokens : 2048;

      const genAi = new GoogleGenAI({
        apiKey: activeKey,
        httpOptions: {
          timeout: 180000,
          headers: { 'User-Agent': 'aistudio-build' },
          retryOptions: {
            attempts: 2,
            initialDelay: 0.5,
            maxDelay: 1.5,
            httpStatusCodes: [408, 429, 500, 502, 503, 504],
          },
        },
      });
      const response = await genAi.models.generateContent({
        model,
        contents,
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          temperature,
          maxOutputTokens,
        },
      });
      res.json({
        text: response.text || '',
        candidates: response.candidates || [],
      });
    } catch (err: unknown) {
      const msg = formatRoleplayErrorMessage(err);
      res.status(extractUpstreamStatusCode(err)).json({ error: msg });
    }
  });

  app.post('/api/gemini/stream', async (req, res) => {
    const streamAbort = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) streamAbort.abort();
    };
    res.on('close', onClose);
    try {
      const activeKey = String(req.body?.apiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!activeKey) {
        res.status(400).json({ error: 'Chưa có Gemini API Key trên máy chủ.' });
        return;
      }
      const model = resolveGeminiModel(req.body?.model || 'gemini-3.8-flash');
      const systemInstruction = typeof req.body?.systemInstruction === 'string' ? req.body.systemInstruction : undefined;
      const contents = req.body?.contents || '';
      const temperature = typeof req.body?.temperature === 'number' ? req.body.temperature : 0.85;
      const maxOutputTokens = typeof req.body?.maxOutputTokens === 'number' ? req.body.maxOutputTokens : 2048;

      const genAi = new GoogleGenAI({
        apiKey: activeKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
          retryOptions: {
            attempts: 2,
            initialDelay: 0.5,
            maxDelay: 1.5,
            httpStatusCodes: [408, 429, 500, 502, 503, 504],
          },
        },
      });
      const connectAbort = new AbortController();
      const connectTimer = setTimeout(() => connectAbort.abort(new DOMException('Connect timeout', 'TimeoutError')), 120000);
      let streamResult: AsyncIterable<any>;
      try {
        streamResult = await genAi.models.generateContentStream({
          model,
          contents,
          config: {
            abortSignal: AbortSignal.any([streamAbort.signal, connectAbort.signal]),
            ...(systemInstruction ? { systemInstruction } : {}),
            temperature,
            maxOutputTokens,
          },
        });
      } finally {
        clearTimeout(connectTimer);
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      for await (const chunk of streamResult) {
        if (res.writableEnded || streamAbort.signal.aborted) break;
        let text = '';
        try {
          text = chunk.text || '';
        } catch {}
        res.write(`data: ${JSON.stringify({ text, candidates: chunk.candidates || [] })}\n\n`);
      }
      if (!res.writableEnded && !streamAbort.signal.aborted) {
        res.write('data: [DONE]\n\n');
        res.end();
      }
    } catch (err: unknown) {
      if (streamAbort.signal.aborted || res.writableEnded) return;
      const msg = formatRoleplayErrorMessage(err);
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: msg })}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }
      res.status(extractUpstreamStatusCode(err)).json({ error: msg });
    } finally {
      res.off('close', onClose);
    }
  });

  // Fetch Realtime Models Endpoint from Upstream Providers
  app.post('/api/models/fetch', async (req, res) => {
    try {
      const { provider, apiKey, customBaseUrl } = req.body;
      const models = await fetchLiveModelsFromProvider(provider, apiKey, customBaseUrl);
      res.json({
        provider,
        models,
        count: models.length,
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[Models Fetch Error - ${req.body?.provider}]:`, msg);
      res.status(500).json({ error: msg });
    }
  });

  // Main Roleplay Chat Completion Endpoint
  app.post('/api/roleplay/chat', async (req, res) => {
    const requestAbortController = new AbortController();
    const onResponseClose = () => {
      if (!res.writableEnded) {
        requestAbortController.abort();
      }
    };
    res.on('close', onResponseClose);
    try {
      const {
        character,
        characters,
        userPersona,
        messages,
        aiConfig,
        sessionLore,
        storyState,
        currentWorld,
        bareBones,
        scenarioStartSeed,
        stream,
        preConfigMode = 'chat_rp',
        pureRandom = false,
        roleplayMode,
        loreInjections,
        regenNonce,
        rejectedVariants,
      } = req.body;
      const isStreaming = stream !== false;
      const wantsPreview = req.body?.preview === true;

      const hasSpecifiedCharacters =
        (Array.isArray(characters) && characters.length > 0) || Boolean(character && character.name);

      // Nếu có scenarioStartSeed hoặc tin nhắn có định dạng vai diễn (*...*) thì KHÔNG được coi là free chat trợ lý!
      const isFreeChat = !isRoleplayRequest({ characters, character, messages, bareBones, sessionLore, scenarioStartSeed, preConfigMode, roleplayMode });
      const hasScenarioOrRoleplay = !isFreeChat;

      const charList: Array<{ id?: string; name: string; title?: string; category?: string; personality?: string; scenario?: string; systemPrompt?: string }> = 
        hasSpecifiedCharacters 
          ? (Array.isArray(characters) && characters.length > 0 ? characters : [character])
          : hasScenarioOrRoleplay
            ? [
                {
                  id: 'world_actor',
                  name: 'Nhân vật thế giới',
                  title: 'Người trong thực tại mở',
                   personality: 'Thực thể độc lập, có mục tiêu, giới hạn và quan hệ riêng',
                  scenario: scenarioStartSeed || 'Hiện diện trong không-thời gian mở cùng người chơi.',
                   systemPrompt: 'Thực thể sống động trong thế giới mở, phản ứng theo quy luật bối cảnh và những điều bản thân biết.',
                }
              ]
            : [
                {
                  id: 'ai_assistant',
                  name: 'AI',
                  title: 'Trợ lý AI',
                  personality: 'Thông thái, tự nhiên, khách quan, chân thành, hữu ích và biết lắng nghe.',
                  scenario: 'Trò chuyện tự do cùng người dùng.',
                  systemPrompt: 'Bạn là một AI thông minh, tự nhiên, linh hoạt và đồng cảm. Người dùng không chọn nhân vật roleplay nào.',
                }
              ];

      const stopSequences = buildStopSequences(
        userPersona?.personaName,
        charList.map((c) => c.name)
      );

      if (!Array.isArray(messages)) {
        res.status(400).json({ error: 'Lịch sử tin nhắn không hợp lệ.' });
        return;
      }

      let provider = (aiConfig?.provider || 'gemini').toLowerCase();
      const primaryKey = (aiConfig?.apiKey || '').trim();

      // Tự động nhận diện Stali CHỈ KHI key đang dùng bắt đầu bằng sk-stali-
      if (primaryKey.startsWith('sk-stali-')) {
        if (provider !== 'stali') {
          console.info(`🔄 [Auto-Route Provider] Phát hiện Stali API key, tự động chuyển provider từ "${provider}" sang "stali"`);
          provider = 'stali';
        }
      }

      const autoRotate = aiConfig?.autoRotateKeys !== false;

      // Gom danh sách key dự phòng theo provider
      const rawPool = Array.isArray(aiConfig?.apiKeysPool) ? aiConfig.apiKeysPool : [];
      const poolKeys = rawPool
        .filter((item: any) => item && item.key && (!item.provider || item.provider === provider || (provider === 'stali' && String(item.key).startsWith('sk-stali-'))) && item.isActive !== false)
        .map((item: any) => String(item.key).trim());

      const candidateKeys: string[] = [];
      if (primaryKey) {
        candidateKeys.push(primaryKey);
      }
      for (const k of poolKeys) {
        if (k && !candidateKeys.includes(k)) {
          candidateKeys.push(k);
        }
      }
      if (provider === 'gemini' && candidateKeys.length === 0 && process.env.GEMINI_API_KEY?.trim()) {
        candidateKeys.push(process.env.GEMINI_API_KEY.trim());
      }
      if (provider === 'agy' && candidateKeys.length === 0) {
        candidateKeys.push('agy_local');
      }

      if (candidateKeys.length === 0 && !wantsPreview) {
        res.status(400).json({
          error: `Chưa có API Key cho ${provider.toUpperCase()}. Vui lòng thêm API Key trong tab Cấu hình AI.`,
        });
        return;
      }

      let temperature = typeof aiConfig?.temperature === 'number'
        ? Math.min(2, Math.max(0, aiConfig.temperature))
        : (isFreeChat ? 0.7 : 0.85);
      let topP = typeof aiConfig?.topP === 'number'
        ? Math.min(1, Math.max(0, aiConfig.topP))
        : 0.92;
      let topK = typeof aiConfig?.topK === 'number'
        ? Math.min(100, Math.max(1, Math.round(aiConfig.topK)))
        : 40;
      if (pureRandom) {
        temperature = Math.max(temperature, 1.15);
        topP = 0.98;
        topK = 80;
      }
      const cleanRejectedVariants = Array.isArray(rejectedVariants)
        ? rejectedVariants.filter((v: unknown): v is string => typeof v === 'string' && v.trim().length > 0).slice(-4)
        : [];
      const isRegenerateTurn =
        !isFreeChat && (typeof regenNonce === 'number' || cleanRejectedVariants.length > 0);
      if (isRegenerateTurn && temperature > 0) {
        temperature = Math.min(1.18, temperature + 0.08);
        topP = Math.min(0.98, Math.max(topP, 0.94));
        topK = Math.max(topK, 60);
      }
      const responseStyle = aiConfig?.responseStyle || 'novel';
      const rawMaxTokens = typeof aiConfig?.maxTokens === 'number' && aiConfig.maxTokens >= 128 ? aiConfig.maxTokens : 64000;
      const baseMaxTokens = rawMaxTokens;
      const maxTokens = baseMaxTokens;

      const systemInstruction = buildMasterSystemInstruction({
        charList,
        userPersona,
        sessionLore: isFreeChat ? [] : sessionLore,
        recentContext: Array.isArray(messages) ? messages.slice(-5).map((message: { content: string }) => String(message?.content ?? "").slice(-1200)).join("\n") : "",
        storyState: isFreeChat ? undefined : storyState,
        responseStyle,
        maxTokens,
        currentWorld: isFreeChat ? undefined : currentWorld,
        isFreeChat,
        bareBones: Array.isArray(bareBones) ? bareBones : [],
        scenarioStartSeed: typeof scenarioStartSeed === 'string' ? scenarioStartSeed.trim() : undefined,
        preConfigMode,
        pureRandom,
        loreInjections: Array.isArray(loreInjections) ? loreInjections : [],
      });
      // Preset do client gửi lên (proxy không đọc được localStorage). Lọc lại ở server:
      // chỉ mục nằm trong allowlist mới tắt được, chỉ thị riêng cắt ở 2.000 ký tự.
      const promptPreset = sanitizePreset((req.body as any)?.promptPreset);
      const effectiveRandomizerPreset = isRegenerateTurn && promptPreset.randomizer !== false
        ? { ...promptPreset, randomizer: true }
        : promptPreset;
      const variationMessages = cleanRejectedVariants.length > 0
        ? [...messages, ...cleanRejectedVariants.map((content: string) => ({ role: 'assistant', content }))]
        : messages;
      const latestUserMsg = [...messages].reverse().find((m: any) => m && m.role === 'user')?.content || '';
      const baseEffectiveInstruction = applyRandomizerPrompt(
        applyVariationPrompt(
          applyPromptPreset(systemInstruction, promptPreset),
          promptPreset,
          variationMessages,
          { contractMarker: CONTRACT_MARKER, characterNames: charList.map((c) => c.name) }
        ),
        effectiveRandomizerPreset,
        {
          contractMarker: CONTRACT_MARKER,
          messages,
          regenNonce: typeof regenNonce === 'number' ? regenNonce : undefined,
          rejectedVariants: cleanRejectedVariants,
        }
      );
      const divergedInstruction = isFreeChat
        ? baseEffectiveInstruction
        : applyRegenerateDivergencePrompt(baseEffectiveInstruction, {
            contractMarker: CONTRACT_MARKER,
            regenNonce: typeof regenNonce === 'number' ? regenNonce : undefined,
            rejectedVariants: cleanRejectedVariants,
            latestUserMessage: latestUserMsg,
            characterNames: charList.map((c) => c.name),
          });
      const effectiveSystemInstruction = isFreeChat
        ? divergedInstruction
        : applyPronounContinuityPrompt(divergedInstruction, {
            contractMarker: CONTRACT_MARKER,
            messages,
            charList,
            userPersona,
            ledgerPronouns: mergeStoryStates(messages).pronouns,
            storyStateText: typeof storyState === 'string' ? storyState : undefined,
          });

      // Cơ chế Ngầm Tự Động Compact Lịch Sử (Auto-Compact Memory)
      // Mặc định BẬT cho tất cả model (đặc biệt các provider tính theo token như APIZ, OpenAI, Gemini)
      // Giữ lại windowSize tin gần nhất (mặc định 14 tin = 7 lượt đối thoại qua lại)
      // Giữ ngữ cảnh gần nhất cùng ghi chú/trích đoạn cũ trong ngân sách ký tự.
      const shouldAutoCompact = aiConfig?.autoCompact !== false;
      const compactWindow = typeof aiConfig?.compactWindow === 'number' && aiConfig.compactWindow >= 6 
        ? Math.round(aiConfig.compactWindow) 
        : 14;

      const { processedMessages, isCompacted, olderCount } = shouldAutoCompact
        ? compactChatHistory(messages, compactWindow, compactBudgetWithReminder(DEFAULT_COMPACT_BUDGET, compactWindow))
        : { processedMessages: messages.slice(-2500), isCompacted: false, olderCount: 0 };

      if (isCompacted) {
        console.info(`[CONTEXT BUDGET]: Đã lược ${olderCount} tin cũ, giữ trích đoạn và ghi chú trong ngân sách ký tự.`);
      }

      const recentMessages = processedMessages;

      // Prompt preview: rebuilds the exact text that would be sent, without calling a provider.
      // Mirrors SillyTavern's "Prompt Itemization" and exists so a bad turn can be explained
      // instead of guessed at.
      if (wantsPreview) {
        // Mirror the shipped request shape, including the contract-at-depth move; otherwise the
        // viewer would show a prompt the provider never sees.
        const { baseInstruction, outputContract } = contractStaysInSystem(promptPreset)
          ? { baseInstruction: effectiveSystemInstruction, outputContract: '' }
          : splitOutputContract(effectiveSystemInstruction);
        const previewMessages: Array<{ role: string; content: string }> = weaveTurnReminder(recentMessages.map((m: any) => ({
          role: m.role === 'model' || m.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.content || ''),
        })), !isFreeChat);
        if (outputContract) {
          const lastTurn = previewMessages[previewMessages.length - 1];
          if (lastTurn && lastTurn.role === 'user') {
            lastTurn.content = `${lastTurn.content}\n\n${outputContract}`;
          } else {
            previewMessages.push({ role: 'user', content: outputContract });
          }
        }
        const systemChars = baseInstruction.length;
        const historyChars = previewMessages.reduce((sum, m) => sum + m.content.length, 0);
        res.json({
          system: baseInstruction,
          messages: previewMessages,
          chars: { system: systemChars, history: historyChars, total: systemChars + historyChars },
          approxTokens: Math.round((systemChars + historyChars) / 3),
          provider: aiConfig?.provider || null,
          model: aiConfig?.model || null,
          stopSequences,
        });
        return;
      }

      let parsed: any = null;
      let usedKeyIndex = 0;
      let usedKey = candidateKeys[0];
      let selectedModel = aiConfig?.model || (provider === 'apiz' ? 'claude-sonnet-5-5' : 'gemini-3.8-flash');
      let lastAttemptError: Error | null = null;

      // Vòng lặp xoay API Key khi gặp Rate Limit hoặc lỗi xác thực
      for (let kIdx = 0; kIdx < candidateKeys.length; kIdx++) {
        usedKeyIndex = kIdx;
        usedKey = candidateKeys[kIdx];

        try {
          if (provider === 'agy') {
            selectedModel = String(aiConfig?.model || 'gemini-4-carbon-medium').replace(/^req\//, '').trim();
            const effortMatch = selectedModel.toLowerCase().match(/-(minimal|low|medium|high|xhigh|max)$/);
            const inferredEffort = effortMatch ? (effortMatch[1] === 'minimal' ? 'low' : effortMatch[1]) : undefined;
            const { baseInstruction, outputContract } = contractStaysInSystem(promptPreset)
              ? { baseInstruction: effectiveSystemInstruction, outputContract: '' }
              : splitOutputContract(effectiveSystemInstruction);
            const agyHistory = weaveTurnReminder(
              recentMessages.map((m: { role: string; content: string }) => ({
                role: (m.role === 'model' || m.role === 'assistant') ? 'assistant' : 'user',
                content: String(m.content || ''),
              })),
              !isFreeChat,
            );
            const noSkillsDirective =
              '[LƯU Ý QUAN TRỌNG]: Đây là kịch bản roleplay. Bạn ĐỪNG dùng Agent Skills, KHÔNG gọi bất kỳ tool/function nào, KHÔNG đọc/ghi file và KHÔNG tạo artifact — chỉ trả về nội dung roleplay trực tiếp bằng văn bản.';
            const historyText = agyHistory
              .map((m) => `[${m.role === 'assistant' ? 'ASSISTANT' : 'USER'}]\n${m.content}`)
              .join('\n\n');
            let agyPrompt = [
              noSkillsDirective,
              `[SYSTEM INSTRUCTION]\n${baseInstruction}`,
              `[CONVERSATION HISTORY]\n${historyText}`,
              outputContract ? `[OUTPUT CONTRACT]\n${outputContract}` : '',
            ]
              .filter(Boolean)
              .join('\n\n');
            if (Buffer.byteLength(agyPrompt, 'utf8') > 110000) {
              agyPrompt = agyPrompt.slice(0, 35000) + '\n\n[...đã lược bớt lịch sử cũ...]\n\n' + agyPrompt.slice(-35000);
            }

            const agyBin = process.env.AGY_BIN || '/data/data/com.termux/files/home/.local/bin/agy';
            const args = [
              '--output-format',
              'stream-json',
              '--disable-slash-commands',
              '--model',
              selectedModel,
            ];
            if (inferredEffort) args.push('--effort', inferredEffort);
            args.push('--print', agyPrompt);

            if (isStreaming) {
              res.writeHead(200, {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                'Connection': 'keep-alive',
                'X-Accel-Buffering': 'no',
              });
            }

            const agyOutput = await new Promise<string>((resolve, reject) => {
              const child = spawn(agyBin, args, {
                cwd: process.cwd(),
                env: { ...process.env },
                stdio: ['pipe', 'pipe', 'pipe'],
              });
              try { child.stdin.end(); } catch {}

              let stdoutBuf = '';
              let stderrBuf = '';
              let fullText = '';
              let finished = false;
              const heartbeat = isStreaming
                ? setInterval(() => {
                    if (!res.writableEnded) {
                      try { res.write(`data: ${JSON.stringify({ heartbeat: true })}\n\n`); } catch {}
                    }
                  }, 8000)
                : null;

              const onAbort = () => {
                if (heartbeat) clearInterval(heartbeat);
                try { child.kill('SIGTERM'); } catch {}
              };
              requestAbortController.signal.addEventListener('abort', onAbort, { once: true });

              const handleLine = (rawLine: string) => {
                const line = rawLine.trim();
                if (!line || !line.startsWith('{')) return;
                let ev: any;
                try { ev = JSON.parse(line); } catch { return; }
                if (ev.event === 'step_update' && ev.step_update) {
                  const su = ev.step_update;
                  const thoughtDelta = su.thought_delta || su.thinking_delta || (su.step_type === 'thinking' ? su.text_delta : '') || '';
                  const textDelta = su.step_type !== 'thinking' ? (su.text_delta || '') : '';
                  if (thoughtDelta && isStreaming && !res.writableEnded) {
                    res.write(`data: ${JSON.stringify({ thought: thoughtDelta, heartbeat: true })}\n\n`);
                  }
                  if (textDelta) {
                    fullText += textDelta;
                    if (isStreaming && !res.writableEnded) {
                      res.write(`data: ${JSON.stringify({ text: textDelta })}\n\n`);
                    }
                  }
                  return;
                }
                if (ev.event === 'result' && ev.result) {
                  finished = true;
                  if (heartbeat) clearInterval(heartbeat);
                  if (ev.result.status && ev.result.status !== 'SUCCESS') {
                    reject(new Error(ev.result.error || `Headless Agy thất bại (${ev.result.status})`));
                    return;
                  }
                  if (!fullText && typeof ev.result.response === 'string' && ev.result.response.trim()) {
                    fullText = ev.result.response;
                    if (isStreaming && !res.writableEnded) {
                      res.write(`data: ${JSON.stringify({ text: fullText })}\n\n`);
                    }
                  }
                  resolve(fullText);
                }
              };

              child.stdout.on('data', (chunk: Buffer) => {
                stdoutBuf += chunk.toString('utf8');
                const lines = stdoutBuf.split('\n');
                stdoutBuf = lines.pop() || '';
                for (const l of lines) handleLine(l);
              });
              child.stderr.on('data', (chunk: Buffer) => {
                stderrBuf += chunk.toString('utf8');
              });
              child.on('error', (err) => {
                if (heartbeat) clearInterval(heartbeat);
                requestAbortController.signal.removeEventListener('abort', onAbort);
                if (!finished) reject(err);
              });
              child.on('close', (code) => {
                if (heartbeat) clearInterval(heartbeat);
                requestAbortController.signal.removeEventListener('abort', onAbort);
                if (stdoutBuf.trim()) handleLine(stdoutBuf);
                if (finished || requestAbortController.signal.aborted) {
                  resolve(fullText);
                  return;
                }
                if (fullText.trim()) {
                  resolve(fullText);
                  return;
                }
                const cleanErr = stderrBuf
                  .split('\n')
                  .filter((l) => l.trim() && !l.includes('Initialized Android local timezone'))
                  .slice(-4)
                  .join(' | ');
                reject(new Error(cleanErr || `Headless Agy thoát với mã ${code}`));
              });
            });

            if (isStreaming) {
              if (!res.writableEnded) {
                res.write('data: [DONE]\n\n');
                res.end();
              }
              return;
            }
            parsed = {
              reply: stripChapterAndPartMarkers(agyOutput),
              emotion: 'Tự nhiên',
              speakerName: charList[0]?.name || 'AI',
            };
            break;
          }

          if (provider === 'gemini') {
            selectedModel = resolveGeminiModel(aiConfig?.model);
            const hasNextBackupKey = autoRotate && kIdx < candidateKeys.length - 1;
            const clientAi = new GoogleGenAI({
              apiKey: usedKey || process.env.GEMINI_API_KEY,
              httpOptions: {
                // Chỉ gắn hard timeout tổng trên non-streaming; với streaming tách riêng pha chờ kết nối
                // để luồng dài + suy nghĩ sâu không bị SDK tự hủy ngang ở mốc 180s.
                ...(isStreaming ? {} : { timeout: 180000 }),
                headers: { 'User-Agent': 'aistudio-build' },
                retryOptions: {
                  attempts: hasNextBackupKey ? 1 : 2,
                  initialDelay: 0.5,
                  maxDelay: 1.5,
                  httpStatusCodes: [408, 429, 500, 502, 503, 504],
                },
              },
            });

            const formattedContents = weaveTurnReminder(recentMessages.map((m: { role: string; content: string }) => ({
              role: (m.role === 'model' || m.role === 'assistant') ? 'model' : 'user',
              content: String(m.content || ''),
            })), !isFreeChat).map((m) => ({
              role: m.role,
              parts: [{ text: m.content }],
            }));

            // The SDK types thinkingLevel as an enum, while the REST path in directChatService sends
            // the same uppercase strings on the wire. Bật includeThoughts khi streaming để Gemini
            // phát gói thought sớm -> server chuyển thành { heartbeat: true } giữ kết nối sống.
            const requestedThinking = thinkingConfigFor(selectedModel);
            const geminiThinking = requestedThinking
              ? {
                  thinkingLevel: requestedThinking.thinkingLevel === 'LOW' ? ThinkingLevel.LOW : ThinkingLevel.HIGH,
                  ...(isStreaming ? { includeThoughts: true } : {}),
                }
              : undefined;

            if (isStreaming) {
              const connectAbortController = new AbortController();
              const connectTimer = setTimeout(
                () => connectAbortController.abort(new DOMException('Connect timeout', 'TimeoutError')),
                120000
              );
              let streamResult: AsyncIterable<any>;
              try {
                streamResult = await clientAi.models.generateContentStream({
                  model: selectedModel,
                  contents: formattedContents,
                  config: {
                    abortSignal: AbortSignal.any([requestAbortController.signal, connectAbortController.signal]),
                    systemInstruction: effectiveSystemInstruction,
                    temperature,
                    topP,
                    topK,
                    maxOutputTokens: Math.min(131072, Math.max(128, maxTokens)),
                    stopSequences,
                    ...(geminiThinking ? { thinkingConfig: geminiThinking } : {}),
                  },
                });
              } finally {
                clearTimeout(connectTimer);
              }

              res.writeHead(200, {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                'Connection': 'keep-alive',
                'X-Accel-Buffering': 'no',
              });

              let geminiEventCount = 0;
              let geminiTextChunkCount = 0;
              let geminiHasError = false;
              let idleTimer: ReturnType<typeof setTimeout> | null = null;
              const resetServerStreamIdleTimer = () => {
                if (idleTimer) clearTimeout(idleTimer);
                idleTimer = setTimeout(() => {
                  requestAbortController.abort(new DOMException('Stream idle timeout', 'TimeoutError'));
                }, 120000);
              };
              resetServerStreamIdleTimer();
              try {
                for await (const chunk of streamResult) {
                  if (res.writableEnded || requestAbortController.signal.aborted) break;
                  resetServerStreamIdleTimer();
                  if ((chunk as any).usageMetadata) {
                    const u = (chunk as any).usageMetadata;
                    res.write(`data: ${JSON.stringify({
                      usage: {
                        prompt_tokens: u.promptTokenCount,
                        completion_tokens: u.candidatesTokenCount,
                        total_tokens: u.totalTokenCount,
                        prompt_tokens_details: { cached_tokens: u.cachedContentTokenCount || 0 },
                      }
                    })}\n\n`);
                  }
                  let text = '';
                  try {
                    text = chunk.text || '';
                  } catch {}
                  let thought = '';
                  const candidate = chunk.candidates?.[0];
                  const parts = candidate?.content?.parts;
                  if (Array.isArray(parts)) {
                    for (const p of parts) {
                      if ((p as any).thought && (p as any).text) {
                        thought += (p as any).text;
                      }
                    }
                    text = parts.filter((part) => !(part as any).thought).map((part) => part.text || '').join('');
                  }
                  if (text || thought) {
                    geminiEventCount++;
                    if (text) geminiTextChunkCount++;
                    res.write(`data: ${JSON.stringify({ text, heartbeat: Boolean(thought) })}\n\n`);
                  }
                  if (candidate?.finishReason) {
                    res.write(`data: ${JSON.stringify({ finishReason: candidate.finishReason })}\n\n`);
                  }
                  if (candidate?.finishReason && candidate.finishReason !== 'STOP' && candidate.finishReason !== 'MAX_TOKENS') {
                    if (geminiTextChunkCount === 0) {
                      geminiHasError = true;
                      res.write(`data: ${JSON.stringify({ error: `AI từ chối phản hồi do bộ lọc an toàn (${candidate.finishReason}). Vui lòng điều chỉnh tin nhắn hoặc chuyển model.` })}\n\n`);
                    }
                  }
                }
              } catch (streamErr: unknown) {
                if (!res.writableEnded && !requestAbortController.signal.aborted) {
                  geminiHasError = true;
                  res.write(`data: ${JSON.stringify({ error: formatRoleplayErrorMessage(streamErr) })}\n\n`);
                }
              } finally {
                if (idleTimer) clearTimeout(idleTimer);
              }
              if (!res.writableEnded && !requestAbortController.signal.aborted) {
                if (geminiTextChunkCount === 0 && !geminiHasError) {
                  res.write(`data: ${JSON.stringify({ error: 'AI không trả về nội dung nào. Vui lòng bấm Tạo lại câu trả lời.' })}\n\n`);
                }
                res.write('data: [DONE]\n\n');
                res.end();
              }
              return;
            }

            const timeoutPromise = new Promise((_, reject) =>
              setTimeout(() => reject(new Error('Hệ thống AI phản hồi quá thời gian (180s timeout). Vui lòng thử lại.')), 180000)
            );

            const response = await Promise.race([
              clientAi.models.generateContent({
                model: selectedModel,
                contents: formattedContents,
                config: {
                  abortSignal: requestAbortController.signal,
                  systemInstruction: effectiveSystemInstruction,
                  temperature,
                  topP,
                  topK,
                  maxOutputTokens: Math.min(131072, Math.max(128, maxTokens)),
                  stopSequences,
                  ...(geminiThinking ? { thinkingConfig: geminiThinking } : {}),
                  safetySettings: [
                    { category: HarmCategory.HARM_CATEGORY_HARASSMENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                    { category: HarmCategory.HARM_CATEGORY_HATE_SPEECH, threshold: HarmBlockThreshold.BLOCK_NONE },
                    { category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, threshold: HarmBlockThreshold.BLOCK_NONE },
                    { category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT, threshold: HarmBlockThreshold.BLOCK_NONE },
                  ],
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      reply: {
                        type: Type.STRING,
                        description: 'Nội dung phản hồi nhập vai của nhân vật (chứa thẻ <thought>...</thought> và <note>...</note>)',
                      },
                      emotion: {
                        type: Type.STRING,
                        description: 'Trạng thái cảm xúc hiện tại (1-2 từ)',
                      },
                      speakerName: {
                        type: Type.STRING,
                        description: 'Tên nhân vật chính lên tiếng hoặc Cả nhóm',
                      },
                      worldState: {
                        type: Type.OBJECT,
                        description: 'Cấu hình trạng thái thế giới hiện tại',
                        properties: {
                          currentLocation: { type: Type.STRING, description: 'Nơi chốn hiện tại' },
                          currentTime: { type: Type.STRING, description: 'Thời gian hiện tại' },
                          weather: { type: Type.STRING, description: 'Thời tiết cụ thể' },
                          atmosphere: { type: Type.STRING, description: 'Bầu không khí, mùi vị, âm thanh' },
                        },
                        required: ['currentLocation', 'currentTime'],
                      },
                      characterThoughts: {
                        type: Type.ARRAY,
                        description: 'Suy nghĩ ngầm và chi tiết ghi nhận của từng nhân vật',
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            characterName: { type: Type.STRING },
                            thought: { type: Type.STRING },
                            discoveredNotes: {
                              type: Type.ARRAY,
                              items: { type: Type.STRING },
                            },
                          },
                          required: ['characterName', 'thought'],
                        },
                      },
                      newDiscoveredTraits: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                        description: 'Các chi tiết mới vừa được sáng tạo',
                      },
                    },
                    required: ['reply', 'emotion'],
                  },
                },
              }),
              timeoutPromise,
            ]) as any;

            parsed = parseJsonFromText(response.text || '', charList[0]?.name || 'Nhân vật');
            if ((response as any)?.usageMetadata) {
              const u = (response as any).usageMetadata;
              parsed.usage = {
                prompt_tokens: u.promptTokenCount,
                completion_tokens: u.candidatesTokenCount,
                total_tokens: u.totalTokenCount,
                prompt_tokens_details: { cached_tokens: u.cachedContentTokenCount || 0 },
              };
            }
          } else {
            // OpenAI-Compatible Providers (Groq, OpenRouter, Cerebras, Custom)
            const endpointUrl = resolveProviderBaseUrl(provider, aiConfig?.customBaseUrl, usedKey);
            if (!endpointUrl) {
              throw new Error(`Chưa cấu hình URL cho nhà cung cấp ${provider}`);
            }

            const rawModel = aiConfig?.model || (provider === 'groq' ? 'llama-3.3-70b-versatile' : provider === 'cerebras' ? 'llama3.3-70b' : 'claude-sonnet-5-5');
            selectedModel = rawModel.replace(/^req\//, '');
            // Tự động chuyển model nếu người dùng đang lưu model đã bị OpenRouter khai tử
            if (provider === 'openrouter' && (selectedModel.includes('deepseek-r1:free') || selectedModel === 'deepseek/deepseek-r1:free')) {
              selectedModel = 'google/gemma-4-31b-it:free';
            }

            const { baseInstruction, outputContract } = contractStaysInSystem(promptPreset)
              ? { baseInstruction: effectiveSystemInstruction, outputContract: '' }
              : splitOutputContract(effectiveSystemInstruction);
            const openAiMessages: Array<{ role: string; content: string }> = [
              {
                role: 'system',
                content: baseInstruction,
              },
              ...weaveTurnReminder(recentMessages.map((m: { role: string; content: string }) => ({
                role: (m.role === 'model' || m.role === 'assistant') ? 'assistant' : 'user',
                content: String(m.content || ''),
              })), !isFreeChat),
            ];
            if (outputContract) {
              const lastTurn = openAiMessages[openAiMessages.length - 1];
              if (lastTurn && lastTurn.role === 'user') {
                lastTurn.content = `${lastTurn.content}\n\n${outputContract}`;
              } else {
                openAiMessages.push({ role: 'user', content: outputContract });
              }
            }

            const headers: Record<string, string> = {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${usedKey}`,
            };
            if (provider === 'openrouter') {
              headers['HTTP-Referer'] = 'https://dayo.chat';
              headers['X-Title'] = 'Dayo Roleplay Studio';
            }
            if (provider === 'stali' || provider.includes('stali')) {
              headers['x-api-key'] = usedKey;
              headers['anthropic-version'] = '2023-06-01';
            }

            const isStali = provider === 'stali' || provider.includes('stali');
            const isClaude = selectedModel.toLowerCase().includes('claude');
            const isGpt = selectedModel.toLowerCase().includes('gpt-3');
            const modelOutputCap = (isStali || isClaude || selectedModel.includes('5-5'))
              ? 131072
              : isGpt
              ? 4096
              : 131072;

            if (selectedModel.toLowerCase().includes('claude')) {
              temperature = Math.min(1.0, temperature);
            }
            const openAiBody: any = {
              model: selectedModel,
              messages: openAiMessages,
              temperature,
              top_p: topP,
              max_tokens: Math.min(modelOutputCap, Math.max(128, maxTokens)),
            };
            if (typeof topK === 'number' && topK > 0) {
              openAiBody.top_k = topK;
            }
            if (typeof aiConfig?.frequencyPenalty === 'number') {
              openAiBody.frequency_penalty = aiConfig.frequencyPenalty;
            }
            if (typeof aiConfig?.presencePenalty === 'number') {
              openAiBody.presence_penalty = aiConfig.presencePenalty;
            }
            if (stopSequences.length > 0) {
              openAiBody.stop = stopSequences;
            }

            // Thiết lập tham số Thinking & Effort cho Stali nhưng TUYỆT ĐỐI KHÔNG xóa temperature / top_p
            if (isStali && provider === 'stali') {
              if (preConfigMode === 'viet_chuong_dai') {
                openAiBody.effort = 'max';
                openAiBody.thinking = 'adaptive';
              } else {
                openAiBody.effort = 'high';
                openAiBody.thinking = 'between_tools';
              }
              if (selectedModel.toLowerCase().includes('claude')) {
                openAiBody.temperature = Math.min(1.0, Math.max(0.0, temperature));
              }
            }

            // Thử json_object format nếu provider hỗ trợ và không phải streaming
            if (!isStreaming && (provider === 'groq' || provider === 'cerebras')) {
              openAiBody.response_format = { type: 'json_object' };
            }

            if (isStreaming) {
              openAiBody.stream = true;
              openAiBody.stream_options = { include_usage: true };

              const openAiConnectAbort = new AbortController();
              const openAiConnectTimer = setTimeout(
                () => openAiConnectAbort.abort(new DOMException('Connect timeout', 'TimeoutError')),
                120000
              );
              let resp: globalThis.Response;
              try {
                resp = await fetch(endpointUrl, {
                  method: 'POST',
                  headers,
                  body: JSON.stringify(openAiBody),
                  signal: AbortSignal.any([requestAbortController.signal, openAiConnectAbort.signal]),
                });
              } finally {
                clearTimeout(openAiConnectTimer);
              }

              // Nếu Stali từ chối /chat/completions (hoặc model claude yêu cầu Messages API), tự động chuyển sang /v1/messages
              if (!resp.ok && isStali) {
                console.warn(`[STALI] /chat/completions (${resp.status}), tự động chuyển sang Anthropic /v1/messages...`);
                try {
                  const anthropicBody: any = {
                    model: selectedModel,
                    system: openAiMessages[0].content,
                    messages: openAiMessages
                      .slice(1)
                      .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
                    max_tokens: Math.min(modelOutputCap, Math.max(128, maxTokens)),
                    temperature: Math.min(1.0, Math.max(0.0, temperature)),
                    top_p: topP,
                    stream: true,
                  };
                  if (typeof topK === 'number' && topK > 0) {
                    anthropicBody.top_k = topK;
                  }
                  if (preConfigMode === 'viet_chuong_dai') {
                    anthropicBody.effort = 'max';
                    anthropicBody.thinking = { type: 'adaptive' };
                  } else {
                    anthropicBody.effort = 'high';
                    anthropicBody.thinking = { type: 'between_tools' };
                  }
                  const msgConnectAbort = new AbortController();
                  const msgConnectTimer = setTimeout(
                    () => msgConnectAbort.abort(new DOMException('Connect timeout', 'TimeoutError')),
                    120000
                  );
                  let msgResp: globalThis.Response;
                  try {
                    msgResp = await fetch('https://api.stali.vn/v1/messages', {
                      method: 'POST',
                      headers,
                      body: JSON.stringify(anthropicBody),
                      signal: AbortSignal.any([requestAbortController.signal, msgConnectAbort.signal]),
                    });
                  } finally {
                    clearTimeout(msgConnectTimer);
                  }
                  if (msgResp.ok) {
                    resp = msgResp;
                  }
                } catch (msgErr) {
                  console.warn('[STALI Messages fallback error]:', msgErr);
                }
              }

              if (!resp.ok) {
                const errBody = await resp.text();
                throw new Error(`[${provider.toUpperCase()} ${resp.status}] ${errBody || resp.statusText}`);
              }

              // Thu thập toàn bộ RateLimit & Quota Headers từ Provider (Stali / Claude / OpenAI / OpenRouter)
              const capturedHeaders: Record<string, string> = {};
              const EXPOSE_KEYS = [
                'x-ratelimit-remaining-requests',
                'x-ratelimit-limit-requests',
                'x-ratelimit-reset-requests',
                'x-ratelimit-remaining-tokens',
                'x-ratelimit-limit-tokens',
                'x-ratelimit-reset-tokens',
                'anthropic-ratelimit-requests-remaining',
                'anthropic-ratelimit-requests-limit',
                'anthropic-ratelimit-requests-reset',
                'anthropic-ratelimit-tokens-remaining',
                'anthropic-ratelimit-tokens-limit',
                'anthropic-ratelimit-tokens-reset',
                'openai-processing-ms',
                'x-request-id',
              ];
              for (const hk of EXPOSE_KEYS) {
                const val = resp.headers.get(hk);
                if (val !== null && val !== undefined) {
                  capturedHeaders[hk] = val;
                }
              }
              console.info(`📊 [STALI / AI QUOTA DEBUG] [${provider} - ${selectedModel}]:`, capturedHeaders);

              const outgoingHeaders: Record<string, string> = {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                'Connection': 'keep-alive',
                'X-Accel-Buffering': 'no',
                'Access-Control-Expose-Headers': '*',
              };
              for (const [k, v] of Object.entries(capturedHeaders)) {
                outgoingHeaders[k] = v;
              }

              res.writeHead(200, outgoingHeaders);

              // Gửi event meta đầu tiên qua SSE chứa thông tin rateLimit/quota để client đọc trực tiếp
              res.write(`data: ${JSON.stringify({ rateLimit: capturedHeaders, provider, model: selectedModel })}\n\n`);

              if (!resp.body) {
                throw new Error('Không nhận được luồng dữ liệu từ máy chủ AI.');
              }

              const reader = (resp.body as any).getReader();
              const decoder = new TextDecoder();
              let buffer = '';
              let openAiChunkCount = 0;
              let openAiHasError = false;

              try {
                while (true) {
                  if (res.writableEnded || requestAbortController.signal.aborted) break;
                  const { done, value } = await reader.read();
                  if (done) break;
                  buffer += decoder.decode(value, { stream: true });
                  const lines = buffer.split('\n');
                  buffer = lines.pop() || '';

                for (const line of lines) {
                  const trimmed = line.trim();
                  if (!trimmed || trimmed.startsWith(':')) continue;
                  if (trimmed === 'data: [DONE]') {
                    if (openAiChunkCount === 0 && !openAiHasError) {
                      res.write(`data: ${JSON.stringify({ error: 'AI không trả về nội dung nào. Vui lòng bấm Tạo lại câu trả lời.' })}\n\n`);
                    }
                    res.write('data: [DONE]\n\n');
                    res.end();
                    return;
                  }
                  if (trimmed.startsWith('data: ')) {
                    try {
                      const rawData = trimmed.slice(6);
                      if (rawData === '[DONE]') {
                        if (openAiChunkCount === 0 && !openAiHasError) {
                          res.write(`data: ${JSON.stringify({ error: 'AI không trả về nội dung nào. Vui lòng bấm Tạo lại câu trả lời.' })}\n\n`);
                        }
                        res.write('data: [DONE]\n\n');
                        res.end();
                        return;
                      }
                      const json = JSON.parse(rawData);

                      // Bắt và gửi thông tin Usage token (OpenAI include_usage, choices usage, hoặc Anthropic message_delta / start)
                      const usageData = json.usage || json.choices?.[0]?.usage || (json.type === 'message_delta' ? json.usage : null) || (json.type === 'message_start' ? json.message?.usage : null);
                      if (usageData) {
                        res.write(`data: ${JSON.stringify({ usage: usageData })}\n\n`);
                        console.info(`💰 [PROVIDER USAGE CHUNK]:`, usageData);
                      }

                      // Bắt lỗi stream từ provider (nếu có)
                      if (json.error) {
                        openAiHasError = true;
                        const errMsg = typeof json.error === 'string' ? json.error : (json.error?.message || JSON.stringify(json.error));
                        console.error(`[STREAM ERROR from ${provider}]:`, errMsg);
                        res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
                        res.write('data: [DONE]\n\n');
                        res.end();
                        return;
                      }

                      // 1. Chuẩn OpenAI Chat Completions delta (OpenRouter, DeepSeek, Cerebras, Groq, Custom)
                      const choice = json.choices?.[0];
                      const delta = choice?.delta;
                      let textChunk = '';
                      if (typeof delta?.content === 'string') {
                        textChunk = delta.content;
                      } else if (Array.isArray(delta?.content)) {
                        textChunk = delta.content.map((c: any) => (typeof c === 'string' ? c : c?.text || '')).join('');
                      } else if (typeof choice?.text === 'string') {
                        textChunk = choice.text;
                      } else if (typeof choice?.message?.content === 'string') {
                        textChunk = choice.message.content;
                      }

                      // Bắt trọn vẹn mọi trường suy nghĩ (OpenRouter delta.reasoning, DeepSeek reasoning_content, Groq/Cerebras thought, Claude thinking)
                      let thoughtChunk = delta?.reasoning || delta?.reasoning_content || delta?.thought || delta?.thinking || '';

                      // 2. Chuẩn Anthropic Messages SSE
                      if (!textChunk && !thoughtChunk) {
                        if (json.type === 'content_block_delta') {
                          if (json.delta?.type === 'text_delta') {
                            textChunk = json.delta?.text || '';
                          } else if (json.delta?.type === 'thinking_delta') {
                            thoughtChunk = json.delta?.thinking || '';
                          }
                        } else if (json.type === 'message_stop') {
                          if (openAiChunkCount === 0 && !openAiHasError) {
                            res.write(`data: ${JSON.stringify({ error: 'AI không trả về nội dung nào. Vui lòng bấm Tạo lại câu trả lời.' })}\n\n`);
                          }
                          res.write('data: [DONE]\n\n');
                          res.end();
                          return;
                        }
                      }

                      if (textChunk || thoughtChunk) {
                        openAiChunkCount++;
                        res.write(`data: ${JSON.stringify({ text: textChunk, heartbeat: Boolean(thoughtChunk) })}\n\n`);
                      }
                      const finishReason = choice?.finish_reason ?? json.delta?.stop_reason;
                      if (typeof finishReason === 'string' && finishReason) {
                        res.write(`data: ${JSON.stringify({ finishReason })}\n\n`);
                      }
                    } catch {}
                  }
                }
              }
              } catch (streamErr: unknown) {
                if (!res.writableEnded && !requestAbortController.signal.aborted) {
                  openAiHasError = true;
                  res.write(`data: ${JSON.stringify({ error: formatRoleplayErrorMessage(streamErr) })}\n\n`);
                }
              }

              if (!res.writableEnded && !requestAbortController.signal.aborted) {
                if (openAiChunkCount === 0 && !openAiHasError) {
                  res.write(`data: ${JSON.stringify({ error: 'AI không trả về nội dung nào hoặc luồng bị ngắt. Vui lòng bấm Tạo lại câu trả lời.' })}\n\n`);
                }
                res.write('data: [DONE]\n\n');
                res.end();
              }
              return;
            }

            let resp = await fetch(endpointUrl, {
              method: 'POST',
              headers,
              body: JSON.stringify(openAiBody),
              signal: AbortSignal.any([requestAbortController.signal, AbortSignal.timeout(180000)]),
            });

            // Nếu Stali từ chối /chat/completions (hoặc model claude yêu cầu Messages API), tự động chuyển sang /v1/messages
            if (!resp.ok && isStali) {
              console.warn(`[STALI] /chat/completions (${resp.status}), tự động chuyển sang Anthropic /v1/messages...`);
              try {
                const anthropicBody: any = {
                  model: selectedModel,
                  system: openAiMessages[0].content,
                  messages: openAiMessages
                    .slice(1)
                    .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
                  max_tokens: Math.min(modelOutputCap, Math.max(128, maxTokens)),
                  temperature: Math.min(1.0, Math.max(0.0, temperature)),
                  top_p: topP,
                };
                if (typeof topK === 'number' && topK > 0) {
                  anthropicBody.top_k = topK;
                }
                if (preConfigMode === 'viet_chuong_dai') {
                  anthropicBody.effort = 'max';
                  anthropicBody.thinking = { type: 'adaptive' };
                } else {
                  anthropicBody.effort = 'high';
                  anthropicBody.thinking = { type: 'between_tools' };
                }
                const msgResp = await fetch('https://api.stali.vn/v1/messages', {
                  method: 'POST',
                  headers,
                  body: JSON.stringify(anthropicBody),
                  signal: AbortSignal.any([requestAbortController.signal, AbortSignal.timeout(180000)]),
                });
                if (msgResp.ok) {
                  resp = msgResp;
                }
              } catch (msgErr) {
                console.warn('[STALI Messages fallback error]:', msgErr);
              }
            }

            if (!resp.ok) {
              const errBody = await resp.text();

              // Nếu OpenRouter bị 429 (upstream pool nghẽn) hoặc 404 (model ngừng cung cấp)
              if (provider === 'openrouter' && (resp.status === 429 || resp.status === 404)) {
                const OPENROUTER_FALLBACKS = [
                  'google/gemma-4-26b-a4b-it:free',
                  'nvidia/nemotron-3-ultra-550b-a55b:free',
                  'liquid/lfm-2.5-2.6b:free',
                  'recursive/flint-v1.0:free',
                  'nvidia/nemotron-3.5-lightning:free',
                ];

                let recovered = false;
                for (const fallbackModel of OPENROUTER_FALLBACKS) {
                  if (fallbackModel === selectedModel) continue;
                  console.info(`🔄 [OpenRouter Auto-Fallback] Model ${selectedModel} bị (${resp.status}), tự động chuyển sang ${fallbackModel}...`);
                  try {
                    openAiBody.model = fallbackModel;
                    const retryResp = await fetch(endpointUrl, {
                      method: 'POST',
                      headers,
                      body: JSON.stringify(openAiBody),
                      signal: AbortSignal.timeout(20000),
                    });

                    if (retryResp.ok) {
                      const retryData = await retryResp.json() as any;
                      const contentText = retryData?.choices?.[0]?.message?.content || '';
                      parsed = parseJsonFromText(contentText, charList[0]?.name || 'Nhân vật');
                      selectedModel = fallbackModel;
                      recovered = true;
                      break;
                    }
                  } catch (retryErr) {
                    console.warn(`[OpenRouter Fallback ${fallbackModel} failed]:`, retryErr);
                  }
                }

                if (recovered) {
                  break;
                }
              }

              throw new Error(`[${provider.toUpperCase()} ${resp.status}] ${errBody || resp.statusText}`);
            }

            const capturedHeaders: Record<string, string> = {};
            const EXPOSE_KEYS = [
              'x-ratelimit-remaining-requests',
              'x-ratelimit-limit-requests',
              'x-ratelimit-reset-requests',
              'x-ratelimit-remaining-tokens',
              'x-ratelimit-limit-tokens',
              'x-ratelimit-reset-tokens',
              'anthropic-ratelimit-requests-remaining',
              'anthropic-ratelimit-requests-limit',
              'anthropic-ratelimit-requests-reset',
              'anthropic-ratelimit-tokens-remaining',
              'anthropic-ratelimit-tokens-limit',
              'anthropic-ratelimit-tokens-reset',
              'openai-processing-ms',
              'x-request-id',
            ];
            for (const hk of EXPOSE_KEYS) {
              const val = resp.headers.get(hk);
              if (val !== null && val !== undefined) {
                capturedHeaders[hk] = val;
                res.setHeader(hk, val);
              }
            }
            res.setHeader('Access-Control-Expose-Headers', '*');

            const data = await resp.json() as any;
            let contentText = data?.choices?.[0]?.message?.content || '';
            if (!contentText && Array.isArray(data?.content)) {
              contentText = data.content
                .filter((c: any) => c.type === 'text')
                .map((c: any) => c.text)
                .join('');
            }
            parsed = parseJsonFromText(contentText, charList[0]?.name || 'Nhân vật');
            parsed.rateLimit = capturedHeaders;
            if (data?.usage) {
              parsed.usage = data.usage;
            }
          }

          // Thành công -> thoát khỏi vòng lặp xoay key
          break;
        } catch (err: unknown) {
          if (requestAbortController.signal.aborted) {
            throw err;
          }
          lastAttemptError = err instanceof Error ? err : new Error(String(err));
          console.warn(`[Key Rotation] Key #${kIdx + 1} (${maskApiKey(usedKey)}) thất bại: ${lastAttemptError.message}`);

          // Nếu bật tự động xoay key và còn key dự phòng trong danh sách -> tiếp tục thử key kế tiếp
          if (autoRotate && kIdx < candidateKeys.length - 1 && isRateLimitOrRotatableError(lastAttemptError)) {
            console.info(`🔄 [Auto-Rotate] Chuyển ngay sang API Key #${kIdx + 2} (${maskApiKey(candidateKeys[kIdx + 1])})...`);
            continue;
          }

          // Nếu không còn key nào hoặc không phải lỗi có thể xoay -> ném lỗi
          throw lastAttemptError;
        }
      }

      if (!parsed) {
        throw lastAttemptError || new Error('Không nhận được phản hồi từ AI.');
      }

      res.json({
        reply: parsed.reply,
        emotion: parsed.emotion || 'Dịu dàng',
        speakerName: parsed.speakerName || charList[0]?.name || 'Nhân vật',
        worldState: parsed.worldState || {
          currentLocation: 'Khu vực hiện tại',
          currentTime: 'Thời điểm hiện tại',
          weather: 'Mát mẻ',
          atmosphere: 'Yên tĩnh',
        },
        characterThoughts: Array.isArray(parsed.characterThoughts) ? parsed.characterThoughts : [],
        newDiscoveredTraits: Array.isArray(parsed.newDiscoveredTraits) ? parsed.newDiscoveredTraits : [],
        modelUsed: selectedModel,
        providerUsed: provider,
        keyRotated: usedKeyIndex > 0,
        activeKeyIndex: usedKeyIndex,
        activeKeyMasked: maskApiKey(usedKey),
      });
    } catch (error: unknown) {
      if (requestAbortController.signal.aborted || res.headersSent || res.writableEnded) {
        return;
      }
      const errMsg = formatRoleplayErrorMessage(error);
      const statusCode = extractUpstreamStatusCode(error);
      console.error('Gemini Roleplay Error:', errMsg);
      res.status(statusCode).json({ error: errMsg });
    } finally {
      res.off('close', onResponseClose);
    }
  });

  // AI Character Concept Generator (helps users auto-fill a rich character sheet)
  app.post('/api/roleplay/generate-character', async (req, res) => {
    try {
      const { concept, apiKey } = req.body;
      if (!concept || typeof concept !== 'string') {
        res.status(400).json({ error: 'Vui lòng nhập ý tưởng nhân vật.' });
        return;
      }

      const activeApiKey = String(apiKey || process.env.GEMINI_API_KEY || '').trim();
      if (!activeApiKey) {
        res.status(400).json({ error: 'Chưa có Gemini API Key. Vui lòng nhập API Key.' });
        return;
      }

      const genAi = new GoogleGenAI({
        apiKey: activeApiKey,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const response = await genAi.models.generateContent({
        model: req.body?.model || 'gemini-3.8-flash',
        contents: `Hãy thiết kế một hồ sơ nhân vật Roleplay thế giới con người hiện đại đời thực bằng tiếng Việt thật cuốn hút, tinh tế dựa trên ý tưởng: "${concept}". Không fantasy, không siêu nhiên.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING, description: 'Tên nhân vật' },
              title: { type: Type.STRING, description: 'Danh xưng hoặc nghề nghiệp ngắn gọn' },
              category: { type: Type.STRING, description: 'Thể loại (Giả tưởng, Đời thường, Bí ẩn, Khoa học viễn tưởng, Cổ phong)' },
              personality: { type: Type.STRING, description: 'Mô tả tính cách, thói quen và giọng điệu' },
              scenario: { type: Type.STRING, description: 'Bối cảnh gặp gỡ đầu tiên giữa nhân vật và người dùng' },
              firstMessage: { type: Type.STRING, description: 'Lời chào mở đầu kèm hành động trong dấu *...*' },
              systemPrompt: { type: Type.STRING, description: 'Chỉ dẫn nhập vai dành cho AI' },
              tags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 đến 4 từ khóa đặc trưng',
              },
            },
            required: [
              'name',
              'title',
              'category',
              'personality',
              'scenario',
              'firstMessage',
              'systemPrompt',
              'tags',
            ],
          },
        },
      });

      const data = JSON.parse((response.text || '{}').trim());
      res.json(data);
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : 'Không thể khởi tạo nhân vật tự động.';
      res.status(500).json({ error: errMsg });
    }
  });

  // AI Lorebook Generator: raw notes in, lorebook blocks out. The model only drafts; the parser
  // decides whether the draft is usable, so a chatty answer becomes an error instead of bad lore.
  app.post('/api/roleplay/generate-lore', async (req, res) => {
    try {
      const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText.trim() : '';
      if (rawText.length < 20) {
        res.status(400).json({ error: 'Paste more source text.' });
        return;
      }
      const provider = String(req.body?.provider || 'apiz').toLowerCase();
      const rawKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
      const apiKey = rawKey || (provider === 'gemini' ? String(process.env.GEMINI_API_KEY || '').trim() : '');
      if (!apiKey) {
        res.status(400).json({ error: 'No API key. Add one in AI settings.' });
        return;
      }

      const model = String(req.body?.model || 'gemini-3.8-flash');
      const characterName = String(req.body?.characterName || '').slice(0, 80);

      const instruction = [
        'You convert raw notes into a keyword-triggered lorebook.',
        'Output format, repeated for each entry, nothing else:',
        '[keys: keyword one, keyword two]',
        'delay: 0',
        'sticky: 0',
        'cooldown: 0',
        'One to three sentences of concrete setting detail on a single line.',
        'Rules:',
        '- 3 to 10 entries. Only facts present in the source text; invent no names or events.',
        '- Write entry bodies in the same language as the source text.',
        '- Keys are 1-4 lowercase words that would actually appear in a scene; no proper-noun-only keys.',
        '- Use delay/sticky/cooldown only when the source implies timing; otherwise write 0.',
        '- No headings, no numbering, no commentary, no code fences, no explanation of the format.',
        '- Each entry body stays under 400 characters.',
        characterName ? `Character: ${characterName}.` : '',
      ]
        .filter(Boolean)
        .join('\n');

      let draft = '';

      // The model is named gemini-3.8-flash, which can be served either by Google directly or by an
      // OpenAI-compatible gateway (APIZ, Groq, …). Follow the provider the user configured instead
      // of hardcoding one, so a Google key and an APIZ key both work.
      if (provider === 'gemini') {
        const genAi = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        const response = await genAi.models.generateContent({
          model,
          contents: `${instruction}\n\nSOURCE TEXT:\n${rawText.slice(0, 20000)}`,
          config: { temperature: 0.4, maxOutputTokens: 4000 },
        });
        draft = String(response.text || '');
      } else {
        const endpoint = resolveProviderBaseUrl(provider, req.body?.customBaseUrl, apiKey);
        if (!endpoint) {
          res.status(400).json({ error: 'Unknown provider for lore generation.' });
          return;
        }
        const upstream = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(90000),
          body: JSON.stringify({
            model,
            temperature: 0.4,
            max_tokens: 4000,
            messages: [
              { role: 'system', content: instruction },
              { role: 'user', content: rawText.slice(0, 20000) },
            ],
          }),
        });
        const body = await upstream.json().catch(() => null);
        if (!upstream.ok) {
          const detail = body?.error?.message || body?.error || `Provider returned ${upstream.status}`;
          res.status(502).json({ error: String(detail).slice(0, 300) });
          return;
        }
        draft = String(body?.choices?.[0]?.message?.content || '');
      }

      const { lore, entries } = sanitizeGeneratedLore(draft);
      if (entries === 0) {
        res.status(502).json({ error: 'The model did not return a usable lorebook. Try again.' });
        return;
      }

      res.json({ lore, entries, model });
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : 'Lore generation failed.';
      res.status(500).json({ error: errMsg.slice(0, 300) });
    }
  });

  // Sentence-level repair: rewrites only the flagged sentences of an already-written reply.
  // A whole-reply retry costs a full turn; this costs a few hundred tokens and leaves the rest of
  // the prose, the dialogue and the ledger byte-identical.
  app.post('/api/roleplay/rewrite-sentences', async (_req, res) => {
    // Đã tắt tính năng gọi AI (Gemini / upstream) quét sửa câu trả lời theo yêu cầu
    res.json({ rewritten: [] });
  });

export default app;

