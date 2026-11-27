import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getEffectiveMessageText, type ChatMessageData } from './types.js';
import {
  STORY_STATE_VERSION,
  MAX_FACT_TEXT_LENGTH,
  MAX_NAME_LENGTH,
  MAX_KNOWNBY,
  MAX_FACTS,
  createEmptyStoryState,
  extractStoryState,
  mergeStoryStates,
  mergeStoryState,
  formatStoryStateForPrompt,
  checkStoryConsistency,
} from './storyLedger.js';

const tag = (o: unknown): string => `<story_state>${JSON.stringify(o)}</story_state>`;

test('selected variant drives continuity and an abandoned branch never leaks', () => {
  const message: ChatMessageData = {
    id: 'm', sessionId: 's', ownerId: 'u', role: 'model', content: '', emotion: 'neutral',
    variants: [
      { text: tag({ version: 1, facts: [{ text: 'Key is blue', knownBy: ['A'] }] }) },
      { text: tag({ version: 1, facts: [{ text: 'Key is red', knownBy: ['B'] }] }) },
    ],
    activeVariantIndex: 1,
  };
  const history = [{ role: message.role, content: getEffectiveMessageText(message) }];
  assert.deepEqual(mergeStoryStates(history).facts.map((fact) => fact.text), ['Key is red']);
  message.activeVariantIndex = 0;
  history[0].content = getEffectiveMessageText(message);
  assert.deepEqual(mergeStoryStates(history).facts.map((fact) => fact.text), ['Key is blue']);
});

test('extracts only well-formed tags; malformed / wrong-version / unknown keys ignored', () => {
  const s = extractStoryState(
    [
      '<story_state>{not json</story_state>',
      '<story_state>{"ok":true}</story_state>',
      '<story_state>42</story_state>',
      '<story_state>{"version":99,"facts":[]}</story_state>',
      '<story_state>{"version":"1","facts":[]}</story_state>',
      '<story_state>{"version":1,"facts":[{"text":"OK","status":"confirmed","source":123,"knownBy":"not array"}],"hacker":1,"events":"nope"}</story_state>',
    ].join('\n')
  );
  assert.equal(s.version, STORY_STATE_VERSION);
  assert.equal(s.facts.length, 1);
  assert.equal(s.facts[0].text, 'OK');
  assert.equal(s.facts[0].source, ''); // non-string source never coerced
  assert.equal(s.facts[0].knownBy, undefined); // non-array knownBy -> unknown
});

test('unclosed tag is ignored', () => {
  assert.equal(extractStoryState('<story_state>{"facts":[{"text":"A","status":"confirmed"}]}').facts.length, 0);
});

test('knownBy preserves absence (undefined) vs empty array ([])', () => {
  const s = extractStoryState(
    tag({
      facts: [
        { text: 'F1', status: 'confirmed', source: 'S' },
        { text: 'F2', status: 'confirmed', source: 'S', knownBy: [] },
        { text: 'F3', status: 'confirmed', source: 'S', knownBy: ['Lan'] },
      ],
    })
  );
  assert.equal(s.facts[0].knownBy, undefined);
  assert.deepEqual(s.facts[1].knownBy, []);
  assert.deepEqual(s.facts[2].knownBy, ['Lan']);
});

test('caps fact text, names and knownBy (dedup + bounded)', () => {
  const longFact = 'x'.repeat(MAX_FACT_TEXT_LENGTH + 10);
  const longName = 'n'.repeat(MAX_NAME_LENGTH + 10);
  const known = ['a', 'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k'];
  const s = extractStoryState(
    tag({ actors: [{ name: longName, presence: 'present' }], facts: [{ text: longFact, status: 'confirmed', source: longName, knownBy: known }] })
  );
  assert.equal(s.facts[0].text.length, MAX_FACT_TEXT_LENGTH);
  assert.equal(s.facts[0].source.length, MAX_NAME_LENGTH);
  assert.equal(s.actors[0].name.length, MAX_NAME_LENGTH);
  assert.equal(s.facts[0].knownBy!.length, MAX_KNOWNBY);
  assert.ok(!s.facts[0].knownBy!.includes('k')); // 12th unique dropped
});

