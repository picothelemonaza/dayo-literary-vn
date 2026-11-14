import { buildMasterSystemInstruction as coreBuildMasterSystemInstruction, MasterPromptParams } from '@/systemPromptCore.js';

export type { MasterPromptParams };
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

/**
 * Chuẩn hóa các lượt đối thoại: gộp các lượt cùng vai liên tiếp và bảo đảm bắt đầu / kết thúc bằng 'user'
 */
export function sanitizeAlternatingTurns(
  messages: Array<{ role: string; content: string }>
): Array<{ role: string; content: string }> {
  if (!Array.isArray(messages) || messages.length === 0) return [];

  const merged: Array<{ role: string; content: string }> = [];
  for (const m of messages) {
    const rawRole = (m.role === 'model' || m.role === 'assistant') ? 'model' : 'user';
    const content = String(m.content || '').trim();
    if (!content) continue;

    if (merged.length > 0 && merged[merged.length - 1].role === rawRole) {
      merged[merged.length - 1].content += `\n\n${content}`;
    } else {
      merged.push({ role: rawRole, content });
    }
  }

  if (merged.length === 0) return [];

  // Đảm bảo lượt mở đầu luôn là 'user'
  if (merged[0].role !== 'user') {
    merged.unshift({
      role: 'user',
      content: '*Bắt đầu phân cảnh tương tác.*',
    });
  }

  // Đảm bảo lượt kết thúc luôn là 'user'
  if (merged[merged.length - 1].role !== 'user') {
    merged.push({
      role: 'user',
      content: '*Tiếp tục diễn biến tiếp theo.*',
    });
  }

  return merged;
}

/**
 * Cơ chế Ngầm Tự Động Compact Lịch Sử (Silent Auto-Compaction)
 * Giữ lại `windowSize` tin nhắn gần nhất nguyên vẹn để bảo toàn trọn vẹn nhịp điệu.
 * Nén toàn bộ tin cũ hơn thành bản tóm tắt diễn biến cốt truyện cô đọng.
 */
export function compactChatHistory(
  messages: Array<{ role: string; content: string }>,
  windowSize: number = 14
): { processedMessages: Array<{ role: string; content: string }>; isCompacted: boolean; olderCount: number } {
  const input = Array.isArray(messages) ? messages : [];
  const budget = 120000;
  if (input.reduce((n, m) => n + String(m.content || '').length, 0) <= budget) {
    return { processedMessages: sanitizeAlternatingTurns(input), isCompacted: false, olderCount: 0 };
  }
  // Preserve the recent window verbatim; excerpts are explicitly not a summary.
  const count = Math.max(0, input.length - Math.max(1, windowSize));
  const recent = input.slice(count);
  const old = input.slice(0, count);
  const available = Math.max(0, budget - recent.reduce((n, m) => n + String(m.content || '').length, 0) - 500);
  const perMessage = Math.min(1800, Math.floor(available / Math.max(1, old.length)) - 40);
  const excerpts = perMessage >= 80 ? old.map((m, i) => {
    const text = String(m.content || '').replace(/<thought>[\s\S]*?<\/thought>/gi, '').replace(/<note>[\s\S]*?<\/note>/gi, '').trim();
    const half = Math.floor((perMessage - 20) / 2);
    const excerpt = text.length > perMessage ? text.slice(0, half) + ' ... [đã lược] ... ' + text.slice(-half) : text;
    return `[${i + 1} ${m.role}]: ${excerpt}`;
  }).join('\n') : '';
  const context = `[LỊCH SỬ CŨ ĐÃ LƯỢC BỚT: Đây chỉ là trích đoạn, không phải tóm tắt đầy đủ. Không suy diễn phần thiếu.]\n${excerpts || '(Không đủ ngân sách để giữ các tin cũ.)'}`;
  return { processedMessages: sanitizeAlternatingTurns([{ role: 'user', content: context }, { role: 'model', content: 'Đã nhận các trích đoạn lịch sử không đầy đủ.' }, ...recent]), isCompacted: true, olderCount: count };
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
