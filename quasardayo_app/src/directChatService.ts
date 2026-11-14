import {
  buildMasterSystemInstruction,
  compactChatHistory,
  resolveProviderBaseUrl,
  resolveGeminiModel,
} from './promptEngine.js';

export interface RoleplayChatRequest {
  stream?: boolean;
  preConfigMode?: string;
  pureRandom?: boolean;
  character?: any;
  characters?: any[];
  sessionLore?: string[];
  bareBones?: any[];
  scenarioStartSeed?: string;
  currentWorld?: {
    currentLocation?: string;
    currentTime?: string;
    atmosphere?: string;
    weather?: string;
  };
  userPersona?: {
    personaName?: string;
    personaBio?: string;
  };
  messages: Array<{ role: string; content: string }>;
  aiConfig: {
    provider?: string;
    model?: string;
    apiKey?: string;
    apiKeysPool?: Array<{ key: string; provider?: string; isActive?: boolean }>;
    autoRotateKeys?: boolean;
    temperature?: number;
    topP?: number;
    topK?: number;
    maxTokens?: number;
    customBaseUrl?: string;
    autoCompact?: boolean;
    compactWindow?: number;
    responseStyle?: string;
  };
}

function isRotatableStatus(status: number): boolean {
  return status === 429 || status === 401 || status === 403 || status === 503 || status === 504;
}

/**
 * Direct Client Fetch & Stream:
 * Thực hiện gọi API trực tiếp từ trình duyệt tới nhà cung cấp (APIZ, Stali, OpenRouter, Groq, Cerebras, Gemini, Custom OpenAI)
 * HOÀN TOÀN KHẮC PHỤC giới hạn 60 giây của Vercel Free Serverless Function.
 * Tự động chuyển đổi các định dạng SSE (OpenAI, Anthropic, Gemini) thành định dạng SSE chuẩn của Dayo.
 * Nếu gặp lỗi mạng / CORS, tự động fallback sang `/api/roleplay/chat`.
 */
export async function fetchRoleplayStream(
  req: RoleplayChatRequest,
  signal?: AbortSignal
): Promise<Response> {
  const provider = (req.aiConfig?.provider || 'gemini').toLowerCase().trim();
  const primaryKey = (req.aiConfig?.apiKey || '').trim();

  // Xác định danh sách candidate keys
  const candidateKeys: string[] = [];
  if (primaryKey) candidateKeys.push(primaryKey);

  const pool = Array.isArray(req.aiConfig?.apiKeysPool) ? req.aiConfig.apiKeysPool : [];
  for (const item of pool) {
    if (item && item.key && item.isActive !== false) {
      const k = String(item.key).trim();
      if (k && !candidateKeys.includes(k)) {
        if (!item.provider || item.provider.toLowerCase() === provider || (provider === 'stali' && k.startsWith('sk-stali-'))) {
          candidateKeys.push(k);
        }
      }
    }
  }

  // Nếu client không có API key (dùng key từ .env trên server), bắt buộc gọi qua serverless proxy
  if (candidateKeys.length === 0) {
    console.info('ℹ️ [AI ROUTE]: Không có client API key, sử dụng máy chủ proxy /api/roleplay/chat');
    return executeProxyFetch(req, signal);
  }

  try {
    if (provider === 'gemini') {
      return await executeDirectGeminiFetch(req, candidateKeys, signal);
    } else {
      return await executeDirectOpenAiFetch(req, candidateKeys, signal);
    }
  } catch (err: any) {
    if (signal?.aborted) {
      throw err;
    }
    console.warn(`⚠️ [DIRECT CLIENT FETCH FAILED]: ${err?.message || err}. Đang tự động chuyển sang proxy /api/roleplay/chat...`);
    return executeProxyFetch(req, signal);
  }
}

async function executeProxyFetch(req: RoleplayChatRequest, signal?: AbortSignal): Promise<Response> {
  return fetch('/api/roleplay/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify(req),
  });
}

/**
 * Xử lý Direct Fetch cho các nhà cung cấp chuẩn OpenAI / Anthropic (APIZ, Stali, OpenRouter, Groq, Cerebras, Custom)
 */