test('facts capped to MAX_FACTS, most recent retained', () => {
  const many = Array.from({ length: MAX_FACTS + 5 }, (_, i) => tag({ facts: [{ text: `f${i}`, status: 'confirmed' }] })).join('');
  const s = extractStoryState(many);
  assert.equal(s.facts.length, MAX_FACTS);
  assert.equal(s.facts[0].text, 'f5');
  assert.equal(s.facts[MAX_FACTS - 1].text, `f${MAX_FACTS + 4}`);
});

test('deterministic last-write-wins; knownBy replaced, never unioned', () => {
  const raw = [
    tag({ facts: [{ text: 'Lan là bác sĩ', status: 'uncertain', source: 'Minh', knownBy: ['Minh', 'Bob'] }] }),
    tag({ facts: [{ text: 'Lan là bác sĩ', status: 'confirmed', source: 'Lan', knownBy: ['Lan'] }] }),
  ].join('');
  const s = extractStoryState(raw);
  assert.equal(s.facts.length, 1);
  assert.equal(s.facts[0].status, 'confirmed');
  assert.equal(s.facts[0].source, 'Lan');
  assert.deepEqual(s.facts[0].knownBy, ['Lan']); // Bob dropped -> replace, not union
});

test('mergeStoryStates ingests only model/assistant turns, in order', () => {
  const s = mergeStoryStates([
    { role: 'user', content: tag({ facts: [{ text: 'USER', status: 'confirmed' }] }) },
    { role: 'system', content: tag({ facts: [{ text: 'SYS', status: 'confirmed' }] }) },
    { role: 'model', content: tag({ facts: [{ text: 'M1', status: 'confirmed' }] }) },
    { role: 'assistant', content: tag({ facts: [{ text: 'A1', status: 'confirmed' }] }) },
  ]);
  assert.deepEqual(s.facts.map((f) => f.text), ['M1', 'A1']);
});

test('empty / malformed input never erases existing state', () => {
  const base = extractStoryState(tag({ facts: [{ text: 'A', status: 'confirmed', source: 'S', knownBy: ['X'] }] }));
  assert.deepEqual(mergeStoryState(base, extractStoryState(tag({}))).facts, base.facts);
  assert.deepEqual(mergeStoryState(base, createEmptyStoryState()).facts, base.facts);
  assert.deepEqual(mergeStoryState(base, null).facts, base.facts);
});

test('mergeStoryState returns a new object and never mutates its inputs', () => {
  const a = extractStoryState(tag({ facts: [{ text: 'A', status: 'confirmed' }] }));
  const b = extractStoryState(tag({ facts: [{ text: 'B', status: 'confirmed' }] }));
  const before = JSON.stringify(a);
  const merged = mergeStoryState(a, b);
  assert.notEqual(merged, a);
  assert.notEqual(merged.facts, a.facts);
  assert.equal(JSON.stringify(a), before);
});

test('formatStoryStateForPrompt labels confirmed/uncertain/model-inferred and is provisional', () => {
  const st = createEmptyStoryState();
  st.facts = [
    { text: 'A', status: 'confirmed', source: 'người kể', knownBy: [] },
    { text: 'B', status: 'uncertain', source: '', knownBy: undefined },
    { text: 'C', status: 'confirmed', source: 'model-inferred', knownBy: ['X'] },
  ];
  const p = formatStoryStateForPrompt(st);
  assert.ok(p.includes('GHI NHẬN'));
  assert.ok(p.includes('CHƯA CHẮC CHẮN'));
  assert.ok(p.includes('SUY ĐOÁN MÔ HÌNH'));
  assert.ok(p.includes('tạm thời'));
  assert.ok(p.includes('không phải sự thật'));
  assert.ok(!p.includes('ĐÃ XÁC LẬP'), 'never framed as verified fact');
});

