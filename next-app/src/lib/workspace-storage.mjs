import { WORKSPACE_OWNER_STORAGE_KEY } from './workspace-owner.mjs';

export const WORKSPACE_ACCOUNT_NAMESPACE = 'ibs-account-workspace-v1:';
export const WORKSPACE_ACCOUNT_MIGRATION_PREFIX = 'ibs-account-workspace-migration-v1:';

export const LEGACY_WORKSPACE_STORAGE_KEYS = Object.freeze([
  WORKSPACE_OWNER_STORAGE_KEY,
  'ibs-next-generation-preview-theological-tensions-v1',
  'ibs-next-generation-preview-theological-dossier-versions-v1',
  'ibs-next-generation-preview-doctrine-reviews-v1',
  'ibs-next-generation-preview-claim-synthesis-v1',
  'ibs-next-generation-preview-evidence-v1',
  'inductive-bible-study-last-reading-v1',
  'ibs-next-generation-preview-drafts-v1',
  'ibs-next-generation-preview-deleted-studies-v1',
  'ibs-next-generation-preview-scripture-markup-v1',
  'ibs-next-generation-preview-word-markup-v1',
  'ibs-preview-markup-colors-v1',
  'ibs-next-generation-preview-cross-references-v1',
  'ibs-next-generation-preview-word-studies-v1',
  'ibs-workspace-introduction-completed-v1',
  'ibs-verse-of-the-day-shown-v1',
  'ibs-next-last-workspace-view-v1'
]);

let activeWorkspaceUserId = '';
const storageCache = new WeakMap();

function normalizeUserId(userId) {
  const value = String(userId || '').trim();
  if (!value) throw new TypeError('A signed-in IBS account is required to open its browser workspace.');
  return value;
}

function assertStorage(storage) {
  if (!storage || typeof storage.getItem !== 'function' ||
      typeof storage.setItem !== 'function' || typeof storage.removeItem !== 'function' ||
      typeof storage.key !== 'function' || !Number.isInteger(storage.length)) {
    throw new TypeError('Browser workspace storage is unavailable.');
  }
}

function accountPrefix(userId) {
  return WORKSPACE_ACCOUNT_NAMESPACE + encodeURIComponent(normalizeUserId(userId)) + ':';
}

export function createAccountScopedStorage(storage, userId) {
  assertStorage(storage);
  const prefix = accountPrefix(userId);

  const keys = () => {
    const result = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (typeof key === 'string' && key.startsWith(prefix)) result.push(key.slice(prefix.length));
    }
    return result;
  };

  const scoped = {
    getItem(key) {
      return storage.getItem(prefix + String(key));
    },
    setItem(key, value) {
      storage.setItem(prefix + String(key), String(value));
    },
    removeItem(key) {
      storage.removeItem(prefix + String(key));
    },
    clear() {
      keys().forEach(key => storage.removeItem(prefix + key));
    },
    key(index) {
      const position = Number(index);
      if (!Number.isInteger(position) || position < 0) return null;
      return keys()[position] ?? null;
    }
  };

  Object.defineProperty(scoped, 'length', {
    enumerable: true,
    get() { return keys().length; }
  });

  return scoped;
}

export function setActiveWorkspaceUserId(userId) {
  activeWorkspaceUserId = userId === null || userId === undefined || userId === ''
    ? ''
    : normalizeUserId(userId);
}

export function getActiveWorkspaceUserId() {
  return activeWorkspaceUserId || null;
}

/** Return the browser storage namespace for the currently verified IBS account. */
export function getWorkspaceStorage() {
  if (typeof window === 'undefined') throw new Error('Browser workspace storage is available only in a browser.');
  const userId = normalizeUserId(activeWorkspaceUserId);
  const storage = window.localStorage;
  let byUser = storageCache.get(storage);
  if (!byUser) {
    byUser = new Map();
    storageCache.set(storage, byUser);
  }
  if (!byUser.has(userId)) byUser.set(userId, createAccountScopedStorage(storage, userId));
  return byUser.get(userId);
}

function enumerateLegacyConversationKeys(storage, userId) {
  const prefix = 'ibs-ai-guide-conversation-v1:' + encodeURIComponent(userId) + ':';
  const result = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (typeof key === 'string' && key.startsWith(prefix)) result.push(key);
  }
  return result;
}

/**
 * Migrate the old origin-wide workspace only when its persisted owner matches
 * the authenticated account. Unknown or differently owned legacy data remains
 * untouched and is never made visible to another household member.
 */
export function activateWorkspaceAccount(storage, userId) {
  assertStorage(storage);
  const owner = normalizeUserId(userId);
  const scoped = createAccountScopedStorage(storage, owner);
  const migrationKey = WORKSPACE_ACCOUNT_MIGRATION_PREFIX + encodeURIComponent(owner);
  const completed = storage.getItem(migrationKey);
  if (completed) {
    return {
      status: completed,
      copiedKeys: 0,
      legacyOwnerId: String(storage.getItem(WORKSPACE_OWNER_STORAGE_KEY) || '').trim() || null
    };
  }

  const legacyOwnerId = String(storage.getItem(WORKSPACE_OWNER_STORAGE_KEY) || '').trim();
  const ownedLegacyKeys = legacyOwnerId === owner ? [...LEGACY_WORKSPACE_STORAGE_KEYS] : [];
  const conversationKeys = enumerateLegacyConversationKeys(storage, owner);
  const hasLegacyWorkspaceData = LEGACY_WORKSPACE_STORAGE_KEYS.some(key => key !== WORKSPACE_OWNER_STORAGE_KEY && storage.getItem(key) !== null);
  const copied = [];
  const rollback = [];

  try {
    for (const key of [...new Set([...ownedLegacyKeys, ...conversationKeys])]) {
      const value = storage.getItem(key);
      if (value === null || scoped.getItem(key) !== null) continue;
      rollback.push({ key, previous: null });
      scoped.setItem(key, value);
      copied.push(key);
    }

    const status = legacyOwnerId === owner
      ? 'migrated_owned_legacy_workspace'
      : legacyOwnerId
        ? 'isolated_legacy_workspace_owned_by_another_account'
        : hasLegacyWorkspaceData
          ? 'quarantined_unowned_legacy_workspace'
          : 'fresh_account_workspace';
    storage.setItem(migrationKey, status);

    return {
      status,
      copiedKeys: copied.length,
      legacyOwnerId: legacyOwnerId || null
    };
  } catch (error) {
    for (const entry of rollback.reverse()) {
      try {
        if (entry.previous === null) scoped.removeItem(entry.key);
        else scoped.setItem(entry.key, entry.previous);
      } catch (_) { /* Preserve the original storage error. */ }
    }
    throw error;
  }
}
