import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { fetchRoleplayStream, type RoleplayChatRequest } from './src/directChatService.js';
import { app } from './apiApp.js';
import { formatStoryStateForPrompt, mergeStoryStates, STORY_STATE_PROMPT_LIMIT, stripStoryStateFromText } from './src/storyLedger.js';

test('direct and server preserve open-world lore, style and sampling across ordinary dialogue', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; body: any }> = [];
  const previousResolver = app.locals.readFirebaseActor;
  app.locals.readFirebaseActor = async () => ({ session: { uid: 'test-user', username: 'tester', role: 'user', loginAt: Date.now() } });
  globalThis.fetch = (async (url: any, options?: any) => {
    if (String(url).startsWith('https://example.invalid/')) {
      calls.push({ url: String(url), body: JSON.parse(options.body) });
      return new Response('data: {"choices":[{"delta":{"content":"A quiet reply."}}]}\n\ndata: [DONE]\n\n', {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    return originalFetch(url, options);
  }) as typeof fetch;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const request: RoleplayChatRequest = {
      stream: true, roleplayMode: 'roleplay', preConfigMode: 'viet_chuong_dai', pureRandom: true,
      characters: [], bareBones: [{ name: 'Investigation', prompt: 'Find the missing letter' }],
      sessionLore: ['Vanya alone saw the letter; Mai does not know its contents.'],
      storyState: 'Ledger: Vanya present; Mai absent.',
      currentWorld: { currentLocation: 'Kyoto', currentTime: 'Dawn' },
      messages: [
        { role: 'user', content: '*enters the room*' },
        { role: 'model', content: 'Vanya waits by the door.' },
        { role: 'user', content: 'What do you want?' },
      ],
      aiConfig: { provider: 'custom_openai', customBaseUrl: 'https://example.invalid/v1', model: 'test-model', apiKey: 'mock-only', temperature: 0.7, responseStyle: 'concise', frequencyPenalty: 0.35, presencePenalty: 0.2 },
      promptPreset: { disabledSections: ['GHI CHÚ & ĐỘC THOẠI'], extraInstructions: 'Ưu tiên thoại ngắn.' },
    };
    await (await fetchRoleplayStream(request)).text();
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const response = await originalFetch(`http://127.0.0.1:${address.port}/api/roleplay/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
    });
    assert.equal(response.status, 200);
    await response.text();
    assert.equal(calls.length, 2);
    // Preset đi kèm body: server áp được, dù nó không đọc được localStorage của client.
    assert.ok(!calls[1].body.messages[0].content.includes('GHI CHÚ & ĐỘC THOẠI:'), 'proxy must drop a disabled section');
    assert.ok(calls[1].body.messages.at(-1).content.includes('CHỈ THỊ RIÊNG'), 'proxy must append extra instructions at depth');
    assert.ok(calls[1].body.messages.at(-1).content.includes('Ưu tiên thoại ngắn.'));
    assert.equal(calls[0].body.messages[0].content, calls[1].body.messages[0].content, 'proxy and direct must receive the same story instructions');
    for (const { body } of calls) {
      const system = body.messages[0].content;
      for (const fact of ['Find the missing letter', 'Vanya alone saw the letter', 'Kyoto', 'Dawn', 'Ledger: Vanya present; Mai absent.']) assert.ok(system.includes(fact), fact);
      assert.equal(body.temperature, 1.15);
      assert.equal(body.top_p, 0.98);
      assert.equal(body.frequency_penalty, 0.35);
      assert.equal(body.presence_penalty, 0.2);
      assert.equal(body.top_k, 80);
      assert.equal(body.max_tokens, 64000);
      assert.ok(body.messages.at(-1).content.includes('What do you want?'));
      assert.ok(body.messages.at(-1).content.startsWith('[NHẮC LUẬT'), 'every player turn carries the rules reminder');
      assert.ok(body.messages.at(-1).content.includes('HỢP ĐỒNG ĐẦU RA'), 'output contract must ride at the end of the message list');
      assert.ok(!system.includes('mock-only'), 'provider credentials must never enter narrative instructions');
    }
    // Explicit assistant mode must remain available without narrative instructions leaking in.
    await (await fetchRoleplayStream({ ...request, roleplayMode: 'chat', preConfigMode: 'chat_rp' })).text();
    assert.ok(!calls[2].body.messages[0].content.includes('Find the missing letter'));
    assert.ok(!calls[2].body.messages[0].content.includes('Ledger:'));
    await (await fetchRoleplayStream({ ...request, roleplayMode: undefined, preConfigMode: 'chat_rp' })).text();
    assert.ok(calls[3].body.messages[0].content.includes('Find the missing letter'), 'legacy session keeps roleplay even when its latest line is ordinary dialogue');
  } finally {
    globalThis.fetch = originalFetch;
    app.locals.readFirebaseActor = previousResolver;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Gemini server proxy keeps established story context and bounded long-history requests', async () => {
  const originalFetch = globalThis.fetch;
  const previousResolver = app.locals.readFirebaseActor;
  app.locals.readFirebaseActor = async () => ({ session: { uid: 'test-user', username: 'tester', role: 'user', loginAt: Date.now() } });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  let payload: any;
  globalThis.fetch = (async (url: any, options?: any) => {
    const urlStr = String(url);
    if (urlStr === '/api/roleplay/chat') {
      return originalFetch(`http://127.0.0.1:${address.port}/api/roleplay/chat`, options);
    }
    if (urlStr.includes('generativelanguage.googleapis.com')) {
      payload = JSON.parse(options.body);
      return new Response('data: {"candidates":[{"content":{"parts":[{"text":"A reply."}]},"finishReason":"MAX_TOKENS"}]}\n\n', {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    return originalFetch(url, options);
  }) as typeof fetch;
  try {
    const history = Array.from({ length: 18 }, (_, index) => ({
      role: index % 2 ? 'model' : 'user', content: `${index} ` + 'x'.repeat(20000),
    }));
    history.push({ role: 'user', content: 'I wait for her answer.' });
    const response = await fetchRoleplayStream({
      roleplayMode: 'roleplay', characters: [], sessionLore: ['Only Vanya knows the safe code.'],
      currentWorld: { currentLocation: 'Station', currentTime: 'Midnight' }, messages: history,
      aiConfig: { provider: 'gemini', model: 'mock-model', apiKey: 'mock-only', autoCompact: true },
    });
    const streamText = await response.text();
    assert.ok(streamText.includes('A reply.'));
    assert.match(streamText, /"finishReason":"MAX_TOKENS"/);
    assert.ok(payload.systemInstruction.parts[0].text.includes('Only Vanya knows the safe code.'));
    assert.ok(payload.systemInstruction.parts[0].text.includes('Midnight'));
    const total = payload.contents.reduce((sum: number, turn: any) => sum + turn.parts[0].text.length, 0);
    assert.ok(total <= 120000, `history exceeded budget: ${total}`);
    assert.ok(payload.contents.at(-1).parts[0].text.startsWith('[NHẮC LUẬT'), 'Gemini keeps the per-turn reminder');
    assert.ok(payload.contents.at(-1).parts[0].text.endsWith('I wait for her answer.'));
  } finally {
    globalThis.fetch = originalFetch;
    app.locals.readFirebaseActor = previousResolver;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('client transport fallback preserves the original narrative request', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; body: any }> = [];
  globalThis.fetch = (async (url: any, options?: any) => {
    calls.push({ url: String(url), body: JSON.parse(options.body) });
    if (String(url).startsWith('https://example.invalid/')) throw new TypeError('Mock CORS failure');
    return new Response('data: [DONE]\n\n', { headers: { 'Content-Type': 'text/event-stream' } });
  }) as typeof fetch;
  try {
    const request: RoleplayChatRequest = {
      roleplayMode: 'roleplay', currentWorld: { currentTime: 'Night' }, sessionLore: ['A private promise.'],
      messages: [{ role: 'user', content: 'Continue.' }],
      aiConfig: { provider: 'custom_openai', model: 'test', apiKey: 'mock-only', customBaseUrl: 'https://example.invalid/v1' },
    };
    await fetchRoleplayStream(request);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].url, '/api/roleplay/chat');
    const { promptPreset: _preset, ...proxiedBody } = calls[1].body;
    assert.deepEqual(proxiedBody, request);
  } finally { globalThis.fetch = originalFetch; }
});

test('provider reasoning is a heartbeat, never fictional character memory', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(
    'data: {"choices":[{"delta":{"reasoning_content":"provider-private-analysis","content":"The door opens."}}]}\n\ndata: [DONE]\n\n',
    { headers: { 'Content-Type': 'text/event-stream' } },
  )) as typeof fetch;
  try {
    const response = await fetchRoleplayStream({
      characters: [{ name: 'Vanya' }], messages: [{ role: 'user', content: 'Wait.' }],
      aiConfig: { provider: 'custom_openai', model: 'test', apiKey: 'mock-only', customBaseUrl: 'https://example.invalid/v1' },
    });
    const stream = await response.text();
    assert.ok(stream.includes('The door opens.'));
    assert.ok(stream.includes('"heartbeat":true'));
    assert.ok(!stream.includes('provider-private-analysis'));
    assert.ok(!stream.includes('"thought"'));
  } finally { globalThis.fetch = originalFetch; }
});

