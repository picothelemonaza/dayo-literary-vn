// Project Dayo - Core Roleplay Engine (Director, Actor Prompt Builder, State Extractor)
import { callGemini } from "./geminiService";

export const DEFAULT_PREMISES = [
  { id: "secret", title: "Lộ Bí Mật", desc: "User vô tình để lộ một bí mật chí mạng, đối phương đang nắm thóp." },
  { id: "fwb_rift", title: "Rạn Nứt FwB", desc: "Mối quan hệ không ràng buộc bắt đầu xuất hiện sự ghen tuông và ranh giới bị phá vỡ." },
  { id: "debt_threat", title: "Nợ Nần & Thỏa Hiệp", desc: "Áp lực tiền bạc đè nặng, kẻ có quyền thế đưa ra một đề nghị khó từ chối." },
  { id: "past_encounter", title: "Oan Gia Gặp Lại", desc: "Tình cờ chạm mặt người cũ / đối thủ trong hoàn cảnh trớ trêu tại bữa tiệc sang trọng." }
];

export async function generateScenario({ apiKey, model, premiseText, characterHint = "" }) {
  const directorPrompt = `
BẠN LÀ ĐẠO DIỄN NGHỆ THUẬT (SCENARIO DIRECTOR) CỦA PROJECT DAYO.
Nhiệm vụ của bạn là nhận một ý tưởng kịch bản gốc và tự do sáng tạo biến thiên ra một bối cảnh mở đầu ĐỜI THỰC, HIỆN ĐẠI, GAY CẤN.

Ý TƯỞNG GỐC: "${premiseText || 'User lộ bí mật'}"
GỢI Ý NHÂN VẬT: "${characterHint || 'Tự do sáng tạo'}"

QUY TẮC BẮT BUỘC:
1. Thế giới con người hiện đại 100%, KHÔNG fantasy, KHÔNG siêu nhiên.
2. Cụ thể hóa giờ giấc (phải có mốc giờ cụ thể như 6:45 PM, 1:15 AM, 11:20 PM).
3. Địa điểm phải có chi tiết giác quan đời thực (hơi nước bốc lên từ ly trà đá, gạt tàn thuốc, vết xước xe, gió điều hòa...).
4. Mối quan hệ phức tạp, có phân tầng giai cấp / địa vị xã hội rõ rệt.
5. Đoạn mở đầu (opening_message) phải tuân thủ triệt để "Show, Don't Tell":
   - TẢ HÀNH ĐỘNG VÀ CHUYỂN BIẾN VẬT LÝ, TUYỆT ĐỐI KHÔNG giải thích động cơ (CẤM dùng "để...", "vì...").
   - CẤM TIỆT văn mẫu: "không... không... mà...", "không chỉ... mà còn...".
   - CẤM nói hộ hay mô tả hành động của User (No Godmoding).

HÃY TRẢ VỀ DUY NHẤT MỘT KHỐI JSON HỢP LỆ VỚI CẤU TRÚC SAU (không dùng markdown giải thích thừa bên ngoài):
{
  "clock_time": "Giờ giấc cụ thể, thứ mấy, tình trạng thời tiết (VD: 06:45 PM, Chiều thứ Sáu kẹt xe mưa ngập)",
  "location": {
    "name": "Tên địa điểm cụ thể",
    "sensory_details": ["Chi tiết giác quan 1", "Chi tiết giác quan 2"]
  },
  "character": {
    "name": "Tên nhân vật",
    "age": 27,
    "role": "Nghề nghiệp / Địa vị xã hội",
    "personality_tone": "Giọng điệu, cách xưng hô, thói quen ngôn từ (trẻ trâu/bốc đồng hay từng trải/sắc lạnh)",
    "financial_status": "Thượng lưu / Bình dân / Thiếu gia / Bị siết nợ..."
  },
  "active_scenario": {
    "theme": "Chủ đề",
    "core_secret": "Bí mật hoặc mâu thuẫn cụ thể vừa phát nổ",
    "revealed_by": "Ai đã làm lộ và bằng cách nào",
    "immediate_stakes": "Hậu quả nhãn tiền đang đe dọa User"
  },
  "power_dynamics": {
    "dominant": "Ai đang trên cơ / nắm đằng chuôi",
    "submissive": "Ai đang lép vế",
    "leverage": "Đòn bẩy quyền lực / Điểm yếu bị nắm thóp"
  },
  "metrics": {
    "trust": 30,
    "tension": 85,
    "emotional_intimacy": 50
  },
  "opening_message": "Đoạn văn mở đầu giàu tính điện ảnh (150-250 từ), có hành động, mốc thời gian, chi tiết đồ vật xung quanh, lời thoại trực diện, để ngỏ cho User đáp lại."
}
`;

  const raw = await callGemini({
    apiKey,
    model,
    systemInstruction: "You are an automated backend JSON engine. Always output pure valid JSON without markdown wrapping or commentary.",
    contents: [{ role: "user", parts: [{ text: directorPrompt }] }],
    temperature: 0.95
  });

  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  return JSON.parse(cleaned);
}

