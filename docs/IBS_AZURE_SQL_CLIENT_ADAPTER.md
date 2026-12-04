# IBS and Kerygma — Azure SQL client integration

## Scope

This branch wires the existing IBS and Kerygma browser sync flows to the authenticated Render Azure SQL storage API introduced by PR #195.

It does not add a new sign-in system. Supabase Auth remains responsible for sign-in, session refresh and identity. The browser sends the existing Supabase bearer access token to the Render API; it never receives Azure SQL credentials.

## Provider selection

The server selects Azure SQL only when both server-side flags are configured:

- IBS_AZURE_SQL_ENABLED=true
- IBS_STORAGE_PROVIDER=azure_sql

Otherwise /api/config returns storageProvider=supabase and both apps retain their existing Supabase table path.

The browser reads only the storageProvider value returned by /api/config. It cannot select an arbitrary database endpoint and it does not read Azure SQL credentials.

## IBS compatibility

The client keeps the existing per-user library merge and local-storage backup behaviour. It maps study rows to the existing record shape and preserves the complete sections JSON object.

Doctrine remains compatible with the existing SQL CHECK constraint:

- active_section is written as interpret while Doctrine is active.
- sections._activeStage is written as doctrine.
- sections._activeStageUpdatedAt is written with the same revision timestamp as updated_at.
- A Doctrine marker is trusted only when the two timestamps match.
- Unrecognised cloud JSON fields are carried through the local merge and written back.

Tombstones continue to use deleted_at and are sent through the same owner-scoped API.

## Soft deletion and recovery

The legacy IBS Study Library removes a deleted study from its active list and records a deletion tombstone. The Azure SQL sync must preserve the row's last saved `sections` JSON and study metadata while setting `deleted_at`; it must not replace the four note stages with empty strings. `updated_at` remains the timestamp of the last content update, while `deleted_at` records the deletion event.

The legacy IBS screen in this branch does not expose a Recently Deleted view. Recovery is available through the full-workspace JSON backup/restore flow: restore a backup entry newer than the tombstone and sync it to clear `deleted_at`. The separate next-generation preview's Recently Deleted view currently uses browser-local storage and is not the Azure SQL client.

## Kerygma compatibility

Kerygma retains its current local sermon merge, account-owner protection, built-in sample filtering and pending-deletion queue. In Azure SQL mode it reads and writes the same complete sermon_data object, including nested inductiveStudySource packets.

The Kerygma storage path does not depend on an AI provider being configured. AI requests continue to use their existing independent server routes.

## Kerygma soft-delete recovery

Kerygma deletion tombstones retain the complete `sermon_data` object. The Kerygma Sermon Vault now reads authenticated cloud tombstones into a separate Recently Deleted view rather than dropping them from the user's visible recovery options. Restoring a sermon upserts the original `sermon_id` with its complete data and a new `updated_at`, while setting `deleted_at` to null. This is supported for both the Azure SQL API and the existing Supabase fallback.

The recovery list is scoped to the currently authenticated user and is populated from the server's owner-scoped GET response. It does not restore records belonging to another account.

## Preview boundary

The existing server deliberately returns 503 for all /api/* routes in Render pull-request previews. This branch does not relax that protection. Therefore the client can be statically tested and built in CI, but the Render PR preview will not authenticate or synchronise cloud data until a separately reviewed staging-preview policy is introduced.

Do not add Azure SQL credentials or enable either provider flag on the production Render service for this PR. A controlled storage test requires an isolated preview/staging identity and an explicitly approved database target. Supabase remains the production source of truth, and existing production rows must not be copied or modified.

## Verification

The Node suite includes static adapter checks confirming:

- Both browser clients use server-reported provider selection.
- Both keep the Supabase fallback path.
- IBS preserves the timestamped Doctrine marker and unknown JSON metadata.
- Kerygma uses the same API contract for reads, writes and pending deletion tombstones.
- No Azure SQL username, password, server or database name is embedded in browser source.

The Azure SQL store's separate unit tests use a fake driver. Live connectivity is not claimed until a controlled staging service is configured and tested.
