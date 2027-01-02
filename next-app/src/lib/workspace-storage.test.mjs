import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateWorkspaceAccount,
  createAccountScopedStorage,
  LEGACY_WORKSPACE_STORAGE_KEYS,
  WORKSPACE_ACCOUNT_MIGRATION_PREFIX,
  getActiveWorkspaceUserId,
  getWorkspaceStorage,
  setActiveWorkspaceUserId
} from './workspace-storage.mjs';
import { WORKSPACE_OWNER_STORAGE_KEY } from './workspace-owner.mjs';

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get length() { return values.size; },
    key(index) { return Array.from(values.keys())[index] ?? null; },
    getItem(key) { return values.has(String(key)) ? values.get(String(key)) : null; },
    setItem(key, value) { values.set(String(key), String(value)); },
    removeItem(key) { values.delete(String(key)); },
    clear() { values.clear(); },
    snapshot() { return Object.fromEntries(values); }
  };
}

test('each signed-in account reads and writes only its own namespace', () => {
  const base = memoryStorage();
  const alice = createAccountScopedStorage(base, 'user-alice');
  const bob = createAccountScopedStorage(base, 'user-bob');

  alice.setItem('study-drafts', 'alice notes');
  bob.setItem('study-drafts', 'bob notes');

  assert.equal(alice.getItem('study-drafts'), 'alice notes');
  assert.equal(bob.getItem('study-drafts'), 'bob notes');
  assert.equal(createAccountScopedStorage(base, 'user-charlie').getItem('study-drafts'), null);
  assert.equal(base.length, 2);
});

test('scoped Storage enumeration, removal and clear are limited to the current account', () => {
  const base = memoryStorage();
  const alice = createAccountScopedStorage(base, 'alice');
  const bob = createAccountScopedStorage(base, 'bob');
  alice.setItem('drafts', 'a');
  alice.setItem('markup', 'b');
  bob.setItem('drafts', 'c');

  assert.equal(alice.length, 2);
  assert.deepEqual([alice.key(0), alice.key(1)].sort(), ['drafts', 'markup']);
  alice.removeItem('drafts');
  assert.equal(alice.length, 1);
  alice.clear();
  assert.equal(alice.length, 0);
  assert.equal(bob.getItem('drafts'), 'c');
  assert.equal(base.length, 1);
});

test('matching legacy owner data is copied into that account namespace without deleting the source', () => {
  const legacyDrafts = JSON.stringify({ 'Micah|6': { observe: 'Micah observations' } });
  const base = memoryStorage({
    [WORKSPACE_OWNER_STORAGE_KEY]: 'user-phd',
    [LEGACY_WORKSPACE_STORAGE_KEYS[7]]: legacyDrafts,
    'ibs-ai-guide-conversation-v1:user-phd:micah:6:BSB': '[{"role":"user","content":"Explain Micah 6"}]'
  });

  const result = activateWorkspaceAccount(base, 'user-phd');
  const scoped = createAccountScopedStorage(base, 'user-phd');

  assert.equal(result.status, 'migrated_owned_legacy_workspace');
  assert.equal(result.copiedKeys, 3);
  assert.equal(scoped.getItem(WORKSPACE_OWNER_STORAGE_KEY), 'user-phd');
  assert.equal(scoped.getItem(LEGACY_WORKSPACE_STORAGE_KEYS[7]), legacyDrafts);
  assert.equal(scoped.getItem('ibs-ai-guide-conversation-v1:user-phd:micah:6:BSB'), '[{"role":"user","content":"Explain Micah 6"}]');
  assert.equal(base.getItem(LEGACY_WORKSPACE_STORAGE_KEYS[7]), legacyDrafts);
  assert.equal(base.getItem(WORKSPACE_OWNER_STORAGE_KEY), 'user-phd');
  assert.equal(base.getItem(WORKSPACE_ACCOUNT_MIGRATION_PREFIX + 'user-phd'), 'migrated_owned_legacy_workspace');
});

test('another household account never receives the first account legacy workspace', () => {
  const legacyDrafts = JSON.stringify({ 'Micah|6': { observe: 'Private notes' } });
  const base = memoryStorage({
    [WORKSPACE_OWNER_STORAGE_KEY]: 'user-phd',
    [LEGACY_WORKSPACE_STORAGE_KEYS[7]]: legacyDrafts
  });

  const result = activateWorkspaceAccount(base, 'user-household-member');
  const other = createAccountScopedStorage(base, 'user-household-member');

  assert.equal(result.status, 'isolated_legacy_workspace_owned_by_another_account');
  assert.equal(result.copiedKeys, 0);
  assert.equal(other.getItem(LEGACY_WORKSPACE_STORAGE_KEYS[7]), null);
  assert.equal(base.getItem(LEGACY_WORKSPACE_STORAGE_KEYS[7]), legacyDrafts);
});

test('unowned legacy data is quarantined instead of being assigned to the first new account', () => {
  const legacyDrafts = JSON.stringify({ 'Micah|6': { observe: 'Unowned notes' } });
  const base = memoryStorage({ [LEGACY_WORKSPACE_STORAGE_KEYS[7]]: legacyDrafts });

  const result = activateWorkspaceAccount(base, 'new-user');
  const scoped = createAccountScopedStorage(base, 'new-user');

  assert.equal(result.status, 'quarantined_unowned_legacy_workspace');
  assert.equal(scoped.getItem(LEGACY_WORKSPACE_STORAGE_KEYS[7]), null);
  assert.equal(base.getItem(LEGACY_WORKSPACE_STORAGE_KEYS[7]), legacyDrafts);
});

test('legacy data is copied only once and never overwrites an existing account namespace', () => {
  const base = memoryStorage({
    [WORKSPACE_OWNER_STORAGE_KEY]: 'alice',
    [LEGACY_WORKSPACE_STORAGE_KEYS[7]]: 'legacy version'
  });
  const alice = createAccountScopedStorage(base, 'alice');
  alice.setItem(LEGACY_WORKSPACE_STORAGE_KEYS[7], 'current version');

  const first = activateWorkspaceAccount(base, 'alice');
  const second = activateWorkspaceAccount(base, 'alice');
  assert.equal(first.copiedKeys, 1); // the owner marker is copied; existing drafts remain untouched
  assert.equal(second.copiedKeys, 0);
  assert.equal(alice.getItem(LEGACY_WORKSPACE_STORAGE_KEYS[7]), 'current version');
});

test('AI Guide legacy conversations are migrated only for the matching user id', () => {
  const conversationKey = 'ibs-ai-guide-conversation-v1:alice:john:3:BSB';
  const base = memoryStorage({ [conversationKey]: '[{"role":"user","content":"John 3"}]' });

  const result = activateWorkspaceAccount(base, 'alice');
  const scoped = createAccountScopedStorage(base, 'alice');
  assert.equal(result.copiedKeys, 1);
  assert.equal(scoped.getItem(conversationKey), base.getItem(conversationKey));
});

test('active account context is required and is reset on sign-out', () => {
  setActiveWorkspaceUserId(null);
  assert.equal(getActiveWorkspaceUserId(), null);
  assert.throws(() => getWorkspaceStorage(), /signed-in IBS account/);
  setActiveWorkspaceUserId('alice');
  assert.equal(getActiveWorkspaceUserId(), 'alice');
  setActiveWorkspaceUserId(null);
  assert.equal(getActiveWorkspaceUserId(), null);
});
