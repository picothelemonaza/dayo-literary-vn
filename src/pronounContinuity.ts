import type { StoryPronounEntry } from './storyLedger.js';

export interface PronounContinuityMessage {
  role: string;
  content: string;
}

export interface PronounSnapshot {
  playerNarratorRef?: string;
  playerToChar?: { self?: string; address?: string };
  charToPlayer?: { charName?: string; self?: string; address?: string };
  narratorByChar: Array<{ name: string; pronoun: string }>;
  ledgerEntries: StoryPronounEntry[];
  antiMirrorRules: string[];
}

const BLOCK_TAG_RE = /<(story_state|world|note|thought)>[\s\S]*?<\/\1>/gi;
const QUOTE_SPAN_RE = /["“]([^"”]{1,320})["”]/g;

function stripMetadata(text: string): string {
  return String(text || '').replace(BLOCK_TAG_RE, ' ');
}

function stripQuotes(text: string): string {
  return String(text || '').replace(QUOTE_SPAN_RE, ' ');
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isSeedOrSystemPromptMessage(text: string): boolean {
  const trimmed = String(text || '').trim();
  return (
    trimmed.startsWith('[SCENARIO START') ||
    trimmed.startsWith('[KHỞI TẠO') ||
    trimmed.startsWith('Respond to the latest request')
  );
}

const COMPOUND_FOLLOWERS: Record<string, string> = {
  anh: '(?:ấy|ta|trai|em|hùng|sáng|tuấn|minh|linh)',
  cô: '(?:ấy|ta|gái|đơn|lập|giáo|nương|đọng|độc)',
  em: '(?:ấy|gái|trai|út)',
  chị: '(?:ấy|em|gái)',
  cậu: '(?:ấy|ta|bé|nhỏ|ấm)',
  ông: '(?:ấy|ta|trời|lão|chủ|già)',
  bà: '(?:ấy|ta|lão|chủ|già)',
  chú: '(?:ấy|ta|ý|trọng|mục|tâm)',
  bác: '(?:ấy|ta|sĩ|học)',
  con: '(?:người|đường|dao|mắt|mèo|chó|cá|chim|sông|hẻm|phố|số|chữ|cái|trai|gái|nhỏ|lớn|tim|tạo|mồi)',
  bạn: '(?:bè|học|thân|đời|đọc|gái|trai|hàng)',
};

function wordBoundaryTokenPattern(token: string): string {
  const lower = token.toLowerCase();
  const follower = COMPOUND_FOLLOWERS[lower];
  const negFollow = follower ? `(?!\\s+${follower}(?![\\p{L}]))` : '';
  return `(?<![\\p{L}])${escapeRegExp(lower)}${negFollow}(?![\\p{L}])`;
}

const VALIDATED_PAIR_RULES: ReadonlyArray<{ self: string; address: string }> = [
  { self: 'em', address: 'anh' },
  { self: 'em', address: 'chị' },
  { self: 'em', address: 'thầy' },
  { self: 'em', address: 'cô' },
  { self: 'em', address: 'chú' },
  { self: 'em', address: 'sếp' },
  { self: 'anh', address: 'em' },
  { self: 'anh', address: 'cô' },
  { self: 'anh', address: 'cậu' },
  { self: 'chị', address: 'em' },
  { self: 'chị', address: 'cậu' },
  { self: 'chị', address: 'cô' },
  { self: 'tôi', address: 'anh' },
  { self: 'tôi', address: 'chị' },
  { self: 'tôi', address: 'em' },
  { self: 'tôi', address: 'cậu' },
  { self: 'tôi', address: 'cô' },
  { self: 'tôi', address: 'chú' },
  { self: 'tôi', address: 'bác' },
  { self: 'tôi', address: 'ông' },
  { self: 'tôi', address: 'bà' },
  { self: 'tôi', address: 'thầy' },
  { self: 'tôi', address: 'sếp' },
  { self: 'tôi', address: 'ngài' },
  { self: 'mình', address: 'cậu' },
  { self: 'mình', address: 'bạn' },
  { self: 'mình', address: 'anh' },
  { self: 'mình', address: 'em' },
  { self: 'tớ', address: 'cậu' },
  { self: 'tao', address: 'mày' },
  { self: 'ta', address: 'ngươi' },
  { self: 'ta', address: 'nàng' },
  { self: 'ta', address: 'chàng' },
  { self: 'cháu', address: 'chú' },
  { self: 'cháu', address: 'bác' },
  { self: 'cháu', address: 'cô' },
  { self: 'cháu', address: 'dì' },
  { self: 'cháu', address: 'ông' },
  { self: 'cháu', address: 'bà' },
  { self: 'con', address: 'bố' },
  { self: 'con', address: 'ba' },
  { self: 'con', address: 'cha' },
  { self: 'con', address: 'mẹ' },
  { self: 'con', address: 'má' },
  { self: 'con', address: 'ông' },
  { self: 'con', address: 'bà' },
];

const SELF_TOKENS = ['em', 'anh', 'chị', 'tôi', 'mình', 'tớ', 'tao', 'ta', 'cháu', 'con'];
const ADDRESS_TOKENS = ['anh', 'chị', 'em', 'cậu', 'cô', 'chú', 'bác', 'ông', 'bà', 'thầy', 'sếp', 'ngài', 'bạn', 'mày', 'ngươi', 'nàng', 'chàng', 'dì', 'bố', 'ba', 'cha', 'mẹ', 'má'];

function countToken(text: string, token: string): number {
  const re = new RegExp(wordBoundaryTokenPattern(token), 'giu');
  return (text.match(re) || []).length;
}

function detectPairInDialogueText(
  dialogueText: string,
  otherName?: string,
): { self?: string; address?: string } {
  const clean = String(dialogueText || '').trim();
  if (!clean) return {};

  let bestSelf: string | undefined;
  let bestAddress: string | undefined;
  let bestScore = 0;

  for (const pair of VALIDATED_PAIR_RULES) {
    const sCount = countToken(clean, pair.self);
    const aCount = countToken(clean, pair.address);
    if (sCount > 0 && aCount > 0) {
      const score = sCount + aCount;
      if (score > bestScore) {
        bestScore = score;
        bestSelf = pair.self;
        bestAddress = pair.address;
      }
    }
  }

  // Fallback 1: explicit "<vocative> <Name>" in dialogue (e.g. "Chị Linh?", "Anh Thần")
  if (!bestAddress && otherName && otherName.trim().length >= 2) {
    const parts = otherName.trim().split(/\s+/);
    const nameAlts = [...new Set([otherName.trim(), parts[parts.length - 1], parts.slice(-2).join(' ')])]
      .filter((x) => x.length >= 2)
      .map(escapeRegExp);
    if (nameAlts.length > 0) {
      const vocRe = new RegExp(
        `(?<![\\p{L}])(anh|chị|em|cậu|cô|chú|bác|ông|bà|thầy|sếp)\\s+(?:${nameAlts.join('|')})(?![\\p{L}])`,
        'iu',
      );
      const m = clean.match(vocRe);
      if (m) bestAddress = m[1].toLowerCase();
    }
  }

  // Fallback 2: single clear self/address token when only one side appears
  if (!bestSelf) {
    const foundSelf = SELF_TOKENS.filter((t) => countToken(clean, t) > 0);
    if (foundSelf.length === 1) bestSelf = foundSelf[0];
  }
  if (!bestAddress) {
    const foundAddr = ADDRESS_TOKENS.filter((t) => t !== bestSelf && countToken(clean, t) > 0);
    if (foundAddr.length === 1) bestAddress = foundAddr[0];
  }

  return {
    ...(bestSelf ? { self: bestSelf } : {}),
    ...(bestAddress ? { address: bestAddress } : {}),
  };
}

function extractDialogueSpans(text: string): string[] {
  const spans: string[] = [];
  for (const m of text.matchAll(QUOTE_SPAN_RE)) {
    if (m[1]?.trim()) spans.push(m[1].trim());
  }
  return spans;
}

const ANTI_MIRROR_FORBIDDEN_FOR_ADDRESSED_ROLE: Record<string, string> = {
  anh: 'Người chơi đang gọi nhân vật là "anh": nhân vật ở vai "anh" (xưng "anh" hoặc "tôi"), tuyệt đối không nhại ngược gọi người chơi là "anh".',
  chị: 'Người chơi đang gọi nhân vật là "chị": nhân vật ở vai "chị" (xưng "chị" hoặc "tôi"), tuyệt đối không nhại ngược gọi người chơi là "chị".',
  chú: 'Người chơi đang gọi nhân vật là "chú": nhân vật ở vai "chú" (xưng "chú" hoặc "tôi"), tuyệt đối không nhại ngược gọi người chơi là "chú".',
  bác: 'Người chơi đang gọi nhân vật là "bác": nhân vật ở vai "bác", tuyệt đối không nhại ngược gọi người chơi là "bác".',
  cô: 'Người chơi đang gọi nhân vật là "cô": nhân vật ở vai "cô" (xưng "cô" hoặc "tôi"), tuyệt đối không nhại ngược gọi người chơi là "cô".',
  ông: 'Người chơi đang gọi nhân vật là "ông": nhân vật ở vai "ông", tuyệt đối không nhại ngược gọi người chơi là "ông".',
  bà: 'Người chơi đang gọi nhân vật là "bà": nhân vật ở vai "bà", tuyệt đối không nhại ngược gọi người chơi là "bà".',
  thầy: 'Người chơi đang gọi nhân vật là "thầy": nhân vật ở vai "thầy", tuyệt đối không nhại ngược gọi người chơi là "thầy".',
};

const NARRATOR_3RD_PRONOUNS = ['anh', 'cô', 'chị', 'cậu', 'ông', 'bà', 'chú', 'bác', 'gã', 'hắn', 'nàng', 'chàng', 'y'];

function detectCharacterNarratorPronoun(unquotedReplies: string[], charName: string): string | undefined {
  const parts = charName.trim().split(/\s+/);
  const nameForms = [...new Set([charName.trim(), parts.slice(-2).join(' '), parts[parts.length - 1]])]
    .filter((f) => f.length >= 2)
    .map(escapeRegExp);
  if (nameForms.length === 0) return undefined;
  const nameAlt = nameForms.join('|');
  const pronAlt = NARRATOR_3RD_PRONOUNS.join('|');
  const pronBeforeName = new RegExp(`(?<![\\p{L}])(${pronAlt})\\s+(?:${nameAlt})(?![\\p{L}])`, 'iu');
  const nameThenPron = new RegExp(
    `(?:${nameAlt})[^.!?\\n]{0,80}?(?<![\\p{L}])(${pronAlt})(?!\\s+(?:ấy|ta|em|trai|gái|đơn|lập|lão|chủ))(?![\\p{L}])`,
    'iu',
  );

  const pronStartOfNextSentence = new RegExp(
    `^\\s*(${pronAlt})(?!\\s+(?:ấy|ta|em|trai|gái|đơn|lập|lão|chủ))(?![\\p{L}])`,
    'iu',
  );
  const hasName = new RegExp(`(?<![\\p{L}])(?:${nameAlt})(?![\\p{L}])`, 'iu');

  // Earliest established narrator pronoun wins to prevent later drift
  for (const text of unquotedReplies) {
    const sentences = text.split(/[.!?\n]+/);
    for (let i = 0; i < sentences.length; i++) {
      const sentence = sentences[i];
      const m1 = sentence.match(pronBeforeName);
      if (m1) return m1[1].toLowerCase();
      const m2 = sentence.match(nameThenPron);
      if (m2) return m2[1].toLowerCase();
      if (hasName.test(sentence) && i + 1 < sentences.length) {
        const mNext = sentences[i + 1].match(pronStartOfNextSentence);
        if (mNext) return mNext[1].toLowerCase();
      }
    }
  }
  return undefined;
}

function detectPlayerNarratorRef(unquotedReplies: string[], personaName?: string): string | undefined {
  const candidates = ['cậu', 'cô', 'anh', 'em'];
  const counts = new Map<string, number>();
  for (const text of unquotedReplies.slice(0, 3)) {
    for (const p of candidates) {
      const re = new RegExp(`(?:^|[.!?\\n]\\s*)${wordBoundaryTokenPattern(p)}\\b`, 'giu');
      const hits = (text.match(re) || []).length;
      if (hits > 0) counts.set(p, (counts.get(p) ?? 0) + hits);
    }
  }
  if (counts.size > 0) {
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }
  if (personaName && personaName.trim().length >= 2) {
    const esc = escapeRegExp(personaName.trim());
    const re = new RegExp(`(?<![\\p{L}])${esc}(?![\\p{L}])`, 'u');
    if (unquotedReplies.some((t) => re.test(t))) return personaName.trim();
  }
  return undefined;
}

export function parsePronounsFromStoryStateText(storyStateText?: string): StoryPronounEntry[] {
  const text = String(storyStateText || '');
  if (!text) return [];
  const entries: StoryPronounEntry[] = [];
  const re = /^-\s+([^-\n>]+?)\s*->\s*([^:\n]+?):\s*tự xưng\s+"([^"]+)",\s*gọi\s+"([^"]+)"(?:\s+\[ngôi kể:\s*"([^"]+)"\])?/gmu;
  for (const m of text.matchAll(re)) {
    const from = m[1].trim();
    const to = m[2].trim();
    const self = m[3].trim();
    const address = m[4].trim();
    const narrator = m[5]?.trim();
    if (from && to && self && address) {
      entries.push({ from, to, self, address, ...(narrator ? { narrator } : {}) });
    }
  }
  return entries;
}

export function extractPronounSnapshot(options: {
  messages?: ReadonlyArray<PronounContinuityMessage>;
  charList?: ReadonlyArray<{ name: string; firstMessage?: string }>;
  userPersona?: { personaName?: string };
  ledgerPronouns?: ReadonlyArray<StoryPronounEntry>;
  storyStateText?: string;
}): PronounSnapshot {
  const messages = Array.isArray(options.messages) ? options.messages : [];
  const charList = Array.isArray(options.charList) ? options.charList : [];
  const primaryChar = charList[0];
  const playerName = options.userPersona?.personaName?.trim();

  const mergedLedger = [
    ...(Array.isArray(options.ledgerPronouns) ? options.ledgerPronouns : []),
    ...parsePronounsFromStoryStateText(options.storyStateText),
  ];
  const dedupLedger = new Map<string, StoryPronounEntry>();
  for (const e of mergedLedger) {
    dedupLedger.set(`${e.from.toLowerCase()}\u0000${e.to.toLowerCase()}`, e);
  }
  const ledgerEntries = [...dedupLedger.values()];

  const userMessages = messages
    .filter((m) => m && m.role === 'user' && !isSeedOrSystemPromptMessage(m.content))
    .map((m) => stripMetadata(m.content));

  let playerToChar: { self?: string; address?: string } | undefined;
  for (const uText of [...userMessages].reverse()) {
    const quotes = extractDialogueSpans(uText);
    const sample = quotes.length > 0 ? quotes.join(' ') : (uText.length <= 160 ? uText : '');
    if (!sample) continue;
    const detected = detectPairInDialogueText(sample, primaryChar?.name);
    if (detected.self || detected.address) {
      playerToChar = detected;
      break;
    }
  }

  const modelRepliesRaw = messages
    .filter((m) => m && (m.role === 'model' || m.role === 'assistant'))
    .map((m) => stripMetadata(m.content))
    .filter((t) => t.trim().length > 0);

  const firstMsg = primaryChar?.firstMessage?.trim() ? [stripMetadata(primaryChar.firstMessage)] : [];
  const unquotedModelReplies = [...firstMsg, ...modelRepliesRaw].map(stripQuotes);

  const narratorByChar: Array<{ name: string; pronoun: string }> = [];
  for (const c of charList) {
    if (!c?.name?.trim()) continue;
    const ledgerNarr = ledgerEntries.find(
      (e) => e.from.toLowerCase() === c.name.trim().toLowerCase() && e.narrator,
    )?.narrator;
    const detectedNarr = ledgerNarr || detectCharacterNarratorPronoun(unquotedModelReplies, c.name);
    if (detectedNarr) narratorByChar.push({ name: c.name.trim(), pronoun: detectedNarr });
  }

  const playerNarratorRef = detectPlayerNarratorRef(unquotedModelReplies, playerName);

  let charToPlayer: { charName?: string; self?: string; address?: string } | undefined;
  if (primaryChar?.name && playerName) {
    const fromLedger = ledgerEntries.find(
      (e) =>
        e.from.toLowerCase() === primaryChar.name.toLowerCase() &&
        e.to.toLowerCase() === playerName.toLowerCase(),
    );
    if (fromLedger) {
      charToPlayer = { charName: fromLedger.from, self: fromLedger.self, address: fromLedger.address };
    }
  }
  if (!charToPlayer && charList.length <= 1) {
    const firstMsgDialogue = firstMsg.flatMap((fm) => {
      const quoted = extractDialogueSpans(fm);
      return quoted.length > 0 ? quoted : [fm];
    });
    const modelDialogueSamples = [
      ...modelRepliesRaw.slice(-3).reverse().flatMap(extractDialogueSpans),
      ...firstMsgDialogue,
    ].join(' ');
    if (modelDialogueSamples) {
      const detected = detectPairInDialogueText(modelDialogueSamples, playerName);
      if (detected.self || detected.address) {
        charToPlayer = {
          ...(primaryChar?.name ? { charName: primaryChar.name } : {}),
          ...detected,
        };
      }
    }
  }

  const antiMirrorRules: string[] = [];
  if (playerToChar?.address && ANTI_MIRROR_FORBIDDEN_FOR_ADDRESSED_ROLE[playerToChar.address]) {
    antiMirrorRules.push(ANTI_MIRROR_FORBIDDEN_FOR_ADDRESSED_ROLE[playerToChar.address]);
  }

  return {
    ...(playerNarratorRef ? { playerNarratorRef } : {}),
    ...(playerToChar ? { playerToChar } : {}),
    ...(charToPlayer ? { charToPlayer } : {}),
    narratorByChar,
    ledgerEntries,
    antiMirrorRules,
  };
}

export function buildPronounLockBlock(
  snapshot: PronounSnapshot,
  manualLock?: string,
): string {
  const lines: string[] = [];
  const cleanLock = String(manualLock || '').trim();
  if (cleanLock) {
    lines.push(`- Khóa xưng hô cố định do người chơi đặt: ${cleanLock}`);
  }
  if (snapshot.playerNarratorRef && snapshot.playerNarratorRef.toLowerCase() !== 'bạn') {
    lines.push(`- Ngôi kể dành cho người chơi: giữ đồng nhất "${snapshot.playerNarratorRef}" trong mọi đoạn trần thuật.`);
  }
  for (const item of snapshot.narratorByChar) {
    lines.push(`- Ngôi thứ ba dành cho ${item.name}: giữ đồng nhất "${item.pronoun}" / tên riêng, không trượt sang đại từ khác.`);
  }
  if (snapshot.playerToChar?.self || snapshot.playerToChar?.address) {
    const s = snapshot.playerToChar.self ? `tự xưng "${snapshot.playerToChar.self}"` : '';
    const a = snapshot.playerToChar.address ? `gọi "${snapshot.playerToChar.address}"` : '';
    lines.push(`- Chiều Người chơi -> Nhân vật: ${[s, a].filter(Boolean).join(', ')}.`);
  }
  const safeCharToPlayerAddress =
    snapshot.charToPlayer?.address && snapshot.charToPlayer.address.toLowerCase() !== 'bạn'
      ? snapshot.charToPlayer.address
      : undefined;
  if (snapshot.charToPlayer?.self || safeCharToPlayerAddress) {
    const who = snapshot.charToPlayer.charName || 'Nhân vật';
    const s = snapshot.charToPlayer.self ? `tự xưng "${snapshot.charToPlayer.self}"` : '';
    const a = safeCharToPlayerAddress ? `gọi người chơi "${safeCharToPlayerAddress}"` : '';
    lines.push(`- Chiều ${who} -> Người chơi: giữ đồng nhất ${[s, a].filter(Boolean).join(', ')}.`);
  }
  for (const entry of snapshot.ledgerEntries) {
    const narr = entry.narrator ? ` (ngôi kể "${entry.narrator}")` : '';
    lines.push(`- Cặp ${entry.from} -> ${entry.to}: tự xưng "${entry.self}", gọi "${entry.address}"${narr}.`);
  }
  for (const rule of snapshot.antiMirrorRules) {
    lines.push(`- Chống nhại ngược đại từ: ${rule}`);
  }
  if (lines.length === 0) return '';
  return `KHÓA ĐỒNG NHẤT XƯNG HÔ & NGÔI KỂ (áp dụng xuyên suốt mọi đoạn dẫn và mọi lượt thoại):\n${lines.join('\n')}`;
}

export function applyPronounContinuityPrompt(
  prompt: string,
  options: {
    contractMarker: string;
    messages?: ReadonlyArray<PronounContinuityMessage>;
    charList?: ReadonlyArray<{ name: string; firstMessage?: string }>;
    userPersona?: { personaName?: string };
    ledgerPronouns?: ReadonlyArray<StoryPronounEntry>;
    storyStateText?: string;
    pronounLock?: string;
  },
): string {
  const text = String(prompt || '');
  const at = text.lastIndexOf(options.contractMarker);
  if (at === -1) return text;

  const snapshot = extractPronounSnapshot({
    messages: options.messages,
    charList: options.charList,
    userPersona: options.userPersona,
    ledgerPronouns: options.ledgerPronouns,
    storyStateText: options.storyStateText,
  });

  const block = buildPronounLockBlock(snapshot, options.pronounLock);
  const noBanRule =
    '- Tuyệt đối không để nhân vật hay lời dẫn gọi người chơi là "bạn" (hãy gọi bằng tên hoặc đại từ tự nhiên theo vai vế, tuổi tác và bối cảnh).';
  const finalBlock = block
    ? `${block}\n${noBanRule}`
    : `KHÓA ĐỒNG NHẤT XƯNG HÔ & NGÔI KỂ (áp dụng xuyên suốt mọi đoạn dẫn và mọi lượt thoại):\n${noBanRule}`;

  return `${text.slice(0, at)}\n\n${finalBlock}${text.slice(at)}`;
}