async function executeDirectOpenAiFetch(
  req: RoleplayChatRequest,
  candidateKeys: string[],
  signal?: AbortSignal
): Promise<Response> {
  let provider = (req.aiConfig?.provider || 'apiz').toLowerCase().trim();
  if (candidateKeys[0]?.startsWith('sk-stali-') && provider !== 'stali') {
    provider = 'stali';
  }
  const isStali = provider === 'stali' || candidateKeys.some(k => k.startsWith('sk-stali-')) || Boolean(req.aiConfig?.apiKey?.startsWith('sk-stali-'));

  const {
    character,
    characters,
    userPersona,
    messages,
    aiConfig,
    sessionLore,
    currentWorld,
    bareBones,
    scenarioStartSeed,
    preConfigMode = 'chat_rp',
    pureRandom = false,
  } = req;

  const hasSpecifiedCharacters =
    (Array.isArray(characters) && characters.length > 0) || Boolean(character && character.name);
  const lastMsgText = Array.isArray(messages) && messages.length > 0 ? String(messages[messages.length - 1]?.content || '') : '';
  const hasScenarioOrRoleplay = Boolean(scenarioStartSeed) || lastMsgText.includes('*') || lastMsgText.includes('"');
  const isFreeChat = !hasSpecifiedCharacters && !hasScenarioOrRoleplay;

  const charList = hasSpecifiedCharacters
    ? (Array.isArray(characters) && characters.length > 0 ? characters : [character])
    : hasScenarioOrRoleplay
      ? [{ id: 'world_actor', name: 'Nhân vật thế giới', scenario: scenarioStartSeed || 'Hiện diện trong không-thời gian mở cùng người chơi.' }]
      : [{ id: 'ai_assistant', name: 'AI', personality: 'Thông thái, chân thành.', scenario: 'Trò chuyện tự do cùng người dùng.' }];

  let temperature = typeof aiConfig?.temperature === 'number'
    ? Math.min(2, Math.max(0, aiConfig.temperature))
    : (isFreeChat ? 0.7 : (pureRandom ? 1.15 : 0.85));
  let topP = typeof aiConfig?.topP === 'number' ? Math.min(1, Math.max(0, aiConfig.topP)) : (pureRandom ? 0.98 : 0.92);
  let topK = typeof aiConfig?.topK === 'number' ? Math.min(100, Math.max(1, Math.round(aiConfig.topK))) : (pureRandom ? 80 : 40);
  if (pureRandom) {
    temperature = Math.max(temperature, 1.15);
    topP = 0.98;
    topK = 80;
  }
  const responseStyle = aiConfig?.responseStyle || 'novel';
  const rawMaxTokens = typeof aiConfig?.maxTokens === 'number' && aiConfig.maxTokens >= 128 ? aiConfig.maxTokens : 16384;
  const baseMaxTokens = rawMaxTokens <= 4096 ? 16384 : rawMaxTokens;
  const maxTokens = preConfigMode === 'viet_chuong_dai' ? Math.max(baseMaxTokens, 65536) : Math.max(baseMaxTokens, 16384);

  const systemInstruction = buildMasterSystemInstruction({
    charList,
    userPersona,
    sessionLore: isFreeChat ? [] : sessionLore,
    responseStyle,
    maxTokens,
    currentWorld: isFreeChat ? undefined : currentWorld,
    isFreeChat,
    bareBones: Array.isArray(bareBones) ? bareBones : [],
    scenarioStartSeed: typeof scenarioStartSeed === 'string' ? scenarioStartSeed.trim() : undefined,
    preConfigMode,
    pureRandom,
  });

  const shouldAutoCompact = aiConfig?.autoCompact !== false;
  const compactWindow = typeof aiConfig?.compactWindow === 'number' && aiConfig.compactWindow >= 6
    ? Math.round(aiConfig.compactWindow)
    : 14;

  const { processedMessages } = shouldAutoCompact
    ? compactChatHistory(messages, compactWindow)
    : { processedMessages: messages.slice(-2500) };

  const rawModel = aiConfig?.model || (provider === 'groq' ? 'llama-3.3-70b-versatile' : provider === 'cerebras' ? 'llama3.3-70b' : 'claude-sonnet-5-5');
  let selectedModel = rawModel.replace(/^req\//, '');
  if (provider === 'openrouter' && (selectedModel.includes('deepseek-r1:free') || selectedModel === 'deepseek/deepseek-r1:free')) {
    selectedModel = 'google/gemma-4-31b-it:free';
  }

  const lengthReminder = preConfigMode === 'viet_chuong_dai'
    ? `\n\n================================================================================
CHỈ THỊ ĐẶC BIỆT: CHẾ ĐỘ VIẾT CHƯƠNG DÀI (LONG CHAPTER NOVEL MODE - 1 REQ RA CẢ CHƯƠNG):
- Hạn mức token mở rộng đến 128k cap (${maxTokens.toLocaleString()} tokens).
- Mỗi lượt viết TRỌN MỘT CẢNH HOÀN CHỈNH, TỐI THIỂU TỪ 1,500 ĐẾN 3,500+ TỪ TIẾNG VIỆT, kết ở một beat mở.
- TUYỆT ĐỐI KHÔNG TRẢ LỜI NGẮN 1-2 CÂU HAY VÀI TRĂM TỪ!
- TUYỆT ĐỐI CẤM chia chương / chia phần, CẤM thẻ <hết phần...>, (Còn tiếp...).
- SHOW, DON'T TELL 100%: CẤM giải thích nguyên nhân ("bởi vì", "do đó...").
- THOẠI HÒA QUYỆN HÀNH ĐỘNG VẬT LÝ (*...*) & HOÀN THÀNH TRỌN VẸN CÂU VĂN CUỐI CÙNG (bắt buộc kết thúc bằng dấu chấm . hoặc dấu đóng ngoặc kép ", cấm đứt đoạn).
================================================================================`
    : `\n\n================================================================================
CHỈ THỊ CHẾ ĐỘ CHAT RP (SLOWBURN CHÂN THỰC - MẠCH TUYẾN TÍNH - PROSE DÀY):
- Phản hồi nhập vai sâu sắc, văn phong giàu hình tượng Tiếng Việt, bám sát setting nhân vật.
- Dung lượng tiêu chuẩn từ 800 đến 1,800 từ, đối thoại tự nhiên, có hồn.
- SLOWBURN & MẠCH TRUYỆN TUYẾN TÍNH: Kế thừa trực tiếp lượt trước, tuyệt đối không viết rời rạc.
- CẤM BƠM EVENT DỒN DẬP & CẤM CHUYỂN CẢNH VỘI VÃ: Giữ nguyên bối cảnh hiện tại.
- XƯNG HÔ NGHIÊM KHẮC: Khóa chặt cặp xưng hô 100%. CẤM CƯỚP LỜI USER.
- HOÀN THÀNH TRỌN VẸN CÂU VĂN CUỐI CÙNG: Luôn kết thúc bằng dấu câu rõ ràng (dấu chấm . hoặc dấu ngoặc kép "), cấm để câu văn lửng lơ cắt cụt.
================================================================================`;

  const openAiMessages: Array<{ role: string; content: string }> = [
    {
      role: 'system',
      content: `${systemInstruction}${lengthReminder}\n\nLƯU Ý ĐỊNH DẠNG XUẤT:\n1. Viết trường đoạn nhập vai trực tiếp (Show, don't tell). Không bọc trong JSON.\n2. Mọi câu thoại bắt buộc bọc trong dấu ngoặc kép "...". Cấm dùng gạch đầu dòng (-).\n3. Hành động đặt trong *...*.\n4. Suy nghĩ ngầm đặt trong thẻ <thought>...</thought> ở đầu phân cảnh.\n5. Tuyệt đối cấm chia chương, cấm thẻ <hết phần...>, (Còn tiếp...).\n6. Tuyệt đối cấm cướp lời User và cấm bỏ mặc User bơ vơ.\n7. BẮT BUỘC HOÀN THÀNH TRỌN VẸN CÂU VĂN VÀ LỜI THOẠI CUỐI CÙNG: Phải có dấu chấm câu hoặc dấu ngoặc kép đóng, tuyệt đối không ngắt ngang giữa chừng.`,
    },
    ...processedMessages.map((m: { role: string; content: string }) => ({
      role: (m.role === 'model' || m.role === 'assistant') ? 'assistant' : 'user',
      content: String(m.content || ''),
    })),
  ];

  if (openAiMessages.length > 1) {
    const lastUserIdx = openAiMessages.map(m => m.role).lastIndexOf('user');
    if (lastUserIdx !== -1) {
      const worldStatus = currentWorld && (currentWorld.currentLocation || currentWorld.currentTime)
        ? `[TRẠNG THÁI CẢNH HIỆN TẠI: Tại ${currentWorld.currentLocation || 'hiện trường'}, thời gian ${currentWorld.currentTime || 'hiện tại'}, không khí ${currentWorld.atmosphere || 'chân thực'}]. `
        : '';
      const promptInstruction = pureRandom
        ? `\n\n[CHẾ ĐỘ PURERANDOM: Bám rất nhẹ vào card, không dùng văn mẫu, tự do brainstorm sáng tạo ngẫu nhiên theo trí tưởng tượng hoang dã, hoàn thành trọn vẹn câu văn cuối cùng có dấu chấm.]`
        : (preConfigMode === 'viet_chuong_dai'
          ? `\n\n${worldStatus}[CHỈ THỊ ĐỘ DÀI & NGUYÊN TẮC VIẾT CHƯƠNG DÀI: Viết trọn vẹn cảnh hoàn chỉnh tối thiểu 1.500 đến 3.500+ từ, kết ở beat mở. THẾ GIỚI MỞ & CON NGƯỜI RIEL: Tự do tương tác, có quyền toan tính (<thought>). XƯNG HÔ NGHIÊM KHẮC 100%. CẤM CƯỚP LỜI & CẤM ĐỂ USER BƠ VƠ. TIẾNG VIỆT PHONG PHÚ, THOẠI CÓ HỒN. BẮT BUỘC HOÀN THÀNH TRỌN VẸN CÂU VĂN CUỐI CÙNG CÓ DẤU CHẤM.]`
          : `\n\n${worldStatus}[CHỈ THỊ NHẬP VAI TIÊU CHUẨN (CHAT RP): Viết trọn một cảnh hoàn chỉnh tối thiểu 1.200 từ, kết ở beat mở. MẠCH LIỀN MẠCH & TIẾN TRÌNH HÀNH ĐỘNG. XƯNG HÔ NGHIÊM KHẮC. CẤM CƯỚP LỜI & CẤM ĐỂ USER BƠ VƠ. TIẾNG VIỆT PHONG PHÚ, HOÀN THÀNH TRỌN VẸN CÂU VĂN CUỐI CÙNG CÓ DẤU CHẤM CÂU HOẶC NGOẶC KÉP ĐÓNG.]`);
      openAiMessages[lastUserIdx].content += promptInstruction;
    }
  }

  const isLegacyGpt = selectedModel.toLowerCase().includes('gpt-3.5') || selectedModel.toLowerCase().includes('gpt-3');
  const modelOutputCap = isLegacyGpt ? 4096 : 131072;

  let lastError: Error | null = null;

  for (let kIdx = 0; kIdx < candidateKeys.length; kIdx++) {
    const usedKey = candidateKeys[kIdx];
    const endpointUrl = resolveProviderBaseUrl(provider, aiConfig?.customBaseUrl, usedKey);
    if (!endpointUrl) throw new Error(`Chưa cấu hình URL cho nhà cung cấp ${provider}`);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${usedKey}`,
    };
    if (provider === 'openrouter') {
      headers['HTTP-Referer'] = 'https://dayo.chat';
      headers['X-Title'] = 'Dayo Roleplay Studio';
    }
    if (isStali) {
      headers['x-api-key'] = usedKey;
      headers['anthropic-version'] = '2023-06-01';
    }

    if (selectedModel.toLowerCase().includes('claude')) {
    temperature = Math.min(1.0, temperature);
  }
  const openAiBody: any = {
      model: selectedModel,
      messages: openAiMessages,
      temperature,
      top_p: topP,
      max_tokens: Math.min(modelOutputCap, Math.max(128, maxTokens)),
      stream: true,
      stream_options: { include_usage: true },
    };

    // Luôn gửi đầy đủ tham số sáng tạo cho Custom Providers và OpenAI-compatible APIs
    if (typeof topK === 'number' && topK > 0) {
      openAiBody.top_k = topK;
    }
    if (typeof aiConfig?.frequencyPenalty === 'number') {
      openAiBody.frequency_penalty = aiConfig.frequencyPenalty;
    }
    if (typeof aiConfig?.presencePenalty === 'number') {
      openAiBody.presence_penalty = aiConfig.presencePenalty;
    }

    if (isStali && provider === 'stali') {
      openAiBody.effort = preConfigMode === 'viet_chuong_dai' ? 'max' : 'high';
      openAiBody.thinking = preConfigMode === 'viet_chuong_dai' ? 'adaptive' : 'between_tools';
      // GIỮ NGUYÊN temperature và top_p cho Stali / Custom Providers, tuyệt đối không xóa!
      if (selectedModel.toLowerCase().includes('claude')) {
        openAiBody.temperature = Math.min(1.0, Math.max(0.0, temperature));
      }
    }

    try {
      console.info(`🚀 [DIRECT CLIENT FETCH TO ${provider.toUpperCase()}]: Model=${selectedModel}, Temp=${openAiBody.temperature}, TopP=${openAiBody.top_p}, TopK=${openAiBody.top_k ?? 'N/A'}, MaxTokens=${openAiBody.max_tokens} (${endpointUrl})`);
      let resp = await fetch(endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(openAiBody),
        signal,
      });

      // Hỗ trợ Stali Messages API fallback
      if (!resp.ok && isStali) {
        try {
          const anthropicBody: any = {
            model: selectedModel,
            system: openAiMessages[0].content,
            messages: openAiMessages.slice(1).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
            max_tokens: Math.min(modelOutputCap, Math.max(128, maxTokens)),
            temperature: Math.min(1.0, Math.max(0.0, temperature)),
            top_p: topP,
            stream: true,
          };
          if (typeof topK === 'number' && topK > 0) {
            anthropicBody.top_k = topK;
          }
          const msgResp = await fetch('https://api.stali.vn/v1/messages', {
            method: 'POST',
            headers,
            body: JSON.stringify(anthropicBody),
            signal,
          });
          if (msgResp.ok) resp = msgResp;
        } catch {}
      }

      if (!resp.ok) {
        if (isRotatableStatus(resp.status) && kIdx < candidateKeys.length - 1) {
          console.warn(`🔄 [DIRECT KEY ROTATION]: Key ${kIdx + 1} gặp lỗi ${resp.status}, tự động đổi key tiếp theo...`);
          continue;
        }
        const errText = await resp.text().catch(() => '');
        throw new Error(`[${provider.toUpperCase()} ${resp.status}] ${errText || resp.statusText}`);
      }

      // Thu thập RateLimit & Quota headers
      const capturedHeaders: Record<string, string> = {};
      resp.headers.forEach((v, k) => {
        const lk = k.toLowerCase();
        if (lk.includes('ratelimit') || lk.includes('limit') || lk.includes('remaining') || lk.includes('reset') || lk.includes('request-id')) {
          capturedHeaders[lk] = v;
        }
      });

      if (!resp.body) throw new Error('Không nhận được body luồng từ API provider.');

      // Chuyển đổi SSE stream sang định dạng chuẩn Dayo
      const transformedStream = transformOpenAiStreamToDayoStream(resp.body, capturedHeaders, provider, selectedModel);
      return new Response(transformedStream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
        },
      });
    } catch (err: any) {
      lastError = err;
      if (signal?.aborted) throw err;
      if (kIdx < candidateKeys.length - 1) {
        console.warn(`🔄 [DIRECT KEY ROTATION ON ERROR]:`, err?.message || err);
        continue;
      }
    }
  }

  throw lastError || new Error(`Không thể kết nối trực tiếp tới ${provider.toUpperCase()}`);
}

/**
 * Xử lý Direct Fetch cho Google Gemini REST API
 */
async function executeDirectGeminiFetch(
  req: RoleplayChatRequest,
  candidateKeys: string[],
  signal?: AbortSignal
): Promise<Response> {
  const {
    character,
    characters,
    userPersona,
    messages,
    aiConfig,
    sessionLore,
    currentWorld,
    bareBones,
    scenarioStartSeed,
    preConfigMode = 'chat_rp',
    pureRandom = false,
  } = req;

  const hasSpecifiedCharacters =
    (Array.isArray(characters) && characters.length > 0) || Boolean(character && character.name);
  const lastMsgText = Array.isArray(messages) && messages.length > 0 ? String(messages[messages.length - 1]?.content || '') : '';
  const hasScenarioOrRoleplay = Boolean(scenarioStartSeed) || lastMsgText.includes('*') || lastMsgText.includes('"');
  const isFreeChat = !hasSpecifiedCharacters && !hasScenarioOrRoleplay;

  const charList = hasSpecifiedCharacters
    ? (Array.isArray(characters) && characters.length > 0 ? characters : [character])
    : hasScenarioOrRoleplay
      ? [{ id: 'world_actor', name: 'Nhân vật thế giới', scenario: scenarioStartSeed || 'Hiện diện trong không-thời gian mở cùng người chơi.' }]
      : [{ id: 'ai_assistant', name: 'AI', personality: 'Thông thái, chân thành.', scenario: 'Trò chuyện tự do cùng người dùng.' }];

  let temperature = typeof aiConfig?.temperature === 'number'
    ? Math.min(2, Math.max(0, aiConfig.temperature))
    : (isFreeChat ? 0.7 : (pureRandom ? 1.15 : 0.85));
  let topP = typeof aiConfig?.topP === 'number' ? Math.min(1, Math.max(0, aiConfig.topP)) : (pureRandom ? 0.98 : 0.92);
  let topK = typeof aiConfig?.topK === 'number' ? Math.min(100, Math.max(1, Math.round(aiConfig.topK))) : (pureRandom ? 80 : 40);
  if (pureRandom) {
    temperature = Math.max(temperature, 1.15);
    topP = 0.98;
    topK = 80;
  }
  const responseStyle = aiConfig?.responseStyle || 'novel';
  const rawMaxTokens = typeof aiConfig?.maxTokens === 'number' && aiConfig.maxTokens >= 128 ? aiConfig.maxTokens : 16384;
  const baseMaxTokens = rawMaxTokens <= 4096 ? 16384 : rawMaxTokens;
  const maxTokens = preConfigMode === 'viet_chuong_dai' ? Math.max(baseMaxTokens, 65536) : Math.max(baseMaxTokens, 16384);

  const systemInstruction = buildMasterSystemInstruction({
    charList,
    userPersona,
    sessionLore: isFreeChat ? [] : sessionLore,
    responseStyle,
    maxTokens,
    currentWorld: isFreeChat ? undefined : currentWorld,
    isFreeChat,
    bareBones: Array.isArray(bareBones) ? bareBones : [],
    scenarioStartSeed: typeof scenarioStartSeed === 'string' ? scenarioStartSeed.trim() : undefined,
    preConfigMode,
    pureRandom,
  });

  const shouldAutoCompact = aiConfig?.autoCompact !== false;
  const compactWindow = typeof aiConfig?.compactWindow === 'number' && aiConfig.compactWindow >= 6
    ? Math.round(aiConfig.compactWindow)
    : 14;

  const { processedMessages } = shouldAutoCompact
    ? compactChatHistory(messages, compactWindow)
    : { processedMessages: messages.slice(-2500) };

  const selectedModel = resolveGeminiModel(aiConfig?.model);

  const formattedContents = processedMessages.map((m: { role: string; content: string }) => ({
    role: (m.role === 'model' || m.role === 'assistant') ? 'model' : 'user',
    parts: [{ text: String(m.content || '') }],
  }));

  if (formattedContents.length > 0) {
    const lastUserIdx = formattedContents.map(m => m.role).lastIndexOf('user');
    if (lastUserIdx !== -1) {
      const worldStatus = currentWorld && (currentWorld.currentLocation || currentWorld.currentTime)
        ? `[TRẠNG THÁI CẢNH HIỆN TẠI: Tại ${currentWorld.currentLocation || 'hiện trường'}, thời gian ${currentWorld.currentTime || 'hiện tại'}, không khí ${currentWorld.atmosphere || 'chân thực'}]. `
        : '';
      const baseText = formattedContents[lastUserIdx].parts[0].text;
      const directive = pureRandom
        ? `\n\n[CHẾ ĐỘ PURERANDOM: Bám rất nhẹ vào card, không dùng văn mẫu, tự do brainstorm sáng tạo ngẫu nhiên theo trí tưởng tượng hoang dã, hoàn thành trọn vẹn câu văn cuối cùng có dấu chấm.]`
        : (preConfigMode === 'viet_chuong_dai'
          ? `\n\n${worldStatus}[CHỈ THỊ ĐỘ DÀI & NGUYÊN TẮC: Viết trọn vẹn cảnh tối thiểu 1.500 đến 3.500+ từ, kết ở beat mở. XƯNG HÔ NGHIÊM KHẮC 100%. CẤM CƯỚP LỜI & CẤM ĐỂ USER BƠ VƠ. TIẾNG VIỆT PHONG PHÚ, THOẠI CÓ HỒN.]`
          : `\n\n${worldStatus}[CHỈ THỊ NHẬP VAI TIÊU CHUẨN (CHAT RP): Viết trọn một cảnh tối thiểu 1.200 từ, kết ở beat mở. MẠCH LIỀN MẠCH & TIẾN TRÌNH HÀNH ĐỘNG. XƯNG HÔ NGHIÊM KHẮC. CẤM CƯỚP LỜI & CẤM ĐỂ USER BƠ VƠ. TIẾNG VIỆT PHONG PHÚ, LIỀN MẠCH.]`);
      formattedContents[lastUserIdx].parts[0].text = `${baseText}${directive}`;
    }
  }

  let lastError: Error | null = null;

  for (let kIdx = 0; kIdx < candidateKeys.length; kIdx++) {
    const usedKey = candidateKeys[kIdx];
    const endpointUrl = `https://generativelanguage.googleapis.com/v1beta/models/${selectedModel}:streamGenerateContent?alt=sse&key=${usedKey}`;

    const geminiPayload = {
      contents: formattedContents,
      systemInstruction: { parts: [{ text: systemInstruction }] },
      generationConfig: {
        temperature,
        topP,
        topK,
        maxOutputTokens: Math.min(131072, Math.max(128, maxTokens)),
      },
    };

    try {
      console.info(`🚀 [DIRECT GEMINI FETCH]: Kết nối trực tiếp Google Generative Language API (${selectedModel})`);
      const resp = await fetch(endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(geminiPayload),
        signal,
      });

      if (!resp.ok) {
        if (isRotatableStatus(resp.status) && kIdx < candidateKeys.length - 1) {
          console.warn(`🔄 [GEMINI KEY ROTATION]: Key ${kIdx + 1} gặp lỗi ${resp.status}, tự động đổi key tiếp theo...`);
          continue;
        }
        const errText = await resp.text().catch(() => '');
        throw new Error(`[GEMINI ${resp.status}] ${errText || resp.statusText}`);
      }

      if (!resp.body) throw new Error('Không nhận được body luồng từ Gemini API.');

      const transformedStream = transformGeminiStreamToDayoStream(resp.body, selectedModel);
      return new Response(transformedStream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
        },
      });
    } catch (err: any) {
      lastError = err;
      if (signal?.aborted) throw err;
      if (kIdx < candidateKeys.length - 1) continue;
    }
  }

  throw lastError || new Error('Không thể kết nối trực tiếp tới Google Gemini');
}

