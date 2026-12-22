import type { PreviewDrafts } from './bible.mjs';
import type { CloudStudyRow, StudyRecord } from './study-records.mjs';
import type { DeletedStudyEntry } from './study-recovery.mjs';

export interface StudySyncConflict {
  passage: string;
  reason: string;
  differences?: {
    stageDifferences: string[];
    stageContentDifferences?: Array<{ stage: string; local: string; cloud: string }>;
    activeStageDifferent: boolean;
    activeStageLocal?: string;
    activeStageCloud?: string;
    metadataDifferences: string[];
    conflictingVisualMarkupIds?: string[];
    visualMarkupConflicts?: Array<{
      id: string;
      local: Record<string, unknown> | null;
      cloud: Record<string, unknown> | null;
    }>;
    versionHistory?: {
      localCount: number;
      cloudCount: number;
      localOnlyCount: number;
      cloudOnlyCount: number;
      newestLocalAt: string | null;
      newestCloudAt: string | null;
    };
    conflictingVersionHistoryIds?: string[];
    versionHistoryConflicts?: Array<{
      id: string;
      local: { savedAt: string; activeStage: string; sections: Record<string, string> } | null;
      cloud: { savedAt: string; activeStage: string; sections: Record<string, string> } | null;
    }>;
  };
  localUpdatedAt?: string | null;
  cloudUpdatedAt?: string | null;
  resolutionKey?: string;
  canResolve?: boolean;
  localKind?: 'active' | 'deleted';
  cloudKind?: 'active' | 'deleted';
}
export interface StudySyncDecision {
  key: string;
  book: string;
  chapter: number;
  source: 'browser' | 'cloud' | 'combined' | 'conflict';
  label: string;
  reason: string;
  localKind: 'active' | 'deleted' | null;
  cloudKind: 'active' | 'deleted' | null;
  localUpdatedAt: string | null;
  cloudUpdatedAt: string | null;
  differences: {
    stageDifferences: string[];
    activeStageDifferent: boolean;
    metadataDifferences: string[];
    versionHistory: {
      localCount: number;
      cloudCount: number;
      localOnlyCount: number;
      cloudOnlyCount: number;
      newestLocalAt: string | null;
      newestCloudAt: string | null;
    };
  } | null;
}
export interface StudySyncSummary {
  localActive: number;
  localDeleted: number;
  cloudActive: number;
  cloudDeleted: number;
  mergedActive: number;
  mergedDeleted: number;
  rowsToSave: number;
}
export interface StudySyncPlan {
  drafts: PreviewDrafts;
  deletedStudies: DeletedStudyEntry[];
  rows: CloudStudyRow[];
  decisions: StudySyncDecision[];
  conflicts: StudySyncConflict[];
  summary: StudySyncSummary;
}
export interface StudySyncPlanOptions {
  userId: string;
  localDrafts?: PreviewDrafts;
  localDeletedStudies?: DeletedStudyEntry[];
  cloudRows?: CloudStudyRow[];
  now?: string;
  conflictResolutions?: Record<string, 'local' | 'cloud'>;
  preserveDistinctMetadata?: boolean;
}
export declare function buildStudySyncPlan(options: StudySyncPlanOptions): StudySyncPlan;
export declare function changedCloudStudyKeys(previousRows: CloudStudyRow[], nextRows: CloudStudyRow[]): string[];
export declare function draftFromCloudStudyRow(row: CloudStudyRow): {
  book: string;
  chapter: number;
  draft: PreviewDrafts[string];
  deletedAt: string | null;
};
export declare function requestStudyRows(options: { accessToken: string; fetcher?: typeof fetch }): Promise<{ rows: CloudStudyRow[] }>;
export declare function requestStudyRows(options: { accessToken: string; rows: CloudStudyRow[]; fetcher?: typeof fetch }): Promise<{ saved: number }>;
export declare function saveStudyRowsInBatches(options: {
  accessToken: string;
  rows: CloudStudyRow[];
  batchSize?: number;
  fetcher?: typeof fetch;
}): Promise<{ saved: number }>;
