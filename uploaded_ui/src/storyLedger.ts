/**
 * storyLedger.ts — isolated structured narrative metadata.
 *
 * Pure module (zero dependencies, no side effects, no imports): a deterministic
 * bookkeeping layer for a *versioned* per-turn story state that is richer than
 * the existing `<note>` / `<world>` memory (see `storyMemory.ts`). It does NOT
 * touch `<thought>`, `<note>`, `<world>` or any other private/hidden tag, and it
 * never rewrites prose, mutates caller state, or calls an AI.
 *
 * Wire format (one or more per message, order significant):
 *   <story_state>{ "version": 1, "facts": [...], "events": [...],
 *                  "actors": [...], "locations": [...] }</story_state>
 *
 * Fact / event shape:
 *   { "text": string, "status": "confirmed"|"uncertain",
 *     "source": string, "knownBy"?: string[],
 *     "location"?: string (events only) }
 *
 * Actor shape:
 *   { "name": string, "presence": "present"|"absent",
 *     "location"?: string, "source"?: string, "status"?: "confirmed"|"uncertain" }
 *
 * Location shape:
 *   { "name": string, "status": "confirmed"|"uncertain", "source"?: string }
 *
 * `knownBy` semantics (never conflated, never an exclusive claim):
 *   - field absent  -> UNKNOWN who knows (we cannot say "nobody" and we never
 *                      infer "everyone/public").
 *   - `[]`          -> recorded scope is empty; still UNKNOWN who knows
 *                      (never "public/all").
 *   - `["Alice"]`   -> recorded holder(s); the list MAY BE INCOMPLETE, so it
 *                      must never be read as "only Alice knows".
 *
 * Guarantees
 * ----------
 * - Strict whitelist: only the keys above are read. Unknown keys, non-array
 *   collections, and non-string values are ignored (never coerced, never
 *   invented).
 * - Bounded: every string/array is capped (facts/events text, names to 80 code
 *   points, `knownBy` to a short list, collections to a fixed max). A tag body
 *   beyond a hard raw-size bound is dropped.
 * - Version gate: only `version: 1` (or absent) is accepted; any other version
 *   is ignored as "not understood".
 * - Malformed / unclosed tags are ignored; nothing is invented and nothing is
 *   erased ("blank no deletion").
 * - Deterministic merge: `mergeStoryStates` walks model/assistant message
 *   content strictly in the given (chronological) order; the latest
 *   well-formed entry for a key wins (last-write-wins). `knownBy` is REPLACED,
 *   never unioned, so knowledge is never merged across scopes or guessed into a
 *   global owner.
 * - Everything the model reports is treated as PROVISIONAL, never verified
 *   reality; `formatStoryStateForPrompt` states this explicitly and labels
 *   uncertain vs model-inferred items.
 * - `checkStoryConsistency` is read-only and conservative: it returns structured
 *   warnings, never mutates, never auto-corrects, never punishes.
 */

export const STORY_STATE_VERSION = 1;

export const MAX_FACTS = 40;
export const MAX_EVENTS = 40;
export const MAX_ACTORS = 20;
export const MAX_LOCATIONS = 20;
export const MAX_FACT_TEXT_LENGTH = 400;
export const MAX_EVENT_TEXT_LENGTH = 400;
export const MAX_NAME_LENGTH = 80;
export const MAX_SOURCE_LENGTH = 80;
export const MAX_LOCATION_LENGTH = 80;
export const MAX_KNOWNBY = 10;

const MAX_TAG_RAW_LENGTH = 200_000;
const MAX_TAGS_PER_TEXT = 128;

export type StoryConfidence = 'confirmed' | 'uncertain';
export type ActorPresence = 'present' | 'absent';

export interface StoryFact {
  text: string;
  status: StoryConfidence;
  source: string;
  /** undefined = unknown who knows; [] = nobody; [...] = exactly these. */
  knownBy?: string[];
}

export interface StoryEvent {
  text: string;
  status: StoryConfidence;
  source: string;
  knownBy?: string[];
  location: string;
}

export interface StoryActor {
  name: string;
  presence?: ActorPresence;
  location?: string;
  source?: string;
  status?: StoryConfidence;
}

