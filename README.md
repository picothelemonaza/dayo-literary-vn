# PROJECT DAYO
> Bộ lõi AI Roleplay Thế Hệ Mới: Đời Thực, Tự Sinh Kịch Bản, Trí Nhớ Vĩnh Cửu, Show Don't Tell & Nhân Quả.

---

## 📌 Tổng Quan Dự Án
**Project Dayo** được thiết kế để giải quyết triệt để các vấn đề nhức nhối của các ứng dụng AI Roleplay truyền thống:
1. **Không còn "văn mẫu AI" rập khuôn**: Triệt tiêu các mẫu câu dịch máy sáo rỗng (*"không... không... mà..."*, *"không chỉ... mà còn..."*).
2. **Tuân thủ triệt để nguyên tắc "Show, Don't Tell"**: Tả thực hành động và chuyển biến vật lý thay vì giải thích cảm xúc hay nguyên nhân (*"hơi nóng tách trà nhạt dần"* thay vì *"thời gian trôi lâu"*).
3. **Tuyệt đối không nói thay User (No Godmoding)**: Giữ trọn quyền kiểm soát hành vi cho người chơi.
4. **Trí nhớ dài hạn & Tính nhân quả (Causality)**: Sự kiện quá khứ để lại hậu quả ở tương lai; nhân vật phụ không bao giờ bốc hơi.
5. **Giai cấp & Bản chất con người trần trụi**: Khắc họa sâu sắc cán cân quyền lực, thái độ với tiền bạc, thói quen sinh hoạt và áp lực xã hội hiện đại.
6. **Hỗ trợ Undo / Rewind an toàn**: Xóa tin nhắn gửi lại mà không làm "loạn" trí nhớ của AI.

---

## 🗂️ Cấu Trúc Dự Án
```
project_dayo/
├── specs/
│   └── ROLEPLAY_DIRECTIVES.md   # Bộ luật thép cho AI (Show Don't Tell, Cấm văn mẫu, Độc lập)
├── src/
│   ├── schemas/
│   │   └── ledger.schema.json   # Cấu trúc Sổ Tay Cốt Truyện (Firebase Firestore)
│   └── core/                    # Bộ não điều phối AI (Director, Actor, Extractor)
└── README.md
```

---

## 🔄 Luồng Vận Hành Cốt Lõi (3-Stage Engine)

```mermaid
sequenceDiagram
    autonumber
    actor User as Người chơi (App UI)
    participant Backend as Backend Orchestrator
    participant Firestore as Firebase Firestore
    participant Actor as AI Actor (Nhập vai)
    participant Extractor as AI Extractor (Ghi chép ngầm)

    User->>Backend: Gửi tin nhắn
    Backend->>Firestore: Đọc Profile + Ledger tóm tắt + 4 tin gần nhất
    Firestore-->>Backend: Dữ liệu bối cảnh
    Backend->>Actor: Yêu cầu diễn xuất (kèm luật cấm Show Don't Tell)
    Actor-->>User: STREAM phản hồi tức thì (không có độ trễ)
    
    par Tác vụ ngầm (Async Background)
        Backend->>Extractor: Phân tích 2 tin nhắn vừa trao đổi
        Extractor-->>Firestore: Cập nhật sự thật mới, nhân vật mới, quả bom nhân quả
    end
```

---

## ⏪ Cơ Chế Quay Ngược Thời Gian (Rewind / Undo)
Khi người chơi xóa tin nhắn cũ để đổi câu thoại:
- Mỗi tin nhắn trong `messages/{messageId}` lưu kèm một bản chụp `ledger_snapshot`.
- Khi người chơi xóa tin X, Backend chỉ cần lùi `session.ledger` về `ledger_snapshot` của tin X-1.
- Toàn bộ trí nhớ của AI được khôi phục nguyên vẹn về thời điểm trước đó, ngăn chặn 100% tình trạng "nhớ nhầm sự kiện chưa từng xảy ra".
