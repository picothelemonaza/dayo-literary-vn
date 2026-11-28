import { workspaceStorage as localStorage } from './localDb.js';
import React from 'react';
import { CharacterData, AiConfig, ApiProviderType, BareBoneData } from './types';

export interface ProviderMeta {
  id: ApiProviderType;
  name: string;
  badge: string;
  description: string;
  keyUrl: string;
  defaultBaseUrl?: string;
  models: Array<{ id: string; label: string; freeNotice?: string }>;
}

export const APIZ_MODELS = [
  // Claude
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
  { id: 'claude-opus-5', label: 'Claude Opus 5' },
  { id: 'claude-sonnet-5', label: 'Claude Sonnet 5' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },
  { id: 'claude-fable-5', label: 'Claude Fable 5' },
  { id: 'claude-opus-4-8', label: 'Claude Opus 4.8' },
  { id: 'claude-opus-4-7', label: 'Claude Opus 4.7' },

  // OpenAI
  { id: 'gpt-6-astra', label: 'GPT 6 Astra' },
  { id: 'gpt-6.1-sol', label: 'GPT 6.1 Sol' },
  { id: 'gpt-6.1-terra', label: 'GPT 6.1 Terra' },
  { id: 'gpt-5.6-sol', label: 'GPT 5.6 Sol' },
  { id: 'gpt-5.6-terra', label: 'GPT 5.6 Terra' },
  { id: 'codex-auto-review', label: 'Codex Auto Review' },
  { id: 'gpt-6-luna', label: 'GPT 6 Luna' },

  // Gemini
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { id: 'gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro Preview' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon' },
  { id: 'gemini-3.1-flash-tts-preview', label: 'Gemini 3.1 Flash TTS Preview' },
  { id: 'gemini-2.5-flash-image', label: 'Gemini 2.5 Flash Image' },
  { id: 'nano-banana-pro', label: 'Nano Banana Pro' },
];

export const STALI_REQUESTED_MODELS = [
  // Claude
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
  { id: 'claude-fable-5.1', label: 'Claude Fable 5.1' },
  { id: 'claude-fable-5', label: 'Claude Fable 5' },
  { id: 'claude-sonnet-5', label: 'Claude Sonnet 5' },
  { id: 'claude-opus-5', label: 'Claude Opus 5' },
  { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6' },
  { id: 'claude-opus-4-8', label: 'Claude Opus 4.8' },
  { id: 'claude-opus-4-6', label: 'Claude Opus 4.6' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5' },

  // OpenAI
  { id: 'gpt-6-astra', label: 'GPT 6 Astra' },
  { id: 'gpt-6.1-sol', label: 'GPT 6.1 Sol' },
  { id: 'gpt-6-sol', label: 'GPT 6 Sol' },
  { id: 'gpt-6-luna', label: 'GPT 6 Luna' },
  { id: 'gpt-5.6-sol', label: 'GPT 5.6 Sol' },
  { id: 'gpt-5.6-luna', label: 'GPT 5.6 Luna' },
  { id: 'gpt-5.5', label: 'GPT 5.5' },
  { id: 'gpt-5.6-terra', label: 'GPT 5.6 Terra' },

  // Gemini
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { id: 'gemini-3.7-flash-high', label: 'Gemini 3.7 Flash High' },
  { id: 'gemini-3.6-flash-high', label: 'Gemini 3.6 Flash High' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },

  // DeepSeek
  { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
  { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash' },
  { id: 'deepseek-v4-flash', label: 'DeepSeek V4 Flash' },

  // Qwen
  { id: 'qwen3.8-max', label: 'Qwen 3.8 Max' },
  { id: 'qwen3.7-max', label: 'Qwen 3.7 Max' },
  { id: 'qwen3.8-flash', label: 'Qwen 3.8 Flash' },

  // GLM
  { id: 'glm-5.3-flash', label: 'GLM 5.3 Flash' },
  { id: 'glm-5.3', label: 'GLM 5.3' },
  { id: 'glm-5.2', label: 'GLM 5.2' },

  // Kimi
  { id: 'kimi-k3.1-pro', label: 'Kimi K3.1 Pro' },
  { id: 'kimi-k3', label: 'Kimi K3' },

  // Grok
  { id: 'grok-4.7', label: 'Grok 4.7' },
  { id: 'grok-4.6', label: 'Grok 4.6' },
  { id: 'grok-4.5', label: 'Grok 4.5' },
];

export const FAITH_MODELS: Array<{ id: string; label: string; freeNotice?: string }> = [
  // OpenAI / GPT-6
  { id: 'gpt-6.2-astra-low', label: 'GPT 6.2 Astra (Low)' },
  { id: 'gpt-6.2-astra-medium', label: 'GPT 6.2 Astra (Medium)' },
  { id: 'gpt-6.2-astra-high', label: 'GPT 6.2 Astra (High)' },
  { id: 'gpt-6.2-astra-xhigh', label: 'GPT 6.2 Astra (XHigh)' },
  { id: 'gpt-6.2-sol-low', label: 'GPT 6.2 Sol (Low)' },
  { id: 'gpt-6.2-sol-medium', label: 'GPT 6.2 Sol (Medium)' },
  { id: 'gpt-6.2-sol-high', label: 'GPT 6.2 Sol (High)' },
  { id: 'gpt-6.2-sol-xhigh', label: 'GPT 6.2 Sol (XHigh)' },
  { id: 'gpt-6.1-sol-low', label: 'GPT 6.1 Sol (Low)' },
  { id: 'gpt-6.1-sol-medium', label: 'GPT 6.1 Sol (Medium)' },
  { id: 'gpt-6.1-sol-high', label: 'GPT 6.1 Sol (High)' },
  { id: 'gpt-6.1-sol-xhigh', label: 'GPT 6.1 Sol (XHigh)' },
  { id: 'gpt-6.1-terra-low', label: 'GPT 6.1 Terra (Low)' },
  { id: 'gpt-6.1-terra-medium', label: 'GPT 6.1 Terra (Medium)' },
  { id: 'gpt-6.1-terra-high', label: 'GPT 6.1 Terra (High)' },
  { id: 'gpt-6.1-terra-xhigh', label: 'GPT 6.1 Terra (XHigh)' },
  { id: 'gpt-6-sol-low', label: 'GPT 6 Sol (Low)' },
  { id: 'gpt-6-sol-medium', label: 'GPT 6 Sol (Medium)' },
  { id: 'gpt-6-sol-high', label: 'GPT 6 Sol (High)' },
  { id: 'gpt-6-sol-xhigh', label: 'GPT 6 Sol (XHigh)' },
  { id: 'gpt-6-astra-low', label: 'GPT 6 Astra (Low)' },
  { id: 'gpt-6-astra-medium', label: 'GPT 6 Astra (Medium)' },
  { id: 'gpt-6-astra-high', label: 'GPT 6 Astra (High)' },
  { id: 'gpt-6-astra-xhigh', label: 'GPT 6 Astra (XHigh)' },
  { id: 'gpt-6-luna-low', label: 'GPT 6 Luna (Low)' },
  { id: 'gpt-6-luna-medium', label: 'GPT 6 Luna (Medium)' },
  { id: 'gpt-6-luna-high', label: 'GPT 6 Luna (High)' },
  { id: 'gpt-6-luna-xhigh', label: 'GPT 6 Luna (XHigh)' },
  { id: 'gpt-6-luna-max', label: 'GPT 6 Luna (Max)' },

  // Gemini 4
  { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)' },
  { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)' },
  { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)' },
  { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)' },
  { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)' },
  { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)' },
  { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)' },
  { id: 'gemini-4-hydrogen-xhigh', label: 'Gemini 4 Hydrogen (XHigh)' },
  { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)' },
  { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)' },
  { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)' },
  { id: 'gemini-4-argon-low', label: 'Gemini 4 Argon (Low)' },
  { id: 'gemini-4-argon-medium', label: 'Gemini 4 Argon (Medium)' },
  { id: 'gemini-4-argon-high', label: 'Gemini 4 Argon (High)' },

  // DeepSeek
  { id: 'deepseek-chat', label: 'DeepSeek Chat' },

  // Gemini 3.x
  { id: 'gemini-3.8-flash-low', label: 'Gemini 3.8 Flash (Low)' },
  { id: 'gemini-3.8-flash-medium', label: 'Gemini 3.8 Flash (Medium)' },
  { id: 'gemini-3.8-flash-high', label: 'Gemini 3.8 Flash (High)' },
  { id: 'gemini-3.7-flash-low', label: 'Gemini 3.7 Flash (Low)' },
  { id: 'gemini-3.7-flash-medium', label: 'Gemini 3.7 Flash (Medium)' },
  { id: 'gemini-3.7-flash-high', label: 'Gemini 3.7 Flash (High)' },
  { id: 'gemini-3.6-flash-low', label: 'Gemini 3.6 Flash (Low)' },
  { id: 'gemini-3.6-flash-medium', label: 'Gemini 3.6 Flash (Medium)' },
  { id: 'gemini-3.6-flash-high', label: 'Gemini 3.6 Flash (High)' },
  { id: 'gemini-3.5-flash-minimal', label: 'Gemini 3.5 Flash (Minimal)' },
  { id: 'gemini-3.5-flash-low', label: 'Gemini 3.5 Flash (Low)' },
  { id: 'gemini-3.5-flash-medium', label: 'Gemini 3.5 Flash (Medium)' },
  { id: 'gemini-3.5-flash-high', label: 'Gemini 3.5 Flash (High)' },
  { id: 'gemini-3.5-flash-lite-minimal', label: 'Gemini 3.5 Flash Lite (Minimal)' },
  { id: 'gemini-3.5-flash-lite-low', label: 'Gemini 3.5 Flash Lite (Low)' },
  { id: 'gemini-3.5-flash-lite-medium', label: 'Gemini 3.5 Flash Lite (Medium)' },
  { id: 'gemini-3.5-flash-lite-high', label: 'Gemini 3.5 Flash Lite (High)' },
  { id: 'gemini-3.1-pro-low', label: 'Gemini 3.1 Pro (Low)' },
  { id: 'gemini-3.1-pro-high', label: 'Gemini 3.1 Pro (High)' },
  { id: 'gemini-3.1-flash-lite-minimal', label: 'Gemini 3.1 Flash Lite (Minimal)' },
  { id: 'gemini-3.1-flash-lite-low', label: 'Gemini 3.1 Flash Lite (Low)' },
  { id: 'gemini-3.1-flash-lite-medium', label: 'Gemini 3.1 Flash Lite (Medium)' },
  { id: 'gemini-3.1-flash-lite-high', label: 'Gemini 3.1 Flash Lite (High)' },

  // Claude
  { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)' },
  { id: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)' },
  { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)' },
  { id: 'claude-sonnet-5-5-thinking', label: 'Claude Sonnet 5.5 (Thinking)' },
  { id: 'claude-opus-5-5-thinking', label: 'Claude Opus 5.5 (Thinking)' },
  { id: 'claude-sonnet-4-6-thinking', label: 'Claude Sonnet 4.6 (Thinking)' },
  { id: 'claude-opus-4-6-thinking', label: 'Claude Opus 4.6 (Thinking)' },

  // Open-source & Grok
  { id: 'gpt-oss-120b-medium', label: 'GPT-OSS 120B (Medium)' },
  { id: 'grok-4.7', label: 'Grok 4.7' },
];

export const SUPPORTED_PROVIDERS: ProviderMeta[] = [
  {
    id: 'agy',
    name: 'Headless Agy (Local CLI)',
    badge: 'Local · No Key',
    description: 'Gọi trực tiếp agy CLI cục bộ (--output-format stream-json --disable-slash-commands). Không cần API Key, tự suy effort từ đuôi -low/-medium/-high.',
    keyUrl: '',
    models: [
      { id: 'gemini-4-carbon-medium', label: 'Gemini 4 Carbon (Medium)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-carbon-high', label: 'Gemini 4 Carbon (High)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-carbon-low', label: 'Gemini 4 Carbon (Low)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-neon-medium', label: 'Gemini 4 Neon (Medium)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-neon-high', label: 'Gemini 4 Neon (High)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-neon-low', label: 'Gemini 4 Neon (Low)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-neon-xhigh', label: 'Gemini 4 Neon (XHigh)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-hydrogen-medium', label: 'Gemini 4 Hydrogen (Medium)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen (High)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-hydrogen-low', label: 'Gemini 4 Hydrogen (Low)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-hydrogen-xhigh', label: 'Gemini 4 Hydrogen (XHigh)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-argon-medium', label: 'Gemini 4 Argon (Medium)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-argon-high', label: 'Gemini 4 Argon (High)', freeNotice: 'Local Agy' },
      { id: 'gemini-4-argon-low', label: 'Gemini 4 Argon (Low)', freeNotice: 'Local Agy' },
      { id: 'gemini-3.8-flash-medium', label: 'Gemini 3.8 Flash (Medium)', freeNotice: 'Nhanh' },
      { id: 'gemini-3.8-flash-high', label: 'Gemini 3.8 Flash (High)', freeNotice: 'Local Agy' },
      { id: 'gemini-3.8-flash-low', label: 'Gemini 3.8 Flash (Low)', freeNotice: 'Siêu nhanh' },
      { id: 'claude-sonnet-5-5-low', label: 'Claude Sonnet 5.5 (Low)', freeNotice: 'Local Agy' },
      { id: 'claude-sonnet-5-5-medium', label: 'Claude Sonnet 5.5 (Medium)', freeNotice: 'Local Agy' },
      { id: 'claude-sonnet-5-5-high', label: 'Claude Sonnet 5.5 (High)', freeNotice: 'Local Agy' },
      { id: 'claude-opus-5-5-low', label: 'Claude Opus 5.5 (Low)', freeNotice: 'Local Agy' },
      { id: 'claude-opus-5-5-medium', label: 'Claude Opus 5.5 (Medium)', freeNotice: 'Local Agy' },
      { id: 'claude-opus-5-5-high', label: 'Claude Opus 5.5 (High)', freeNotice: 'Local Agy' },
      { id: 'gpt-oss-120b-medium', label: 'GPT-OSS 120B (Medium)', freeNotice: 'Local Agy' },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Khuyên Dùng',
    description: 'Miễn phí hoàn toàn với giới hạn cao (15 RPM / 1 triệu token/phút). Roleplay mượt và sâu sắc.',
    keyUrl: 'https://aistudio.google.com/app/apikey',
    models: [
      { id: 'gemini-3.8-flash', label: '3.8 flash', freeNotice: 'Mặc định' },
      { id: 'gemini-3.7-flash', label: '3.7 flash', freeNotice: 'Khuyên Dùng' },
      { id: 'gemini-3.6-flash', label: '3.6 flash', freeNotice: 'Khuyên Dùng' },
      { id: 'gemini-3.5-flash', label: '3.5 flash', freeNotice: 'Tiêu chuẩn' },
      { id: 'gemini-3.5-flash-lite', label: '3.5 flash lite', freeNotice: 'Siêu nhẹ' },
      { id: 'gemini-3.1-flash-lite', label: '3.1 flash lite', freeNotice: 'Tiết kiệm' },
    ],
  },
  {
    id: 'groq',
    name: 'Groq Cloud',
    badge: 'Siêu Tốc (Free)',
    description: 'Tốc độ phản hồi tức thì (hơn 500 token/s). Miễn phí với hạn mức 30 yêu cầu/phút.',
    keyUrl: 'https://console.groq.com/keys',
    defaultBaseUrl: 'https://api.groq.com/openai/v1',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (Thông minh nhất)', freeNotice: 'Free 30 RPM' },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B (Tốc độ chớp nhoáng)', freeNotice: 'Free' },
      { id: 'mixtral-8x7b-32768', label: 'Mixtral 8x7B (Bối cảnh 32k)', freeNotice: 'Free' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: 'Đa Dạng (Free Models)',
    description: 'Tổng hợp hàng trăm mô hình mã nguồn mở với rất nhiều lựa chọn 0$ hoàn toàn miễn phí.',
    keyUrl: 'https://openrouter.ai/settings/keys',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    models: [
      { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B (Google - Free)', freeNotice: 'Free 0$' },
      { id: 'google/gemma-4-26b-a4b-it:free', label: 'Gemma 4 26B (Google - Free)', freeNotice: 'Free 0$' },
      { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra 550B (NVIDIA - Free)', freeNotice: 'Free 0$' },
      { id: 'liquid/lfm-2.5-2.6b:free', label: 'LiquidAI LFM 2.5 (Free)', freeNotice: 'Free 0$' },
      { id: 'recursive/flint-v1.0:free', label: 'Recursive Flint 40B (Free)', freeNotice: 'Free 0$' },
    ],
  },
  {
    id: 'cerebras',
    name: 'Cerebras AI',
    badge: 'Siêu Tốc Độ (Free)',
    description: 'Chip WSE tốc độ lên đến 2000 token/giây. Hạn mức miễn phí sẵn sàng sử dụng ngay.',
    keyUrl: 'https://cloud.cerebras.ai/platform',
    defaultBaseUrl: 'https://api.cerebras.ai/v1',
    models: [
      { id: 'llama3.3-70b', label: 'Cerebras Llama 3.3 70B', freeNotice: 'Free Tier' },
      { id: 'llama3.1-8b', label: 'Cerebras Llama 3.1 8B (Cực nhanh)', freeNotice: 'Free Tier' },
    ],
  },
  {
    id: 'stali',
    name: 'Stali API',
    badge: 'Proxy VN (Per-Req & Token)',
    description: 'Cổng API tiếng Việt nạp thẻ/VietQR. Hỗ trợ đầy đủ các model per-req (trả theo lượt) và per-token.',
    keyUrl: 'https://api.stali.vn',
    defaultBaseUrl: 'https://api.stali.vn/v1',
    models: STALI_REQUESTED_MODELS,
  },
  {
    id: 'apiz',
    name: 'APIZ (apiz.vn)',
    badge: 'Proxy VN (Per-Token)',
    description: 'Cổng API AI Việt Nam chất lượng cao (apiz.vn). Định giá theo token minh bạch (input, output, cache), tương thích chuẩn OpenAI API.',
    keyUrl: 'https://api.apiz.vn',
    defaultBaseUrl: 'https://api.apiz.vn/v1',
    models: APIZ_MODELS,
  },
  {
    id: 'custom_openai',
    name: 'Tùy Chỉnh (OpenAI-Compatible)',
    badge: 'Tự Do',
    description: 'Kết nối tới bất kỳ máy chủ tương thích OpenAI nào (FaithMagnes Proxy, Local Ollama, LM Studio, vLLM, One-API...)',
    keyUrl: 'https://platform.openai.com/api-keys',
    defaultBaseUrl: 'https://api.openai.com/v1',
    models: [
      { id: 'custom-model', label: 'Mô hình tự nhập' },
      ...FAITH_MODELS,
      ...STALI_REQUESTED_MODELS.filter((m) => !FAITH_MODELS.some((f) => f.id === m.id)),
    ],
  },
];

export const DEFAULT_AI_CONFIG: AiConfig = {
  model: 'gemini-3.8-flash',
  provider: 'gemini',
  temperature: 1.0,
  topP: 0.95,
  topK: 64,
  frequencyPenalty: 0.25,
  presencePenalty: 0.2,
  responseStyle: 'novel',
  maxTokens: 64000,
  apiKey: typeof window !== 'undefined' ? (localStorage.getItem('dayo_user_gemini_api_key') || '') : '',
  apiKeysPool: [],
  autoRotateKeys: true,
  autoCompact: true,
  compactWindow: 14,
};

export const SUPPORTED_AI_MODELS = [
  { id: 'gemini-3.8-flash', label: '3.8 flash' },
  { id: 'gemini-3.7-flash', label: '3.7 flash' },
  { id: 'gemini-3.6-flash', label: '3.6 flash' },
  { id: 'gemini-3.5-flash', label: '3.5 flash' },
  { id: 'gemini-3.5-flash-lite', label: '3.5 flash lite' },
  { id: 'gemini-3.1-flash-lite', label: '3.1 flash lite' },
] as const;

// Empty built-in characters as requested (no template profiles or sample chats)
export const BUILT_IN_CHARACTERS: CharacterData[] = [];

export const AVATAR_OPTIONS = [
  { key: 'sakura', label: 'Mèo Mây Hồng (Pastel Cat)' },
  { key: 'seraphina', label: 'Cún Bông Xù (Cloud Puppy)' },
  { key: 'kaelen', label: 'Mèo Kem Đào (Peach Kitty)' },
  { key: 'lyra', label: 'Cún Sữa Dâu (Strawberry Pup)' },
  { key: 'orion', label: 'Mèo Tím Phấn (Lavender Cat)' },
  { key: 'solaris', label: 'Mây Kẹo Bông (Cotton Cloud)' },
];

export const CloudBackdropSvg: React.FC<{ className?: string }> = ({
  className = '',
}) => (
  <div
    className={`pointer-events-none select-none overflow-hidden ${className}`}
    aria-hidden="true"
  >
    {/* Dreamy Pastel Pink Sky Glows */}
    <div className="absolute -top-20 left-1/4 w-[520px] h-[320px] rounded-full bg-[#FFD9E8]/60 dark:bg-[#4A2538]/30 blur-3xl" />
    <div className="absolute top-1/3 right-12 w-[460px] h-[280px] rounded-full bg-[#FFE2EE]/70 dark:bg-[#3D1E30]/30 blur-3xl" />
    <div className="absolute -bottom-16 left-1/3 w-[620px] h-[300px] rounded-full bg-[#FFC8DF]/50 dark:bg-[#4A2538]/25 blur-3xl" />

    {/* 1. Top-Right Large Fluffy Pastel Cloud with Peeking Cat */}
    <svg
      viewBox="0 0 420 220"
      fill="none"
      className="w-[340px] sm:w-[440px] h-auto absolute top-6 right-4 sm:right-12 opacity-95 dark:opacity-45 animate-cloud drop-shadow-[0_12px_22px_rgba(244,162,194,0.28)]"
    >
      {/* Cute Pastel Cat peeking over the cloud */}
      <g>
        <path
          d="M236 86L230 46L258 64C267 61 279 61 288 64L316 46L310 86Z"
          fill="#FFF7FA"
          stroke="#ECA1C0"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path d="M239 74L235 54L252 65Z" fill="#F9C6DC" />
        <path d="M307 74L311 54L294 65Z" fill="#F9C6DC" />
        {/* Soft rosy cheeks */}
        <ellipse cx="248" cy="80" rx="5" ry="2.8" fill="#F7B2CF" />
        <ellipse cx="298" cy="80" rx="5" ry="2.8" fill="#F7B2CF" />
        <circle cx="258" cy="76" r="3.2" fill="#8C536B" />
        <circle cx="288" cy="76" r="3.2" fill="#8C536B" />
        <path d="M269 81H277L273 84.5L269 81Z" fill="#E58BB1" />
        {/* Little paws resting on cloud rim */}
        <ellipse cx="245" cy="92" rx="9" ry="6" fill="#FFFFFF" stroke="#ECA1C0" strokeWidth="2.8" />
        <ellipse cx="301" cy="92" rx="9" ry="6" fill="#FFFFFF" stroke="#ECA1C0" strokeWidth="2.8" />
      </g>

      {/* Main Crisp Cream-White Cloud Body */}
      <path
        d="M75 175H345C375.376 175 400 150.376 400 120C400 92.662 380.048 69.985 353.898 65.703C343.608 35.038 314.62 13 280.375 13C249.426 13 222.731 31.146 210.338 57.434C199.609 50.229 186.713 46 172.781 46C138.951 46 111.253 71.246 107.075 103.895C99.669 100.284 91.347 98.25 82.547 98.25C52.836 98.25 28.75 122.336 28.75 152.047C28.75 160.326 30.625 168.168 33.975 175.174Z"
        fill="url(#pastelCloudTopRight)"
        stroke="#F3B6CF"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Inner cloud puff contour lines */}
      <path
        d="M115 135C125 120 148 118 162 128M235 122C252 108 280 110 295 126"
        stroke="#FAD2E2"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient
          id="pastelCloudTopRight"
          x1="214"
          y1="13"
          x2="214"
          y2="175"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="72%" stopColor="#FFF9FC" />
          <stop offset="100%" stopColor="#FFE8F2" />
        </linearGradient>
      </defs>
    </svg>

    {/* 2. Top-Left Drifting Cloud with Sleeping Pastel Puppy */}
    <svg
      viewBox="0 0 380 200"
      fill="none"
      className="w-[290px] sm:w-[370px] h-auto absolute top-14 left-4 sm:left-64 opacity-95 dark:opacity-40 animate-cloud-reverse drop-shadow-[0_10px_20px_rgba(244,162,194,0.24)]"
    >
      {/* Cute Floppy-Eared Puppy peeking */}
      <g>
        <path
          d="M138 66C124 66 116 80 119 95C121 105 129 107 134 100L138 78Z"
          fill="#FAD2E2"
          stroke="#ECA1C0"
          strokeWidth="3"
        />
        <path
          d="M192 66C206 66 214 80 211 95C209 105 201 107 196 100L192 78Z"
          fill="#FAD2E2"
          stroke="#ECA1C0"
          strokeWidth="3"
        />
        <circle
          cx="165"
          cy="84"
          r="28"
          fill="#FFF7FA"
          stroke="#ECA1C0"
          strokeWidth="3"
        />
        {/* Happy closed eyes */}
        <path
          d="M149 80C152 76 157 76 160 80M170 80C173 76 178 76 181 80"
          stroke="#8C536B"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <ellipse cx="145" cy="86" rx="4.5" ry="2.5" fill="#F7B2CF" />
        <ellipse cx="185" cy="86" rx="4.5" ry="2.5" fill="#F7B2CF" />
        <ellipse cx="165" cy="88" rx="4.5" ry="3.2" fill="#E58BB1" />
      </g>

      <path
        d="M58 165H312C339.614 165 362 142.614 362 115C362 89.278 342.578 68.098 317.572 65.315C306.798 40.871 282.354 24 253.875 24C221.81 24 195.235 45.716 187.194 75.234C178.009 69.695 167.242 66.5 155.7 66.5C124.797 66.5 99.509 89.792 96.161 119.792C88.06 116.095 79.057 114 69.512 114C37.756 114 12 139.756 12 171.5"
        fill="url(#pastelCloudTopLeft)"
        stroke="#F3B6CF"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Soft pastel paw print stamp on the cloud */}
      <circle cx="245" cy="126" r="8" fill="#F7B2CF" fillOpacity="0.65" />
      <circle cx="232" cy="112" r="4" fill="#F7B2CF" fillOpacity="0.65" />
      <circle cx="241" cy="107" r="4" fill="#F7B2CF" fillOpacity="0.65" />
      <circle cx="251" cy="107" r="4" fill="#F7B2CF" fillOpacity="0.65" />
      <circle cx="259" cy="112" r="4" fill="#F7B2CF" fillOpacity="0.65" />
      <defs>
        <linearGradient
          id="pastelCloudTopLeft"
          x1="187"
          y1="24"
          x2="187"
          y2="165"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="70%" stopColor="#FFF9FC" />
          <stop offset="100%" stopColor="#FFE8F2" />
        </linearGradient>
      </defs>
    </svg>

    {/* 3. Center-Right Floating Cloud */}
    <svg
      viewBox="0 0 320 150"
      fill="none"
      className="w-[260px] sm:w-[320px] h-auto absolute top-1/2 -translate-y-1/2 right-1/4 opacity-90 dark:opacity-35 animate-cloud drop-shadow-[0_8px_18px_rgba(244,162,194,0.2)]"
    >
      <path
        d="M48 128H268C290.091 128 308 110.091 308 88C308 67.422 292.462 50.479 272.458 48.252C263.839 28.697 244.283 15 221.5 15C195.848 15 174.588 32.373 168.155 55.987C160.797 51.556 152.184 49 142.95 49C118.228 49 97.997 67.634 95.319 91.634C88.838 88.676 81.636 87 74 87C48.595 87 28 107.595 28 133"
        fill="#FFFFFF"
        fillOpacity="0.95"
        stroke="#F3B6CF"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M110 100C122 88 144 88 156 100"
        stroke="#FAD2E2"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>

    {/* 4. Bottom Panorama Billowing Pastel Cloud Bank */}
    <svg
      viewBox="0 0 1440 220"
      fill="none"
      preserveAspectRatio="none"
      className="w-full h-36 sm:h-48 absolute bottom-0 left-0 opacity-95 dark:opacity-30"
    >
      <path
        d="M0 160C45 120 115 115 168 148C215 95 310 88 370 140C430 75 555 72 620 138C685 88 790 85 855 142C925 70 1060 68 1135 138C1200 95 1310 95 1375 142C1400 125 1425 125 1440 135V220H0V160Z"
        fill="url(#bottomPastelCloudGrad)"
        stroke="#F3B6CF"
        strokeWidth="3"
      />
      <defs>
        <linearGradient
          id="bottomPastelCloudGrad"
          x1="720"
          y1="68"
          x2="720"
          y2="220"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#FFF6FA" />
          <stop offset="100%" stopColor="#FFE6F1" />
        </linearGradient>
      </defs>
    </svg>
  </div>
);

export const CharacterPortrait: React.FC<{
  avatarKey: string;
  name: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}> = ({ avatarKey, name, size = 'md', className = '' }) => {
  const sizeClasses = {
    sm: 'w-9 h-9 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-16 h-16 text-base',
    xl: 'w-24 h-24 text-xl',
  }[size];

  // If avatarKey is an uploaded image (data URL, blob, or http URL)
  if (
    avatarKey &&
    (avatarKey.startsWith('data:image') ||
      avatarKey.startsWith('http://') ||
      avatarKey.startsWith('https://') ||
      avatarKey.startsWith('blob:'))
  ) {
    return (
      <div
        className={`relative rounded-2xl overflow-hidden border border-[#F5C6DA] dark:border-[#5C3449] shrink-0 select-none bg-[#FFEAF3] dark:bg-[#331D2A] ${sizeClasses} ${className}`}
        title={name || ''}
      >
        <img
          src={avatarKey}
          alt={name || 'Avatar'}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const palette = {
    sakura: {
      bg: 'from-[#FFE5F0] via-[#FFF0F6] to-[#FFFFFF] dark:from-[#3A1E2D] dark:via-[#2E1724] dark:to-[#24121C]',
      stroke: '#D9779B',
      accent: '#F7B2CF',
      variant: 'cat',
    },
    seraphina: {
      bg: 'from-[#FFE0EB] via-[#FFF2F7] to-[#FFFFFF] dark:from-[#3D1F2E] dark:via-[#2F1824] dark:to-[#24121C]',
      stroke: '#D47296',
      accent: '#F5ADC8',
      variant: 'dog',
    },
    kaelen: {
      bg: 'from-[#FFE8E5] via-[#FFF3F0] to-[#FFFFFF] dark:from-[#3D2226] dark:via-[#2E191D] dark:to-[#241216]',
      stroke: '#D67D85',
      accent: '#F7BDC2',
      variant: 'cat',
    },
    lyra: {
      bg: 'from-[#F9E2F5] via-[#FDF2FB] to-[#FFFFFF] dark:from-[#381E36] dark:via-[#2B1729] dark:to-[#211120]',
      stroke: '#C776B8',
      accent: '#EFB4E4',
      variant: 'dog',
    },
    orion: {
      bg: 'from-[#EFE2FA] via-[#F7F0FD] to-[#FFFFFF] dark:from-[#2E1E3B] dark:via-[#24172E] dark:to-[#1B1124]',
      stroke: '#A878C9',
      accent: '#D8B4F8',
      variant: 'cat',
    },
    solaris: {
      bg: 'from-[#FFE6F2] via-[#FFF5FA] to-[#FFFFFF] dark:from-[#3B1F2E] dark:via-[#2C1722] dark:to-[#22111A]',
      stroke: '#DE7CA3',
      accent: '#F9C2D9',
      variant: 'cloud',
    },
  }[avatarKey] || {
    bg: 'from-[#FFE5F0] via-[#FFF0F6] to-[#FFFFFF] dark:from-[#3A1E2D] dark:via-[#2E1724] dark:to-[#24121C]',
    stroke: '#D9779B',
    accent: '#F7B2CF',
    variant: 'cat',
  };

  const initial = name ? name.trim().slice(0, 1).toUpperCase() : '';

  return (
    <div
      className={`relative rounded-2xl bg-gradient-to-br ${palette.bg} flex items-center justify-center overflow-hidden border border-[#F5C6DA] dark:border-[#5C3449] shrink-0 select-none ${sizeClasses} ${className}`}
      title={name || ''}
    >
      <svg
        viewBox="0 0 100 100"
        className="w-full h-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Soft background cloud puff */}
        <path
          d="M18 82H82C89 82 94 77 94 70C94 64 89.5 59 83.5 58.2C81 49.5 73 43 63.5 43C54.5 43 47 49 44.2 57.2C41.8 55.8 39 55 36 55C27.2 55 20 62.2 20 71C14.5 71.5 10 76 10 81.5"
          fill="white"
          fillOpacity="0.7"
        />

        {palette.variant === 'cat' && (
          <>
            {/* Cute Pastel Cat Head & Pointed Ears */}
            <path
              d="M28 48L24 22L42 34C47 32.5 53 32.5 58 34L76 22L72 48C75 53 76 60 73 66C69 74 60 78 50 78C40 78 31 74 27 66C24 60 25 53 28 48Z"
              fill={palette.accent}
              fillOpacity="0.38"
              stroke={palette.stroke}
              strokeWidth="3.6"
              strokeLinejoin="round"
            />
            {/* Inner pastel ears */}
            <path d="M29 41L27 28L38 35Z" fill={palette.stroke} fillOpacity="0.35" />
            <path d="M71 41L73 28L62 35Z" fill={palette.stroke} fillOpacity="0.35" />
            {/* Eyes */}
            <circle cx="40" cy="54" r="2.8" fill={palette.stroke} />
            <circle cx="60" cy="54" r="2.8" fill={palette.stroke} />
            {/* Little nose & whiskers */}
            <path d="M47 61H53L50 64.5L47 61Z" fill={palette.stroke} />
            <path
              d="M44 66C46 68 49 67 50 65C51 67 54 68 56 66"
              stroke={palette.stroke}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
            <path
              d="M20 55H29M21 61H29M71 55H80M71 61H79"
              stroke={palette.stroke}
              strokeWidth="2"
              strokeLinecap="round"
            />
          </>
        )}

        {palette.variant === 'dog' && (
          <>
            {/* Cute Pastel Puppy Head with Floppy Ears */}
            <path
              d="M32 36C22 36 16 46 18 58C19.5 66 25 68 29 63L32 46Z"
              fill={palette.stroke}
              fillOpacity="0.32"
              stroke={palette.stroke}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <path
              d="M68 36C78 36 84 46 82 58C80.5 66 75 68 71 63L68 46Z"
              fill={palette.stroke}
              fillOpacity="0.32"
              stroke={palette.stroke}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <circle
              cx="50"
              cy="54"
              r="22"
              fill={palette.accent}
              fillOpacity="0.35"
              stroke={palette.stroke}
              strokeWidth="3.6"
            />
            {/* Puppy eyes */}
            <circle cx="41" cy="50" r="3" fill={palette.stroke} />
            <circle cx="59" cy="50" r="3" fill={palette.stroke} />
            {/* Cute snout */}
            <ellipse cx="50" cy="58" rx="4.2" ry="3" fill={palette.stroke} />
            <path
              d="M44 64C46 66.5 49 66 50 63.5C51 66 54 66.5 56 64"
              stroke={palette.stroke}
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          </>
        )}

        {palette.variant === 'cloud' && (
          <>
            {/* Fluffy Pastel Cloud & Paw Print */}
            <path
              d="M26 68H74C81.7 68 88 61.7 88 54C88 46.8 82.6 40.9 75.6 40.1C72.5 30.8 63.8 24 53.5 24C42.2 24 32.8 32 30.5 42.6C29.1 42.2 27.6 42 26 42C17.2 42 10 49.2 10 58C10 63.5 16.5 68 26 68Z"
              fill={palette.accent}
              fillOpacity="0.45"
              stroke={palette.stroke}
              strokeWidth="3.6"
              strokeLinejoin="round"
            />
            <circle cx="50" cy="55" r="5" fill={palette.stroke} />
            <circle cx="41" cy="46" r="2.6" fill={palette.stroke} />
            <circle cx="47" cy="43" r="2.6" fill={palette.stroke} />
            <circle cx="53" cy="43" r="2.6" fill={palette.stroke} />
            <circle cx="59" cy="46" r="2.6" fill={palette.stroke} />
          </>
        )}
      </svg>
      {initial && (
        <span className="absolute bottom-1 right-1.5 text-[10px] font-semibold tracking-tight text-[#784359] dark:text-[#F9D5E5] font-display">
          {initial}
        </span>
      )}
    </div>
  );
};

export const DEFAULT_BAREBONES: BareBoneData[] = [
  {
    id: 'bb_secret_leak',
    name: 'Bí Mật Bị Lộ',
    prompt: `[KHUNG XƯƠNG: SỰ CỐ TIẾT LỘ BÍ MẬT]
- Tiền đề: Một nhân vật trong cảnh sơ suất làm lộ một chi tiết nhạy cảm hoặc một vật chứng thật qua lời lỡ miệng, màn hình sáng lên hay tờ giấy rơi ra.
- Phản ứng quan sát được: Nhân vật phạm sai lầm lập tức đổi đề tài, giấu vật đi hoặc tìm cớ chữa cháy; người đối diện nhận ra điểm bất thường qua chi tiết nhìn/nghe được chứ không đọc suy nghĩ.
- Nhịp cảnh: Cuộc trò chuyện chững lại nửa nhịp, tiếng động xung quanh nổi rõ hơn trước khi ai đó quyết định hỏi thẳng hay lờ đi.`,
  },
  {
    id: 'bb_crisis_pressure',
    name: 'Áp Lực Khủng Hoảng',
    prompt: `[KHUNG XƯƠNG: BIẾN ĐỘNG NGOẠI CẢNH DỒN DẬP]
- Tiền đề: Môi trường xung quanh đột ngột phát sinh sự cố vật lý có nguyên nhân rõ (mất điện, tiếng còi, có người gõ cửa gấp, mưa tạt vào phòng).
- Tác động: Quỹ thời gian thu hẹp buộc các nhân vật hành động thực dụng, nói ngắn vào trọng tâm và bỏ qua các câu xã giao dài dòng.`,
  },
  {
    id: 'bb_power_shift',
    name: 'Lật Ngược Thế Cờ',
    prompt: `[KHUNG XƯƠNG: LẬT NGƯỢC THẾ CỜ NGẦM]
- Tiền đề: Thế chủ động trong cuộc nói chuyện đổi chiều khi một bên đưa ra được bằng chứng hoặc điểm tựa thực tế khiến bên kia phải tính lại.
- Biểu hiện: Không cần lớn tiếng hay làm dáng kịch cỡm; dùng câu hỏi ngắn đúng chỗ nhột, khoảng im lặng giữ kẽ hoặc động tác thu dọn đồ dứt khoát để đặt đối phương trước lựa chọn thật.`,
  },
];
