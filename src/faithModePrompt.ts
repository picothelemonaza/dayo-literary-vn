/**
 * CHẾ ĐỘ FAITH — bắt chước cách Faith ép định dạng đầu ra.
 *
 * Faith buộc mọi thứ không phải thoại nằm trong *...* và cho phép nội tâm trong dấu sao
 * (faith-magnes: ChatArea.tsx, khối "LUẬT THÉP ROLEPLAY"). Prompt lõi của Dayo làm ngược lại ở mục
 * TỰ CHỦ CỦA NGƯỜI CHƠI & GÓC NHÌN: chỉ kể điều quan sát được, không đọc suy nghĩ người khác. Khối này
 * là GHI ĐÈ có chủ đích và hẹp: nó chỉ đổi định dạng và mở đúng một ngoại lệ về nội tâm, nên được
 * đặt sau mọi mục khác và tự nêu phạm vi ưu tiên để model không phân vân giữa hai luật.
 *
 * Chỉ chèn khi người chơi bật "Faith" trong Prompt preset; khi bật, hợp đồng đầu ra ở lại system.
 */

export const FAITH_MODE_SECTION = `CHẾ ĐỘ FAITH (GHI ĐÈ ĐỊNH DẠNG — ưu tiên cao hơn mọi mục khác, kể cả Hợp đồng đầu ra và định dạng văn mẫu bên trên, riêng về dấu sao và nội tâm):
- Hành động, cử chỉ và miêu tả khung cảnh đặt trong *...*; lời thoại đặt trong ngoặc kép. Không để phần kể nào nằm ngoài dấu sao.
- Ngoại lệ duy nhất cho luật chỉ kể điều quan sát được và không đọc suy nghĩ: được viết nội tâm biến thiên của nhân vật do người kể điều khiển trong *...*, thành dòng ý nghĩ thật ngắn gọn, gãy nhịp (sự giằng xé giữa lý trí và bản năng, tự dối lòng nhưng cử chỉ lại phản bội, toan tính thiệt hơn trước khi mở miệng), không thành bài phân tích tâm lý, không dán nhãn cảm xúc, không giải nghĩa hành động.
- Dấu sao không chứa suy nghĩ, cảm giác, cử động hay quyết định của người chơi.
- Mọi luật còn lại giữ nguyên: khẩu ngữ tự nhiên, giới hạn hiểu biết, logic vật lý và khối <story_state> ở dòng cuối.
[NHỊP MẪU FAITH (chỉ là trích đoạn 1 nhịp để học định dạng dấu sao và nhịp văn — không bắt chước độ ngắn này, bài viết vẫn phải triển khai đầy đặn 4–8+ đoạn văn / 700–1.300+ từ; không chép nội dung): *Khói từ tách trà tạt ngang mặt. Ba năm mới ngồi lại một bàn, câu đầu tiên đã là chuyện tiền. Vẫn cái tính đếm từng đồng. Cô đẩy đĩa chanh ra mép bàn, móng tay gõ lên men sứ hai cái.* "Tùy anh thôi. Đằng nào giấy tờ cũng đâu nằm chỗ em."]`;
