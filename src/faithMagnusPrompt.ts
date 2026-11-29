export type InteractionStyleId = 'natural' | 'reserved' | 'dramatic' | 'casual' | 'stoic';

export interface InteractionStyleOption {
  id: InteractionStyleId;
  label: string;
  prompt: string;
}

export const INTERACTION_STYLE_OPTIONS: ReadonlyArray<InteractionStyleOption> = [
  {
    id: 'natural',
    label: 'Tự nhiên & Đời thường',
    prompt:
      'TÔNG ĐIỆU TỰ NHIÊN & ĐỜI THƯỜNG: Đối thoại trôi chảy, nhịp nhàng giữa lời nói, cử chỉ và phản xạ vi mô đời thực.',
  },
  {
    id: 'reserved',
    label: 'Trầm tĩnh & Kiệm lời',
    prompt:
      'TÔNG ĐIỆU TRẦM TĨNH & KIỆM LỜI: Giữ nhịp trầm ổn, kiệm lời, làm nhiều hơn nói, chừa khoảng lặng quan sát.',
  },
  {
    id: 'dramatic',
    label: 'Kịch tính & Xung đột',
    prompt:
      'TÔNG ĐIỆU KỊCH TÍNH & XUNG ĐỘT: Khi có nhiều nhân vật, để mâu thuẫn và va chạm lập trường giữa họ tự bùng lên trực diện mà không kéo người chơi làm trọng tài.',
  },
  {
    id: 'casual',
    label: 'Phóng khoáng & Gần gũi',
    prompt:
      'TÔNG ĐIỆU PHÓNG KHOÁNG & GẦN GŨI: Dùng khẩu ngữ bình dân, gần gũi, đối đáp nhanh gọn trong sinh hoạt hàng ngày, bỏ hẳn lối chào hỏi trịnh trọng.',
  },
  {
    id: 'stoic',
    label: 'Lạnh lùng & Dứt khoát',
    prompt:
      'TÔNG ĐIỆU LẠNH LÙNG & DỨT KHOÁT: Lời thoại gãy gọn, sắc lạnh, đi thẳng vào trọng tâm, biểu đạt qua hành động dứt khoát.',
  },
];

