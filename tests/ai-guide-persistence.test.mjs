import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conversationKey,
  conversationMessagesForStage,
  normalizeMessages,
  readConversation,
  writeConversation,
  readLastWorkspaceView,
  writeLastWorkspaceView,
  listUserConversations
} from '../next-app/src/lib/ai-guide-storage.mjs';

function memoryStorage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key(index) { return Array.from(values.keys())[index] ?? null; },
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}

test('AI guide conversation keys isolate users, passages, chapters and translations', () => {
  const base = conversationKey('user-a', 'Colossians', 1, 'BSB');
  assert.ok(base);
  assert.notEqual(base, conversationKey('user-b', 'Colossians', 1, 'BSB'));
  assert.notEqual(base, conversationKey('user-a', 'Genesis', 1, 'BSB'));
  assert.notEqual(base, conversationKey('user-a', 'Colossians', 2, 'BSB'));
  assert.notEqual(base, conversationKey('user-a', 'Colossians', 1, 'KJV'));
  assert.equal(conversationKey('', 'Colossians', 1, 'BSB'), '');
});

test('AI conversations retain a separate context for each active IBS stage', () => {
  const messages = [
    { role: 'user', content: 'What do I observe?', stage: 'observe' },
    { role: 'assistant', content: 'The passage repeats this phrase.', stage: 'observe' },
    { role: 'user', content: 'What does it mean?', stage: 'interpret' },
    { role: 'assistant', content: 'It develops the author’s argument.', stage: 'interpret' },
    { role: 'user', content: 'What doctrine follows?', stage: 'doctrine' }
  ];
  assert.deepEqual(conversationMessagesForStage(messages, 'observe').map(item => item.content), [
    'What do I observe?', 'The passage repeats this phrase.'
  ]);
  assert.deepEqual(conversationMessagesForStage(messages, 'interpret').map(item => item.content), [
    'What does it mean?', 'It develops the author’s argument.'
  ]);
  assert.deepEqual(conversationMessagesForStage(messages, 'doctrine').map(item => item.content), [
    'What doctrine follows?'
  ]);
  assert.deepEqual(conversationMessagesForStage(messages, 'apply'), []);
  assert.deepEqual(conversationMessagesForStage(messages, 'invalid'), []);
});

test('legacy untagged AI messages remain readable but are not sent as stage context', () => {
  const legacy = [{ role: 'assistant', content: 'A previous conversation before stage labels existed.' }];
  assert.deepEqual(normalizeMessages(legacy), legacy);
  assert.deepEqual(conversationMessagesForStage(legacy, 'observe'), []);
  assert.deepEqual(conversationMessagesForStage(legacy, 'interpret'), []);
});

test('AI guide conversation survives component unmount and browser reload through storage', () => {
  const storage = memoryStorage();
  const key = conversationKey('user-a', 'Colossians', 1, 'BSB');
  const messages = [
    { role: 'user', content: 'What does the repeated contrast contribute?' },
    { role: 'assistant', content: '**It develops the author’s argument.**' }
  ];
  assert.equal(writeConversation(storage, key, messages), true);
  assert.deepEqual(readConversation(storage, key), messages);
});

test('AI guide conversations cannot be read across user or passage keys', () => {
  const storage = memoryStorage();
  const key = conversationKey('user-a', 'Colossians', 1, 'BSB');
  writeConversation(storage, key, [{ role: 'assistant', content: 'Private response.' }]);
  assert.deepEqual(readConversation(storage, conversationKey('user-b', 'Colossians', 1, 'BSB')), []);
  assert.deepEqual(readConversation(storage, conversationKey('user-a', 'Genesis', 1, 'BSB')), []);
});

test('stored AI messages are validated and bounded before display', () => {
  const normalized = normalizeMessages([
    { role: 'system', content: 'not allowed' },
    { role: 'user', content: '' },
    { role: 'assistant', content: 'A valid answer.' },
    null
  ]);
  assert.deepEqual(normalized, [{ role: 'assistant', content: 'A valid answer.' }]);
  assert.equal(normalizeMessages(Array.from({ length: 105 }, (_, index) => ({
    role: 'user', content: String(index)
  }))).length, 100);
  assert.equal(normalizeMessages([{ role: 'user', content: 'x'.repeat(21000) }])[0].content.length, 20000);
});

