# Next-generation IBS — isolated Azure SQL storage

## Scope

This integration connects the new React/Vite IBS application at \`/next-preview/\` to the authenticated Azure SQL preview API. It does not change the legacy IBS page at \`/\`, the legacy Kerygma page at \`/sermon/\`, or production storage settings.

The data path is:

1. The user signs in to the dedicated **IBS Azure Preview** Supabase Auth project.
2. The new IBS client obtains the access token from that preview session.
3. The client calls the same-origin \`/api/storage/studies\` route.
4. The Render server verifies the token against the preview Auth project and uses only the verified user UUID as the Azure SQL owner.
5. The server reads or writes the isolated \`ibs_sql_evaluation\` database.

The browser never receives Azure SQL credentials. The preview API allowlist remains limited to \`/api/config\`, \`/api/storage/studies\`, and \`/api/storage/sermons\`.

## First connection and merge safeguards

- Sign-in is password-only. The preview application does not provide public registration.
- Signing in does not read or change study records.
- The first confirmed sync binds the browser-local workspace to that preview account. A different test user must use a separate browser profile; the app blocks another account before it reads any cloud records.
- **Preview cloud studies** performs a read-only GET and builds a local/cloud merge plan.
- The first PUT requires a separate **Confirm merge and sync** action.
- Study conflicts with no unambiguous timestamp are blocked. The client does not silently overwrite either copy.
- The client includes local and cloud soft-deleted studies in the merge plan.
- Permanent deletion is disabled for account-bound cloud workspaces in this release; soft-deleted rows remain recoverable. This avoids removing a local tombstone while leaving the matching Azure SQL row behind.
- A successful initial connection enables debounced, owner-scoped automatic sync. The app restores the saved Supabase session on reload, checks the persisted browser-workspace owner, and resumes automatic sync only when the account matches. A different account remains blocked and must use a separate browser profile. If an ambiguous conflict or API failure occurs, automatic sync pauses; the local browser copy remains available.
- API writes are sent in batches of no more than 200 records.

## Study record compatibility

The current cloud row schema remains unchanged:

- composite key \`(user_id, book, chapter)\`;
- four stage bodies in \`sections\`;
- \`active_section\` limited to \`observe\`, \`interpret\`, or \`apply\`;
- Doctrine active-stage marker stored in \`sections._activeStage\` with \`_activeStageUpdatedAt\`;
- \`updated_at\` represents the content revision;
- \`deleted_at\` represents the soft-delete event.

Unknown cloud JSON fields and the currently supported study-record metadata are retained by the client adapter during import and re-export. Local draft normalization now retains the cloud revision timestamp and metadata needed for round-trip compatibility.

## Current boundary

This integration covers the four study-stage notes, active stage, note-version history and the metadata already represented by the study-record adapter. Several other new-workspace research stores (for example, some markup, evidence, word-study and dossier stores) remain browser-local and must continue to be included in the full workspace archive. They are not to be described as cloud-synchronised until their own persistence adapters are implemented and tested.

## Acceptance tests

Use synthetic studies and the dedicated preview Auth user only.

1. Sign in to the new \`/next-preview/\` application.
2. Run the read-only cloud preview and inspect local/cloud counts and any conflicts.
3. Confirm the initial merge.
4. Create or edit a synthetic study and verify all four stages and the Doctrine marker in \`dbo.study_records\`.
6. Refresh the preview and verify the study content remains.
7. Sign into the same preview account in a separate browser profile and confirm the cloud study can be restored.
7. Test soft-delete, Recently Deleted and restore; confirm that the Azure SQL row retains all four stage values while \`deleted_at\` changes.
9. Sign in as a second synthetic preview user and confirm the first user's rows are not visible.
10. Verify that the live production IBS and Kerygma services and production Supabase records remain unchanged.

A passing CI run is not a substitute for the live preview, database and second-user acceptance checks.
