import assert from 'node:assert/strict';
import { buildStopSequences } from './stopSequences.js';

// No persona name: only the neutral label survives.
assert.deepEqual(buildStopSequences(undefined), ['\nNgười chơi:']);
assert.deepEqual(buildStopSequences('  '), ['\nNgười chơi:']);

// A normal persona produces line-start labels only — never a bare "Nam:".
const named = buildStopSequences('Nam', ['Linh']);
assert.ok(named.includes('\nNam:'), 'line-start label is used');
assert.ok(!named.includes('Nam:'), 'bare label is absent: it would cut ordinary prose');
assert.ok(named.length <= 4, 'provider stop limit respected');

// A character must never be a stop sequence, even if the persona is misconfigured.
const clash = buildStopSequences('Linh', ['Linh']);
assert.ok(!clash.some((s) => s.includes('Linh')), 'character name is filtered out');
assert.deepEqual(clash, ['\nNgười chơi:']);

// Degenerate names are ignored rather than producing a one-character stop.
assert.deepEqual(buildStopSequences('A'), ['\nNgười chơi:']);
assert.deepEqual(buildStopSequences('x'.repeat(60)), ['\nNgười chơi:']);

// Duplicates are not repeated.
const dupes = buildStopSequences('Nam');
assert.equal(new Set(dupes).size, dupes.length);

console.log('stopSequences: all assertions passed');
