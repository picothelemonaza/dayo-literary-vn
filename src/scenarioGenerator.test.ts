import assert from 'node:assert/strict';
import {
  buildLogicalScenarioStartMessage,
  LOGICAL_SCENARIO_STARTERS,
  rollLogicalScenarioSeed,
  SCENARIO_CATEGORIES,
} from './scenarioGenerator.js';

assert.equal(SCENARIO_CATEGORIES.length, 5);
assert.equal(LOGICAL_SCENARIO_STARTERS.length, 6);

const rolledA = rollLogicalScenarioSeed({
  category: 'work_society',
  characterName: 'Minh Khôi',
  characterTitle: 'Kế toán kho',
  entropy: 101,
});
const rolledB = rollLogicalScenarioSeed({
  category: 'tension_mystery',
  characterName: 'Minh Khôi',
  entropy: 202,
});

assert.ok(rolledA.includes('Tiền đề trước cảnh:'));
assert.ok(rolledA.includes('Hiện trường:'));
assert.ok(rolledA.includes('Vướng mắc mở:'));
assert.ok(rolledA.includes('Minh Khôi'));
assert.notEqual(rolledA, rolledB);

const builtEmpty = buildLogicalScenarioStartMessage('', { characterName: 'Minh Khôi' });
assert.ok(builtEmpty.cleanSeed.includes('Minh Khôi'));
assert.ok(builtEmpty.displayMessage.includes('TRỤC THỜI GIAN TRƯỚC - SAU'));
assert.ok(builtEmpty.displayMessage.includes('A hay B'));
assert.ok(!builtEmpty.displayMessage.includes('NPC'));
assert.ok(!builtEmpty.displayMessage.includes('CẤM'));

const builtCustom = buildLogicalScenarioStartMessage('Mất chìa khóa kho lúc trời đổ mưa');
assert.equal(builtCustom.cleanSeed, 'Mất chìa khóa kho lúc trời đổ mưa');
assert.ok(builtCustom.displayMessage.includes('Mất chìa khóa kho lúc trời đổ mưa'));

console.log('Scenario generator tests passed.');