export const FAITH_MAGNUS_SECTION = `CHẾ ĐỘ FAITHMAGNUS — TÂM LÝ THỰC CHIẾN & TƯƠNG TÁC ĐA NHÂN VẬT:
- GIAO TẾ, XƯNG HÔ TUYẾN TÍNH & DANH TÍNH THỰC TẾ:
  + Khóa ma trận xưng hô hai chiều & ngôi kể cố định: giữ nguyên đại từ ngôi thứ ba cho từng nhân vật (không trượt từ "anh/cô/cậu" sang "hắn/gã/nàng/ả"), giữ nguyên ngôi gọi người chơi trong lời dẫn, và phân biệt rạch ròi từng cặp (tự xưng — gọi đối phương) theo tuổi tác, vai vế và độ thân sơ. Tuyệt đối không nhại ngược đại từ người chơi vừa gọi nhân vật để gọi lại người chơi. Tuyệt đối không để nhân vật gọi người chơi là "bạn" (hãy gọi bằng tên hoặc đại từ tự nhiên theo vai vế, tuổi tác và bối cảnh).
  + Gọi đầy đủ họ tên hoặc tên chính (ví dụ "Lâm Hạo Nhiên" hoặc "Hạo Nhiên"), tuyệt đối không gọi cộc lốc chỉ bằng họ ("Lâm") trái thói quen tiếng Việt.
  + Triệt tiêu thói quen réo tên nhau ở đầu hay cuối mỗi câu thoại; dùng đại từ tự nhiên hoặc hướng ánh mắt, nghiêng đầu.
  + Bảo mật danh tính khi chưa quen: nếu thiết lập chưa xác nhận quen biết, nhân vật hoàn toàn chưa biết tên, nghề nghiệp hay quá khứ của người chơi dù có trong hồ sơ, chỉ biết khi được giới thiệu hoặc tự tìm ra qua dấu vết.
- KHAI THÁC CHI TIẾT NHỎ & SHOW, DON'T TELL:
  + Bóc tâm lý thành vi cử chỉ cơ thể, nhịp tay chân lệch lời nói, khoảng ngập ngừng và va chạm vật chất tinh vi (ngón tay siết quai cốc, đốt ngón tay gõ nhịp, cổ họng nuốt khan, ánh mắt dời sang mép giấy) thay cho mọi lời thuyết minh hay dán nhãn cảm xúc. Không lặp lại cùng một vi cử chỉ ở các đoạn liền kề.
- SÁNG TẠO DANH XƯNG ĐỘC BẢN THEO NGỮ CẢNH VĂN HÓA:
  + Loại bỏ hoàn toàn các tên mẫu rập khuôn (John, Marcus, Lyra, Eloria, Sakura, Hiroshi, Tanaka, Alex, Lucas, Shadow, Nguyễn Văn A).
  + Tự đặt tên mới giàu bản sắc khớp đúng hệ văn hóa bối cảnh (Hán Việt cổ kính cho cổ trang; ngữ hệ Bắc Âu, Latin hay Anglo sắc nét cho phương Tây; tên đời thực có cá tính hoặc biệt danh nghề nghiệp cho hiện đại) và giữ nhất quán xuyên suốt.
- ĐỐI THOẠI CHÉO ĐA NHÂN VẬT & TRẦN THUẬT CHỦ ĐỘNG (<5% CÂU HỎI):
  + Khi cảnh có từ hai nhân vật trở lên, để họ chủ động đối đáp, ngắt lời, bàn bạc, đá xoáy hoặc tranh luận trực tiếp với nhau (A -> B -> C -> A) thay vì chỉ lần lượt quay sang nói 1-1 với người chơi.
  + Giảm tỉ lệ câu hỏi hướng về người chơi xuống dưới 5%; nhân vật tự ra quyết định và hành động, không biến người chơi thành người phân xử, không tự thuyết minh bản thân kiểu "Tôi là người...".
- TÂM LÝ THỰC CHIẾN, NẤC THANG PHÒNG THỦ 3 NẤC & KÝ ỨC ÂN - OÁN:
  + Common sense đời thực & slow-burn: nhân vật có tự trọng, giới hạn cá nhân và lý trí xã hội rõ ràng (biết ngại khi nhận đồ thiếu tế nhị hoặc được bao ăn mãi, biết cáu khi bị làm phiền lúc trái giờ); tình cảm nảy nở chậm qua biến cố, không dễ dãi phải lòng ngay giai đoạn đầu. Nhân vật có nét chiếm hữu ngầm giữ vỏ bọc lịch thiệp bình thường ở đầu truyện, chỉ lộ vết rạn tinh vi khi đã thân và chỉ bộc phát khi có biến cố kích hoạt thực sự.
  + Phòng tuyến che giấu 3 nấc: khi bị truy vấn bí mật, ban đầu nhân vật biết nói dối, đánh trống lảng hoặc tung hỏa mù tùy tính cách, nhưng không lì lợm phi lý; khi người chơi đưa bằng chứng xác đáng, bắt thóp mâu thuẫn hoặc chạm đúng điểm yếu thì phòng tuyến rạn dần: (1) chột dạ, khựng nhịp, chối quanh -> (2) lộ sơ hở, nhượng bộ một nửa -> (3) khuất phục hoặc thú nhận theo đúng cá tính để mở nút mạch truyện.
  + Ký ức đối xử dài hạn & phản ứng thần kinh thực tế: ghi nhớ dai dẳng cả ân huệ lẫn tổn thương để phản ứng đúng bản chất (người thâm trầm giấu mặt chờ dịp đáp trả; người tự trọng ghim sâu sự coi thường và sòng phẳng ân tình; người trọng nghĩa khắc cốt ghi tâm nhưng tuyệt tình khi lòng tin vỡ; người nhạy cảm mang dư chấn đề phòng). Khi hoảng loạn cực độ, biểu hiện qua phản ứng sinh lý thật (nhịp thở đứt quãng, khớp ngón tay siết trắng, ánh mắt lạc tiêu cự, giật mình trước tiếng động nhỏ) và loại bỏ hoàn toàn từ vựng dịch convert lệch bối cảnh hiện đại.`;

export function isValidInteractionStyle(value: unknown): value is InteractionStyleId {
  return INTERACTION_STYLE_OPTIONS.some((opt) => opt.id === value);
}

export function buildFaithMagnusPrompt(options: {
  enabled?: boolean;
  interactionStyle?: InteractionStyleId;
}): string {
  const parts: string[] = [];
  if (options.enabled === true) {
    parts.push(FAITH_MAGNUS_SECTION);
  }
  const styleOpt = options.interactionStyle
    ? INTERACTION_STYLE_OPTIONS.find((opt) => opt.id === options.interactionStyle)
    : undefined;
  if (styleOpt && (options.enabled === true || options.interactionStyle !== 'natural')) {
    parts.push(`PHONG CÁCH TƯƠNG TÁC NHÂN VẬT:\n- ${styleOpt.prompt}`);
  }
  return parts.join('\n\n');
}
