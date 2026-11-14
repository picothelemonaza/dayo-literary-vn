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

/** True when the reply ends by waiting for the player instead of moving the scene. */
export function needsForwardNudge(prose: string): boolean {
  const tail = tailOf(prose);
  if (!tail) return false;
  // A question, offer or disclosure needs room for the player to answer. A regex
  // cannot establish that this interaction is finished; do not auto-advance it.
  if (/[?？"“”«»]/u.test(tail)) return false;
  return WAITING.some((pattern) => pattern.test(tail));
}

/** Instruction used for that single extra pass. */
export const FORWARD_NUDGE_INSTRUCTION =
  'Xem điểm dừng vừa rồi trong ngữ cảnh: nếu đang có câu hỏi, đề nghị, tiết lộ hoặc lựa chọn cần người chơi đáp lại thì giữ điểm dừng, không thêm biến cố hay chuyển cảnh. Chỉ khi cảnh thực sự lặp lại mà chưa có tương tác có ý nghĩa, tiếp nối ngắn bằng lời nói, hành động hoặc hệ quả hợp mục tiêu của nhân vật. Không ép phương tiện chuyển bánh, nhân vật rời đi hay cuộc trò chuyện kết thúc. Không tóm tắt, không viết thay lời, suy nghĩ, cảm xúc hay hành động của người chơi. Kết thúc bằng khối <story_state> như hợp đồng đầu ra.';
