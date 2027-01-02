# New IBS data persistence and backup matrix

This matrix describes the new IBS service after the December 2026 release-readiness review. It distinguishes cloud-synchronised study records from browser-local research stores. Browser-local data are not silently uploaded by the Cloud Sync panel.

## Cloud-synchronised

| Data | Storage | Behaviour |
|---|---|---|
| Bible study records | Production Supabase `public.study_records` | Rows are owned by the signed-in Supabase user. RLS restricts reads and writes to `auth.uid() = user_id`. |
| Recently Deleted studies | Included in the study-record cloud merge as deletion state/tombstones | Recoverable deletion state is retained with the account's study records. |

## Browser-local research stores

| Data | Browser storage / backup |
|---|---|
| Scripture verse and phrase markup | Browser localStorage; included in Export workspace archive |
| Word-level markup and markup colours | Browser localStorage; included in Export workspace archive |
| Word Studies | Browser localStorage; included in Export workspace archive |
| User-created Cross-references | Browser localStorage; included in Export workspace archive |
| Evidence Manager records | Browser localStorage; included in Export workspace archive |
| Claim Synthesis | Browser localStorage; included in Export workspace archive |
| Doctrine Reviews | Browser localStorage; included in Export workspace archive |
| Theological Tension Register and its history | Browser localStorage; included in Export workspace archive |
| Theological Dossier versions | Browser localStorage; included in Export workspace archive |
| AI Study Guide question/answer conversations | Browser localStorage, isolated by signed-in user and passage; included in version-4 workspace archives for the currently signed-in account, but not synchronised to Supabase |
| Last reading position and last workspace page | Browser localStorage preferences; not part of cloud study sync |

## Backup and restore behaviour

- Export workspace creates a version-4 JSON archive for the supported browser-local stores, including the current user's AI Guide conversations and the owning Supabase user ID, with schema checks and a 25 MB import limit. Existing version-1, version-2 and version-3 archives remain importable.
- Import is previewed and schema-validated before the user confirms. Conflicting records require explicit decisions. Exact historical-note reuse across different passage records is flagged for acknowledgement without deleting or rewriting history.
- Storage writes and removals snapshot prior values and attempt reverse-order rollback if a later operation fails.
- The export is not a server-side backup and is not stored automatically in Supabase. The user must download it and keep it in a safe location.
- Workspace archives are bound to the owning Supabase user ID. Export first checks that the browser-local workspace is not already bound to a different account. Restore rejects a version-4 archive belonging to another account and verifies the local workspace owner again before any write. Older archives without owner metadata require explicit confirmation that the user is authorised to import them. AI Guide transcript records must also belong to the archive owner. They remain browser-local until exported and are not cloud-synchronised.
- A workspace bound to one account must not be opened by a different test account in the same browser profile. Separate test users should use separate browser profiles.

## Release recommendation

Before inviting external testers, explain that Cloud Sync covers study notes and Recently Deleted, while the research collections listed above remain browser-local and must be protected with Export workspace. Cross-device cloud sync for those research collections is a separate feature and should not be implied by the current Cloud Sync status label.