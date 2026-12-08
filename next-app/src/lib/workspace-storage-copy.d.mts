export type WorkspaceStorageProvider = 'supabase' | 'azure_sql' | '';

export type WorkspaceStorageCopy = {
  sectionTitle: string;
  sectionEyebrow: string;
  studyCardLabel: string;
  sectionDescription: string;
  dashboardNote: string;
  libraryDescription: string;
};

export function getWorkspaceStorageCopy(
  storageProvider: WorkspaceStorageProvider | string | null | undefined,
  workspaceBound: boolean
): WorkspaceStorageCopy;
