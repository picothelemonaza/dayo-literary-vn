import { buildMasterSystemInstruction as coreBuildMasterSystemInstruction, MasterPromptParams } from '@/systemPromptCore.js';
import {
  sanitizeAlternatingTurns,
  compactChatHistory,
  resolveRoleplayMode,
  isRoleplayRequest,
} from '@/roleplayContext.js';

export type { MasterPromptParams } from '@/systemPromptCore.js';
export type { RoleplayModeInput } from '@/roleplayContext.js';
export { sanitizeAlternatingTurns, compactChatHistory, resolveRoleplayMode, isRoleplayRequest };
export { DEFAULT_COMPACT_BUDGET, NEUTRAL_START_TURN, NEUTRAL_CONTINUE_TURN } from '@/roleplayContext.js';
export const buildMasterSystemInstruction = coreBuildMasterSystemInstruction;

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
    .replace(/(?:\r?\n\s*[-*_]{3,}\s*)+$/g, '')
    .trim();
}

export function resolveProviderBaseUrl(provider: string, customBaseUrl?: string, apiKey?: string): string {
  if (apiKey && apiKey.startsWith('sk-stali-')) {
    return 'https://api.stali.vn/v1/chat/completions';
  }
  const p = (provider || '').trim().toLowerCase();
  if (p === 'apiz' || p.includes('apiz')) {
    if (customBaseUrl && customBaseUrl.trim()) {
      const base = customBaseUrl.trim().replace(/\/+$/, '');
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
      return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    }
    const base = (customBaseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  }
  return '';
}

export function resolveGeminiModel(m?: string): string {
  if (m && typeof m === 'string' && m.trim()) {
    const trimmed = m.trim();
    if (/^3\.[1-8]\s*flash/i.test(trimmed)) {
      return `gemini-${trimmed.toLowerCase().replace(/\s+/g, '-')}`;
    }
    return trimmed;
  }
  return 'gemini-3.8-flash';
}