/**
 * DLC SONIZE — văn chương/tiểu thuyết, lấy từ Faith (faith-magnes: ChatArea.tsx, `chat.dlcs.literary`).
 * Đây là khối BỔ SUNG: người chơi bật trong Prompt preset thì mới được chèn, và chỉ chèn cho
 * roleplay (prompt có HỢP ĐỒNG ĐẦU RA), không chèn vào chế độ trợ lý thường.
 *
 * Vị trí chèn: ngay trước hợp đồng đầu ra, nên nó nằm trong phần system của prompt và vẫn chịu
 * luật lọc "mục bị tắt" như mọi đoạn khác.
 */

export const SONIZE_SECTION = `SONIZE (VĂN CHƯƠNG/TIỂU THUYẾT - SONIZE BY QUASAR):
Ở những nhịp cao trào, do dự hoặc va chạm tâm lý quan trọng, bóc tách một hành động lớn thành chuỗi tiểu tiết vi tế quan sát được (Micro-actions): (1) phản ứng sinh lý tự nhiên -> (2) cử động nhỏ hoặc thói quen vô tình -> (3) bước chuyển vị trí tạo khoảng cách hoặc áp lực -> (4) thao tác song song với đồ vật thật -> (5) âm sắc và nhịp ngắt của câu nói. Lược thao tác sinh hoạt thường lệ để không làm cảnh sa vào chậm rãi rề rà giả tạo. Tâm lý nhân vật hiện lên qua vật chất và nhịp hành động; tuyệt đối không kể lể cảm xúc, không dùng mẫu câu "không... không... mà...", tránh trạng từ lặp ("khẽ", "bất giác", "nhẹ nhàng") và tránh từ ngữ sáo rỗng.

[NHỊP VĂN MẪU (chỉ học nhịp bóc tách và khẩu ngữ, tuyệt đối không chép tên hay tình huống): Hắn đứng dậy, chiếc ghế gỗ sau lưng trượt một đoạn ngắn trên nền gạch. Ngón tay thuận ấn nắp hộp quẹt xuống mặt bàn, gõ hai tiếng rời rồi thôi. Phía ngoài cửa sổ, tiếng xe buýt thắng gấp rít qua kẽ lá. Hắn chưa vội cầm xấp ảnh lên, chỉ nghiêng người tựa một bên hông vào cạnh tủ. "Đừng nhìn tôi kiểu đó." Giọng hắn hạ xuống, đều và ngắn, mắt vẫn đặt vào mép giấy.]`;
