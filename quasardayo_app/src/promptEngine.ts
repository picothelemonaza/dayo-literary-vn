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
): {
  processedMessages: Array<{ role: string; content: string }>;
  isCompacted: boolean;
  olderCount: number;
} {
  if (!Array.isArray(messages) || messages.length <= windowSize) {
    return {
      processedMessages: sanitizeAlternatingTurns(messages || []),
      isCompacted: false,
      olderCount: 0,
    };
  }

  const olderCount = messages.length - windowSize;
  const olderMessages = messages.slice(0, olderCount);
  const recentMessages = messages.slice(olderCount);

  // Rút trích cô đọng các mốc sự kiện từ olderMessages
  const beats: string[] = [];
  for (let i = 0; i < olderMessages.length; i++) {
    const m = olderMessages[i];
    const roleTag = m.role === 'model' || m.role === 'assistant' ? 'Nhân vật' : 'User';
    let text = String(m.content || '');
    text = text.replace(/<thought>[\s\S]*?<\/thought>/gi, '').trim();
    text = text.replace(/<note>[\s\S]*?<\/note>/gi, '').trim();
    text = text.replace(/<[^>]+>/g, '').trim();

    if (!text) continue;

    const quotes = Array.from(text.matchAll(/["“”]([^"“”]+)["“”]/g)).map(q => q[1].trim()).filter(Boolean);
    const actions = Array.from(text.matchAll(/(?:\*|_)([^*_]+)(?:\*|_)/g)).map(a => a[1].trim()).filter(Boolean);

    let summaryItem = '';
    if (quotes.length > 0 || actions.length > 0) {
      const topAction = actions.slice(0, 2).map(a => `*${a}*`).join(' ');
      const topQuote = quotes.slice(0, 2).map(q => `"${q}"`).join(' ');
      summaryItem = `${roleTag}: ${topAction} ${topQuote}`.trim();
    }

    if (!summaryItem || summaryItem.length < 20) {
      const cleanSnippet = text.replace(/\s+/g, ' ').slice(0, 160);
      summaryItem = `${roleTag}: ${cleanSnippet}...`;
    } else if (summaryItem.length > 250) {
      summaryItem = summaryItem.slice(0, 250) + '...';
    }

    beats.push(`• [Nhịp ${i + 1}] ${summaryItem}`);
  }

  const compactedContext = `[BỐI CẢNH CỐT TRUYỆN ĐÃ QUA (TỰ ĐỘNG NÉN NGẦM ${olderCount} TIN CŨ ĐỂ TIẾT KIỆM TOKEN)]:
Dưới đây là tóm tắt toàn bộ chuỗi diễn biến, quyết định và tương tác then chốt đã diễn ra trước phân cảnh hiện tại:
${beats.join('\n')}

(YÊU CẦU BẮT BUỘC: Giữ 100% tính nhất quán logic và nhân quả với toàn bộ diễn biến quá khứ này; tiếp nối trực tiếp vào các lượt đối thoại tức thời bên dưới mà không làm gián đoạn mạch truyện).`;

  let processedMessages: Array<{ role: string; content: string }>;
  const firstRecentRole = recentMessages[0]?.role;
  if (firstRecentRole === 'model' || firstRecentRole === 'assistant') {
    processedMessages = [
      {
        role: 'user',
        content: compactedContext,
      },
      ...recentMessages,
    ];
  } else {
    processedMessages = [
      {
        role: 'user',
        content: compactedContext,
      },
      {
        role: 'model',
        content: '*Ghi nhận trọn vẹn bối cảnh và toàn bộ diễn biến quá khứ. Tiếp tục phân cảnh đối thoại hiện tại mà không làm gián đoạn mạch truyện.*',
      },
      ...recentMessages,
    ];
  }

  return {
    processedMessages: sanitizeAlternatingTurns(processedMessages),
    isCompacted: true,
    olderCount,
  };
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
