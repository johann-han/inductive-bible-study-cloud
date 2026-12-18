export type WorkspaceArchiveStore =
  | 'drafts' | 'scriptureMarkup' | 'wordMarkup' | 'markupColors' | 'crossReferences'
  | 'deletedStudies' | 'evidence' | 'claimSynthesis' | 'doctrineReviews' | 'theologicalTensions' | 'dossierVersions' | 'wordStudies' | 'aiGuideConversations';
export interface ArchiveIntegrityWarning { code: string; passageKey: string; historyId: string; stage: string; relatedPassageKey: string; message: string; }
export interface ValidatedWorkspaceArchive {
  kind: 'workspace' | 'dossier';
  archiveVersion: number;
  exportedAt: string | null;
  ownerUserId: string | null;
  stores: Partial<Record<WorkspaceArchiveStore, unknown>>;
  counts: Partial<Record<WorkspaceArchiveStore, number>>;
  warnings: ArchiveIntegrityWarning[];
}
export declare const WORKSPACE_ARCHIVE_STORES: Readonly<Record<WorkspaceArchiveStore, string>>;
export declare function buildWorkspaceArchive(stores: Partial<Record<WorkspaceArchiveStore, unknown>>, metadata: { exportedAt?: string; ownerUserId: string }): Record<string, unknown>;
export declare function validateWorkspaceArchive(input: string | unknown): ValidatedWorkspaceArchive;
export declare function planWorkspaceArchiveImport(validated: ValidatedWorkspaceArchive, currentStores: Record<string, unknown>): Record<string, { incomingCount: number; identical: number; conflicting: number; newItems: number; conflicts: Array<{ id: string; store: string; description: string }> }>;
export declare function applyWorkspaceArchiveImport(validated: ValidatedWorkspaceArchive, currentStores: Record<string, unknown>, decisions?: Record<string, 'keep' | 'replace' | 'duplicate'>, mode?: 'merge' | 'replace'): Record<string, unknown>;