test('optional APIZ director precedes roleplay writer, remains transient, and skips chat', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; body: any }> = [];
  globalThis.fetch = (async (url: any, options?: any) => {
    const body = JSON.parse(options.body);
    calls.push({ url: String(url), body });
    if (String(url).includes('api.apiz.vn')) return Response.json({ choices: [{ message: { content: 'Vanya có thể rời đi nếu bị cản.' } }] });
    return new Response('data: {"choices":[{"delta":{"content":"Vanya đứng dậy."}}]}\n\ndata: [DONE]\n\n');
  }) as typeof fetch;
  try {
    const request: RoleplayChatRequest = {
      directorEnabled: true, roleplayMode: 'roleplay', characters: [{ name: 'Vanya' }],
      messages: [{ role: 'user', content: 'Tôi chờ.' }], storyState: 'Bí mật chưa được tiết lộ.',
      aiConfig: { provider: 'custom_openai', customBaseUrl: 'https://example.invalid/v1', model: 'writer', apiKey: 'writer-key', apiKeysPool: [{ provider: 'apiz', key: 'apiz-key' }] },
    };
    const text = await (await fetchRoleplayStream(request)).text();
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body.model, 'gemini-3.8-flash');
    assert.ok(calls[1].body.messages[0].content.includes('Vanya có thể rời đi'));
    assert.ok(!text.includes('Vanya có thể rời đi'));
    assert.equal(request.storyState, 'Bí mật chưa được tiết lộ.');
    calls.length = 0;
    await (await fetchRoleplayStream({ ...request, roleplayMode: 'chat' })).text();
    assert.equal(calls.length, 1);
    calls.length = 0;
    await (await fetchRoleplayStream({ ...request, directorEnabled: false })).text();
    assert.equal(calls.length, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('director failure or absent APIZ key does not block writer', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async (url: any) => {
    calls++;
    if (String(url).includes('api.apiz.vn')) return new Response('', { status: 429 });
    return new Response('data: {"choices":[{"delta":{"content":"OK"}}]}\n\ndata: [DONE]\n\n');
  }) as typeof fetch;
  try {
    const request: RoleplayChatRequest = { directorEnabled: true, roleplayMode: 'roleplay', messages: [{ role: 'user', content: 'Tiếp.' }], aiConfig: { provider: 'custom_openai', customBaseUrl: 'https://example.invalid/v1', apiKey: 'writer', apiKeysPool: [{ provider: 'apiz', key: 'key' }] } };
    assert.ok((await (await fetchRoleplayStream(request)).text()).includes('OK'));
    assert.equal(calls, 2);
    calls = 0;
    await (await fetchRoleplayStream({ ...request, aiConfig: { ...request.aiConfig, apiKeysPool: [] } })).text();
    assert.equal(calls, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('roleplay proxy works without a Firebase session cookie for guest/No-DB users', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: any, options?: any) => {
    if (String(url).startsWith('https://example.invalid/')) {
      return new Response('data: {"choices":[{"delta":{"content":"Guest reply."}}]}\n\ndata: [DONE]\n\n', {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    return originalFetch(url, options);
  }) as typeof fetch;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    const response = await originalFetch(`http://127.0.0.1:${address.port}/api/roleplay/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stream: true,
        roleplayMode: 'roleplay',
        characters: [{ name: 'Vanya' }],
        messages: [{ role: 'user', content: 'Hello.' }],
        aiConfig: { provider: 'custom_openai', customBaseUrl: 'https://example.invalid/v1', model: 'test', apiKey: 'mock-only' },
      }),
    });
    assert.equal(response.status, 200);
    const body = await response.text();
    assert.ok(body.includes('Guest reply.'));
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('roleplay proxy translates upstream AbortError cleanly without leaking raw abort string', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: any, options?: any) => {
    if (String(url).startsWith('https://example.invalid/')) {
      throw new DOMException('This operation was aborted', 'AbortError');
    }
    return originalFetch(url, options);
  }) as typeof fetch;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    const response = await originalFetch(`http://127.0.0.1:${address.port}/api/roleplay/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stream: true,
        roleplayMode: 'roleplay',
        characters: [{ name: 'Vanya' }],
        messages: [{ role: 'user', content: 'Hello.' }],
        aiConfig: { provider: 'custom_openai', customBaseUrl: 'https://example.invalid/v1', model: 'test', apiKey: 'mock-only' },
      }),
    });
    assert.equal(response.status, 500);
    const data = await response.json();
    assert.ok(String(data.error).includes('quá thời gian chờ'));
    assert.ok(!String(data.error).includes('This operation was aborted'));
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('Gemini proxy enables includeThoughts heartbeats on stream and propagates 503 after bounded retry', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamPayload: any = null;
  let geminiCalls = 0;
  let return503 = false;
  globalThis.fetch = (async (url: any, options?: any) => {
    const urlStr = String(url);
    if (urlStr.includes('generativelanguage.googleapis.com')) {
      geminiCalls++;
      upstreamPayload = JSON.parse(options.body);
      if (return503) {
        return new Response(
          JSON.stringify({ error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' } }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        'data: {"candidates":[{"content":{"parts":[{"thought":true,"text":"hidden-chain-of-thought"}]}}]}\n\n' +
        'data: {"candidates":[{"content":{"parts":[{"text":"Visible prose."}]}}]}\n\n',
        { headers: { 'Content-Type': 'text/event-stream' } }
      );
    }
    return originalFetch(url, options);
  }) as typeof fetch;
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    const okRes = await originalFetch(`http://127.0.0.1:${address.port}/api/roleplay/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stream: true,
        roleplayMode: 'roleplay',
        characters: [{ name: 'Vanya' }],
        messages: [{ role: 'user', content: 'Hello.' }],
        aiConfig: { provider: 'gemini', model: 'gemini-3.8-flash', apiKey: 'mock-only' },
      }),
    });
    assert.equal(okRes.status, 200);
    const sse = await okRes.text();
    assert.equal(upstreamPayload?.generationConfig?.thinkingConfig?.thinkingLevel, 'HIGH');
    assert.equal(upstreamPayload?.generationConfig?.thinkingConfig?.includeThoughts, true);
    assert.ok(sse.includes('"heartbeat":true'));
    assert.ok(sse.includes('Visible prose.'));
    assert.ok(!sse.includes('hidden-chain-of-thought'));

    return503 = true;
    geminiCalls = 0;
    const errRes = await originalFetch(`http://127.0.0.1:${address.port}/api/roleplay/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        stream: true,
        roleplayMode: 'roleplay',
        characters: [{ name: 'Vanya' }],
        messages: [{ role: 'user', content: 'Retry test.' }],
        aiConfig: { provider: 'gemini', model: 'gemini-3.8-flash', apiKey: 'mock-only' },
      }),
    });
    assert.equal(errRes.status, 503);
    assert.equal(geminiCalls, 2, 'single-key Gemini stream should retry at most once');
    const errJson = await errRes.json();
    assert.ok(String(errJson.error).includes('503 UNAVAILABLE'));
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('late callbacks and current cast reach both provider routes in a crowded 24-turn story', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ messages: Array<{ role: string; content: string }> }> = [];
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  globalThis.fetch = (async (url, options) => {
    if (String(url).startsWith('https://example.invalid/')) {
      calls.push(JSON.parse(String(options?.body)));
      return new Response('data: {"choices":[{"delta":{"content":"A scene."}}]}\n\ndata: [DONE]\n\n', {
        headers: { 'Content-Type': 'text/event-stream' },
      });
    }
    return originalFetch(url, options);
  }) as typeof fetch;
  try {
    const cases = [
      { kind: 'appointment', label: 'Train station clock pickup', latest: 'I head to the station.' },
      { kind: 'object', label: 'Someone borrowed the sealed compass', latest: 'Who last held the compass?' },
      { kind: 'obligation', label: 'A ceasefire lasts until the bell', latest: 'I listen for the bell.' },
    ];
    for (const scenario of cases) {
      const thread = { id: 'setup', kind: scenario.kind, status: 'open', text: scenario.label, due: 'Friday 15:00', source: 'witness', knownBy: ['Luu'] };
      const opening = { role: 'model', content: `Opening. <story_state>${JSON.stringify({ threads: [thread] })}</story_state>` };
      const history = [opening];
      for (let i = 0; i < 24; i++) {
        history.push({ role: 'user', content: `Player turn ${i}.` });
        const facts = Array.from({ length: 6 }, (_, j) => ({ text: `fact-${i}-${j}: ${'observation '.repeat(28)}`, source: 'witness', status: 'confirmed' }));
        const events = Array.from({ length: 6 }, (_, j) => ({ text: `event-${i}-${j}: ${'activity '.repeat(35)}`, source: 'witness', status: 'confirmed' }));
        const actors = [{ name: 'LateActor', presence: 'present', location: 'East station', source: 'observed' }];
        const locations = [{ name: 'East station', source: 'observed', status: 'confirmed' }];
        history.push({ role: 'model', content: `Reply ${i}. ${'Ambient detail. '.repeat(420)}<story_state>${JSON.stringify({ facts, events, actors, locations })}</story_state>` });
      }
      history.push({ role: 'user', content: scenario.latest });
      const storyState = formatStoryStateForPrompt(mergeStoryStates(history));
      assert.ok(storyState.length <= STORY_STATE_PROMPT_LIMIT);
      const request: RoleplayChatRequest = {
        roleplayMode: 'roleplay', stream: true, storyState,
        messages: history.map(({ role, content }) => ({ role, content: stripStoryStateFromText(content) })),
        aiConfig: { provider: 'custom_openai', customBaseUrl: 'https://example.invalid/v1', model: 'test', apiKey: 'mock-only' },
        promptPreset: { disabledSections: [], extraInstructions: "", randomizer: true },
      };
      await (await fetchRoleplayStream(request)).text();
      const proxy: Response = await originalFetch(`http://127.0.0.1:${address.port}/api/roleplay/chat`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
      });
      assert.equal(proxy.status, 200);
      await proxy.text();
      const [direct, proxied] = calls.slice(-2);
      assert.ok(direct && proxied);
      assert.equal(direct.messages[0].content, proxied.messages[0].content);
      for (const call of [direct, proxied]) {
        const prompt = call.messages[0].content;
        assert.ok(prompt.includes(scenario.label), scenario.label);
        assert.match(prompt, /setup.*Friday 15:00.*Luu/);
        assert.match(prompt, /LateActor.*East station/);
        assert.ok(call.messages.at(-1)?.content.includes(scenario.latest));
      }
    }
    assert.equal(calls.length, 6);
  } finally {
    globalThis.fetch = originalFetch;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
