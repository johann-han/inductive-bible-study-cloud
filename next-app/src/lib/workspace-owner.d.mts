export declare const WORKSPACE_OWNER_STORAGE_KEY: string;
export declare function assertWorkspaceOwner(storage: Storage, userId: string): { ownerId: string | null; isUnowned: boolean };
export declare function bindWorkspaceOwner(storage: Storage, userId: string): string;

export declare function isWorkspaceOwnerBound(storage: Storage): boolean;
