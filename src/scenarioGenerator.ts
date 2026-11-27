export type ScenarioCategory =
  | 'all'
  | 'slice_of_life'
  | 'tension_mystery'
  | 'journey_incident'
  | 'work_society';

export const SCENARIO_CATEGORIES: ReadonlyArray<{ id: ScenarioCategory; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'slice_of_life', label: 'Đời sống' },
  { id: 'work_society', label: 'Công việc & Xã hội' },
  { id: 'tension_mystery', label: 'Nghi vấn & Đấu trí' },
  { id: 'journey_incident', label: 'Di chuyển & Sự cố' },
];

export const LOGICAL_SCENARIO_STARTERS: ReadonlyArray<{
  label: string;
  category: Exclude<ScenarioCategory, 'all'>;
  seed: string;
}> = [
  {
    label: 'Bàn giao thiếu chữ ký',
    category: 'work_society',
    seed: 'Tiền đề trước cảnh: Một lô hàng hoặc tập hồ sơ bàn giao từ tuần trước bị lệch số liệu đúng phần cuối, cả hai phía đều từng né tránh nhắc lại. Hiện trường: Cuối giờ làm ở khu kho hoặc văn phòng vắng người, mưa tạt qua mái hiên và đèn hành lang chập chờn. Vướng mắc mở: Người giữ sổ gốc bất ngờ quay lại lấy chìa khóa bỏ quên đúng lúc sổ sách đang mở trên bàn.',
  },
  {
    label: 'Chuyến xe tránh bão',
    category: 'journey_incident',
    seed: 'Tiền đề trước cảnh: Tuyến đường đèo hoặc cầu vượt bị chặn tạm vì sạt lở nhẹ sau mưa lớn, các hành khách buộc phải xuống chờ ở trạm dừng ven đường. Hiện trường: Quán nước lợp tôn chật kín người, mùi dầu gió và quần áo ẩm hơi mưa, hai chiếc túi xách giống hệt nhau vô tình bị đặt cạnh ghế chờ. Vướng mắc mở: Khi nhân viên nhà xe gọi soát vé lên chuyến tăng cường, một người phát hiện thẻ giấy trong túi không phải của mình.',
  },
  {
    label: 'Chuyển phòng mất điện',
    category: 'slice_of_life',
    seed: 'Tiền đề trước cảnh: Hợp đồng thuê phòng cũ hết hạn sớm hơn dự kiến do chủ nhà sửa ống nước, đồ đạc phải chuyển gấp sang khu tập thể hoặc chung cư cũ trong buổi chiều. Hiện trường: Cầu thang bộ hẹp vừa cúp điện đột ngột, hàng xóm tầng dưới hé cửa nhắc khéo về tiếng động và món đồ dễ vỡ đặt tạm ở chiếu nghỉ. Vướng mắc mở: Chiếc hộp khóa nhỏ từ chỗ ở cũ bật nắp khi va bậc thềm, làm rơi ra tờ biên nhận có tên người quen cũ.',
  },
  {
    label: 'Trả đồ sau cắt liên lạc',
    category: 'tension_mystery',
    seed: 'Tiền đề trước cảnh: Hai người từng cắt liên lạc sau một hiểu lầm chưa nói hết từ vài tháng trước, nhưng một vật dụng quan trọng (chìa khóa dự phòng, thẻ ngân hàng phụ hoặc kỷ vật gia đình) vẫn nằm nhầm chỗ. Hiện trường: Buổi hẹn ngắn tại tiệm ăn bình dân gần bến xe lúc vãn khách, trên bàn chỉ có hai cốc nước lọc và tờ hóa đơn gấp đôi. Vướng mắc mở: Người thứ ba vốn quen cả hai bất ngờ bước vào tiệm cùng lúc câu chuyện cũ vừa chạm tới lý do thật sự.',
  },
  {
    label: 'Kiểm kê cuối tháng',
    category: 'work_society',
    seed: 'Tiền đề trước cảnh: Khoản thu chi phụ trong tháng xuất hiện chênh lệch nhỏ nhưng lặp lại ba lần, đủ để người phụ trách bị nghi ngờ nếu không đối chiếu xong trước sáng mai. Hiện trường: Quầy thu ngân hoặc phòng kế toán sau giờ đóng cửa, tiếng quạt máy cũ và mùi cà phê nguội, bảng đối soát còn thiếu một chữ ký xác nhận. Vướng mắc mở: Tin nhắn từ người giao dịch hôm trước báo vừa chuyển nhầm chứng từ cho người khác trong cùng tòa nhà.',
  },
  {
    label: 'Bữa khuya quán quen',
    category: 'slice_of_life',
    seed: 'Tiền đề trước cảnh: Sau một ngày làm việc quá tải và lỡ bữa tối, cả hai vô tình ghé cùng một quán ăn khuya gần ngã tư vì các hàng xung quanh đã dọn sạp. Hiện trường: Bàn nhựa sát vỉa hè gió lùa, nồi nước dùng bốc hơi nghi ngút, chủ quán đang thu dọn ghế ngoài lề đường. Vướng mắc mở: Một người khách bàn bên nhắc tới sự việc vừa xảy ra ở khu phố sáng nay khiến một người trong bàn khựng đũa.',
  },
];

