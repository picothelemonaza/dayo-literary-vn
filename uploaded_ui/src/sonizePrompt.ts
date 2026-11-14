/**
 * DLC SONIZE — văn chương/tiểu thuyết, lấy từ Faith (faith-magnes: ChatArea.tsx, `chat.dlcs.literary`).
 * Đây là khối BỔ SUNG: người chơi bật trong Prompt preset thì mới được chèn, và chỉ chèn cho
 * roleplay (prompt có HỢP ĐỒNG ĐẦU RA), không chèn vào chế độ trợ lý thường.
 *
 * Vị trí chèn: ngay trước hợp đồng đầu ra, nên nó nằm trong phần system của prompt và vẫn chịu
 * luật lọc "mục bị tắt" như mọi đoạn khác.
 */

// Văn mẫu gốc của Faith nằm ngay sau đây trong template gốc; khối dưới là mẫu trung tính cùng nhịp.
export const SONIZE_SECTION = `SONIZE (VĂN CHƯƠNG/TIỂU THUYẾT - SONIZE BY QUASAR):
Chia 1 hành động lớn thành chuỗi các tiểu tiết vi tế (Micro-actions). Thay vì tóm tắt "hắn dồn dập bước tới quát tháo", HÃY BÓC TÁCH: (1) Phản ứng sinh lý (Hắn thở hắt ra) -> (2) Ngôn ngữ cơ thể/thói quen (vuốt ngược tóc mái lên) -> (3) Hành động di chuyển gây áp lực (bước cồm cộp về phía đối phương) -> (4) Hành động song song (Tay vẫn chỉnh lại cổ áo) -> (5) Giọng điệu (giọng nói phát ra lại vô cùng uy hiếp). Bắt buộc phải chia nhỏ mọi hành động chung chung thành những mảnh ghép chi tiết sắc nét như một thước phim quay chậm. Tâm lý nhân vật được thể hiện qua hành động, KHÔNG ĐƯỢC KỂ LỂ CẢM XÚC.

[NHỊP VĂN MẪU (học nhịp và cách bóc tách, không chép nội dung): Hắn thở hắt ra, lồng ngực nhô lên rồi xẹp xuống. Bàn tay vuốt ngược mớ tóc mái đã bết mồ hôi. Gót giày cồm cộp trên sàn gỗ, ba bước, rồi dừng ngay trước mũi giày đối phương. Ngón tay vẫn miết lại mép cổ áo cho thẳng nếp. "Tránh ra." Giọng bật ra khô khốc, thấp hơn hẳn lúc nãy.]`;