test('invalid or unavailable browser storage fails safely', () => {
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
  assert.deepEqual(readConversation(broken, 'key'), []);
  assert.equal(writeConversation(broken, 'key', []), false);
  assert.equal(readLastWorkspaceView(broken), 'overview');
  assert.equal(writeLastWorkspaceView(broken, 'ai'), false);
});

test('last workspace page is restored and invalid page values fall back to Overview', () => {
  const storage = memoryStorage();
  assert.equal(readLastWorkspaceView(storage), 'overview');
  assert.equal(writeLastWorkspaceView(storage, 'ai'), true);
  assert.equal(readLastWorkspaceView(storage), 'ai');
  assert.equal(writeLastWorkspaceView(storage, 'not-a-page'), false);
  storage.setItem('ibs-next-last-workspace-view-v1', 'not-a-page');
  assert.equal(readLastWorkspaceView(storage), 'overview');
});

test('AI conversation archive listing exports only the requested signed-in user and preserves passage metadata', () => {
  const storage = memoryStorage();
  const owner = '2b5f8c9e-2d3a-4b91-8f11-8f1234567890';
  const other = '3c6f9d0a-4e5b-4c82-9a22-9a2345678901';
  writeConversation(storage, conversationKey(owner, 'Colossians', 1, 'BSB'), [
    { role: 'user', content: 'Question for Colossians 1?', stage: 'interpret' },
    { role: 'assistant', content: 'A grounded answer.', stage: 'interpret' }
  ]);
  writeConversation(storage, conversationKey(owner, 'Song of Solomon', 1, 'KJV'), [
    { role: 'user', content: 'Question for Song of Solomon?' }
  ]);
  writeConversation(storage, conversationKey(other, 'Genesis', 1, 'BSB'), [
    { role: 'assistant', content: 'Other account transcript.' }
  ]);

  const conversations = listUserConversations(storage, owner);
  assert.equal(conversations.length, 2);
  assert.deepEqual(conversations.map(item => item.book), ['Colossians', 'Song of Solomon']);
  assert.ok(conversations.every(item => item.userId === owner));
  assert.ok(conversations.every(item => item.id === conversationKey(owner, item.book, item.chapter, item.translation)));
  assert.deepEqual(conversations[0].messages.map(item => item.stage), ['interpret', 'interpret']);
});

test('AI conversation archive listing stops rather than silently omitting malformed stored messages', () => {
  const storage = memoryStorage();
  const owner = '2b5f8c9e-2d3a-4b91-8f11-8f1234567890';
  storage.setItem(conversationKey(owner, 'John', 6, 'BSB'), JSON.stringify([
    { role: 'user', content: 'Valid?' },
    { role: 'system', content: 'Unexpected role' }
  ]));
  assert.throws(() => listUserConversations(storage, owner), /invalid messages/);
});

test('AI Guide listens for workspace restore changes and reloads the active stored transcript', async () => {
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('../next-app/src/AiStudyGuidePage.tsx', import.meta.url), 'utf8');
  assert.match(page, /ibs-ai-guide-conversations-updated/);
  assert.match(page, /setMessages\(readConversation\(getWorkspaceStorage\(\), storageKey\)\)/);
  assert.match(page, /removeEventListener\('ibs-ai-guide-conversations-updated'/);
});

test('AI Study Guide labels each message by stage and sends only current-stage history', async () => {
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('../next-app/src/AiStudyGuidePage.tsx', import.meta.url), 'utf8');
  assert.match(page, /conversationMessagesForStage\(messages, stage\)\.slice\(-6\)/);
  assert.match(page, /role: 'user', content: userMessage, stage/);
  assert.match(page, /role: 'assistant', content: result\.answer, stage/);
  assert.match(page, /Only messages from \{STAGE_LABELS\[stage\]\} are sent as AI conversation context/);
  assert.match(page, /Earlier history · stage not recorded/);
});

test('preview AI mode uses only the isolated hourly allowance and skips production tester quota APIs', async () => {
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('../next-app/src/AiStudyGuidePage.tsx', import.meta.url), 'utf8');
  assert.match(page, /config\.previewAiMode === true/);
  assert.match(page, /requests_limit: 8/);
  assert.match(page, /if \(!session\?\.access_token \|\| previewAiMode\) return/);
  assert.match(page, /preview test requests remaining this hour/);
  assert.match(page, /Preview testing is limited to eight AI requests per hour/);
});