interface ScenarioPool {
  causes: readonly string[];
  settings: readonly string[];
  frictions: readonly string[];
}

const SCENARIO_POOLS: Record<Exclude<ScenarioCategory, 'all'>, ScenarioPool> = {
  slice_of_life: {
    causes: [
      'Cả hai vừa trải qua một buổi chiều dở dang việc riêng, đều lỡ bữa hoặc thiếu ngủ từ hôm trước',
      'Một món đồ mượn tạm từ tuần trước đến hạn trả đúng hôm nay vì chủ nhân sắp đi công tác sớm',
      'Việc sửa chữa nhỏ trong khu ở (cúp nước, thay khóa cổng, dọn kho chung) buộc mọi người phải có mặt cùng giờ',
      'Một lời nhờ vả tưởng chừng đơn giản từ người quen chung khiến hai người vốn ít nói chuyện phải đi cùng một đoạn',
    ],
    settings: [
      'Khu hành lang chung cư cũ lúc chập tối, mùi cơm nấu từ căn hộ bên cạnh và tiếng bước chân cầu thang',
      'Tiệm tạp hóa hoặc quán ăn vỉa hè sát ngã tư khi trời vừa ngớt mưa, mặt đường còn loang vệt nước',
      'Sân ga hoặc bến chờ xe buýt cuối giờ chiều, gió thổi hắt bụi và loa thông báo rè rè ngắt quãng',
      'Phòng giặt ủi tự động hoặc sảnh chờ tầng trệt vắng người vào buổi tối muộn, ánh đèn tuýp hơi nhấp nháy',
    ],
    frictions: [
      'Khi kiểm tra lại đồ mang theo, một biên nhận hoặc chìa khóa dự phòng không khớp với lời kể trước đó',
      'Tiền lẻ hoặc thẻ thanh toán trục trặc ngay lúc chủ tiệm cần chốt sổ, buộc hai người phải xoay xở tại chỗ',
      'Hàng xóm hoặc người phục vụ vô tình nhắc tên một địa điểm gắn với chuyện cũ mà cả hai đang tránh nói tới',
      'Cơn mệt mỏi hoặc vết đau nhẹ từ buổi sáng làm một người lỡ lời, để lộ điều họ vốn định giữ kín',
    ],
  },
  work_society: {
    causes: [
      'Đợt kiểm tra chéo hồ sơ cuối kỳ phát hiện một chữ ký hoặc mốc giờ bị ghi lệch so với lịch trực thực tế',
      'Người phụ trách chính đột ngột xin nghỉ phép vì việc gia đình, đẩy phần việc còn dang dở sang người trực kế tiếp',
      'Khách hàng hoặc đối tác đổi yêu cầu sát giờ bàn giao, khiến bản kế hoạch chuẩn bị từ tuần trước phải sửa gấp',
      'Tin đồn nội bộ về việc cắt giảm ca hoặc điều chuyển vị trí lan nhanh từ buổi sáng làm ai cũng dè chừng',
    ],
    settings: [
      'Văn phòng hoặc quầy trực sau giờ tan tầm, bàn làm việc ngổn ngang cốc nước nguội và tập chứng từ kẹp dở',
      'Khu vực giao nhận phía sau cửa hàng hoặc nhà kho, xe đẩy hàng chắn nửa lối đi và mùi giấy bìa ẩm',
      'Quán cơm bình dân gần khu công sở vào giờ nghỉ trưa muộn, bàn bên vẫn còn đồng nghiệp đang trao đổi nhỏ',
      'Phòng họp nhỏ mượn tạm cuối hành lang, cửa kính mờ nhìn ra khoảng sân đang tắt dần nắng chiều',
    ],
    frictions: [
      'Tin nhắn mới từ cấp trên hoặc khách hàng hỏi thẳng về khoản chênh lệch mà người trong phòng chưa kịp đối chiếu',
      'Hai người có mặt tại chỗ nắm hai phần thông tin trái ngược nhau nhưng mỗi bên đều giữ lý do không nói hết',
      'Một đồng nghiệp thứ ba ghé vào lấy đồ rồi buột miệng kể chi tiết làm lộ người thực sự có mặt tối qua',
      'Giờ đóng cổng tòa nhà sắp điểm trong khi bản xác nhận cuối cùng vẫn còn thiếu một con dấu',
    ],
  },
  tension_mystery: {
    causes: [
      'Một kiện hàng hoặc phong bì không ghi rõ người gửi được chuyển nhầm tới đúng địa chỉ cũ từ ba ngày trước',
      'Hai người từng giữ khoảng cách sau một lần thất hẹn hoặc hiểu lầm nặng nề, nay buộc phải đối diện vì cùng bị gọi tên trong một việc chung',
      'Dấu vết nhỏ tại hiện trường (một vết trầy mới trên ổ khóa, hóa đơn in sai giờ, cuộc gọi nhỡ lúc rạng sáng) không khớp với lời giải thích ban đầu',
      'Một lời hứa giữ bí mật từ nhiều tháng trước bắt đầu rò rỉ khi người thứ ba bất ngờ hỏi dò xung quanh',
    ],
    settings: [
      'Con hẻm nhỏ vắng người lúc sẩm tối, đèn cột điện vừa bật sáng và cửa sắt nhà đối diện đóng nửa cánh',
      'Góc khuất của nhà ga hoặc bãi gửi xe tầng hầm, tiếng vang bước chân rõ từng nhịp và không khí hơi lạnh',
      'Căn phòng làm việc hoặc tiệm sửa đồ nhỏ sắp đóng cửa, trên mặt bàn chỉ còn vài món dụng cụ và đèn bàn hắt sáng',
      'Quán trà đêm thưa khách bên bờ sông, gió thổi làm tấm bạt che hiên đập lạch cạch đều đặn',
    ],
    frictions: [
      'Một chi tiết nhỏ trong câu trả lời vừa buột miệng tự mâu thuẫn với mốc thời gian ghi trên vé gửi xe hoặc tin nhắn',
      'Người giữ manh mối cố tình đánh trống lảng và thu dọn đồ chuẩn bị rời đi ngay khi câu chuyện chạm đúng điểm nhạy cảm',
      'Âm thanh lạ từ phòng bên hoặc cuộc gọi đến loa ngoài vô tình tiết lộ sự có mặt của một người tưởng đã rời thành phố',
      'Đồ vật đang tìm thực chất đã đổi chủ sang tay người khác ngay trong sáng nay mà chưa ai kịp báo',
    ],
  },
  journey_incident: {
    causes: [
      'Chuyến tàu hoặc xe khách bị hoãn hơn hai tiếng do thời tiết xấu và sự cố kỹ thuật ở trạm trước',
      'Cả nhóm hoặc hai người đi nhầm tuyến do bảng chỉ dẫn vừa thay đổi, buộc phải xuống ở một ga trung chuyển lạ',
      'Xe hỏng vặt giữa đoạn đường vắng đúng lúc trời sẩm tối và sóng điện thoại chập chờn',
      'Một hành lý có móc khóa giống nhau bị lấy nhầm ở băng chuyền hoặc cốp xe từ chặng dừng trước',
    ],
    settings: [
      'Trạm dừng chân ven quốc lộ gió lùa mạnh, mái tôn kêu lộp độp dưới mưa nhẹ và mùi khói xe phả qua',
      'Toa tàu đêm thưa khách khi đèn chính đã hạ bớt độ sáng, ngoài cửa sổ chỉ thấy vệt đèn đường lướt qua',
      'Sảnh chờ sân bay hoặc bến phà vào rạng sáng, ghế kim loại lạnh và vài hành khách khác đang gục ngủ bên va li',
      'Quầy lễ tân nhà nghỉ bình dân gần bến xe, chủ nhà đang ghi sổ tay bằng cây bút bi cũ',
    ],
    frictions: [
      'Pin điện thoại của một người sắp cạn trong khi mã đặt chỗ hoặc số liên lạc người đón lại lưu trong máy đó',
      'Nhân viên điều phối thông báo chỉ còn một phương án di chuyển thay thế muộn hơn dự kiến và phải ghép chung tuyến',
      'Khi mở túi đồ để lấy áo khoác hoặc thuốc dự phòng, vật bên trong cho thấy chủ nhân thực sự của chiếc túi đang gặp rắc rối',
      'Một người lạ cùng chuyến đề nghị đổi chỗ hoặc đi nhờ đoạn ngắn với lý do nghe hợp lý nhưng thái độ lại vội vã khác thường',
    ],
  },
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (const ch of input) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  }
  return h >>> 0;
}

