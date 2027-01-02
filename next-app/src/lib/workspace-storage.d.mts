export declare const WORKSPACE_ACCOUNT_NAMESPACE: string;
export declare const WORKSPACE_ACCOUNT_MIGRATION_PREFIX: string;
export declare const LEGACY_WORKSPACE_STORAGE_KEYS: readonly string[];

export declare function createAccountScopedStorage(storage: Storage, userId: string): Storage;
export declare function setActiveWorkspaceUserId(userId: string | null): void;
export declare function getActiveWorkspaceUserId(): string | null;
export declare function getWorkspaceStorage(): Storage;
export declare function activateWorkspaceAccount(
  storage: Storage,
  userId: string
): {
  status: string;
  copiedKeys: number;
  legacyOwnerId: string | null;
};
