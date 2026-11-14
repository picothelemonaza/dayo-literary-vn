export interface ModelTokenPricing {
  input: number;       // VNĐ trên 1k token đầu vào (chưa cache)
  output: number;      // VNĐ trên 1k token đầu ra
  cached: number;      // VNĐ trên 1k token đã cache
  perRequest?: number; // VNĐ trên mỗi yêu cầu (nếu tính theo lượt)
  category?: 'Claude' | 'GPT' | 'Gemini' | 'Image' | 'DeepSeek' | 'Other';
}

/**
 * Bảng đơn giá chuẩn VNĐ trên 1.000 (1k) token từ APIZ (apiz.vn)
 * Đầu vào, Đầu ra, Đã cache
 */
export const APIZ_MODEL_PRICING: Record<string, ModelTokenPricing> = {
  // === CLAUDE (Anthropic) ===
  'claude-opus-5': { input: 13.75, output: 68.75, cached: 2.063, category: 'Claude' },
  'claude-sonnet-5': { input: 9, output: 45, cached: 1.35, category: 'Claude' },
  'claude-opus-5-5': { input: 11, output: 55, cached: 1.65, category: 'Claude' },
  'claude-sonnet-5-5': { input: 9, output: 45, cached: 1.35, category: 'Claude' },
  'claude-haiku-4-5': { input: 1.5, output: 7.5, cached: 0.15, category: 'Claude' },
  'claude-fable-5': { input: 39.5, output: 197.5, cached: 5.925, category: 'Claude' },
  'claude-fable-5-1': { input: 39.5, output: 197.5, cached: 5.925, category: 'Claude' },
  'claude-haiku-5-5': { input: 1.5, output: 7.5, cached: 0.15, category: 'Claude' },
  'claude-opus-4-7': { input: 13.75, output: 68.75, cached: 2.063, category: 'Claude' },
  'claude-opus-4-8': { input: 13.75, output: 68.75, cached: 2.063, category: 'Claude' },
  'claude-opus-4-6': { input: 13.75, output: 68.75, cached: 2.063, category: 'Claude' },
  'claude-sonnet-4-6': { input: 9, output: 45, cached: 1.35, category: 'Claude' },

  // === GPT (OpenAI) ===
  'gpt-6-astra': { input: 15.959, output: 79.794, cached: 1.596, category: 'GPT' },
  'gpt-6.1-sol': { input: 4, output: 24, cached: 0.4, category: 'GPT' },
  'gpt-6-sol': { input: 4, output: 24, cached: 0.4, category: 'GPT' },
  'gpt-5.6-sol': { input: 7.979, output: 47.876, cached: 0.798, category: 'GPT' },
  'gpt-5.6-terra': { input: 3.627, output: 21.762, cached: 0.363, category: 'GPT' },
  'codex-auto-review': { input: 3.225, output: 19.35, cached: 0.323, category: 'GPT' },
  'gpt-6-luna': { input: 1.2, output: 7.2, cached: 0.12, category: 'GPT' },
  'gpt-6.1-terra': { input: 2.5, output: 12.5, cached: 0.125, category: 'GPT' },
  'gpt-5.6-luna': { input: 1.2, output: 7.2, cached: 0.12, category: 'GPT' },
  'gpt-5.5': { input: 3.627, output: 21.762, cached: 0.363, category: 'GPT' },

  // === GEMINI (Google) ===
  'gemini-3.1-pro-preview': { input: 3.7, output: 22.2, cached: 0.37, category: 'Gemini' },
  'gemini-3.8-flash': { input: 1.35, output: 6.7, cached: 0.135, category: 'Gemini' },
  'gemini-3.7-flash-high': { input: 1.35, output: 6.7, cached: 0.135, category: 'Gemini' },
  'gemini-3.6-flash-high': { input: 1.35, output: 6.7, cached: 0.135, category: 'Gemini' },
  'gemini-3.5-flash': { input: 1.35, output: 6.7, cached: 0.135, category: 'Gemini' },
  'gemini-2.5-flash-image': { input: 0, output: 0, cached: 0, perRequest: 350.0007, category: 'Image' },
  'gemini-3.1-flash-tts-preview': { input: 26, output: 390, cached: 2.6, category: 'Gemini' },
  'gemini-4-argon': { input: 7.7, output: 38.5, cached: 0.385, category: 'Gemini' },
  'nano-banana-pro': { input: 0, output: 0, cached: 0, perRequest: 1500, category: 'Image' },

  // === DEEPSEEK & KHÁC ===
  'deepseek-v4.1-flash': { input: 0.5, output: 1.5, cached: 0.1, category: 'DeepSeek' },
  'deepseek-v4-pro': { input: 1.2, output: 3.5, cached: 0.25, category: 'DeepSeek' },
  'deepseek-v4-flash': { input: 0.4, output: 1.2, cached: 0.08, category: 'DeepSeek' },
  'qwen3.8-max': { input: 2.5, output: 7.5, cached: 0.5, category: 'Other' },
  'glm-5.3-flash': { input: 1.5, output: 4.5, cached: 0.3, category: 'Other' },
  'grok-4.7': { input: 2.0, output: 6.0, cached: 0.4, category: 'Other' },
};

