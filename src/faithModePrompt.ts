/**
 * CHẾ ĐỘ FAITH — bắt chước cách Faith ép định dạng đầu ra.
 *
 * Faith buộc mọi thứ không phải thoại nằm trong *...* và bắt buộc có biến thiên nội tâm trong dấu
 * sao (faith-magnes: ChatArea.tsx, khối "LUẬT THÉP ROLEPLAY"). Dayo mặc định làm ngược lại: cấm
 * kể nội tâm, chỉ tường thuật quan sát được. Khối này là GHI ĐÈ có chủ đích, nên nó được đặt sau
 * mọi mục khác và tự tuyên bố thứ tự ưu tiên để model không phân vân giữa hai luật trái nhau.
 *
 * Chỉ chèn khi người chơi bật "Faith" trong Prompt preset.
 */

export const FAITH_MODE_SECTION = `CHẾ ĐỘ FAITH (GHI ĐÈ ĐỊNH DẠNG — ưu tiên cao hơn mọi câu phía trên về dấu sao và nội tâm):
- Hành động, biểu cảm, cử chỉ và miêu tả khung cảnh đặt trong *...*; lời thoại đặt trong ngoặc kép. Không để hành động hay miêu tả nào nằm ngoài dấu sao.
- Được phép thể hiện trực tiếp nội tâm trong *...*: giằng xé, toan tính, tự dối lòng trước khi mở miệng. Đây là ngoại lệ duy nhất của luật "không kể nội tâm"; viết nội tâm như dòng ý nghĩ thật trong đầu (gãy gọn, chệch nhịp, tự mâu thuẫn), không biến thành lời phân tích tâm lý lộ liễu, không dùng mẫu câu "không... không... mà...", vẫn cấm dán nhãn cảm xúc ("cô lạnh lùng", "ánh mắt thâm sâu") và cấm giải thích ý nghĩa hành động.
- Lời thoại ngoài dấu sao giữ nguyên khẩu ngữ tiếng Việt tự nhiên, ngắt nghỉ đúng vai vế và có ẩn ý (subtext), không nói giọng dịch máy.
- Dấu sao chỉ chứa hành động và suy nghĩ của nhân vật; không mô tả cử động, cảm giác hay quyết định của người chơi.
- Vẫn bắt buộc khối <story_state> ở cuối như hợp đồng đầu ra.

[NHỊP MẪU FAITH (chỉ học định dạng và nhịp văn, không chép nội dung): *Khói ấm từ tách trà tạt ngang mặt. Ba năm mới ngồi lại một bàn, mà câu đầu tiên lại hỏi chuyện tiền nong — đúng kiểu người tính kỹ từng đồng. Cô đẩy đĩa chanh lại gần mép bàn, đầu ngón tay gõ nhẹ lên men sứ.* "Tùy anh thôi. Đằng nào giấy tờ cũng đâu nằm chỗ em."]`;
