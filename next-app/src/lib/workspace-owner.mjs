export const WORKSPACE_OWNER_STORAGE_KEY = 'ibs-next-generation-preview-cloud-owner-v1';

function assertStorage(storage) {
  if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
    throw new TypeError('Browser workspace storage is unavailable.');
  }
}

function normalizeUserId(userId) {
  const value = String(userId || '').trim();
  if (!value) throw new TypeError('A signed-in preview account is required.');
  return value;
}

/**
 * Rejects a mismatched owner marker inside one account's isolated browser
 * namespace. Different household accounts use separate namespaces on the
 * same browser. An unowned account namespace may be adopted only after the
 * user reviews and confirms the first cloud sync.
 */
export function assertWorkspaceOwner(storage, userId) {
  assertStorage(storage);
  const expected = normalizeUserId(userId);
  const current = String(storage.getItem(WORKSPACE_OWNER_STORAGE_KEY) || '').trim();
  if (current && current !== expected) {
    throw new Error('This account-specific browser workspace is associated with a different account. Sign in with its owning account. No study records were read or changed.');
  }
  return { ownerId: current || null, isUnowned: !current };
}

/** Bind an unowned browser workspace to the account confirming its first sync. */
export function bindWorkspaceOwner(storage, userId) {
  assertStorage(storage);
  const expected = normalizeUserId(userId);
  const existing = assertWorkspaceOwner(storage, expected);
  if (existing.ownerId) return existing.ownerId;
  storage.setItem(WORKSPACE_OWNER_STORAGE_KEY, expected);
  const saved = String(storage.getItem(WORKSPACE_OWNER_STORAGE_KEY) || '').trim();
  if (saved !== expected) {
    throw new Error('The browser workspace could not be associated with this preview account. No cloud records were written.');
  }
  return saved;
}

/** True once this browser-local workspace has been associated with a preview account. */
export function isWorkspaceOwnerBound(storage) {
  assertStorage(storage);
  return Boolean(String(storage.getItem(WORKSPACE_OWNER_STORAGE_KEY) || '').trim());
}