/**
 * Biến đổi luồng SSE OpenAI / Anthropic sang luồng SSE chuẩn của Dayo:
 * - Emits: data: {"rateLimit": ...}
 * - Emits: data: {"usage": ...}
 * - Emits: data: {"text": "...", "thought": "..."}
 * - Emits: data: [DONE]
 */
function transformOpenAiStreamToDayoStream(
  rawBody: ReadableStream<Uint8Array>,
  capturedHeaders: Record<string, string>,
  provider: string,
  model: string
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      if (Object.keys(capturedHeaders).length > 0) {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ rateLimit: capturedHeaders, provider, model })}\n\n`)
        );
      }

      const reader = rawBody.getReader();
      let buffer = '';
      let chunkCount = 0;

      const processOpenAiLine = (trimmed: string): boolean => {
        if (!trimmed || trimmed.startsWith(':')) return false;

        if (trimmed === 'data: [DONE]' || trimmed === '[DONE]') {
          return true;
        }

        if (trimmed.startsWith('data: ')) {
          const rawData = trimmed.slice(6).trim();
          if (rawData === '[DONE]') {
            return true;
          }

          let json: any;
          try {
            json = JSON.parse(rawData);
          } catch {
            return false;
          }

          if (json.error) {
            const errMsg = typeof json.error === 'string' ? json.error : (json.error?.message || JSON.stringify(json.error));
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: errMsg })}\n\n`));
            return true;
          }

          // Usage metadata
          const usageData = json.usage || json.choices?.[0]?.usage || (json.type === 'message_delta' ? json.usage : null) || (json.type === 'message_start' ? json.message?.usage : null);
          if (usageData) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ usage: usageData })}\n\n`));
          }

          // Text & Thought delta extraction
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

          let thoughtChunk = delta?.reasoning || delta?.reasoning_content || delta?.thought || delta?.thinking || '';

          // Anthropic delta
          if (!textChunk && !thoughtChunk) {
            if (json.type === 'content_block_delta') {
              if (json.delta?.type === 'text_delta') {
                textChunk = json.delta?.text || '';
              } else if (json.delta?.type === 'thinking_delta') {
                thoughtChunk = json.delta?.thinking || '';
              }
            }
          }

          if (textChunk || thoughtChunk) {
            chunkCount++;
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text: textChunk, thought: thoughtChunk })}\n\n`));
          }

          if (choice?.finish_reason === 'length') {
            console.warn('⚠️ [PROVIDER TOKEN LIMIT]: AI dừng lại do chạm trần max_tokens của provider.');
          }
        }
        return false;
      };

      try {
        let isDone = false;
        while (!isDone) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (processOpenAiLine(line.trim())) {
              isDone = true;
              break;
            }
          }
        }

        // BẮT BUỘC: Xả toàn bộ buffer còn sót lại và decoder multibyte UTF-8 để không sót chữ cuối
        buffer += decoder.decode();
        if (buffer.trim()) {
          const remainingLines = buffer.split('\n');
          for (const line of remainingLines) {
            processOpenAiLine(line.trim());
          }
          buffer = '';
        }

        if (chunkCount === 0) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ error: 'AI không trả về nội dung nào. Vui lòng bấm Tạo lại câu trả lời.' })}\n\n`)
          );
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      } catch (streamErr: any) {
        controller.error(streamErr);
      }
    },
  });
}

/**
 * Biến đổi luồng SSE Gemini REST sang luồng SSE chuẩn của Dayo
 */
function transformGeminiStreamToDayoStream(
  rawBody: ReadableStream<Uint8Array>,
  model: string
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = rawBody.getReader();
      let buffer = '';
      let chunkCount = 0;

      const processGeminiLine = (trimmed: string): boolean => {
        if (!trimmed || trimmed.startsWith(':')) return false;

        if (trimmed === 'data: [DONE]' || trimmed === '[DONE]') {
          return true;
        }

        if (trimmed.startsWith('data: ')) {
          const rawData = trimmed.slice(6).trim();
          if (rawData === '[DONE]') return true;

          let json: any;
          try {
            json = JSON.parse(rawData);
          } catch {
            return false;
          }

          if (json.error) {
            const errMsg = typeof json.error === 'string' ? json.error : (json.error?.message || JSON.stringify(json.error));
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: errMsg })}\n\n`));
            return true;
          }

          if (json.usageMetadata) {
            const u = json.usageMetadata;
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({
                usage: {
                  prompt_tokens: u.promptTokenCount,
                  completion_tokens: u.candidatesTokenCount,
                  total_tokens: u.totalTokenCount,
                  prompt_tokens_details: { cached_tokens: u.cachedContentTokenCount || 0 },
                },
              })}\n\n`)
            );
          }

          const candidate = json.candidates?.[0];
          const parts = candidate?.content?.parts;
          let textChunk = '';
          let thoughtChunk = '';

          if (Array.isArray(parts)) {
            for (const p of parts) {
              if (p.thought && p.text) {
                thoughtChunk += p.text;
              } else if (p.text) {
                textChunk += p.text;
              }
            }
          }

          if (textChunk || thoughtChunk) {
            chunkCount++;
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ text: textChunk, thought: thoughtChunk })}\n\n`)
            );
          }

          if (candidate?.finishReason && candidate.finishReason !== 'STOP' && candidate.finishReason !== 'MAX_TOKENS') {
            if (chunkCount === 0) {
              controller.enqueue(
                encoder.encode(`data: ${JSON.stringify({ error: `AI từ chối phản hồi do bộ lọc (${candidate.finishReason}). Vui lòng điều chỉnh tin nhắn hoặc chuyển model.` })}\n\n`)
              );
            }
          }
        }
        return false;
      };

      try {
        let isDone = false;
        while (!isDone) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (processGeminiLine(line.trim())) {
              isDone = true;
              break;
            }
          }
        }

        // BẮT BUỘC: Xả toàn bộ buffer còn sót lại và decoder multibyte UTF-8
        buffer += decoder.decode();
        if (buffer.trim()) {
          const remainingLines = buffer.split('\n');
          for (const line of remainingLines) {
            processGeminiLine(line.trim());
          }
          buffer = '';
        }

        if (chunkCount === 0) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify({ error: 'AI không trả về nội dung nào. Vui lòng bấm Tạo lại câu trả lời.' })}\n\n`)
          );
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      } catch (streamErr: any) {
        controller.error(streamErr);
      }
    },
  });
}