test('formatting never claims exclusivity or publicity for knowledge scope', () => {
  const s = extractStoryState(
    tag({
      facts: [
        { text: 'P', status: 'confirmed', source: 'S', knownBy: ['Lan'] },
        { text: 'Q', status: 'confirmed', source: 'S', knownBy: [] },
        { text: 'R', status: 'confirmed', source: 'S' },
      ],
    })
  );
  const p = formatStoryStateForPrompt(s);
  assert.ok(p.includes('ghi nhận người biết: Lan'));
  assert.ok(p.includes('danh sách có thể thiếu'));
  assert.ok(p.includes('chưa rõ ai biết')); // empty AND absent knowledge both "unknown"
  assert.ok(!p.includes('chỉ Lan biết'));
  assert.ok(!p.includes('RIÊNG TƯ'));
});

test('hidden reasoning is never read; private fact stays scoped', () => {
  const raw = '<thought>Lan secretly là gián điệp</thought>\n' + tag({ facts: [{ text: 'Lan là gián điệp', status: 'confirmed', source: 'Lan', knownBy: ['Lan'] }] });
  const s = extractStoryState(raw);
  assert.equal(s.facts.length, 1);
  assert.ok(s.facts.every((f) => !f.text.includes('secretly')));
});

test('presence flip is an informational note, not a contradiction, and never mutates', () => {
  const state = extractStoryState(tag({ actors: [{ name: 'Minh', presence: 'present' }] }));
  const before = JSON.stringify(state);
  const warns = checkStoryConsistency(tag({ actors: [{ name: 'Minh', presence: 'absent' }] }), state);
  const w = warns.find((x) => x.code === 'actor_presence_conflict');
  assert.ok(w);
  assert.equal(w!.severity, 'info');
  assert.equal(JSON.stringify(state), before);
});

test('absent actor speaking is flagged as a possible-but-actionable warning', () => {
  const state = extractStoryState(tag({ actors: [{ name: 'Minh', presence: 'absent' }] }));
  const w = checkStoryConsistency('Minh: "Tôi vẫn ở đây."', state).find((x) => x.code === 'absent_actor_speaks');
  assert.ok(w);
  assert.equal(w!.severity, 'warning');
  assert.ok(w!.message.includes('có thể'));
});

test('location change is an informational note', () => {
  const state = extractStoryState(tag({ actors: [{ name: 'Minh', location: 'quán' }] }));
  const warns = checkStoryConsistency(tag({ actors: [{ name: 'Minh', location: 'rừng' }] }), state);
  assert.ok(warns.some((x) => x.code === 'actor_location_changed' && x.severity === 'info'));
});

test('no false positives: narration and present speakers are not flagged', () => {
  const absent = extractStoryState(tag({ actors: [{ name: 'Minh', presence: 'absent' }] }));
  assert.ok(!checkStoryConsistency('Minh nói với tôi rằng cô ấy sẽ quay lại.', absent).some((x) => x.code === 'absent_actor_speaks'));
  const present = extractStoryState(tag({ actors: [{ name: 'Minh', presence: 'present' }] }));
  assert.ok(!checkStoryConsistency('Minh: "Chào"', present).some((x) => x.code === 'absent_actor_speaks'));
});

test('empty inputs are safe', () => {
  assert.deepEqual(extractStoryState(''), createEmptyStoryState());
  assert.equal(formatStoryStateForPrompt(createEmptyStoryState()), '');
  assert.deepEqual(mergeStoryStates(null), createEmptyStoryState());
  assert.deepEqual(checkStoryConsistency('', createEmptyStoryState()), []);
});

