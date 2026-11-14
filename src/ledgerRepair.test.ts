import assert from 'node:assert/strict';
import {
  hasStoryLedger,
  findLastUnloggedModelTurn,
  buildLedgerExtractionPrompt,
  parseLedgerBlock,
} from './ledgerRepair.js';

// --- detection ------------------------------------------------------------
assert.equal(hasStoryLedger('<story_state>{"version":1}</story_state>'), true);
assert.equal(hasStoryLedger('chỉ có văn xuôi'), false);
assert.equal(hasStoryLedger('mở thẻ nhưng chưa đóng <story_state>{"version":1}'), false);

// --- which turn needs repair ---------------------------------------------
const clean = [
  { role: 'user', content: 'A' },
  { role: 'model', content: 'văn <story_state>{"version":1,"facts":[]}</story_state>' },
  { role: 'user', content: 'B' },
];
assert.equal(findLastUnloggedModelTurn(clean), -1, 'ledger present -> no repair');

const unlogged = [
  { role: 'user', content: 'A' },
  { role: 'model', content: 'văn xuôi không có sổ' },
  { role: 'user', content: 'B' },
];
assert.equal(findLastUnloggedModelTurn(unlogged), 1, 'newest model turn without ledger');

// Older unlogged turns are left alone: one repair per turn, newest first.
const mixed = [
  { role: 'model', content: 'cũ, không sổ' },
  { role: 'user', content: 'A' },
  { role: 'model', content: 'mới, không sổ' },
];
assert.equal(findLastUnloggedModelTurn(mixed), 2);

// Only model/assistant turns are candidates.
assert.equal(findLastUnloggedModelTurn([{ role: 'user', content: 'chỉ user' }]), -1);
assert.equal(findLastUnloggedModelTurn([]), -1);

// --- prompt shape ---------------------------------------------------------
const prompt = buildLedgerExtractionPrompt('văn xuôi', 'sổ cũ');
assert.ok(prompt.system.includes('story_state') === false, 'system must not leak tag syntax');
assert.ok(prompt.system.includes('"version":1'));
assert.ok(prompt.system.includes('không thêm hành động của người chơi'));
assert.ok(prompt.user.includes('van_xuoi'));
assert.ok(prompt.user.includes('so_lien_tuc_truoc'));

// --- parsing --------------------------------------------------------------
const wrapped = '```json\n{"version":1,"facts":[{"text":"Cửa mở","status":"confirmed","source":"quan sát","knownBy":["A"]}]}\n```';
const block = parseLedgerBlock(wrapped);
assert.ok(block && block.startsWith('<story_state>') && block.endsWith('</story_state>'), 'fenced JSON is accepted');

assert.equal(parseLedgerBlock('không có json'), null);
assert.equal(parseLedgerBlock('{"version":2,"facts":[{"text":"x"}]}'), null, 'version gate');
assert.equal(parseLedgerBlock('{"version":1,"facts":[]}'), null, 'empty ledger is not worth persisting');
assert.equal(parseLedgerBlock('{"version":1,"facts":[{"text":"Cửa mở"'), null, 'truncated JSON rejected');

// Braces inside strings must not end the object early.
const tricky = parseLedgerBlock('{"version":1,"facts":[{"text":"biển báo {A}","status":"confirmed","source":"x","knownBy":["A"]}]}');
assert.ok(tricky && tricky.includes('biển báo {A}'), 'braces inside strings handled');

console.log('ledger repair tests passed');