export function rollLogicalScenarioSeed(options?: {
  category?: ScenarioCategory;
  characterName?: string;
  characterTitle?: string;
  characterScenario?: string;
  entropy?: number;
}): string {
  const category = options?.category && options.category !== 'all' ? options.category : undefined;
  const keys: ReadonlyArray<Exclude<ScenarioCategory, 'all'>> = [
    'slice_of_life',
    'work_society',
    'tension_mystery',
    'journey_incident',
  ];
  const entropy = options?.entropy ?? Math.floor(Math.random() * 1_000_000_000);
  const seedStr = `${options?.characterName || ''}|${options?.characterTitle || ''}|${entropy}`;
  const h = hashSeed(seedStr);

  const chosenCategory = category ?? keys[h % keys.length];
  const pool = SCENARIO_POOLS[chosenCategory];

  const cause = pool.causes[hashSeed(`${h}:c`) % pool.causes.length];
  const setting = pool.settings[hashSeed(`${h}:s`) % pool.settings.length];
  const friction = pool.frictions[hashSeed(`${h}:f`) % pool.frictions.length];

  const charHint = options?.characterName?.trim()
    ? ` (gắn tự nhiên với thân thế và nếp sống của ${options.characterName.trim()}${options.characterTitle?.trim() ? ` — ${options.characterTitle.trim()}` : ''})`
    : '';

  return `Tiền đề trước cảnh: ${cause}${charHint}. Hiện trường: ${setting}. Vướng mắc mở: ${friction}.`;
}