test('open appointments survive 30 turns and a resolved appointment cannot be revived', () => {
  const appointment = {
    id: 'clock-pickup', kind: 'appointment', status: 'open',
    text: 'Luu will collect the clock at the station', source: 'Luu set the appointment',
    due: 'Friday 15:00', knownBy: ['Luu'],
  };
  const turn = (value: unknown) => ({ role: 'model', content: tag(value) });
  const history = [turn({ version: 1, threads: [appointment] }),
    ...Array.from({ length: 30 }, (_, i) => turn({
      version: 1, events: [{ text: `Local event ${i}`, status: 'confirmed' }],
    }))];
  const before = mergeStoryStates(history);
  assert.match(formatStoryStateForPrompt(before), /clock-pickup.*Friday 15:00.*Luu/);
  const closed = { ...appointment, status: 'resolved', text: 'Luu collected the clock', due: undefined };
  const after = mergeStoryStates([...history,
    { role: 'user', content: tag({ threads: [{ ...appointment, status: 'resolved' }] }) },
    turn({ threads: [closed] }), turn({ threads: [appointment] }),
  ]);
  assert.equal(after.threads?.length, 1);
  assert.equal(after.threads?.[0].status, 'resolved');
  assert.equal(after.threads?.[0].due, 'Friday 15:00');
  assert.deepEqual(after.threads?.[0].knownBy, ['Luu']);
  assert.equal(mergeStoryStates(history).threads?.[0].status, 'open');
  assert.equal(extractStoryState(tag({ threads: [{ ...appointment, id: '../unsafe' }] })).threads, undefined);
});

test('repeating the same open work does not make it newer than actual developments', () => {
  const first = {
    id: 'handover', kind: 'obligation', status: 'open', text: 'Hand over the keys',
    source: 'shift log', due: '04:15', knownBy: ['Mai', 'An'],
  };
  const second = { ...first, id: 'key-holder', kind: 'object', text: 'The guard has the cabinet key' };
  const old = extractStoryState(tag({ threads: [first, second] }));
  const repeated = extractStoryState(tag({ threads: [{ ...first, knownBy: ['An', 'Mai'], source: 'said again' }] }));
  assert.deepEqual(mergeStoryState(old, repeated).threads?.map((thread) => thread.id), ['handover', 'key-holder']);
  const changed = extractStoryState(tag({ threads: [{ ...first, knownBy: ['An'] }] }));
  assert.deepEqual(mergeStoryState(old, changed).threads?.map((thread) => thread.id), ['key-holder', 'handover']);
});

test('pronouns ledger preserves pairwise address and narrator pronoun across 30+ turns', () => {
  const initial = {
    version: 1,
    pronouns: [
      { from: 'Cảnh Thần', to: 'Trúc Linh', self: 'em', address: 'chị', narrator: 'cậu' },
      { from: 'bad', to: 'target', self: 123, address: 'bạn' },
    ],
  };
  const turn = (value: unknown) => ({ role: 'model', content: tag(value) });
  const history = [
    turn(initial),
    ...Array.from({ length: 32 }, (_, i) => turn({ version: 1, facts: [{ text: `Fact ${i}`, status: 'confirmed' }] })),
  ];
  const merged = mergeStoryStates(history);
  assert.equal(merged.pronouns?.length, 1);
  assert.deepEqual(merged.pronouns?.[0], {
    from: 'Cảnh Thần',
    to: 'Trúc Linh',
    self: 'em',
    address: 'chị',
    narrator: 'cậu',
  });
  const formatted = formatStoryStateForPrompt(merged);
  assert.ok(formatted.includes('Xưng hô & ngôi kể đã ghi nhận'));
  assert.ok(formatted.includes('Cảnh Thần -> Trúc Linh: tự xưng "em", gọi "chị" [ngôi kể: "cậu"]'));

  // Updating self/address preserves previous narrator when narrator is omitted
  const updated = mergeStoryState(
    merged,
    extractStoryState(tag({ version: 1, pronouns: [{ from: 'Cảnh Thần', to: 'Trúc Linh', self: 'tôi', address: 'chị' }] })),
  );
  assert.equal(updated.pronouns?.[0].self, 'tôi');
  assert.equal(updated.pronouns?.[0].narrator, 'cậu');
});
