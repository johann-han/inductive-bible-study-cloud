const PROVIDERS = new Set(['supabase', 'azure_sql']);

export function getWorkspaceStorageCopy(storageProvider, workspaceBound) {
  const provider = PROVIDERS.has(storageProvider) ? storageProvider : '';
  const bound = Boolean(workspaceBound && provider);

  if (!bound) {
    return {
      sectionTitle: 'Saved study drafts',
      sectionEyebrow: 'YOUR WORKSPACE · BROWSER DRAFTS',
      studyCardLabel: 'BROWSER DRAFT',
      sectionDescription: 'These study notes are saved in this browser only, in a separate workspace for the signed-in account. Open Cloud Sync, review the cloud studies and confirm the first merge to connect this workspace to your approved test account. Other household accounts use separate browser workspaces.',
      dashboardNote: 'Storage: study drafts are saved in this browser only, in a separate workspace for the signed-in account. To synchronise them with your account, open Cloud Sync, review the cloud studies and confirm the first merge.',
      libraryDescription: 'Studies are saved in this browser only, in a separate workspace for the signed-in account. Use Cloud Sync to review the account workspace and confirm the first merge before relying on cloud synchronisation.'
    };
  }

  if (provider === 'supabase') {
    return {
      sectionTitle: 'Cloud-linked studies',
      sectionEyebrow: 'YOUR WORKSPACE · SUPABASE CLOUD RECORDS',
      studyCardLabel: 'SUPABASE CLOUD STUDY',
      sectionDescription: 'Study notes are cached in this browser's separate workspace for your account and synchronised with the production Supabase database. Other household accounts use separate browser workspaces. Changes synchronise when the cloud connection is available.',
      dashboardNote: 'Storage: study records are synchronised with the production Supabase database and cached in this browser's separate workspace for your account. Sign out when another household member is ready to use IBS.',
      libraryDescription: 'Study records are linked to your approved IBS account in the production Supabase database. A separate local browser copy is retained for each account.'
    };
  }

  return {
    sectionTitle: 'Cloud-linked studies',
    sectionEyebrow: 'YOUR WORKSPACE · AZURE SQL TEST RECORDS',
    studyCardLabel: 'AZURE SQL TEST STUDY',
    sectionDescription: 'Study notes are cached in this browser's separate workspace for your account and linked to the isolated Azure SQL evaluation database. Other household accounts use separate browser workspaces. Changes synchronise when the cloud connection is available.',
    dashboardNote: 'Storage: study records are linked to the isolated Azure SQL evaluation database and cached in this browser. They are separate from the production Supabase database.',
    libraryDescription: 'Study records are linked to the isolated Azure SQL evaluation database. Each account has a separate browser workspace, and these records are separate from production Supabase.'
  };
}
