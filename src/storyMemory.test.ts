import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  extractStoryMetadata,
  mergeMemoryItems,
  mergeWorld,
  MAX_NARRATIVE_MEMORY,
  MAX_NOTE_LENGTH,
  MAX_WORLD_VALUE_LENGTH,
} from './storyMemory.js';

test('extracts notes and world json from a raw response, ignoring hidden reasoning', () => {
  const raw = [
    '<thought>some hidden reasoning nobody should see</thought>',
    'Cô ấy bước vào quán. <note>Alice: người pha chế 27 tuổi</note>',
    '<note>Quán nằm cuối phố nhỏ.</note>',
    'Chuyện kể tiếp...',
    '<world>{"currentLocation":"Quán cà phê nhỏ","weather":"mưa rào","currentTime":"tối muộn"}</world>',
  ].join('\n');

  const meta = extractStoryMetadata(raw);
  assert.deepEqual(meta.notes, ['Alice: người pha chế 27 tuổi', 'Quán nằm cuối phố nhỏ.']);
  assert.deepEqual(meta.world, {
    currentLocation: 'Quán cà phê nhỏ',
    weather: 'mưa rào',
    currentTime: 'tối muộn',
  });
  // Hidden reasoning is never captured.
  assert.ok(meta.notes.every((n) => !n.includes('reasoning')));
});

test('malformed world json yields empty world without crashing or erasing notes', () => {
  const raw = '<note>Vẫn ghi nhớ điều này.</note><world>{\"currentLocation\": </world><world>không phải json</world>';
  const meta = extractStoryMetadata(raw);
  assert.deepEqual(meta.notes, ['Vẫn ghi nhớ điều này.']);
  assert.deepEqual(meta.world, {});
});

test('world tags are whitelisted, length-capped and only include known keys', () => {
  const longLocale = 'x'.repeat(MAX_WORLD_VALUE_LENGTH + 50);
  const raw = `<world>{"currentLocation":"${longLocale}","weather":"mưa","secret":"hidden","atmosphere":"ấm cúng"}</world>`;
  const meta = extractStoryMetadata(raw);
  assert.equal(meta.world.currentLocation, 'x'.repeat(MAX_WORLD_VALUE_LENGTH));
  assert.equal(meta.world.weather, 'mưa');
  assert.equal(meta.world.atmosphere, 'ấm cúng');
  assert.ok(!('secret' in meta.world));
});

test('world ignores non-string values instead of coercing them', () => {
  const raw = '<world>{"currentLocation":"Hợp lệ","weather":123,"atmosphere":null,"currentTime":{"a":1},"extra":true}</world>';
  const meta = extractStoryMetadata(raw);
  assert.deepEqual(meta.world, { currentLocation: 'Hợp lệ' });
});

test('multiple partial world tags merge their keys, later values overriding', () => {
  const raw = '<world>{"currentLocation":"Quán"}</world>\n<world>{"weather":"mưa"}</world>\n<world>{"currentLocation":"Rừng"}</world>';
  const meta = extractStoryMetadata(raw);
  assert.deepEqual(meta.world, { currentLocation: 'Rừng', weather: 'mưa' });
});

test('notes are capped to MAX_NOTES and MAX_NOTE_LENGTH, empty notes skipped', () => {
  const parts: string[] = [];
  for (let i = 0; i < 3; i++) {
    parts.push(`<note>ghi chú #${i}</note>`);
  }
  parts.push('<note>   </note>'); // empty -> skipped
  parts.push(`<note>${'a'.repeat(MAX_NOTE_LENGTH + 20)}</note>`);

  const meta = extractStoryMetadata(parts.join('\n'));
  assert.equal(meta.notes.length, 4);
  assert.equal(meta.notes[2], 'ghi chú #2');
  assert.equal(meta.notes[3].length, MAX_NOTE_LENGTH);

  // More than 10 notes are truncated to the first 10.
  const many = Array.from({ length: 14 }, (_, i) => `<note>n${i}</note>`).join('');
  assert.equal(extractStoryMetadata(many).notes.length, 10);
});

test('mergeWorld performs a partial update preserving existing keys', () => {
  const merged = mergeWorld(
    { currentLocation: 'Quán cà phê', currentTime: 'tối' },
    { weather: 'mưa rào' }
  );
  assert.deepEqual(merged, { currentLocation: 'Quán cà phê', currentTime: 'tối', weather: 'mưa rào' });
});

test('mergeWorld lets incoming override only provided keys and returns undefined when empty', () => {
  assert.deepEqual(mergeWorld({ weather: 'cũ' }, { weather: 'mới' }), { weather: 'mới' });
  assert.equal(mergeWorld(undefined, {}), undefined);
  assert.equal(mergeWorld(undefined, undefined), undefined);
  // Empty incoming must not erase existing state.
  assert.deepEqual(mergeWorld({ currentLocation: 'A' }, {}), { currentLocation: 'A' });
});

test('mergeMemoryItems preserves attribution and de-duplicates on a normalized key', () => {
  const merged = mergeMemoryItems(
    ['Alice: cô ấy thích cà phê', 'BƯớC vào quán'],
    ['alice: cô ấy thích cà phê', 'bước vào quán'],
  );
  assert.deepEqual(merged, ['Alice: cô ấy thích cà phê', 'BƯớC vào quán']);
  assert.ok(merged[0].startsWith('Alice:'), 'attribution string must be preserved');
});

test('mergeMemoryItems retains recent 40 and caps item length', () => {
  const existing = Array.from({ length: 45 }, (_, i) => `kỷ niệm cũ #${i}`);
  const incoming = [`${'x'.repeat(1200)}`];
  const merged = mergeMemoryItems(existing, incoming);
  assert.equal(merged.length, MAX_NARRATIVE_MEMORY);
  assert.ok(merged[merged.length - 1].length <= 1000, 'each memory item capped at 1000');
  // The new item is at the tail, and the oldest items were dropped.
  assert.equal(merged[merged.length - 1], 'x'.repeat(1000));
});

test('mergeMemoryItems never erases existing memory on empty incoming', () => {
  const existing = ['đã ghi nhớ A', 'đã ghi nhớ B'];
  assert.deepEqual(mergeMemoryItems(existing, []), existing);
  assert.deepEqual(mergeMemoryItems(existing, null), existing);
  assert.deepEqual(mergeMemoryItems(existing, ['  ', undefined as unknown as string]), existing);
});

test('metadata extraction handles absent/stray tags gracefully', () => {
  assert.deepEqual(extractStoryMetadata(''), { notes: [], world: {} });
  assert.deepEqual(extractStoryMetadata('Không có thẻ metadata nào cả, chỉ văn xuôi thuần.'), { notes: [], world: {} });
});