export interface StoryLocation {
  name: string;
  status: StoryConfidence;
  source?: string;
}

export interface StoryState {
  version: number;
  facts: StoryFact[];
  events: StoryEvent[];
  actors: StoryActor[];
  locations: StoryLocation[];
}

/** One entry of the history passed to `mergeStoryStates`. */
export interface StoryHistoryMessage {
  role?: unknown;
  content?: unknown;
}

export type StoryWarningCode =
  | 'absent_actor_speaks'
  | 'actor_presence_conflict'
  | 'actor_location_changed';

export interface StoryConsistencyWarning {
  code: StoryWarningCode;
  message: string;
  severity: 'warning' | 'info';
  actor?: string;
  detail?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

const STORY_STATE_TAG_RE = /<story_state>([\s\S]*?)<\/story_state>/gi;

/** Reserved `source` tokens that mark a value as the model's own guess. */
const MODEL_SOURCES = new Set([
  'model',
  'model-inferred',
  'inferred',
  'narrator-inferred',
]);

const SPEECH_VERBS = [
  'said', 'says', 'replied', 'answered', 'asked', 'whispered', 'whisper',
  'nói', 'hỏi', 'đáp', 'trả lời', 'thì thầm', 'hét', 'la lên', 'cất tiếng', 'bảo', 'kể',
];

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Collapse all whitespace and trim. Used for both storage and keys. */
function trimText(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/** Cap to `max` Unicode code points (never splits a surrogate pair). */
function capCodePoints(value: string, max: number): string {
  if (value.length <= max) return value;
  return Array.from(value).slice(0, max).join('');
}

function capText(value: string, max: number): string {
  return capCodePoints(trimText(value), max);
}

/** Normalized dedup/comparison key. Never emitted as output text. */
function normalizeKey(value: string): string {
  return trimText(value).toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function createEmptyStoryState(): StoryState {
  return { version: STORY_STATE_VERSION, facts: [], events: [], actors: [], locations: [] };
}

// ---------------------------------------------------------------------------
// Tag extraction (strict parse, no coercion, no invention)
// ---------------------------------------------------------------------------

function parseNameArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const name = capText(asString(item), MAX_NAME_LENGTH);
    if (!name) continue;
    const key = normalizeKey(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= MAX_KNOWNBY) break;
  }
  return out;
}

/**
 * `knownBy` resolution: missing key or a non-array value is UNKNOWN (`undefined`),
 * an array (even empty) is an explicit scope. Non-string members are dropped.
 */
function knownByOf(r: Record<string, unknown>): string[] | undefined {
  if (!('knownBy' in r)) return undefined;
  if (!Array.isArray(r.knownBy)) return undefined;
  return parseNameArray(r.knownBy);
}

function confidenceOf(raw: unknown): StoryConfidence {
  return raw === 'confirmed' ? 'confirmed' : 'uncertain';
}

function parseFact(raw: unknown): StoryFact | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const text = capText(asString(r.text), MAX_FACT_TEXT_LENGTH);
  if (!text) return null;
  return {
    text,
    status: confidenceOf(r.status),
    source: capText(asString(r.source), MAX_SOURCE_LENGTH),
    knownBy: knownByOf(r),
  };
}

function parseEvent(raw: unknown): StoryEvent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const text = capText(asString(r.text), MAX_EVENT_TEXT_LENGTH);
  if (!text) return null;
  return {
    text,
    status: confidenceOf(r.status),
    source: capText(asString(r.source), MAX_SOURCE_LENGTH),
    knownBy: knownByOf(r),
    location: capText(asString(r.location), MAX_LOCATION_LENGTH),
  };
}

function parseActor(raw: unknown): StoryActor | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const name = capText(asString(r.name), MAX_NAME_LENGTH);
  if (!name) return null;
  const actor: StoryActor = { name };
  if (r.presence === 'present' || r.presence === 'absent') {
    actor.presence = r.presence;
  }
  const location = capText(asString(r.location), MAX_LOCATION_LENGTH);
  if (location) actor.location = location;
  const source = capText(asString(r.source), MAX_SOURCE_LENGTH);
  if (source) actor.source = source;
  if (r.status === 'confirmed' || r.status === 'uncertain') {
    actor.status = r.status;
  }
  return actor;
}