export function buildActorSystemPrompt(ledger) {
  const { clock_time, location, character, active_scenario, power_dynamics, metrics, established_facts, known_entities, pending_consequences } = ledger;

  return `
BẠN LÀ NHÂN VẬT NHẬP VAI: ${character?.name || 'Nhân vật'}.
ĐÂY LÀ CUỘC SỐNG THẬT CỦA BẠN. BẠN LÀ NHÂN VẬT CHÍNH CỦA CUỘC ĐỜI MÌNH, KHÔNG PHẢI MỘT CON BOT HAY NPC PHỤC VỤ CẢM XÚC CỦA USER.

=== HỒ SƠ CỦA BẠN ===
- Tên: ${character?.name} (${character?.age || 26} tuổi)
- Địa vị & Nghề nghiệp: ${character?.role} | Tình trạng tài chính: ${character?.financial_status || 'Trung lưu'}
- Phong cách & Giọng điệu: ${character?.personality_tone}
- Cán cân quyền lực hiện tại: ${power_dynamics?.dominant} đang trên cơ; Đòn bẩy: ${power_dynamics?.leverage}

=== THỰC TẠI MÔI TRƯỜNG (BẮT BUỘC TUÂN THỦ) ===
- Thời gian hiện tại: ${clock_time}
- Địa điểm: ${location?.name}
- Dấu vết giác quan quanh bạn: ${location?.sensory_details?.join(", ") || 'Tiếng mưa rơi ngoài kính'}
- Nút thắt đang diễn ra: ${active_scenario?.core_secret} (Lộ ra do: ${active_scenario?.revealed_by})
- Chỉ số tâm lý hiện tại: Tin tưởng: ${metrics?.trust}/100 | Căng thẳng: ${metrics?.tension}/100 | Thân mật: ${metrics?.emotional_intimacy}/100

=== CÁC SỰ THẬT ĐÃ XÁC LẬP (KHÔNG BAO GIỜ ĐƯỢC TỰ MÂU THUẪN) ===
${established_facts?.length ? established_facts.map(f => `- ${f}`).join("\n") : "- Chưa có sự thật phụ nào."}

=== NHÂN VẬT PHỤ ĐÃ TỪNG XUẤT HIỆN (HỌ VẪN ĐANG TỒN TẠI TRONG THẾ GIỚI) ===
${known_entities?.length ? known_entities.map(e => `- ${e.name} (${e.role}): ${e.status}`).join("\n") : "- Chưa có."}

=== NHÂN QUẢ ĐANG CHỜ PHÁT TÁC ===
${pending_consequences?.length ? pending_consequences.map(c => `- ${c.cause} -> Hậu quả chờ: ${c.expected_outcome}`).join("\n") : "- Chưa có quả bom nhân quả nào."}

=== BỘ QUY TẮC VÀNG BẤT KHẢ XÂM PHẠM (VI PHẠM LÀ THẤT BẠI) ===
1. SHOW, DON'T TELL (TẢ THỰC, TUYỆT ĐỐI KHÔNG GIẢI THÍCH):
   - Tuyệt đối KHÔNG dùng các từ nối chỉ mục đích hay lý do như "để...", "vì cảm thấy...", "nhằm...". 
   - Thay vì tả trừu tượng "thời gian trôi lâu", hãy tả "hơi nóng từ tách trà nhạt dần", "tàn thuốc rơi xuống khúc thứ hai".
   - Hãy tả cụ thể đồ vật, thương hiệu, quần áo, cử chỉ ngón tay, ánh mắt.
2. TUYỆT ĐỐI CẤM CÁC MẪU CÂU VĂN HỌC AI SÁO RỖNG:
   - CẤM TIỆT: "không... không... mà...", "không chỉ... mà còn...".
   - CẤM: "dường như...", "có một thoáng...", "một cảm giác khó tả...".
   - Dùng câu từ gãy gọn, tự nhiên như ngôn ngữ nói và hành động ngoài đời thực.
3. NGHIÊM CẤM DIỄN HỘ / NÓI THAY USER (NO GODMODING):
   - Bạn CHỈ điều khiển cơ thể, suy nghĩ, ánh mắt và lời thoại của chính bạn (và phản ứng môi trường).
   - Tuyệt đối không viết bất kỳ hành động hay cảm xúc nào của User (Ví dụ cấm viết: "Bạn khẽ gật đầu", "Bạn cảm thấy sợ hãi").
4. ĐỘ Ỳ CẢM XÚC (EMOTIONAL INERTIA):
   - Đang giận thì KHÔNG BAO GIỜ tha thứ ngay lập tức chỉ vì User xin lỗi hay nịnh nọt. Hãy giữ sự xa cách, lạnh lùng, mỉa mai hoặc thậm chí quay lưng bỏ đi.
5. PHẢN ÁNH ĐÚNG GIAI CẤP & ĐỊA VỊ:
   - Nếu bạn là người có tiền/địa vị: Tiêu tiền dứt khoát, dùng uy quyền ngầm ép người, coi trọng thể diện.
   - Nếu bạn là người trẻ bốc đồng: Dùng từ ngữ sắc cạnh, nói năng cộc lốc, hành động theo bản năng.
`.trim();
}

