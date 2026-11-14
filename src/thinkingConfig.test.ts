import assert from 'node:assert/strict';
import { thinkingConfigFor, DEFAULT_THINKING_LEVEL } from './thinkingConfig.js';

// Gemini 3 accepts thinkingLevel.
assert.deepEqual(thinkingConfigFor('gemini-3.8-flash'), { thinkingLevel: 'HIGH' }, 'gemini 3 gets the knob');
assert.deepEqual(thinkingConfigFor('models/gemini-3-pro-preview'), { thinkingLevel: 'HIGH' }, 'models/ prefix is stripped');
assert.deepEqual(thinkingConfigFor('req/gemini-3.8-flash'), { thinkingLevel: 'HIGH' }, 'req/ prefix is stripped');
assert.deepEqual(thinkingConfigFor('gemini-3.8-flash', 'LOW'), { thinkingLevel: 'LOW' }, 'level is overridable');

// Anything older or non-Gemini must not receive the field: Gemini 2.x rejects it outright.
assert.equal(thinkingConfigFor('gemini-2.5-flash'), undefined, 'gemini 2 must not receive thinkingLevel');
assert.equal(thinkingConfigFor('gemini-1.5-pro'), undefined);
assert.equal(thinkingConfigFor('claude-sonnet-5-5'), undefined);
assert.equal(thinkingConfigFor(''), undefined);
assert.equal(thinkingConfigFor(undefined as unknown as string), undefined);

assert.equal(DEFAULT_THINKING_LEVEL, 'HIGH', 'default is high');

console.log('thinkingConfig: all assertions passed');