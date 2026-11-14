import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

test('deploy and emulator configs use production rules; behavior is covered by firestore.emulator.test.ts', async () => {
  for (const name of ['firebase.json', 'firebase.emulator.json']) {
    const config = JSON.parse(await readFile(new URL(name, import.meta.url), 'utf8'));
    assert.equal(config.firestore.rules, 'firestore.rules', name);
    assert.equal(config.emulators.firestore.port, 18080, name);
    assert.equal(config.emulators.auth.port, 19099, name);
    const rules = await readFile(new URL(config.firestore.rules, import.meta.url), 'utf8');
    assert.ok(rules.startsWith("rules_version = '2';"));
  }
});
