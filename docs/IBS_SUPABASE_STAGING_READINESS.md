# IBS Supabase integration — staging readiness and safety plan

**Audit date:** 3 December 2026  
**Repository branch:** `feat/ibs-study-library-recovery-import`  
**Supabase project:** `johann-han's Inductive Study App`  
**Project reference:** `oepxacbujcyecslsodak`  
**Scope:** Read-only project/schema/policy audit and code-side preparation. No database writes, migrations, branch creation, credential changes, or production deployment were performed.

## Current project and data verification

The connected IBS Supabase project is `ACTIVE_HEALTHY`. No Supabase development branches currently exist.

An exact, read-only aggregate query returned:

| Table | Total rows | Active rows | Soft-deleted rows |
|---|---:|---:|---:|
| `public.study_records` | 10 | 8 | 2 |
| `public.kerygma_sermons` | 3 | 3 | 0 |

No row contents, note bodies, sermon payloads, or personal data were selected. The compact `list_tables` metadata response reported a zero row estimate; that estimate was **not** an accurate count. The aggregate query above is the verified count and supersedes any earlier zero-row assumption.

**Safety consequence:** these tables contain existing user records. Do not run integration tests, writes, seed data, migrations, destructive queries, or account experiments against this project. Preserve all 13 records.

## Verified database contract

### `public.study_records`

- Composite primary key: `(user_id, book, chapter)`.
- `user_id` is a UUID referencing `auth.users(id)`.
- `sections` is JSONB and must be an object.
- `active_section` has a database CHECK constraint permitting only `observe`, `interpret`, and `apply`.
- `updated_at` and nullable `deleted_at` support timestamps and soft deletion.
- RLS is enabled.
- SELECT, INSERT, UPDATE and DELETE policies target the `authenticated` role and restrict the row to `auth.uid() = user_id`. UPDATE has both `USING` and `WITH CHECK` ownership predicates.

### `public.kerygma_sermons`

- Composite primary key: `(user_id, sermon_id)`.
- Sermon payload is JSONB; soft deletion uses nullable `deleted_at`.
- RLS is enabled.
- SELECT, INSERT, UPDATE and DELETE policies target the `authenticated` role and restrict the row to `auth.uid() = user_id`. UPDATE has both ownership predicates.

### Migration history observed

- `20261030172334 create_kerygma_sermons`
- `20261030173218 remove_unused_kerygma_sermons_index`
- `20261104192339 security_hardening`
- `20261105180551 ibs_access_requests`

No schema was changed during this audit.

## Existing application integration boundaries

- The new React/Vite preview currently uses browser-local demonstration records. Its study-record conversion module is pure and has no Supabase client, authentication session, fetch, or network write.
- The conversion module preserves four stage bodies and known/unknown JSONB metadata.
- The server's `GET /api/config` route exposes only the Supabase URL, anon key and AI availability when API routes are enabled. Service-role credentials are server-only.
- Render PR previews set `IS_PULL_REQUEST=true`; the server returns HTTP 503 for every `/api/*` route before any API handler runs. This guard must remain in place until the preview has a dedicated staging target.
- `render.yaml` enables automatic service previews. Render service previews initially copy base-service settings, including environment variables; preview environment variables must be explicitly overridden to staging/test values before enabling integrations.
- The current repository has no Supabase JS client dependency in `package.json`, and no tracked npm lockfile was found. Add a pinned client version and a reproducible lockfile together, after the staging configuration is available. Do not introduce an unpinned install or silently change the package-management approach.

## Doctrine active-stage compatibility safeguard

The database constraint does not permit `active_section='doctrine'`. The existing adapter therefore stores the active Doctrine stage in JSONB `sections._activeStage` and writes the allowed fallback `active_section='interpret'`.

A compatibility improvement has now been added:

- When writing a Doctrine marker, the adapter also writes `sections._activeStageUpdatedAt` equal to that row's `updated_at`.
- When reading, the adapter trusts `_activeStage='doctrine'` only when the companion timestamp exactly matches the current row's `updated_at`.
- If an older client updates `active_section` and `updated_at` but leaves the unknown JSON marker behind, the marker is stale and ignored.
- If an older client drops the unknown marker, the adapter falls back to the constrained `active_section`.
- When writing a non-Doctrine stage, the new adapter removes both marker fields.

This is a code-level guard covered by unit tests. A mixed-client integration test against the isolated staging branch is still required before cloud writes are enabled.

## Local development selected on 2026-12-03

The quoted development-branch compute estimate was **US$0.01344 per hour** (approximately US$9.81 over 730 hours, compute only). The user approved proceeding, but Supabase rejected branch creation because the organization is not on a plan that supports database branching. No development branch was created and no branch compute charge began.

The user selected local Supabase development instead. The repository now has a local CLI configuration for Postgres 17, a bootstrap script that creates a timestamped migration from the complete repository schema snapshot, a local-only database test suite, and a GitHub Actions workflow to start/reset/test the local stack.

The active IBS Supabase project remains untouched. Its existing 13 study and sermon records are not copied into local development. Local tests use synthetic records and roll back their changes.

The repository's earlier migration filenames did not match the migration version identifiers reported by the hosted database. Their SQL is preserved under `supabase/archived-remote-migrations`. The new local baseline is intended for local database resets only. Do not push it to the hosted project until migration history has been reconciled in a separate reviewed change.

## Required staging setup

After explicit cost approval:

1. Create a temporary development branch from the IBS project and wait for `ACTIVE_HEALTHY`.
2. Verify the branch's `study_records` and `kerygma_sermons` schemas, all RLS policies, and migration history.
3. Generate branch-specific project URL and publishable key. Never use a service-role or secret key in the browser.
4. Configure **only the PR preview instance** with the branch's public URL/key. Do not set production credentials in Vite variables. Because Vite embeds `VITE_*` variables in the browser bundle, verify the preview's resolved URL before sign-in and before any data operation.
5. Confirm the server PR API guard still blocks all server APIs. Direct browser Supabase access is permitted only to the isolated staging branch and only using its public key plus RLS.
6. Verify invitation-only Auth settings on the branch, test an invited user, session restore, token refresh, sign-out and expired-session behaviour. Do not add open self-registration.
7. Run automated tests using synthetic accounts and records only. Verify a second user cannot read or mutate the first user's records.
8. Test create, update, soft delete, restore, offline edit, retry, cross-device sync and concurrent edits. Conflicts must be reported; newer data must not be silently overwritten.
9. Test all four stages, especially Doctrine, with both the new client and a representative legacy-client update. Test unknown JSONB field preservation.
10. Keep archive import/export as an explicit, user-controlled data-transfer process. Do not automatically upload browser preview drafts or merge them with existing cloud records.
11. Delete the temporary staging branch after the agreed test window if a persistent staging environment is not required.

## Release gates

Cloud integration is not ready for production until all of the following are true:

- An isolated staging backend is provisioned and the preview is independently verified to use it.
- Invitation-only authentication and RLS isolation tests pass.
- The Doctrine mixed-client compatibility test passes.
- Conflict detection and offline/retry tests pass without silent overwrites.
- Archive/restore and unknown metadata round trips pass.
- Browser acceptance is completed on desktop and mobile.
- The user explicitly approves any production rollout and any data transfer.

**Current status:** code-side preparation and read-only database audit complete; local Supabase development is now the selected path. Local CLI execution and CI verification are pending. The hosted project and all 13 records remain unchanged. Production data and settings are unchanged.
