import { workspaceStorage } from './localDb.js';

export interface LiteraryStageItem {
  id: string;
  content: string;
  enabled: boolean;
  scope: 'global' | 'session';
  sessionId?: string;
  sessionTitle?: string;
  sourceMessageId?: string;
  createdAt: number;
  updatedAt: number;
}

export const LITERARY_STAGE_KEY = 'dayo_literary_stage_items';
export const LITERARY_STAGE_MAX_ITEMS = 50;
export const LITERARY_STAGE_MAX_CONTENT = 600;

let inMemoryStageRaw: string | null = null;

function createStageId(): string {
  return `stage_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeLiteraryStageItems(input: unknown): LiteraryStageItem[] {
  if (!Array.isArray(input)) return [];
  const clean: LiteraryStageItem[] = [];
  const seenIds = new Set<string>();
  const now = Date.now();

  for (const raw of input) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const item = raw as Partial<LiteraryStageItem>;
    const content = typeof item.content === 'string' ? item.content.trim().slice(0, LITERARY_STAGE_MAX_CONTENT) : '';
    if (!content) continue;

    let id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : createStageId();
    while (seenIds.has(id)) {
      id = `${id}_${seenIds.size}`;
    }
    seenIds.add(id);

    const scope: 'global' | 'session' = item.scope === 'session' ? 'session' : 'global';
    const sessionId = typeof item.sessionId === 'string' && item.sessionId.trim() ? item.sessionId.trim() : undefined;
    const sessionTitle = typeof item.sessionTitle === 'string' && item.sessionTitle.trim() ? item.sessionTitle.trim() : undefined;
    const sourceMessageId = typeof item.sourceMessageId === 'string' && item.sourceMessageId.trim() ? item.sourceMessageId.trim() : undefined;

    clean.push({
      id,
      content,
      enabled: item.enabled !== false,
      scope: scope === 'session' && !sessionId ? 'global' : scope,
      ...(sessionId ? { sessionId } : {}),
      ...(sessionTitle ? { sessionTitle } : {}),
      ...(sourceMessageId ? { sourceMessageId } : {}),
      createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt) ? item.createdAt : now,
      updatedAt: typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt) ? item.updatedAt : now,
    });

    if (clean.length >= LITERARY_STAGE_MAX_ITEMS) break;
  }

  return clean;
}

export function loadLiteraryStageItems(storage?: Pick<Storage, 'getItem'> | null): LiteraryStageItem[] {
  try {
    const raw = storage === undefined
      ? (inMemoryStageRaw ?? workspaceStorage?.getItem(LITERARY_STAGE_KEY) ?? null)
      : (storage?.getItem(LITERARY_STAGE_KEY) ?? null);
    if (!raw) return [];
    return sanitizeLiteraryStageItems(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveLiteraryStageItems(
  items: LiteraryStageItem[],
  storage?: Pick<Storage, 'setItem'> | null
): LiteraryStageItem[] {
  const clean = sanitizeLiteraryStageItems(items);
  try {
    const serialized = JSON.stringify(clean);
    if (storage === undefined) {
      inMemoryStageRaw = serialized;
    }
    (storage ?? workspaceStorage)?.setItem(LITERARY_STAGE_KEY, serialized);
  } catch {
    /* storage full or blocked: never break the chat */
  }
  return clean;
}

export function addLiteraryStageItem(
  draft: {
    content: string;
    scope?: 'global' | 'session';
    sessionId?: string | null;
    sessionTitle?: string;
    sourceMessageId?: string | null;
  },
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): LiteraryStageItem[] {
  const content = String(draft.content || '').trim().slice(0, LITERARY_STAGE_MAX_CONTENT);
  const current = loadLiteraryStageItems(storage);
  if (!content) return current;

  const now = Date.now();
  const scope: 'global' | 'session' = draft.scope === 'session' && draft.sessionId ? 'session' : 'global';
  const nextItem: LiteraryStageItem = {
    id: createStageId(),
    content,
    enabled: true,
    scope,
    ...(scope === 'session' && draft.sessionId ? { sessionId: draft.sessionId } : {}),
    ...(draft.sessionTitle ? { sessionTitle: draft.sessionTitle } : {}),
    ...(draft.sourceMessageId ? { sourceMessageId: draft.sourceMessageId } : {}),
    createdAt: now,
    updatedAt: now,
  };

  return saveLiteraryStageItems([...current, nextItem], storage);
}

export function updateLiteraryStageItem(
  id: string,
  patch: Partial<Pick<LiteraryStageItem, 'content' | 'enabled' | 'scope' | 'sessionId' | 'sessionTitle'>>,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): LiteraryStageItem[] {
  const current = loadLiteraryStageItems(storage);
  const now = Date.now();
  const next = current.map((item) => {
    if (item.id !== id) return item;
    const updatedContent = patch.content !== undefined
      ? patch.content.trim().slice(0, LITERARY_STAGE_MAX_CONTENT)
      : item.content;
    if (!updatedContent) return item;
    const nextScope = patch.scope ?? item.scope;
    const nextSessionId = patch.sessionId !== undefined ? patch.sessionId : item.sessionId;
    return {
      ...item,
      ...patch,
      content: updatedContent,
      scope: nextScope === 'session' && !nextSessionId ? 'global' : nextScope,
      updatedAt: now,
    };
  });
  return saveLiteraryStageItems(next, storage);
}

export function deleteLiteraryStageItem(
  id: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): LiteraryStageItem[] {
  const current = loadLiteraryStageItems(storage);
  return saveLiteraryStageItems(current.filter((item) => item.id !== id), storage);
}

export function moveLiteraryStageItem(
  id: string,
  direction: 'up' | 'down',
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): LiteraryStageItem[] {
  const current = loadLiteraryStageItems(storage);
  const index = current.findIndex((item) => item.id === id);
  if (index === -1) return current;
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= current.length) return current;
  const next = [...current];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return saveLiteraryStageItems(next, storage);
}

export function getActiveLiteraryStageTexts(
  items: readonly LiteraryStageItem[],
  activeSessionId?: string | null
): string[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const out: string[] = [];
  for (const item of items) {
    if (!item || item.enabled === false) continue;
    const text = typeof item.content === 'string' ? item.content.trim() : '';
    if (!text) continue;
    if (item.scope === 'session') {
      if (!activeSessionId || item.sessionId !== activeSessionId) continue;
    }
    out.push(text);
  }
  return out;
}
