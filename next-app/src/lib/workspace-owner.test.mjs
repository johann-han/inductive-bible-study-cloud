import test from 'node:test';
import assert from 'node:assert/strict';
import { assertWorkspaceOwner, bindWorkspaceOwner, WORKSPACE_OWNER_STORAGE_KEY } from './workspace-owner.mjs';

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}

test('allows an unowned workspace to be reviewed for its first preview account', () => {
  const storage = memoryStorage();
  assert.deepEqual(assertWorkspaceOwner(storage, 'preview-user-a'), { ownerId: null, isUnowned: true });
});

test('binds the browser workspace only to the account confirming its first sync', () => {
  const storage = memoryStorage();
  assert.equal(bindWorkspaceOwner(storage, 'preview-user-a'), 'preview-user-a');
  assert.equal(storage.getItem(WORKSPACE_OWNER_STORAGE_KEY), 'preview-user-a');
  assert.deepEqual(assertWorkspaceOwner(storage, 'preview-user-a'), { ownerId: 'preview-user-a', isUnowned: false });
});

test('blocks a different preview account from reading or synchronising the same browser workspace', () => {
  const storage = memoryStorage({ [WORKSPACE_OWNER_STORAGE_KEY]: 'preview-user-a' });
  assert.throws(
    () => assertWorkspaceOwner(storage, 'preview-user-b'),
    /separate browser profile/
  );
  assert.throws(
    () => bindWorkspaceOwner(storage, 'preview-user-b'),
    /separate browser profile/
  );
  assert.equal(storage.getItem(WORKSPACE_OWNER_STORAGE_KEY), 'preview-user-a');
});

test('does not report a workspace as bound if storage refuses the owner marker', () => {
  const storage = {
    getItem() { return null; },
    setItem() { throw new Error('quota exceeded'); }
  };
  assert.throws(() => bindWorkspaceOwner(storage, 'preview-user-a'), /quota exceeded/);
});

test('rejects an empty account identity', () => {
  const storage = memoryStorage();
  assert.throws(() => assertWorkspaceOwner(storage, ''), /signed-in preview account/);
});

test('an account-bound browser workspace remains owned by the original user after a failed account switch', () => {
  const storage = memoryStorage({ [WORKSPACE_OWNER_STORAGE_KEY]: 'user-a' });
  assert.throws(() => assertWorkspaceOwner(storage, 'user-b'), /separate browser profile/);
  assert.equal(storage.getItem(WORKSPACE_OWNER_STORAGE_KEY), 'user-a');
  assert.deepEqual(assertWorkspaceOwner(storage, 'user-a'), { ownerId: 'user-a', isUnowned: false });
});