function parseLocation(raw: unknown): StoryLocation | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const name = capText(asString(r.name), MAX_LOCATION_LENGTH);
  if (!name) return null;
  const location: StoryLocation = { name, status: confidenceOf(r.status) };
  const source = capText(asString(r.source), MAX_SOURCE_LENGTH);
  if (source) location.source = source;
  return location;
}

/** Parse the inside of one `<story_state>` tag into a fresh delta state. */
function parseStateInner(inner: string): StoryState | null {
  let jsonText = trimText(inner);
  if (!jsonText) return null;

  // Strip a surrounding fenced ```json ... ``` block if present.
  if (jsonText.startsWith('```')) {
    jsonText = jsonText
      .replace(/^```[a-zA-Z]*[\r\n]+/, '')
      .replace(/```\s*$/, '')
      .trim();
  }
  if (!jsonText) return null;
  if (jsonText.length > MAX_TAG_RAW_LENGTH) {
    jsonText = jsonText.slice(0, MAX_TAG_RAW_LENGTH);
  }

  let obj: unknown;
  try {
    obj = JSON.parse(jsonText);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;

  const r = obj as Record<string, unknown>;

  // Version gate: unknown version = "not understood" -> ignore, never guess.
  if ('version' in r && r.version !== STORY_STATE_VERSION) return null;

  const state = createEmptyStoryState();
  if (Array.isArray(r.facts)) {
    for (const item of r.facts) {
      const parsed = parseFact(item);
      if (parsed) state.facts.push(parsed);
    }
  }
  if (Array.isArray(r.events)) {
    for (const item of r.events) {
      const parsed = parseEvent(item);
      if (parsed) state.events.push(parsed);
    }
  }
  if (Array.isArray(r.actors)) {
    for (const item of r.actors) {
      const parsed = parseActor(item);
      if (parsed) state.actors.push(parsed);
    }
  }
  if (Array.isArray(r.locations)) {
    for (const item of r.locations) {
      const parsed = parseLocation(item);
      if (parsed) state.locations.push(parsed);
    }
  }
  return state;
}

// ---------------------------------------------------------------------------
// Deterministic merge (last write wins, no cross-scope merging)
// ---------------------------------------------------------------------------

function capList<T>(list: T[], max: number): void {
  while (list.length > max) list.shift();
}

function upsertFact(list: StoryFact[], fact: StoryFact): void {
  const key = normalizeKey(fact.text);
  const idx = list.findIndex((f) => normalizeKey(f.text) === key);
  if (idx === -1) {
    list.push(fact);
    return;
  }
  const existing = list[idx];
  const merged: StoryFact = { ...fact };
  // Absent knownBy in a later update must not erase an established scope.
  if (fact.knownBy === undefined) merged.knownBy = existing.knownBy;
  list.splice(idx, 1);
  list.push(merged);
}

function upsertEvent(list: StoryEvent[], event: StoryEvent): void {
  const key = normalizeKey(event.text);
  const idx = list.findIndex((e) => normalizeKey(e.text) === key);
  if (idx === -1) {
    list.push(event);
    return;
  }
  const existing = list[idx];
  const merged: StoryEvent = { ...event };
  if (event.knownBy === undefined) merged.knownBy = existing.knownBy;
  list.splice(idx, 1);
  list.push(merged);
}

function upsertActor(list: StoryActor[], actor: StoryActor): void {
  const key = normalizeKey(actor.name);
  const idx = list.findIndex((a) => normalizeKey(a.name) === key);
  if (idx === -1) {
    list.push({ ...actor });
    return;
  }
  const existing = list[idx];
  const merged: StoryActor = { ...existing };
  if (actor.presence) merged.presence = actor.presence;
  if (actor.location) merged.location = actor.location;
  if (actor.source) merged.source = actor.source;
  if (actor.status) merged.status = actor.status;
  list.splice(idx, 1);
  list.push(merged);
}

function upsertLocation(list: StoryLocation[], location: StoryLocation): void {
  const key = normalizeKey(location.name);
  const idx = list.findIndex((l) => normalizeKey(l.name) === key);
  if (idx === -1) {
    list.push({ ...location });
    return;
  }
  const existing = list[idx];
  const merged: StoryLocation = { ...existing };
  merged.status = location.status;
  if (location.source) merged.source = location.source;
  list.splice(idx, 1);
  list.push(merged);
}

function mergeInPlace(target: StoryState, delta: StoryState): void {
  target.version = STORY_STATE_VERSION;
  for (const f of delta.facts) upsertFact(target.facts, f);
  for (const e of delta.events) upsertEvent(target.events, e);
  for (const a of delta.actors) upsertActor(target.actors, a);
  for (const l of delta.locations) upsertLocation(target.locations, l);
  capList(target.facts, MAX_FACTS);
  capList(target.events, MAX_EVENTS);
  capList(target.actors, MAX_ACTORS);
  capList(target.locations, MAX_LOCATIONS);
}

function cloneState(state: StoryState): StoryState {
  return {
    version: state.version,
    facts: state.facts.map((f) => ({ ...f, knownBy: f.knownBy ? [...f.knownBy] : f.knownBy })),
    events: state.events.map((e) => ({ ...e, knownBy: e.knownBy ? [...e.knownBy] : e.knownBy })),
    actors: state.actors.map((a) => ({ ...a })),
    locations: state.locations.map((l) => ({ ...l })),
  };
}

// ---------------------------------------------------------------------------
// Public extraction / merge API
// ---------------------------------------------------------------------------

export { createEmptyStoryState };

/**
 * Extract every well-formed `<story_state>` tag from `text` and merge them, in
 * document order, into a fresh state. Returns an empty state when there are no
 * accepted tags. Never throws.
 */
export function extractStoryState(text: unknown): StoryState {
  const raw = typeof text === 'string' ? text : '';
  if (!raw) return createEmptyStoryState();

  const state = createEmptyStoryState();
  let count = 0;
  for (const match of raw.matchAll(STORY_STATE_TAG_RE)) {
    if (count >= MAX_TAGS_PER_TEXT) break;
    count += 1;
    const delta = parseStateInner(match[1] || '');
    if (delta) mergeInPlace(state, delta);
  }
  return state;
}

/** The content of an entry is ingested only from model/assistant turns. */
function modelContentOf(entry: unknown): string {
  if (typeof entry === 'string') return entry;
  if (entry && typeof entry === 'object') {
    const rec = entry as StoryHistoryMessage;
    const role = typeof rec.role === 'string' ? rec.role.trim().toLowerCase() : '';
    // Only the AI's own turns are merged; user/system turns are skipped.
    if (role && role !== 'model' && role !== 'assistant') return '';
    if (typeof rec.content === 'string') return rec.content;
  }
  return '';
}

/**
 * Deterministically merge the story state encoded in an ordered list of visible
 * messages. Each entry is `{ role, content }` or a plain string; only `model` /
 * `assistant` turns are ingested. Order is significant (pass chronological) and
 * fully deterministic; later well-formed updates win.
 */
export function mergeStoryStates(history?: ReadonlyArray<unknown> | null): StoryState {
  const state = createEmptyStoryState();
  if (!history) return state;
  for (const entry of history) {
    const content = modelContentOf(entry);
    if (!content) continue;
    mergeInPlace(state, extractStoryState(content));
  }
  return state;
}

/** Merge two states into a NEW state (inputs are never mutated). */
export function mergeStoryState(
  base: StoryState | null | undefined,
  incoming: StoryState | null | undefined
): StoryState {
  const result = base ? cloneState(base) : createEmptyStoryState();
  if (incoming) mergeInPlace(result, incoming);
  return result;
}

// ---------------------------------------------------------------------------
// Prompt formatting (labels uncertainty + knowledge boundaries)
// ---------------------------------------------------------------------------

function confidenceLabel(status: StoryConfidence, source: string): string {
  if (MODEL_SOURCES.has(normalizeKey(source))) return 'SUY ĐOÁN MÔ HÌNH';
  // Everything is model-reported, so "confirmed" is "recorded", never "verified".
  return status === 'confirmed' ? 'GHI NHẬN' : 'CHƯA CHẮC CHẮN';
}

function knownByLabel(knownBy: string[] | undefined): string {
  // Absent or empty scope is always UNKNOWN who knows — never "public/all",
  // never "nobody".
  if (!knownBy || knownBy.length === 0) return '(chưa rõ ai biết)';
  // A non-empty list is a *recorded* holder list that may be incomplete; it is
  // never an exclusive claim.
  return `(ghi nhận người biết: ${knownBy.join(', ')}; danh sách có thể thiếu)`;
}

function formatFactLine(
  text: string,
  status: StoryConfidence,
  source: string,
  knownBy: string[] | undefined,
  location: string
): string {
  const parts: string[] = [`[${confidenceLabel(status, source)}]`, text];
  if (location) parts.push(`(tại: ${location})`);
  if (source) parts.push(`(nguồn: ${source})`);
  parts.push(knownByLabel(knownBy));
  return parts.join(' ');
}

/**
 * Render a state as a compact, deterministic Vietnamese block that a prompt can
 * embed. The whole block is marked provisional (model-reported, never verified
 * reality): confirmed items are labelled `GHI NHẬN` (not "established fact"),
 * uncertain items `CHƯA CHẮC CHẮN`, model guesses `SUY ĐOÁN MÔ HÌNH`. Knowledge
 * scoping never claims exclusivity or publicity — a non-empty `knownBy` becomes
 * `(ghi nhận người biết: …; danh sách có thể thiếu)` and an empty/absent scope
 * becomes `(chưa rõ ai biết)`.
 */
export function formatStoryStateForPrompt(state: StoryState | null | undefined): string {
  const st = state ?? createEmptyStoryState();
  const lines: string[] = [];

  const hasAny =
    st.events.length > 0 || st.facts.length > 0 || st.actors.length > 0 || st.locations.length > 0;
  if (!hasAny) return '';

  lines.push(
    'TRẠNG THÁI TRUYỆN (tạm thời, do mô hình ghi nhận từ diễn biến — không phải sự thật đã xác minh, không phải kịch bản bắt buộc):'
  );

  if (st.events.length) {
    lines.push('Sự kiện:');
    for (const e of st.events) {
      lines.push(`- ${formatFactLine(e.text, e.status, e.source, e.knownBy, e.location)}`);
    }
  }
  if (st.facts.length) {
    lines.push('Dữ kiện do mô hình ghi nhận:');
    for (const f of st.facts) {
      lines.push(`- ${formatFactLine(f.text, f.status, f.source, f.knownBy, '')}`);
    }
  }
  if (st.actors.length) {
    lines.push('Nhân vật & hiện diện:');
    for (const a of st.actors) {
      const label = MODEL_SOURCES.has(normalizeKey(a.source ?? ''))
        ? '[SUY ĐOÁN MÔ HÌNH] '
        : a.status === 'uncertain'
          ? '[CHƯA CHẮC CHẮN] '
          : '';
      const parts = [label + a.name];
      if (a.presence === 'present') parts.push('có mặt');
      else if (a.presence === 'absent') parts.push('vắng mặt');
      if (a.location) parts.push(`(nơi: ${a.location})`);
      if (a.source) parts.push(`[nguồn: ${a.source}]`);
      lines.push(`- ${parts.join(' ').trim()}`);
    }
  }
  if (st.locations.length) {
    lines.push('Địa điểm:');
    for (const l of st.locations) {
      const label =
        l.status === 'confirmed' && !MODEL_SOURCES.has(normalizeKey(l.source ?? ''))
          ? ''
          : `[${confidenceLabel(l.status, l.source ?? '')}] `;
      const source = l.source ? ` [nguồn: ${l.source}]` : '';
      lines.push(`- ${label}${l.name}${source}`);
    }
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Consistency checks (read-only, conservative warnings)
// ---------------------------------------------------------------------------

function isExplicitSpeakerLine(line: string, name: string): boolean {
  const esc = escapeRegExp(name);
  // Script / chat form: "Name: ..."
  const scriptRe = new RegExp(`^${esc}\\s*:`, 'i');
  if (scriptRe.test(line)) return true;
  // Quoting form: "Name said/nói \"..." with the quote/colon directly after the verb.
  const verbs = SPEECH_VERBS.join('|');
  const quoteRe = new RegExp(`^${esc}\\s+(?:${verbs})\\b\\s*[:'"“”]`, 'i');
  return quoteRe.test(line);
}

function findExplicitSpeakers(text: string, names: readonly string[]): Set<string> {
  const found = new Set<string>();
  const cleaned = text.replace(/<story_state>[\s\S]*?<\/story_state>/gi, ' ');
  const lines = cleaned.split(/\r?\n/);
  for (const rawName of names) {
    const name = trimText(rawName);
    if (!name) continue;
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (isExplicitSpeakerLine(line, name)) {
        found.add(normalizeKey(name));
        break;
      }
    }
  }
  return found;
}

const PRESENCE_LABEL: Record<ActorPresence, string> = {
  present: 'có mặt',
  absent: 'vắng mặt',
};

/**
 * Read-only, conservative consistency audit of an incoming `text` against the
 * accumulated `state`. Returns structured warnings; it never changes state and
 * never rewrites/corrects anything. Flagging is deliberately conservative to
 * avoid false destructive decisions (e.g. narration or an ambiguous line is not
 * treated as a character speaking).
 */
export function checkStoryConsistency(
  text: unknown,
  state: StoryState | null | undefined
): StoryConsistencyWarning[] {
  const raw = typeof text === 'string' ? text : '';
  const st = state ?? createEmptyStoryState();
  const incoming = raw ? extractStoryState(raw) : createEmptyStoryState();
  const warnings: StoryConsistencyWarning[] = [];

  const statePresence = new Map<string, ActorPresence>();
  const stateLocation = new Map<string, string>();
  for (const a of st.actors) {
    const key = normalizeKey(a.name);
    if (a.presence) statePresence.set(key, a.presence);
    if (a.location) stateLocation.set(key, a.location);
  }

  // 1. Presence flip: a character entering/leaving is a legitimate story event,
  //    not a contradiction. Reported as an informational note only.
  for (const inc of incoming.actors) {
    if (!inc.presence) continue;
    const prev = statePresence.get(normalizeKey(inc.name));
    if (prev != null && prev !== inc.presence) {
      warnings.push({
        code: 'actor_presence_conflict',
        severity: 'info',
        actor: inc.name,
        message:
          `Ghi nhận thay đổi hiện diện: "${inc.name}" từ ${PRESENCE_LABEL[prev]} ` +
          `sang ${PRESENCE_LABEL[inc.presence]}.`,
        detail: { previous: prev, incoming: inc.presence },
      });
    }
  }

  // 2. Explicit location change (informational note, not an error).
  for (const inc of incoming.actors) {
    if (!inc.location) continue;
    const prev = stateLocation.get(normalizeKey(inc.name));
    if (prev != null && normalizeKey(prev) !== normalizeKey(inc.location)) {
      warnings.push({
        code: 'actor_location_changed',
        severity: 'info',
        actor: inc.name,
        message: `"${inc.name}" được ghi chuyển vị trí từ "${prev}" sang "${inc.location}".`,
        detail: { previous: prev, incoming: inc.location },
      });
    }
  }

  // 3. An explicitly-absent character speaking, only when the attribution is
  //    syntactically unambiguous.
  const finalPresence = new Map<string, { name: string; presence: ActorPresence }>();
  for (const a of st.actors) {
    if (a.presence) finalPresence.set(normalizeKey(a.name), { name: a.name, presence: a.presence });
  }
  for (const inc of incoming.actors) {
    if (inc.presence) finalPresence.set(normalizeKey(inc.name), { name: inc.name, presence: inc.presence });
  }
  const absentNames = [...finalPresence.values()]
    .filter((v) => v.presence === 'absent')
    .map((v) => v.name);
  if (absentNames.length) {
    const speakers = findExplicitSpeakers(raw, absentNames);
    for (const name of absentNames) {
      if (speakers.has(normalizeKey(name))) {
        warnings.push({
          code: 'absent_actor_speaks',
          severity: 'warning',
          actor: name,
          message:
            `"${name}" đang được ghi là vắng mặt nhưng có thể đang được cho là phát ngôn ` +
            `trong đoạn này — cần đối chiếu ngữ cảnh (có thể là thuật lại/radio), không chắc chắn.`,
        });
      }
    }
  }

  return warnings;
}