/**
 * Tra cứu bảng giá chính xác cho một Model (bỏ qua prefix req/, chuẩn hóa dấu gạch và chấm)
 */
export function getModelPricing(model: string): ModelTokenPricing | null {
  if (!model) return null;
  const raw = model.toLowerCase().trim().replace(/^req\//, '');
  if (APIZ_MODEL_PRICING[raw]) return APIZ_MODEL_PRICING[raw];

  // Thử biến thể dấu chấm <-> gạch ngang: "gpt-6.1-sol" <-> "gpt-6-1-sol"
  const dotVariant = raw.replace(/-(\d+)-(\d+)/g, '-$1.$2');
  if (APIZ_MODEL_PRICING[dotVariant]) return APIZ_MODEL_PRICING[dotVariant];

  const dashVariant = raw.replace(/\./g, '-');
  if (APIZ_MODEL_PRICING[dashVariant]) return APIZ_MODEL_PRICING[dashVariant];

  const stripped = raw.replace(/[-_.\s]/g, '');
  for (const [key, pricing] of Object.entries(APIZ_MODEL_PRICING)) {
    const keyStripped = key.replace(/[-_.\s]/g, '');
    if (stripped === keyStripped || stripped.includes(keyStripped) || keyStripped.includes(stripped)) {
      return pricing;
    }
  }
  return null;
}

export interface DetailedCostResult {
  totalCostVnd: number;
  promptTokens: number;
  completionTokens: number;
  cachedTokens: number;
  totalTokens: number;
  pricingFound: boolean;
  pricing?: ModelTokenPricing;
  isPerRequest?: boolean;
}

/**
 * Tính chi phí chính xác theo token (cả input, output và cache) dựa trên bảng giá APIZ
 */
export function calculateDetailedModelCost(
  model: string,
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
    cache_read_input_tokens?: number;
  } | null,
  inputTextOrHistory?: string | Array<{ content?: string }>,
  outputText?: string
): DetailedCostResult {
  const pricing = getModelPricing(model);

  // Tính số token đầu vào
  let promptTokens = usage?.prompt_tokens ?? 0;
  if (!promptTokens && inputTextOrHistory) {
    if (typeof inputTextOrHistory === 'string') {
      promptTokens = Math.max(100, Math.round(inputTextOrHistory.length / 3.2));
    } else if (Array.isArray(inputTextOrHistory)) {
      const totalChars = inputTextOrHistory.reduce((acc, m) => acc + (m.content?.length || 0), 0);
      promptTokens = Math.max(100, Math.round(totalChars / 3.2));
    }
  }
  if (!promptTokens) promptTokens = 1200;

  // Tính số token đầu ra
  let completionTokens = usage?.completion_tokens ?? 0;
  if (!completionTokens && outputText) {
    completionTokens = Math.max(50, Math.round(outputText.length / 3.2));
  }
  if (!completionTokens) completionTokens = 800;

  // Token đã cache
  const cachedTokens = usage?.prompt_tokens_details?.cached_tokens ?? usage?.cache_read_input_tokens ?? 0;
  const totalTokens = usage?.total_tokens ?? (promptTokens + completionTokens);

  if (pricing) {
    if (pricing.perRequest) {
      return {
        totalCostVnd: pricing.perRequest,
        promptTokens,
        completionTokens,
        cachedTokens,
        totalTokens,
        pricingFound: true,
        pricing,
        isPerRequest: true,
      };
    }
    const uncachedPrompt = Math.max(0, promptTokens - cachedTokens);
    // Công thức: (inputUncached * inputPrice + cached * cachePrice + output * outputPrice) / 1000
    const rawCost = (uncachedPrompt * pricing.input + cachedTokens * pricing.cached + completionTokens * pricing.output) / 1000;
    return {
      totalCostVnd: Number(rawCost.toFixed(4)),
      promptTokens,
      completionTokens,
      cachedTokens,
      totalTokens,
      pricingFound: true,
      pricing,
    };
  }

  // Model miễn phí (Free tier như gemma, groq free)
  const norm = (model || '').toLowerCase();
  if (norm.includes('free') || norm.includes('gemma') || norm.includes(':free')) {
    return {
      totalCostVnd: 0,
      promptTokens,
      completionTokens,
      cachedTokens,
      totalTokens,
      pricingFound: false,
    };
  }

  // Fallback định mức tiêu chuẩn: 2đ / 1k input, 10đ / 1k output
  const fallbackCost = (promptTokens * 2 + completionTokens * 10) / 1000;
  return {
    totalCostVnd: Number(fallbackCost.toFixed(4)),
    promptTokens,
    completionTokens,
    cachedTokens,
    totalTokens,
    pricingFound: false,
  };
}

/**
 * Hiển thị số tiền VNĐ gọn gàng không rườm rà
 */
export function formatCostDisplay(costVnd: number): string {
  if (!costVnd || costVnd <= 0) return '0đ';
  if (costVnd < 0.01) return `${costVnd.toFixed(4)}đ`;
  if (costVnd < 1) return `${costVnd.toFixed(2)}đ`;
  if (costVnd < 10) return `${costVnd.toFixed(1)}đ`;
  return `${Math.round(costVnd).toLocaleString('vi-VN')}đ`;
}
