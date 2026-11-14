/**
 * Deterministic player-agency guard.
 *
 * Prompt rules reduce god-moding but never eliminate it (measured: 1/5 -> 3/5 across prompt
 * iterations, with a new artifact each time). This module is the non-model backstop: it flags the
 * two failure shapes that survive prompt tightening, using only the text the player actually wrote.
 *
 * It never rewrites prose. It reports, so the writer's output can be reviewed or regenerated.
 */

export type AgencyIssueKind = 'meta-narration' | 'player-body';

export interface AgencyIssue {
  kind: AgencyIssueKind;
  quote: string;
  reason: string;
}

const BODY_VERBS = [
  'chúi', 'ngã', 'vấp', 'loạng choạng', 'bước', 'quay đầu', 'ngoái', 'chạm', 'đụng',
  'nắm', 'níu', 'kéo', 'đẩy', 'siết', 'gồng', 'run', 'rùng mình', 'thở', 'nín thở',
  'nhíu mày', 'cắn môi', 'cúi', 'ngẩng', 'lùi', 'tiến', 'tựa', 'dựa', 'ôm', 'hôn',
  'vùng', 'giật', 'co người', 'ngồi', 'đứng dậy', 'quỳ', 'ngất',
];

const META_VERBS = ['chạm', 'đụng', 'kéo', 'đẩy', 'nắm', 'níu', 'giữ', 'ôm', 'hôn', 'vỗ', 'bế'];

const PLAYER_REFERENCES = ['cô', 'cậu', 'anh', 'chị', 'em', 'người chơi', 'bạn'];

// A player name right after one of these is an object of someone else's action, not the subject.
const OBJECT_MARKERS = ['trước', 'sau', 'cạnh', 'bên', 'phía', 'tới', 'với', 'về', 'khỏi', 'qua', 'dưới', 'trên'];

const NEGATION = /\b(không|chẳng|chưa|chả)\b/i;

function splitSentences(text: string): string[] {
  return String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFC')
    .replace(/[“”"'`’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Dialogue is not narration: a character saying "đừng ngồi dưới đất" is not the model moving the
 *  player. Stripped across the WHOLE reply, because a quote can open in one sentence and close in
 *  the next — splitting first left the opening half looking like narration. */
function withoutDialogue(text: string): string {
  let out = String(text || '')
    .replace(/“[^”]*”/g, ' ')
    .replace(/"[^"]*"/g, ' ')
    .replace(/«[^»]*»/g, ' ');
  // A quote left unpaired (still open at the end) is dialogue too: drop from that point on.
  const lastUnpaired = Math.max(out.lastIndexOf('“'), out.lastIndexOf('"'), out.lastIndexOf('«'));
  if (lastUnpaired !== -1) out = out.slice(0, lastUnpaired);
  return out;
}

function playerAliases(playerName: string): string[] {
  const name = String(playerName || '').trim();
  if (!name) return ['người chơi'];
  const parts = name.split(/\s+/).filter(Boolean);
  const aliases = new Set<string>([name]);
  if (parts.length > 1) {
    aliases.add(parts[parts.length - 1]);
    aliases.add(parts.slice(-2).join(' '));
  }
  return [...aliases].filter((a) => a.length >= 2);
}

/**
 * Meta-narration: the model narrates what it did NOT do to the player ("cậu không chạm vào cô").
 * Pure prohibition-checking like this breaks immersion and is deterministic to spot.
 */
export function findMetaNarration(prose: string): AgencyIssue[] {
  const issues: AgencyIssue[] = [];
  for (const sentence of splitSentences(withoutDialogue(prose))) {
    const s = normalize(sentence);
    if (!NEGATION.test(s)) continue;
    const hasMetaVerb = META_VERBS.some((v) => new RegExp(`\\b${v}\\b`).test(s));
    if (!hasMetaVerb) continue;
    const hasPlayerRef = PLAYER_REFERENCES.some((r) => new RegExp(`\\b${r}\\b`).test(s));
    if (!hasPlayerRef) continue;
    issues.push({
      kind: 'meta-narration',
      quote: sentence,
      reason: 'Kể việc mình KHÔNG làm với người chơi — phá không khí, đúng thứ luật cuối prompt cấm.',
    });
  }
  return issues;
}

/**
 * Player body: the sentence makes the player's name the subject of a body action that the player
 * never wrote this turn. Object position ("Cảnh Thần chắn trước Trúc Linh") is not flagged.
 */
export function findPlayerBodyActions(
  prose: string,
  playerName: string,
  playerMessage: string
): AgencyIssue[] {
  const issues: AgencyIssue[] = [];
  const userText = normalize(playerMessage);
  const aliases = playerAliases(playerName);

  for (const sentence of splitSentences(withoutDialogue(prose))) {
    const s = normalize(sentence);
    for (const alias of aliases) {
      const aliasNorm = normalize(alias);
      const at = s.indexOf(aliasNorm);
      if (at === -1) continue;

      const before = s.slice(Math.max(0, at - 24), at);
      const isObject = OBJECT_MARKERS.some((m) => new RegExp(`\\b${m}\\s*$`).test(before));
      if (isObject) continue;

      // Body verb must follow the name closely (subject-verb adjacency). A verb 80 chars later
      // usually belongs to another clause ("Cảnh Thần giữ lấy Trúc Linh, mắt cậu…"), which produced
      // three false positives for every real one.
      const after = s.slice(at + aliasNorm.length, at + aliasNorm.length + 16);
      const verb = BODY_VERBS.find((v) => new RegExp(`\\b${v}\\b`).test(after));
      if (!verb) continue;

      // "run rẩy", "chút run", "giọng run" describe a voice or an impression, not the player's body.
      const verbAt = after.indexOf(verb);
      const beforeVerb = after.slice(Math.max(0, verbAt - 14), verbAt);
      if (/(giọng|tiếng|chút|vẻ|nét|âm)\s*$/.test(beforeVerb)) continue;

      // If the player wrote this body action (or the verb at all), it is their own narration.
      if (userText.includes(verb)) continue;

      issues.push({
        kind: 'player-body',
        quote: sentence,
        reason: `Gán cử động "${verb}" cho người chơi mà tin nhắn của họ không có.`,
      });
      break;
    }
  }
  return issues;
}

export function findAgencyIssues(
  prose: string,
  playerName: string,
  playerMessage: string
): AgencyIssue[] {
  return [...findMetaNarration(prose), ...findPlayerBodyActions(prose, playerName, playerMessage)];
}