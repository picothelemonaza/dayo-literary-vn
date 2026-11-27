/**
 * Passive-ending detector.
 *
 * The reported failure is a reply that freezes the scene once everything is already done ("the car
 * is loaded, nobody has anything left to do, and the narrator turns to look at the player and
 * waits"). Prompt wording only moved this 1 → 0 in 3 samples, so the app gets a hard backstop:
 * when the tail of a reply is a waiting beat, one continuation is requested instead of shipping it.
 */

const TAIL_WORDS = 90;

const WAITING = [
  /(?:chờ|đợi)\s+(?:xem|để xem|một lời|một câu|câu trả lời|phản ứng|tín hiệu từ)/iu,
  /nhìn\s+(?:sang|cô ấy|anh ấy|bạn|người chơi)[^.!?]{0,40}(?:chờ|xem|đợi)/iu,
  /(?:cả hai|tất cả|không ai|mọi người)[^.!?]{0,30}(?:chờ|đợi|im lặng|nhìn nhau)/iu,
  /giữ nguyên tư thế/iu,
  /(?:ngồi|đứng)\s+im(?:\s|,|\.|$)/iu,
];

export function tailOf(prose: string, words = TAIL_WORDS): string {
  const parts = String(prose || '').trim().split(/\s+/);
  return parts.slice(-words).join(' ');
}

/** True when the reply ends by waiting for the player or ends directly on a question instead of an open scene beat. */
export function needsForwardNudge(prose: string): boolean {
  const trimmed = String(prose || '').trim();
  if (!trimmed) return false;
  // Ending directly on a question mark violates Dayo's open-ending rule; nudge a closing action/scene beat.
  if (/[?？][”"»'’*\s]*$/u.test(trimmed)) return true;
  const tail = tailOf(trimmed);
  if (!tail) return false;
  // An earlier spoken quote followed by non-waiting action stays untouched.
  if (/[?？"“”«»]/u.test(tail)) return false;
  return WAITING.some((pattern) => pattern.test(tail));
}

/** Instruction used for that single extra pass. */
export const FORWARD_NUDGE_INSTRUCTION =
  'Xem điểm dừng vừa rồi trong ngữ cảnh: nếu phần cuối đang dừng ở một câu hỏi hoặc nhịp đứng chờ thụ động, hãy viết nối thêm 1–2 câu hành động thực tế của nhân vật hoặc chuyển động của hiện trường để khép lại bằng một kết thúc mở tự nhiên (nếu đã là kết thúc mở hợp cảnh thì giữ điểm dừng). Không đặt câu hỏi chọn lựa kiểu A hay B cho người chơi, không kết thúc bằng câu hỏi, không ép phương tiện chuyển bánh hay cuộc trò chuyện kết thúc sớm. Không tóm tắt, không viết thay lời, suy nghĩ, cảm xúc hay hành động của người chơi. Kết thúc bằng khối <story_state> như hợp đồng đầu ra.';