export function buildLogicalScenarioStartMessage(
  rawSeed: string,
  options?: { category?: ScenarioCategory; characterName?: string },
): { cleanSeed: string; displayMessage: string } {
  const trimmed = String(rawSeed || '')
    .replace(/thế giới\s*(đời thực\s*)?hiện đại/gi, '')
    .trim();
  const cleanSeed =
    trimmed ||
    rollLogicalScenarioSeed({
      category: options?.category,
      characterName: options?.characterName,
    });

  const displayMessage = `[KHỞI TẠO TÌNH HUỐNG HỢP LOGIC & ĐỜI SỐNG SỐNG ĐỘNG]:
Khung tình huống: "${cleanSeed}"
*NGUYÊN TẮC DỰNG CẢNH NHÂN - QUẢ & ĐỜI THỰC:
1. TRỤC THỜI GIAN TRƯỚC - SAU RÕ RÀNG: Thiết lập nguyên nhân thực tế từ quá khứ gần đưa các nhân vật tới cùng không gian ngay lúc này (tránh trùng hợp gượng gạo), mở cảnh ngay giữa một việc đang diễn ra và gieo mầm hệ quả mở cho các lượt kế tiếp.
2. CHẤT LIỆU ĐỜI SỐNG TOÀN DIỆN: Bám sát thân thế, nghề nghiệp, túi tiền và phong tục trong Card; nếu Card chưa định sẵn nơi chốn thì tự chọn địa điểm và văn hóa phù hợp nhất thay vì mặc định khuôn quen. Lồng ghép tự nhiên thời tiết, trang phục nhân vật khác, đồ ăn thức uống, đồ vật có dấu thời gian và nhịp người qua lại.
3. TỰ CHỦ & KẾT THÚC MỞ: Giữ trọn quyền tự chủ của người chơi, không viết thay hành động hay suy nghĩ của họ. Triển khai văn xuôi đầy đặn (700–1.300+ từ), tuyệt đối không đặt câu hỏi chọn lựa kiểu A hay B và không kết thúc bằng câu hỏi.*`;

  return { cleanSeed, displayMessage };
}
