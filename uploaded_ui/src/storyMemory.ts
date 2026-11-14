/**
 * Story memory helpers.
 *
 * The roleplay model may emit two kinds of structured metadata inline with the
 * story prose (instructed by the prompt core):
 *   - <note>...</note>            -> a durable memory note (may carry "Name:" attribution)
 *   - <world>{...json...}</world> -> the current world state
 *
 * These helpers extract that metadata from the raw response, apply strict
 * length/whitelist bounds, and merge it into the persistent session fields
 * (`narrativeMemory`, `currentWorld`) without ever erasing existing state on
 * malformed or empty input. Hidden reasoning (`<thought>`) is never touched.
 */

export interface StoryWorldState {
  currentLocation?: string;
  currentTime?: string;
  weather?: string;
  atmosphere?: string;
}

export interface StoryMetadata {
  notes: string[];
  world: StoryWorldState;
}

export const MAX_NOTES = 10;
export const MAX_NOTE_LENGTH = 500;
export const MAX_WORLD_VALUE_LENGTH = 500;
export const MAX_NARRATIVE_MEMORY = 40;
export const MAX_MEMORY_ITEM_LENGTH = 1000;

/** Only these keys may ever enter the persisted world map. */
const WORLD_KEYS: Array<keyof StoryWorldState> = [
  'currentLocation',
  'currentTime',
  'weather',
  'atmosphere',
];

const NOTE_TAG_RE = /<note>([\s\S]*?)<\/note>/gi;
const WORLD_TAG_RE = /<world>([\s\S]*?)<\/world>/gi;
// Legacy alias kept for backwards compatibility with older model output.
const WORLD_STATE_TAG_RE = /<world_state>([\s\S]*?)<\/world_state>/gi;

function trimText(value: string): string {
  return String(value || '').trim();
}

function capText(value: string, maxLength: number): string {
  return trimText(value).slice(0, maxLength);
}

/** Normalized dedup key: collapse whitespace + lowercase, never used as output. */
function normalizeKey(value: string): string {
  return trimText(value).replace(/\s+/g, ' ').toLowerCase();
}

function extractNotes(raw: string): string[] {
  const notes: string[] = [];
  for (const match of raw.matchAll(NOTE_TAG_RE)) {
    const note = trimText(match[1] || '');
    if (!note) continue;
    notes.push(note.slice(0, MAX_NOTE_LENGTH));
    if (notes.length >= MAX_NOTES) break;
  }
  return notes;
}

function parseWorldFromText(inner: string): StoryWorldState {
  const trimmed = trimText(inner);
  if (!trimmed) return {};

  let jsonText = trimmed;
  if (jsonText.startsWith('```')) {
    jsonText = jsonText
      .replace(/^```[a-zA-Z]*[\r\n]+/, '')
      .replace(/```\s*$/, '')
      .trim();
  }

  let obj: unknown;
  try {
    obj = JSON.parse(jsonText);
  } catch {
    return {};
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};

  const world: StoryWorldState = {};
  const record = obj as Record<string, unknown>;
  for (const key of WORLD_KEYS) {
    const rawValue = record[key];
    // Strict string whitelist: only genuine strings may enter the world map.
    // Numeric / object / null / boolean values are ignored, never coerced.
    if (typeof rawValue !== 'string') continue;
    const value = rawValue.replace(/\s+/g, ' ').trim().slice(0, MAX_WORLD_VALUE_LENGTH);
    if (value) world[key] = value;
  }
  return world;
}

function extractWorld(raw: string): StoryWorldState {
  // Merge across every world tag so partial snapshots accumulate their keys
  // (a later tag overrides only the keys it explicitly provides).
  const world: StoryWorldState = {};
  for (const match of raw.matchAll(WORLD_STATE_TAG_RE)) {
    Object.assign(world, parseWorldFromText(match[1] || ''));
  }
  for (const match of raw.matchAll(WORLD_TAG_RE)) {
    Object.assign(world, parseWorldFromText(match[1] || ''));
  }
  return world;
}

