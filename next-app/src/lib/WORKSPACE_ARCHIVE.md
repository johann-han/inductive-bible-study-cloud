# Validated IBS workspace archives

The archive validation and import-planning module is pure: it has no browser-storage or network side effects. A separate storage adapter is invoked only by the explicit Restore button after the user has reviewed the archive and confirmed the operation.

## Formats

- `ibs-workspace-archive` version 4 includes the supported browser-local stores, exact per-store counts, and the owning Supabase user ID. Version 4 exports include the currently signed-in account's AI Study Guide conversations.
- Versions 1, 2 and 3 remain importable for backward compatibility. Version 3 archives with a single account-scoped AI conversation can infer the owner from that conversation; older archives without owner identity require explicit user acknowledgement before import.
- Existing `ibs-theological-dossier-archive` version 1 files are accepted and mapped to the dossier-version store.

## Safety model

1. Parse JSON and enforce a 25 MB input limit.
2. Reject unsupported formats/versions, unsupported stores, altered counts and invalid schema fields.
3. Validate passage bounds, allowed stage/status/assessment values, markup ranges, unique IDs, safe object keys and history checkpoints.
4. Require a valid owner ID for version 4 and verify all included AI Guide conversations belong to that owner.
5. Check the browser workspace owner against the authenticated Supabase account before export and restore. Refuse an account switch in a browser profile already bound to a different user.
6. Require explicit acknowledgement before importing legacy archives that do not record their owner.
7. Build a preflight report distinguishing new, byte-equivalent and conflicting records.
8. Merge by default: existing local data wins unless a conflict decision is supplied.
9. Support explicit Keep / Replace / Duplicate decisions only where a separate copy has a well-defined representation. Single-value draft, claim and doctrine records support Keep or Replace.
10. Replace mode requires an explicit decision for every differing duplicate.
11. The storage adapter snapshots every affected key before the first write, then commits the reviewed values. If a write fails, attempted writes are rolled back in reverse order.
12. When an unowned browser workspace accepts a restore, its owner marker is committed in the same rollback-protected write set.
13. If rollback also fails, restoration reports that it was incomplete rather than claiming success. This is covered by an injected-storage failure test.

Exact same-stage historical-note reuse across two passage records is shown as a non-destructive integrity warning and requires acknowledgement before restore. No historical text is automatically removed or rewritten.

Unknown extension fields inside supported records are preserved. This matters for forward compatibility and research provenance.

## Scope

- Version 4 archives cover the thirteen browser-local stores listed in `WORKSPACE_ARCHIVE_STORES`, including source-attributed Word Studies (Strong’s ID, occurrence reference, translation, morphology, lexicon senses, source and researcher notes) and account-scoped AI Study Guide conversations.
- Archives do not export or migrate Supabase records, production data rows, authentication tokens, passwords or server secrets.
- AI Guide conversations and research collections remain browser-local and are included only when the user downloads a workspace archive.
- Browser-based acceptance on the PR preview remains a separate release gate.
