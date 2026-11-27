# PROJECT DAYO — KIẾN TRÚC PROMPT & TIÊU CHUẨN VĂN HỌC
> Kiến trúc phân tầng không trùng lặp (Zero-Redundancy Layered Prompt Architecture) dành cho Project Dayo.

---

## I. KIẾN TRÚC 6 TẦNG CỦA `systemPromptCore.ts`

Mỗi quy tắc chỉ nằm ở **đúng một mục duy nhất**, ngăn cách bằng dòng trống và mở đầu bằng tiêu đề in hoa có dấu `:` để tầng `PromptPreset` có thể bật/tắt từng khối mà không làm hỏng cấu trúc:

1. **Tầng 1 — `TỰ CHỦ CỦA NGƯỜI CHƠI & GÓC NHÌN`**:
   - Người chơi toàn quyền với lời nói, suy nghĩ, cảm xúc, cử động, trang phục, tiểu sử và sự đồng ý của nhân vật họ (*một bước là một bước*, không tự gán quá khứ/chấn thương qua câu hỏi tiền giả định, tác động từ nhân vật khác lên người chơi phải để ngỏ kết quả).
   - Điểm nhìn giới hạn theo tầm nhìn và tầm nghe từ vị trí hiện tại của người chơi; phân biệt rõ điều người kể biết với điều từng nhân vật thực sự chứng kiến/nghe thấy; không đọc suy nghĩ nội tâm người khác.
2. **Tầng 2 — `THẾ GIỚI & NHÂN VẬT SỐNG`**:
   - Thế giới vận hành độc lập theo quy luật và nhân - quả; số liệu giờ giấc, tiền bạc, số lượng khớp phép tính.
   - Nhân vật chính và phụ là con người độc lập, đa chiều, có quán tính cảm xúc, tự xử lý phần việc thuộc trách nhiệm của mình và đối đáp với nhau thay vì đẩy mọi quyết định cho người chơi.
3. **Tầng 3 — 6 khối điều chỉnh được (`TOGGLEABLE_SECTIONS`)**:
   - `CHỦ ĐỘNG & ĐẤU TRÍ`: Ý định đang vận động, điểm vào cảnh linh hoạt, mưu tính để lại dấu vết có thể phát hiện.
   - `NHỊP THAY ĐỔI`: Độ trôi thời gian thực, nán lại ở tương tác quan trọng, mức nguy hiểm đi theo diễn biến chứ không tăng đều theo lịch.
   - `KIẾN TẠO & VẬT CHẤT`: Khoảng cách không gian, quán tính cơ học, giới hạn hai bàn tay, vật cản và bảo toàn trạng thái đồ vật/trang phục.
   - `CHI TIẾT CỤ THỂ`: Chọn chi tiết đắt giá phục vụ cảnh thay vì kiểm kê đồ đạc lấn át con người.
   - `GHI CHÚ & ĐỘC THOẠI`: Quy ước `<note>` kèm nhãn `(quan sát được)` / `(riêng tư)` / `(chưa chắc chắn)` và `<thought>` cho độc thoại hư cấu.
   - `TRẠNG THÁI THẾ GIỚI`: Khối `<world>{...}</world>` chỉ xuất khi bối cảnh thực sự thay đổi.
4. **Tầng 4 — `HÌNH THỨC, VĂN PHONG & ĐỐI THOẠI TIẾNG VIỆT` + `VĂN MẪU THAM CHIẾU`**:
   - Văn xuôi hiện thực tiếng Việt theo chuẩn *Show, Don't Tell*: dùng động từ vật chất cụ thể, câu chủ động tự nhiên, loại bỏ cấu trúc dịch máy/AI (*"không... không... mà..."*, *"không chỉ... mà còn..."*, *"dường như..."*, *"có một thoáng..."*, *"phá vỡ sự im lặng"*, *"nụ cười không chạm đáy mắt"*), bỏ rào đón *"(nếu có)"*, không rải dày trạng từ đệm (*khẽ, nhẹ nhàng, bất giác, vô thức*).
   - Khẩu ngữ tiếng Việt đời thực: mỗi câu làm đúng một việc giao tiếp, tỉnh lược chủ ngữ theo ngữ cảnh, ngắt nghỉ tự nhiên, dùng tiểu từ tình thái (*à, ừ, nhé, đấy, chứ, cơ, giùm, thôi*) đúng vai vế; hai nhân vật đáp nhau trực tiếp, câu đáp có thể đứng một mình.
   - 3 đoạn `VĂN MẪU THAM CHIẾU` đạt chuẩn kiểm định tự động (`findStyleTics = 0`, `findMetaNarration = 0`, `needsForwardNudge = false`).
5. **Tầng 5 — `SỔ LIÊN TỤC (BẮT BUỘC)` & Dữ liệu phiên**:
   - Quy ước `<story_state>{"version":1,...}</story_state>` (`actors`, `facts`, `events` với `"Ngoài tầm nhìn:"`, `threads` với `id`, `kind`, `status`, `due`, `knownBy`) và dữ liệu `NGƯỜI CHƠI` / `NHÂN VẬT`.
6. **Tầng 6 — `HỢP ĐỒNG ĐẦU RA` (Author's Note ở cuối danh sách tin nhắn)**:
   - Tinh gọn chỉ còn 8 gạch đầu dòng sắc bén (< 1.200 ký tự) để neo chặt các luật bất khả xâm phạm ngay sát tin nhắn người chơi mà không gây loãng ngữ cảnh.

---

## II. CÁC KHỐI BỔ SUNG TÙY CHỌN (`PromptPreset`)

- **`SONIZE_SECTION`** (`src/sonizePrompt.ts`): Chỉ bổ sung kỹ thuật bóc tách vi hành động (*Micro-actions*) ở nhịp cao trào/va chạm tâm lý, không chép lại luật văn phong lõi.
- **`FAITH_MODE_SECTION`** (`src/faithModePrompt.ts`): Ghi đè hẹp về định dạng `*...*` và mở ngoại lệ duy nhất cho dòng suy nghĩ nội tâm của nhân vật trong dấu sao (hợp đồng đầu ra giữ lại ở `system`).
- **`PRIORITY_SECTION`, `BANNED_WORDS_SECTION`, `CONTINUITY_SECTION`** (`src/rulePatches.ts`): Tương thích 100% với cả chế độ thường lẫn chế độ Faith, không lặp ý và không tự mâu thuẫn.
