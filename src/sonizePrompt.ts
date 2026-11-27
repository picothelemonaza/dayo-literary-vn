/**
 * DLC SONIZE — văn chương/tiểu thuyết, lấy từ Faith (faith-magnes: ChatArea.tsx, `chat.dlcs.literary`).
 * Khối BỔ SUNG: chỉ chèn khi người chơi bật trong Prompt preset, và chỉ cho roleplay (prompt có
 * HỢP ĐỒNG ĐẦU RA). Nó chỉ thêm MỘT kỹ thuật (bóc tách vi hành động ở nhịp cao trào); mọi luật văn
 * phong khác đã nằm ở mục HÌNH THỨC, VĂN PHONG & ĐỐI THOẠI TIẾNG VIỆT của prompt lõi, không chép lại.
 *
 * Vị trí chèn: ngay trước hợp đồng đầu ra, nên nó nằm trong phần system của prompt.
 */

export const SONIZE_SECTION = `SONIZE (VĂN CHƯƠNG/TIỂU THUYẾT - SONIZE BY QUASAR):
Ở nhịp cao trào, do dự hoặc va chạm tâm lý quan trọng, bóc một hành động lớn thành chuỗi tiểu tiết quan sát được: phản ứng cơ thể → cử động nhỏ theo thói quen → bước chuyển vị trí tạo khoảng cách hoặc sức ép → thao tác song song với đồ vật thật → âm sắc và chỗ ngắt của câu nói. Chỉ dùng cho những nhịp đó; ngoài ra thao tác thường lệ vẫn được lược. Tâm lý hiện lên qua vật chất và nhịp hành động, không qua lời kể cảm xúc.
[NHỊP VĂN MẪU (chỉ là trích đoạn 1 nhịp để học cách bóc tách vi hành động — không bắt chước độ ngắn này, bài viết vẫn phải triển khai đầy đặn 4–8+ đoạn văn / 700–1.300+ từ; không chép tên hay tình huống; nếu đang bật Chế độ Faith thì bọc phần kể trong dấu sao theo luật Faith): Hắn đứng dậy, chiếc ghế gỗ sau lưng trượt một đoạn ngắn trên nền gạch. Ngón cái ấn nắp bật lửa xuống mặt bàn, gõ hai tiếng rời rồi thôi. Ngoài cửa sổ, một chiếc xe buýt phanh gấp. Hắn chưa cầm xấp ảnh lên, chỉ nghiêng hông dựa vào cạnh tủ. "Đừng nhìn tôi kiểu đó." Giọng hắn hạ xuống, đều và ngắn, mắt vẫn đặt ở mép giấy.]`;
