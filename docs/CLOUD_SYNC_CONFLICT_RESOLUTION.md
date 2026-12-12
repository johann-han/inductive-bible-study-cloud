# Cloud study conflict resolution

## Review before writing

A cloud review is read-only. It compares the signed-in user's browser workspace with the cloud study_records rows and builds a non-mutating merge plan. When the same passage has different content but no trustworthy timestamp ordering, automatic sync pauses rather than selecting a winner silently.

## User-selected resolution

For each resolvable passage, the user must choose one complete copy:

- **Browser copy** keeps the current local study and writes that version to cloud storage.
- **Cloud copy** imports the cloud study into the browser workspace and keeps that version in cloud storage.

The choice also retains the selected copy's active/deleted state. A deleted copy remains in Recently Deleted; an active copy remains active. Conflicting version-history IDs are treated as a conflict rather than being deduplicated when their snapshots differ. The review can expand those history entries and compare the saved timestamp, active stage and full text of each study stage. The conflict review uses a wider desktop panel, with one outer scroll area instead of a small nested conflict-list scroll box.

These choices are per passage. The app does not silently combine competing stage notes or metadata into a synthetic record.

## Confirmation and data-integrity safeguards

1. Reviewing and selecting copies does not write any cloud or local study records.
2. The user must select a copy for every resolvable conflict.
3. Malformed or unidentified cloud rows are not given a manual override in this panel; the merge remains blocked.
4. Before writing, the app re-reads cloud rows and checks that both the browser workspace and cloud rows still match the reviewed snapshot.
5. If either side changed after review, all choices are cleared and a fresh read-only preview is required.
6. Only the separate Confirm merge and sync action writes the reviewed plan.
7. Users should export the workspace first when they need an independent backup of both competing copies.

The first cloud write still binds the browser-local workspace to the authenticated account. Existing owner-scoped row-level security and server-side account checks remain in force.