/**
 * Extract note memory and world state from a raw model response.
 * Malformed/absent tags simply yield empty results; nothing tries to read
 * hidden reasoning out of the stream.
 */
export function extractStoryMetadata(raw: string): StoryMetadata {
  const text = typeof raw === 'string' ? raw : '';
  if (!text) return { notes: [], world: {} };
  return {
    notes: extractNotes(text),
    world: extractWorld(text),
  };
}

export interface MemoryMergeOptions {
  maxItems?: number;
  maxItemLength?: number;
}

function reduceItems(
  items: Array<unknown>,
  dropKeys: ReadonlySet<string>,
  maxItemLength: number,
  maxItems: number
): string[] {
  const order: string[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    if (item == null) continue;
    const capped = capText(String(item), maxItemLength);
    if (!capped) continue;
    const key = normalizeKey(capped);
    if (dropKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    order.push(capped);
  }

  return order.slice(-maxItems);
}

/**
 * Merge existing and newly discovered memory notes:
 *  - trim, skip empties, cap each item to `maxItemLength`
 *  - de-duplicate on a normalized key (whitespace + case) while preserving the
 *    original text (including any "Name:" attribution)
 *  - retain the most recent `maxItems` notes
 */
export function mergeMemoryItems(
  existing: string[] | undefined | null,
  incoming: string[] | undefined | null,
  options: MemoryMergeOptions = {}
): string[] {
  const maxItems = options.maxItems ?? MAX_NARRATIVE_MEMORY;
  const maxItemLength = options.maxItemLength ?? MAX_MEMORY_ITEM_LENGTH;

  const base = Array.isArray(existing) ? existing : [];
  const added = Array.isArray(incoming) ? incoming : [];

  return reduceItems([...base, ...added], new Set(), maxItemLength, maxItems);
}

/**
 * Remove specific notes from the stored memory (matched by normalized key),
 * preserving order, dedup and bounds. Used to drop metadata contributed by an
 * abandoned model variant on regenerate so stale facts are not persisted.
 */
export function removeMemoryItems(
  existing: string[] | undefined | null,
  toRemove: string[] | undefined | null,
  options: MemoryMergeOptions = {}
): string[] {
  const maxItems = options.maxItems ?? MAX_NARRATIVE_MEMORY;
  const maxItemLength = options.maxItemLength ?? MAX_MEMORY_ITEM_LENGTH;

  const dropKeys = new Set<string>();
  for (const item of (Array.isArray(toRemove) ? toRemove : [])) {
    if (item == null) continue;
    const capped = capText(String(item), maxItemLength);
    if (!capped) continue;
    dropKeys.add(normalizeKey(capped));
  }

  return reduceItems(Array.isArray(existing) ? existing : [], dropKeys, maxItemLength, maxItems);
}

/**
 * Merge an incoming world snapshot over the existing one. Only keys the model
 * actually provided are overwritten (partial update); an empty incoming world
 * leaves the existing state untouched and returns `undefined` when nothing
 * meaningful remains.
 */
export function mergeWorld(
  existing?: StoryWorldState | null,
  incoming?: StoryWorldState | null
): StoryWorldState | undefined {
  const merged: StoryWorldState = {};
  for (const key of WORLD_KEYS) {
    const incomingValue = incoming?.[key];
    if (incomingValue != null && trimText(String(incomingValue))) {
      merged[key] = trimText(String(incomingValue)).replace(/\s+/g, ' ').slice(0, MAX_WORLD_VALUE_LENGTH);
    } else {
      const existingValue = existing?.[key];
      if (existingValue != null && trimText(String(existingValue))) {
        merged[key] = trimText(String(existingValue)).replace(/\s+/g, ' ').slice(0, MAX_WORLD_VALUE_LENGTH);
      }
    }
  }
  return Object.keys(merged).length > 0 ? merged : undefined;
}