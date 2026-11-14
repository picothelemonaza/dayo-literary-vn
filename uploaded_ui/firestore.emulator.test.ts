import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import {
  collection, collectionGroup, connectFirestoreEmulator, deleteDoc, doc, getDocFromServer, getDocsFromServer,
  getFirestore, query, serverTimestamp, setDoc, terminate, Timestamp, updateDoc, where,
} from 'firebase/firestore';

const configured = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST);
const skip = configured ? false : 'SKIP: requires FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST; never uses live Firebase';

function localEndpoint(value: string | undefined): URL {
  assert.ok(value, 'Both emulator hosts must be set');
  const url = new URL(`http://${value}`);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'Emulator tests accept loopback hosts only');
  assert.ok(url.port && url.pathname === '/' && !url.username && !url.password);
  return url;
}

test('production rules: rich payloads, account isolation, immutable identity and parent-gated messages', { skip, timeout: 90000 }, async t => {
  const firestoreHost = localEndpoint(process.env.FIRESTORE_EMULATOR_HOST);
  const authHost = localEndpoint(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  const projectId = 'demo-dayo-isolation';
  const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const rest = async (url: string, method: string, body: unknown) => {
    const response = await fetch(url, {
      method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.ok(response.ok, `${method} ${url}: ${response.status} ${await response.text()}`);
  };
  // Load the exact deploy rules, even if the emulator was launched with a stale config.
  await rest(`${firestoreHost.origin}/emulator/v1/projects/${projectId}:securityRules`, 'PUT', {
    rules: { files: [{ name: 'firestore.rules', content: await readFile(new URL('firestore.rules', import.meta.url), 'utf8') }] },
  });
  const apps = ['alice', 'bob', 'carol', 'anonymous'].map(name => initializeApp({ projectId, apiKey: 'demo-key' }, `${name}_${suffix}`));
  const dbs = apps.map(app => {
    const db = getFirestore(app);
    connectFirestoreEmulator(db, firestoreHost.hostname, Number(firestoreHost.port));
    return db;
  });
  const deny = (operation: Promise<unknown>) => assert.rejects(operation, (error: unknown) =>
    typeof error === 'object' && error !== null && 'code' in error && error.code === 'permission-denied');
  try {
    const users = await Promise.all(apps.slice(0, 2).map(async (app, index) => {
      const email = `${index}_${suffix}@example.invalid`;
      const password = 'emulator-only-password';
      const uid = `${index}_${suffix}`;
      // Admin provisioning mirrors the invite-only server; deliberately NOT verified.
      await rest(`${authHost.origin}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`, 'POST', {
        localId: uid, email, password, emailVerified: false,
      });
      const auth = getAuth(app);
      connectAuthEmulator(auth, authHost.origin, { disableWarnings: true });
      const user = (await signInWithEmailAndPassword(auth, email, password)).user;
      assert.equal(user.emailVerified, false);
      return user;
    }));
    const [alice, bob] = users;
    const [a, b, carol, anonymous] = dbs;
    // Server-provisioned account gate: invited users get an accountProfiles entry; carol (authenticated but
    // uninvited) is deliberately left out to prove a bare Auth identity cannot reach tenant data.
    for (const user of [alice, bob]) {
      await rest(`${firestoreHost.origin}/v1/projects/${projectId}/databases/(default)/documents/accountProfiles/${user.uid}`, 'PATCH', {
        fields: { uid: { stringValue: user.uid }, role: { stringValue: 'member' } },
      });
    }
    const carolUid = `2_${suffix}`;
    await rest(`${authHost.origin}/identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts`, 'POST', {
      localId: carolUid, email: `2_${suffix}@example.invalid`, password: 'emulator-only-password', emailVerified: false,
    });
    const carolAuth = getAuth(apps[2]);
    connectAuthEmulator(carolAuth, authHost.origin, { disableWarnings: true });
    await signInWithEmailAndPassword(carolAuth, `2_${suffix}@example.invalid`, 'emulator-only-password');
    const sid = `session_${suffix}`;
    const cid = `character_${suffix}`;
    const persona = { id: 'p_default', name: 'Alice', bio: 'Explorer', avatar: 'sakura', createdAt: Date.now() };
    const config = {
      model: 'claude-sonnet-5-5', provider: 'apiz', temperature: 1.2, topP: 0.92, topK: 40,
      responseStyle: 'novel', maxTokens: 128000, autoRotateKeys: true,
      customBaseUrl: 'https://example.invalid/v1', autoCompact: true, compactWindow: 20, autoContinue: true,
    };
    const profile = {
      uid: alice.uid, displayName: 'Alice', personaName: 'Alice', personaBio: 'Explorer', avatarTheme: 'sakura',
      personas: [persona], selectedPersonaId: persona.id, aiConfig: config,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    };
    const character = {
      ownerId: alice.uid, name: 'Guide', title: 'Guide', category: 'World', personality: 'Kind', scenario: 'Forest',
      firstMessage: 'Welcome', systemPrompt: 'x'.repeat(8000), avatarKey: 'sakura',
      postHistoryInstructions: 'Never speak for Alice.',
      lore: '[keys: fog]\ndelay: 2\nsticky: 1\nThe road vanishes under the fog.',
      alternateFirstMessages: ['Welcome back', 'You are late.'],
      tags: ['one', 'two', 'three', 'four', 'five', 'six'],
    };
    const session = {
      ownerId: alice.uid, characterId: cid, characterName: 'Guide', characterAvatar: 'sakura',
      characters: [{ ...character, id: cid, isBuiltIn: false, createdAt: Date.now() }], characterIds: [cid],
      bareBones: [{ id: 'bb_one', name: 'Adventure', prompt: 'Explore', scaffolding: 'Story', isBuiltIn: true }],
      bareBoneIds: ['bb_one'], discoveredTraits: ['Curious'], title: 'Adventure', lastMessagePreview: '', messageCount: 0,
      storyMode: 'roleplay', currentWorld: { currentLocation: 'Forest', currentTime: 'Dawn' },
      narrativeMemory: ['Guide saw the letter; Alice has not read it.'],
      loreState: { '0:e0': { activeUntil: 4, cooldownUntil: 6 } },
      openingLine: 'You are late.',
      personaId: persona.id, personaName: persona.name, personaAvatar: persona.avatar, personaBio: persona.bio,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    };
    const message = {
      sessionId: sid, ownerId: alice.uid, role: 'model', content: 'Welcome', emotion: 'Calm',
      variants: [{ text: 'Welcome', emotion: 'Calm', createdAt: Date.now(), attachments: [] }], activeVariantIndex: 0,
      characterName: 'Guide', characterAvatar: '', isHidden: false, costVnd: 1.25,
      tokenUsage: { promptTokens: 100, completionTokens: 10, cachedTokens: 5, totalTokens: 110, model: config.model },
      turnIndex: 1, createdAt: serverTimestamp(),
    };
    const userRef = doc(a, 'users', alice.uid);
    const characterRef = doc(a, 'characters', cid);
    const sessionRef = doc(a, 'sessions', sid);
    const msgRef = doc(a, 'sessions', sid, 'messages', 'message');
    const ownMessages = (db: typeof a, parent = sid) => query(collection(db, 'sessions', parent, 'messages'), where('ownerId', '==', alice.uid));
    await t.test('unverified invited identity accepts full frontend payloads and open-world empty fields', async () => {
      await setDoc(userRef, profile);
      await setDoc(characterRef, { ...character, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      await setDoc(sessionRef, session);
      await setDoc(msgRef, message);
      await setDoc(doc(a, 'sessions', `open_${suffix}`), {
        ...session, characterId: '', characterAvatar: '', characters: [], characterIds: [],
      });
      assert.equal((await getDocFromServer(userRef)).data()?.aiConfig.maxTokens, 128000);
      assert.equal((await getDocFromServer(msgRef)).data()?.costVnd, 1.25);
    });
    await t.test('cross-account and unauthenticated get/create/update/delete are denied', async () => {
      for (const db of [b, anonymous]) {
        for (const path of [`users/${alice.uid}`, `characters/${cid}`, `sessions/${sid}`, `sessions/${sid}/messages/message`]) {
          await deny(getDocFromServer(doc(db, path)));
          await deny(updateDoc(doc(db, path), { updatedAt: serverTimestamp() }));
          await deny(deleteDoc(doc(db, path)));
        }
      }
      await deny(setDoc(doc(b, 'users', alice.uid), { ...profile, uid: bob.uid }));
      await deny(setDoc(doc(b, 'sessions', `spoof_${suffix}`), session));
      await deny(setDoc(doc(b, 'characters', `spoof_${suffix}`), { ...character, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      await deny(setDoc(doc(b, 'sessions', sid, 'messages', 'injected'), { ...message, ownerId: bob.uid }));
    });
    await t.test('owner-filtered lists work; blanket, foreign and collection-group scope do not', async () => {
      for (const name of ['characters', 'sessions']) {
        assert.ok((await getDocsFromServer(query(collection(a, name), where('ownerId', '==', alice.uid)))).size >= 1);
        await deny(getDocsFromServer(collection(a, name)));
        await deny(getDocsFromServer(query(collection(b, name), where('ownerId', '==', alice.uid))));
      }
      assert.equal((await getDocsFromServer(ownMessages(a))).size, 1);
      await deny(getDocsFromServer(ownMessages(b)));
      await deny(getDocsFromServer(collection(a, 'users')));
      await deny(getDocsFromServer(query(collectionGroup(a, 'messages'), where('ownerId', '==', alice.uid))));
    });
    await t.test('identity, creation timestamps, unknown fields and every tag slot are validated', async () => {
      await deny(updateDoc(userRef, { uid: bob.uid, updatedAt: serverTimestamp() }));
      for (const ref of [userRef, characterRef, sessionRef, msgRef]) {
        await deny(updateDoc(ref, { createdAt: Timestamp.fromMillis(0), updatedAt: serverTimestamp() }));
        await deny(updateDoc(ref, { isAdmin: true, updatedAt: serverTimestamp() }));
      }
      for (const ref of [characterRef, sessionRef, msgRef]) {
        await deny(updateDoc(ref, { ownerId: bob.uid, updatedAt: serverTimestamp() }));
      }
      for (let i = 0; i < 6; i++) {
        const tags: unknown[] = [...character.tags];
        tags[i] = { apiKey: 'secret' };
        await deny(updateDoc(characterRef, { tags, updatedAt: serverTimestamp() }));
      }
      await deny(updateDoc(characterRef, { tags: Array(7).fill('tag'), updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { title: 'x'.repeat(121), updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { storyMode: 'unknown', updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { currentWorld: { apiKey: 'secret' }, updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { currentWorld: { currentLocation: 'x'.repeat(501) }, updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { narrativeMemory: Array(41).fill('fact'), updatedAt: serverTimestamp() }));
      await deny(setDoc(doc(a, 'sessions', `old_${suffix}`), { ...session, createdAt: Timestamp.fromMillis(0) }));
      await deny(updateDoc(userRef, { personas: Array(11).fill(persona), updatedAt: serverTimestamp() }));
      await updateDoc(userRef, { personas: Array.from({ length: 10 }, (_, index) => ({ ...persona, id: `p_${index}` })), updatedAt: serverTimestamp() });
      await updateDoc(sessionRef, { personaName: 'Updated persona', discoveredTraits: ['Curious', 'Brave'], updatedAt: serverTimestamp() });
      await updateDoc(sessionRef, {
        narrativeMemory: Array.from({ length: 40 }, (_, index) => `Event ${index}`),
        currentWorld: { currentLocation: 'Station', currentTime: 'Night', weather: 'Rain', atmosphere: 'Quiet' },
        storyMode: 'roleplay', updatedAt: serverTimestamp(),
      });
    });
    await t.test('nested secret fields are rejected in configs and all structured snapshots', async () => {
      for (const key of ['apiKey', 'apiKeysPool', 'credentials']) {
        await deny(updateDoc(userRef, { aiConfig: { ...config, [key]: 'secret' }, updatedAt: serverTimestamp() }));
      }
      await deny(updateDoc(userRef, { personas: [{ ...persona, apiKey: 'secret' }], updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { characters: [{ ...character, apiKey: 'secret' }], updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { bareBones: [{ id: 'bb', name: 'B', prompt: 'P', apiKey: 'secret' }], updatedAt: serverTimestamp() }));
      await deny(updateDoc(msgRef, { variants: [{ text: 'Hi', apiKey: 'secret' }], updatedAt: serverTimestamp() }));
      await deny(updateDoc(msgRef, { tokenUsage: { ...message.tokenUsage, apiKey: 'secret' }, updatedAt: serverTimestamp() }));
    });
    await t.test('lorebook, post-history instructions, alternate openings and lore timers are bounded', async () => {
      // Boundary values the app itself writes must land.
      await updateDoc(characterRef, {
        lore: '[always]\n' + 'y'.repeat(8000 - 9),
        postHistoryInstructions: 'z'.repeat(4000),
        alternateFirstMessages: ['a', 'b', 'c', 'd'],
        updatedAt: serverTimestamp(),
      });
      await updateDoc(sessionRef, {
        loreState: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`e${i}`, { activeUntil: i, cooldownUntil: i + 1 }])),
        openingLine: 'o'.repeat(1500),
        updatedAt: serverTimestamp(),
      });

      // One character over each limit is rejected.
      await deny(updateDoc(characterRef, { lore: 'y'.repeat(8001), updatedAt: serverTimestamp() }));
      await deny(updateDoc(characterRef, { lore: 42, updatedAt: serverTimestamp() }));
      await deny(updateDoc(characterRef, { postHistoryInstructions: 'z'.repeat(4001), updatedAt: serverTimestamp() }));
      await deny(updateDoc(characterRef, { alternateFirstMessages: Array(5).fill('line'), updatedAt: serverTimestamp() }));
      await deny(updateDoc(characterRef, { alternateFirstMessages: ['ok', 7], updatedAt: serverTimestamp() }));
      await deny(updateDoc(characterRef, { alternateFirstMessages: 'single', updatedAt: serverTimestamp() }));
      await deny(updateDoc(characterRef, { alternateFirstMessages: ['x'.repeat(1501)], updatedAt: serverTimestamp() }));

      await deny(updateDoc(sessionRef, { loreState: [{ activeUntil: 1 }], updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, {
        loreState: Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`e${i}`, { activeUntil: i }])),
        updatedAt: serverTimestamp(),
      }));
      await deny(updateDoc(sessionRef, { loreState: 'e0', updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { openingLine: 'o'.repeat(1501), updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { openingLine: { text: 'no' }, updatedAt: serverTimestamp() }));
    });
    await t.test('clearing every character must write empty strings; null is refused', async () => {
      // Regression: the UI deselecting the last character wrote null into these three string fields
      // and the whole session update was rejected, so the selection snapped back to one character.
      await deny(updateDoc(sessionRef, { characterId: null, updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { characterName: null, updatedAt: serverTimestamp() }));
      await deny(updateDoc(sessionRef, { characterAvatar: null, updatedAt: serverTimestamp() }));

      await updateDoc(sessionRef, {
        characters: [],
        characterIds: [],
        characterId: '',
        characterName: '',
        characterAvatar: '',
        updatedAt: serverTimestamp(),
      });
      const cleared = (await getDocFromServer(sessionRef)).data();
      assert.equal(cleared?.characterName, '', 'zero-character session is stored as empty strings');
      assert.deepEqual(cleared?.characters, [], 'character list is empty, not restored');

      // Put the fixture back for the tests that follow.
      await updateDoc(sessionRef, {
        characters: [{ ...character, id: cid, isBuiltIn: false, createdAt: Date.now() }],
        characterIds: [cid],
        characterId: cid,
        characterName: character.name,
        characterAvatar: character.avatarKey,
        updatedAt: serverTimestamp(),
      });
    });
    await t.test('message edit, regenerate, switch and hide preserve immutable identity', async () => {
      await updateDoc(msgRef, { content: 'Edited', variants: [{ text: 'Edited', createdAt: Date.now() }], updatedAt: serverTimestamp() });
      await updateDoc(msgRef, {
        variants: [{ text: 'Edited' }, { text: 'Regenerated', emotion: 'Happy', createdAt: Date.now() }],
        activeVariantIndex: 1, content: 'Regenerated', emotion: 'Happy', updatedAt: serverTimestamp(),
      });
      await updateDoc(msgRef, { isHidden: true, updatedAt: serverTimestamp() });
      assert.equal((await getDocFromServer(msgRef)).data()?.isHidden, true);
      await deny(updateDoc(msgRef, { activeVariantIndex: 2, updatedAt: serverTimestamp() }));
      await deny(updateDoc(msgRef, { sessionId: 'other', updatedAt: serverTimestamp() }));
      await deny(updateDoc(msgRef, { role: 'user', updatedAt: serverTimestamp() }));
      const disposable = doc(a, 'sessions', sid, 'messages', 'disposable');
      await setDoc(disposable, message);
      await deleteDoc(disposable);
      assert.equal((await getDocsFromServer(ownMessages(a))).docs.some(snapshot => snapshot.id === 'disposable'), false);
    });
    await t.test('foreign parent denies owner-looking messages for get/list/update/delete', async () => {
      const foreignSid = `foreign_${suffix}`;
      await setDoc(doc(b, 'sessions', foreignSid), { ...session, ownerId: bob.uid });
      const path = `sessions/${foreignSid}/messages/forged_owner`;
      await rest(`${firestoreHost.origin}/v1/projects/${projectId}/databases/(default)/documents/${path}`, 'PATCH', {
        fields: {
          ownerId: { stringValue: alice.uid }, sessionId: { stringValue: foreignSid }, role: { stringValue: 'model' },
          content: { stringValue: 'Forged owner' }, emotion: { stringValue: 'Calm' }, createdAt: { timestampValue: new Date().toISOString() },
        },
      });
      await deny(getDocFromServer(doc(a, path)));
      await deny(getDocsFromServer(ownMessages(a, foreignSid)));
      await deny(updateDoc(doc(a, path), { content: 'Edited', updatedAt: serverTimestamp() }));
      await deny(deleteDoc(doc(a, path)));
    });
    await t.test('missing parent denies get/list/create/update/delete, even for owner-looking orphan data', async () => {
      const orphanSid = `orphan_${suffix}`;
      const path = `sessions/${orphanSid}/messages/orphan`;
      await rest(`${firestoreHost.origin}/v1/projects/${projectId}/databases/(default)/documents/${path}`, 'PATCH', {
        fields: {
          ownerId: { stringValue: alice.uid }, sessionId: { stringValue: orphanSid }, role: { stringValue: 'model' },
          content: { stringValue: 'Orphan' }, emotion: { stringValue: 'Calm' }, createdAt: { timestampValue: new Date().toISOString() },
        },
      });
      await deny(getDocFromServer(doc(a, path)));
      await deny(getDocsFromServer(ownMessages(a, orphanSid)));
      await deny(setDoc(doc(a, 'sessions', orphanSid, 'messages', 'new'), { ...message, sessionId: orphanSid }));
      await deny(updateDoc(doc(a, path), { content: 'Edited', updatedAt: serverTimestamp() }));
      await deny(deleteDoc(doc(a, path)));
      // Parent deletion never makes its remaining messages accessible.
      await deleteDoc(sessionRef);
      await deny(getDocFromServer(msgRef));
      await deny(getDocsFromServer(ownMessages(a)));
      await deny(deleteDoc(msgRef));
    });
    await t.test('accountProfiles remains server-only', async () => {
      const ref = doc(a, 'accountProfiles', alice.uid);
      await deny(getDocFromServer(ref));
      await deny(setDoc(ref, { uid: alice.uid, role: 'admin' }));
      await deny(getDocsFromServer(collection(a, 'accountProfiles')));
    });
    await t.test('signed-in reader can probe a nonexistent character/session; foreign existing still denied', async () => {
      assert.equal((await getDocFromServer(doc(a, 'characters', `ghost_${suffix}`))).exists(), false);
      assert.equal((await getDocFromServer(doc(a, 'sessions', `ghost_${suffix}`))).exists(), false);
      // Unauthenticated and unapproved identities cannot even probe a nonexistent path.
      await deny(getDocFromServer(doc(anonymous, 'characters', `ghost_${suffix}`)));
      await deny(getDocFromServer(doc(carol, 'sessions', `ghost_${suffix}`)));
      // Authenticated and approved, but not the owner, still denied on existing documents.
      await deny(getDocFromServer(doc(b, 'characters', cid)));
      await deny(getDocFromServer(doc(b, 'sessions', `open_${suffix}`)));
    });
    await t.test('authenticated but unapproved identity is denied across the tenant', async () => {
      await deny(setDoc(doc(carol, 'users', carolUid), { ...profile, uid: carolUid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
      await deny(getDocFromServer(doc(carol, 'users', alice.uid)));
      await deny(getDocFromServer(doc(carol, 'characters', cid)));
      await deny(setDoc(doc(carol, 'sessions', `carol_${suffix}`), { ...session, ownerId: carolUid }));
    });
  } finally {
    await Promise.all(dbs.map(db => terminate(db)));
    await Promise.all(apps.map(app => deleteApp(app)));
  }
});
