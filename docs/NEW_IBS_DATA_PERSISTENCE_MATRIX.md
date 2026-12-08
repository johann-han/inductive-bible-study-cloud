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
| AI Study Guide question/answer conversations | Browser localStorage, isolated by signed-in user and passage; not currently included in the workspace archive |
| Last reading position and last workspace page | Browser localStorage preferences; not part of cloud study sync |

## Backup and restore behaviour

- Export workspace creates a versioned JSON archive for the supported browser-local stores, with schema checks and a 25 MB import limit.
- Import is previewed and schema-validated before the user confirms. Conflicting records require explicit decisions.
- Storage writes snapshot prior values and attempt rollback if a later write fails.
- The export is not a server-side backup and is not stored automatically in Supabase. The user must download it and keep it in a safe location.
- AI Guide conversations are not included in the current workspace archive; users should not treat them as part of the permanent study record.
- A workspace bound to one account must not be opened by a different test account in the same browser profile. Separate test users should use separate browser profiles.

## Release recommendation

Before inviting external testers, explain that Cloud Sync covers study notes and Recently Deleted, while the research collections listed above remain browser-local and must be protected with Export workspace. Cross-device cloud sync for those research collections is a separate feature and should not be implied by the current Cloud Sync status label.