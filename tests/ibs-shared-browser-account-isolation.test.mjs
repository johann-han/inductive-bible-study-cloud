import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  activateWorkspaceAccount,
  createAccountScopedStorage
} from '../next-app/src/lib/workspace-storage.mjs';
import { WORKSPACE_OWNER_STORAGE_KEY } from '../next-app/src/lib/workspace-owner.mjs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const cloudSync = readFileSync(new URL('../next-app/src/CloudSyncPanel.tsx', import.meta.url), 'utf8');
const aiGuide = readFileSync(new URL('../next-app/src/AiStudyGuidePage.tsx', import.meta.url), 'utf8');

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get length() { return values.size; },
    key(index) { return Array.from(values.keys())[index] ?? null; },
    getItem(key) { return values.has(String(key)) ? values.get(String(key)) : null; },
    setItem(key, value) { values.set(String(key), String(value)); },
    removeItem(key) { values.delete(String(key)); }
  };
}

test('a shared browser preserves each household member workspace across sign-out and sign-in', () => {
  const base = memoryStorage({
    [WORKSPACE_OWNER_STORAGE_KEY]: 'phd-user',
    'ibs-next-generation-preview-drafts-v1': JSON.stringify({
      'Micah|6': { observe: 'Private Micah 6 notes' }
    })
  });

  activateWorkspaceAccount(base, 'phd-user');
  const phd = createAccountScopedStorage(base, 'phd-user');
  const householdMember = createAccountScopedStorage(base, 'household-user');

  assert.equal(phd.getItem('ibs-next-generation-preview-drafts-v1'),
    JSON.stringify({ 'Micah|6': { observe: 'Private Micah 6 notes' } }));
  assert.equal(householdMember.getItem('ibs-next-generation-preview-drafts-v1'), null);

  householdMember.setItem('ibs-next-generation-preview-drafts-v1',
    JSON.stringify({ 'John|3': { observe: 'Different person's notes' } }));

  assert.equal(phd.getItem('ibs-next-generation-preview-drafts-v1'),
    JSON.stringify({ 'Micah|6': { observe: 'Private Micah 6 notes' } }));
  assert.equal(householdMember.getItem('ibs-next-generation-preview-drafts-v1'),
    JSON.stringify({ 'John|3': { observe: "Different person's notes" } }));
});

test('the access gate activates storage only after account approval and passes the authenticated user id', () => {
  assert.match(app, /activateWorkspaceAccount\(window\.localStorage, normalizedUserId\)/);
  assert.match(app, /setActiveWorkspaceUserId\(normalizedUserId\)/);
  assert.match(app, /verifyAccess\(session\.access_token, session\.user\.id\)/);
  assert.match(app, /setActiveWorkspaceUserId\(null\)/);
  assert.match(app, /if \(status === 'approved'\) return/);
  assert.equal(app.split('window.localStorage').length - 1, 2,
    'only the guarded legacy migration may access raw origin-wide localStorage');
});

test('study editor, Cloud Sync and AI Guide read and write the active account namespace', () => {
  assert.match(app, /getWorkspaceStorage\(\)/);
  assert.match(cloudSync, /getWorkspaceStorage\(\)/);
  assert.match(cloudSync, /getActiveWorkspaceUserId\(\) !== nextSession\.user\.id/);
  assert.match(aiGuide, /getWorkspaceStorage\(\)/);
  assert.doesNotMatch(cloudSync, /window\.localStorage/);
  assert.doesNotMatch(aiGuide, /window\.localStorage/);
});

test('all local Bible and research stores use the shared account-scoped storage adapter', () => {
  for (const path of [
    '../next-app/src/lib/bible.mjs',
    '../next-app/src/lib/cross-references.mjs',
    '../next-app/src/lib/scripture-markup.mjs',
    '../next-app/src/lib/scripture-word-markup.mjs',
    '../next-app/src/lib/word-studies.mjs'
  ]) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(source, /getWorkspaceStorage/);
    assert.doesNotMatch(source, /window\.localStorage/);
  }
});
