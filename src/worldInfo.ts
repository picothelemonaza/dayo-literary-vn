/**
 * World Info, ported from SillyTavern in its smallest useful form: a lorebook whose entries
 * activate on keywords, and whose activation obeys timed effects measured in messages.
 *
 * Why this exists: the prompt already *asks* the model to slow down, and it still rushes.
 * A `delay` turns "do not introduce her yet" into arithmetic the engine enforces, and
 * `sticky` / `cooldown` make an element persist for N turns instead of vanishing after one.
 *
 * Text format (one entry per `[keys: ...]` block, blank lines allowed anywhere):
 *
 *   [keys: sương, rừng]
 *   delay: 4
 *   sticky: 3
 *   cooldown: 2
 *   Trời phủ sương tới thắt lưng. Không ai thấy đường xa hơn ba bước.
 *
 * `[always]` instead of `[keys: ...]` means the entry needs no keyword (still obeys timing).
 */

export interface WorldEntry {
  id: string;
  keys: string[];
  content: string;
  /** Messages that must already exist before the entry can activate. */
  delay: number;
  /** Messages the entry stays inserted after activation. */
  sticky: number;
  /** Messages the entry cannot reactivate after its sticky window ends. */
  cooldown: number;
}

export interface WorldEntryState {
  activeUntil: number;
  cooldownUntil: number;
}

export type WorldState = Record<string, WorldEntryState>;

export const LORE_MAX_ENTRIES = 40;
export const LORE_MAX_CONTENT = 800;
export const LORE_MAX_INJECTION = 2000;

const HEADER = /^\[(?:keys?|từ khoá|tu khoa)\s*:\s*(.*?)\]$/i;
const ALWAYS = /^\[(?:always|luôn)\s*\]$/i;
const TIMING = /^(delay|sticky|cooldown)\s*:\s*([0-9]{1,3})$/i;

function toCount(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.min(999, Math.round(n)) : 0;
}

/** Parse the human-edited lorebook text into entries. Unknown lines are content. */
export function parseLorebook(text: string): WorldEntry[] {
  const lines = String(text || '').split(/\r?\n/);
  const entries: WorldEntry[] = [];
  let current: WorldEntry | null = null;
  let body: string[] = [];
  let readingTiming = true;

  const flush = () => {
    if (!current) return;
    current.content = body.join('\n').trim().slice(0, LORE_MAX_CONTENT);
    if (current.content) entries.push(current);
    current = null;
    body = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const header = line.match(HEADER);
    const always = line.match(ALWAYS);

    if (header || always) {
      flush();
      current = {
        id: `e${entries.length}`,
        keys: header
          ? header[1]
              .split(',')
              .map((k) => k.trim().toLowerCase())
              .filter(Boolean)
              .slice(0, 12)
          : [],
        content: '',
        delay: 0,
        sticky: 0,
        cooldown: 0,
      };
      readingTiming = true;
      continue;
    }

    if (!current) continue;

    const timing = line.match(TIMING);
    if (readingTiming && timing) {
      const field = timing[1].toLowerCase() as 'delay' | 'sticky' | 'cooldown';
      current[field] = toCount(timing[2]);
      continue;
    }

    if (line) readingTiming = false;
    body.push(rawLine);
  }

  flush();
  return entries.slice(0, LORE_MAX_ENTRIES);
}

export interface LoreSelectionInput {
  entries: WorldEntry[];
  /** Recent conversation text to match keywords against, plus the player's new input. */
  scanText: string;
  /** How many messages the chat already holds (0 for a brand-new chat). */
  turnIndex: number;
  state: WorldState | undefined;
}

export interface LoreSelection {
  injections: string[];
  nextState: WorldState;
  activated: string[];
}

/**
 * Decide which entries are allowed into the prompt this turn and advance their timers.
 * Pure: the same input always yields the same output, so the caller can persist `nextState`.
 */
export function selectLoreEntries(input: LoreSelectionInput): LoreSelection {
  const { entries, scanText, turnIndex, state } = input;
  const haystack = String(scanText || '').toLowerCase();
  const previous = state && typeof state === 'object' ? state : {};
  const nextState: WorldState = {};
  const injections: string[] = [];
  const activated: string[] = [];
  let used = 0;

  for (const entry of entries) {
    const prev = previous[entry.id];
    const activeUntil = toCount(String(prev?.activeUntil ?? 0));
    const cooldownUntil = toCount(String(prev?.cooldownUntil ?? 0));
    const isActive = activeUntil > turnIndex;
    const onCooldown = !isActive && cooldownUntil > turnIndex;

    // Keep only timers that can still matter; expired ones are dropped so the session doc
    // does not accumulate dead keys forever.
    if (isActive) {
      nextState[entry.id] = { activeUntil, cooldownUntil };
    } else if (onCooldown) {
      nextState[entry.id] = { activeUntil: 0, cooldownUntil };
    }

    let admitted = isActive;
    if (!admitted && !onCooldown && turnIndex >= entry.delay) {
      admitted = entry.keys.length === 0 || entry.keys.some((key) => haystack.includes(key));
    }
    if (!admitted) continue;

    const text = entry.content.trim();
    if (!text) continue;
    if (used + text.length > LORE_MAX_INJECTION) continue;
    used += text.length;
    injections.push(text);
    activated.push(entry.id);

    if (!isActive && (entry.sticky > 0 || entry.cooldown > 0)) {
      // The activation turn already carries the entry; sticky counts the messages *after* it,
      // exactly like SillyTavern's timeline (activate on 1, sticky on 2-4, cooldown on 5-6).
      const activeUntil = turnIndex + entry.sticky + 1;
      nextState[entry.id] = {
        activeUntil,
        cooldownUntil: activeUntil + entry.cooldown,
      };
    }
  }

  return { injections, nextState, activated };
}

/** Render selected entries as the block that travels with the output contract. */
export function renderLoreInjection(injections: string[]): string {
  const items = (injections || []).map((t) => `- ${String(t).trim()}`).filter((t) => t.length > 2);
  if (items.length === 0) return '';
  return `\n\nBỐI CẢNH ĐANG ÁP DỤNG (chỉ dùng khi cảnh chạm tới; không kể lại như lời dẫn):\n${items.join('\n')}`;
}

/**
 * Clean up a model-written lorebook before it reaches the editor.
 *
 * Models wrap output in fences, add an introduction ("Here is your lorebook:") and sometimes
 * repeat the format reminder at the end. Anything before the first `[keys: ...]` is prose, and
 * prose inside a lorebook becomes content for the first entry, so it has to go.
 */
export function sanitizeGeneratedLore(raw: string): { lore: string; entries: number } {
  let text = String(raw || '').replace(/\r\n/g, '\n').trim();
  text = text
    .replace(/^```[a-z]*[ \t]*\n?/i, '')
    .replace(/\n?```[ \t]*$/, '')
    .trim();

  const first = text.search(/^\[(?:keys?|từ khoá|tu khoa|always|luôn)\s*[:\]]/im);
  if (first > 0) text = text.slice(first);

  text = text.slice(0, 8000).trim();
  return { lore: text, entries: parseLorebook(text).length };
}
