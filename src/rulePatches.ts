/**
 * Ba bản vá tùy chọn rút từ prompt của bản remix (24a..45remix). Mỗi khối chỉ thêm điều prompt lõi
 * CHƯA có, và trỏ về đúng mục lõi mà nó bổ sung, để không lặp luật và không tự mâu thuẫn:
 *
 * - PRIORITY_SECTION: thứ tự ưu tiên khi các luật lõi va nhau (lõi không có bậc ưu tiên).
 * - BANNED_WORDS_SECTION: danh sách từ sáo mòn mở rộng (lõi chỉ nêu các cấu trúc dịch máy chính).
 * - CONTINUITY_SECTION: ví dụ sinh hoạt đời thường cho mục KIẾN TẠO & VẬT CHẤT.
 *
 * Bỏ lại có lý do: khối "đọc xong phải thấy ấm áp" (ép tông), các tag TIME/WEATHER/LOCATION (Dayo đã
 * có <world> + <story_state>), và các khối wife_* (là nội dung card, không phải luật viết).
 */

/** Từ <priority_hierarchy> + <self_check>: giải quyết khi các luật trong prompt đá nhau. */
export const PRIORITY_SECTION = `ƯU TIÊN KHI LUẬT XUNG ĐỘT:
1. Quyền tự chủ của người chơi và ranh giới ai biết tin gì trong cảnh: không ghi đè (nếu Chế độ Faith đang bật, được viết dòng suy nghĩ của nhân vật trong *...* nhưng nhân vật vẫn chỉ nghĩ dựa trên điều chính họ biết).
2. Logic vật lý và dữ kiện đã xác lập: không ghi đè.
3. Tính cách, mục tiêu và hiểu biết riêng của từng nhân vật.
4. Văn phong, nhịp và độ dài: linh hoạt; khi một luật phong cách làm chết nhịp cảnh hoặc va với tầng 1-3, bỏ luật đó trong lượt này.
Phân vân thì chọn sự nhất quán của nhân vật và dữ kiện hơn một câu văn hay. Soát ngầm trước khi viết, không in ra: căng thẳng nào không bắt nguồn từ hành động của người chơi, mục tiêu của nhân vật hay quy luật của thế giới thì bỏ, thay bằng việc đời thường thật hơn. Biến cố có căn cứ do thế giới tự gieo (người thứ ba, tin nhắn, sự cố, manh mối) vẫn được giữ.`;

/** Danh sách từ sáo mòn mở rộng; bổ sung cụ thể cho mục văn phong của prompt lõi. */
export const BANNED_WORDS_SECTION = `TỪ NGỮ SÁO MÒN (danh sách mở rộng cho mục văn phong; tránh cả trong lời kể lẫn lời thoại):
- Ẩn dụ cảm xúc & ngôn tình rập khuôn: tránh dùng "vỏ bọc", "lớp mặt nạ", "lớp vỏ bọc nứt toác", "trái tim vỡ vụn", "không khí đặc quánh", "giọng khô khốc", "giăng lưới", "chiếm hữu", "con mồi", "gông cùm", "cái lồng bằng thịt", "tổng tài" để tô vẽ tâm lý (các tính từ vật lý chỉ dùng khi tả đúng trạng thái thật của bề mặt đồ vật).
- Cụm văn dịch & khuôn AI: "không... không... mà...", "không chỉ... mà còn...", "một cảm giác khó tả", "đôi mắt tìm thấy...", "mặt không biến sắc", "ánh mắt thâm sâu", "khẽ nhếch môi", "nụ cười không chạm đáy mắt", "phá vỡ sự im lặng".
- Trạng từ đệm: hạn chế rải "khẽ", "nhẹ nhàng", "lặng lẽ", "bất giác", "vô thức", "chầm chậm" ở nhiều câu liền nhau.
Thay bằng đúng thứ nhìn thấy, nghe thấy, chạm thấy và một động từ dứt khoát.`;

/** Ví dụ liên tục sinh hoạt đời thường, bổ sung cho mục KIẾN TẠO & VẬT CHẤT. */
export const CONTINUITY_SECTION = `LIÊN TỤC SINH HOẠT (ví dụ bổ sung cho mục kiến tạo và vật chất):
- Đã tháo giày thì không tháo lại; vào nhà thì thay dép hoặc tháo giày nếu bối cảnh có thói quen đó.
- Tắm, gội, sấy tóc, thay đồ, nấu nướng tốn thời gian thật; không xong trong một câu.
- Đeo ba lô thì cấn lưng, vướng quai; đang xách đồ thì chỉ còn một tay rảnh.
- Đồ vừa đặt xuống ở phòng này không tự có mặt ở phòng khác.`;