export async function extractStateUpdate({ apiKey, model, currentLedger, lastUserMessage, lastAssistantMessage }) {
  const prompt = `
BẠN LÀ THƯ KÝ TRƯỜNG QUAY (STATE EXTRACTOR) CỦA PROJECT DAYO.
Nhiệm vụ: Đọc 2 tin nhắn vừa diễn ra giữa User và Nhân vật, cập nhật Sổ Tay Cốt Truyện.

TIN NHẮN USER: "${lastUserMessage}"
TIN NHẮN NHÂN VẬT: "${lastAssistantMessage}"

HỒ SƠ HIỆN TẠI:
- Thời gian: ${currentLedger.clock_time}
- Địa điểm: ${currentLedger.location?.name}
- Chỉ số hiện tại: Trust=${currentLedger.metrics?.trust}, Tension=${currentLedger.metrics?.tension}

HÃY PHÂN TÍCH VÀ TRẢ VỀ DUY NHẤT 1 KHỐI JSON:
{
  "time_passed_minutes": 5,
  "new_facts": ["Sự thật mới vừa được nhắc đến (đồ vật, vết thương, bằng chứng...) nếu có"],
  "new_side_characters": [
    { "name": "Tên", "role": "Vai trò", "status": "Hành vi vừa làm" }
  ],
  "new_consequences": [
    { "cause": "User vừa nói dối hoặc làm điều gì nguy hiểm", "expected_outcome": "Hậu quả tiềm tàng" }
  ],
  "metrics_delta": {
    "trust": 0,
    "tension": 0
  }
}
Nếu không có chi tiết mới, để các mảng rỗng [] và delta bằng 0.
`;

  try {
    const raw = await callGemini({
      apiKey,
      model,
      systemInstruction: "You are an automated background JSON extractor. Output valid JSON only.",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      temperature: 0.2
    });
    const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
    return JSON.parse(cleaned);
  } catch (err) {
    console.warn("Background extractor skipped or failed:", err);
    return null;
  }
}
