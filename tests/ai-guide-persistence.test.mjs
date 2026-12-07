import test from 'node:test';
import assert from 'node:assert/strict';
import {
  conversationKey,
  normalizeMessages,
  readConversation,
  writeConversation,
  readLastWorkspaceView,
  writeLastWorkspaceView
} from '../next-app/src/lib/ai-guide-storage.mjs';

function memoryStorage() {
  const values = new Map();
  return {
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
