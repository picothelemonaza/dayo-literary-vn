/**
 * Custom stopping strings, ported from SillyTavern.
 *
 * The player-agency guard catches a model that writes the player's turn, but only *after* the
 * whole reply has been generated — and the corrective pass costs another full turn. A stop
 * sequence ends generation at the exact line where the model starts speaking for the player,
 * so most of those violations never reach the guard at all.
 *
 * Only line-starting labels are used. A bare `Nam:` appears inside ordinary Vietnamese prose
 * ("cô ấy nói với Nam: ..."), so matching it anywhere would truncate legitimate replies.
 */

const MAX_STOPS = 4;

export function buildStopSequences(personaName?: string, characterNames: string[] = []): string[] {
  const player = String(personaName || '').trim();
  // The narrator sometimes switches to a neutral third-person label for the player, so that
  // one is always present and cannot be crowded out by the persona variants.
  const out: string[] = [`\nNgười chơi:`];

  if (player.length >= 2 && player.length <= 40) {
    for (const variant of [`\n${player}:`, `\n**${player}:**`, `\n${player} (`, `\n*${player}*`]) {
      if (out.length >= MAX_STOPS) break;
      if (!out.includes(variant)) out.push(variant);
    }
  }

  // The stop list must never mention the characters: they are supposed to speak.
  const blocked = new Set(characterNames.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean));
  return out.filter((seq) => {
    const label = seq.replace(/[\n*()]/g, '').replace(/:$/, '').trim().toLowerCase();
    return !blocked.has(label);
  });
}
