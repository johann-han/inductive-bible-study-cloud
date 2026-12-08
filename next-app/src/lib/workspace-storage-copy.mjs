const PROVIDERS = new Set(['supabase', 'azure_sql']);

export function getWorkspaceStorageCopy(storageProvider, workspaceBound) {
  const provider = PROVIDERS.has(storageProvider) ? storageProvider : '';
  const bound = Boolean(workspaceBound && provider);

  if (!bound) {
    return {
      sectionTitle: 'Saved study drafts',
      sectionEyebrow: 'YOUR WORKSPACE · BROWSER DRAFTS',
      studyCardLabel: 'BROWSER DRAFT',
      sectionDescription: 'These study notes are currently saved in this browser only. Open Cloud Sync, review the cloud studies and confirm the first merge to connect this workspace to your approved test account.',
      dashboardNote: 'Storage: study drafts are currently saved in this browser only. To synchronise them with your account, open Cloud Sync, review the cloud studies and confirm the first merge.',
      libraryDescription: 'Studies are currently saved in this browser. Use Cloud Sync to review the account workspace and confirm the first merge before relying on cloud synchronisation.'
    };
  }

  if (provider === 'supabase') {
    return {
      sectionTitle: 'Cloud-linked studies',
      sectionEyebrow: 'YOUR WORKSPACE · SUPABASE CLOUD RECORDS',
      studyCardLabel: 'SUPABASE CLOUD STUDY',
      sectionDescription: 'Study notes are cached in this browser and synchronised with the production Supabase database for your approved IBS test account. Changes synchronise when the cloud connection is available.',
      dashboardNote: 'Storage: study records are synchronised with the production Supabase database and cached in this browser for your approved IBS test account. Keep this browser profile associated with the same account.',
      libraryDescription: 'Study records are linked to your approved IBS test account in the production Supabase database. A local browser copy is retained for the current workspace.'
    };
  }

  return {
    sectionTitle: 'Cloud-linked studies',
    sectionEyebrow: 'YOUR WORKSPACE · AZURE SQL TEST RECORDS',
    studyCardLabel: 'AZURE SQL TEST STUDY',
    sectionDescription: 'Study notes are cached in this browser and linked to the isolated Azure SQL evaluation database. Changes synchronise when the cloud connection is available.',
    dashboardNote: 'Storage: study records are linked to the isolated Azure SQL evaluation database and cached in this browser. They are separate from the production Supabase database.',
    libraryDescription: 'Study records are linked to the isolated Azure SQL evaluation database. They are separate from the production Supabase database.'
  };
}
