# IBS Supabase integration — staging readiness and safety plan


## Hosted backend direction changed — 3 December 2026

The user chose to evaluate the existing Africanhost DirectAdmin MariaDB server instead of creating a hosted Supabase branch or installing a local Supabase/Docker stack.

The supplied DirectAdmin screenshot shows MariaDB 10.11.19, two of three database slots used, one slot available, and 36.27 MB combined across the two existing databases. The current source tables were previously audited at 10 study records (8 active, 2 soft-deleted) and 3 sermon records (all active). Their contents have not been exported or transferred.

A separate feature branch, `feat/ibs-mariadb-backend`, now contains a MariaDB 10.11.19 schema proposal and a disposable CI integration test. The schema is designed to retain existing UUID user identities, all four IBS stages, JSON metadata, Kerygma sermon payloads, soft deletion and invitation/access-request data. The PHP API and frontend adapters are not yet implemented.

The new MariaDB schema CI passed against a disposable MariaDB 10.11.19 service. This validates the SQL structure and constraints, not the user's hosting environment. The exact hosting package, remaining disk quota, available subdomain count, and PHP PDO MySQL extension still need confirmation.

**No DirectAdmin database or user has been created. No PHP files have been uploaded. No WordPress database, Render configuration, Supabase setting, or Supabase record has been changed. Supabase remains the source of truth until an explicitly approved migration and cutover is completed.**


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

## Historical Supabase branch cost review (not selected)

Supabase reported the default Micro compute estimate for a development branch as **US$0.01344 per hour**. If it ran continuously for 730 hours, compute alone would be approximately **US$9.81**. Other usage items (such as egress or storage beyond included allowances) may add to this amount.

Creating a Supabase branch requires explicit cost approval. No branch has been created and no charge has been incurred. Do not call the branch-creation operation until the user explicitly approves this quoted recurring hourly cost.

Supabase development branches are isolated and do not copy production data. They apply the project's migrations to a fresh branch database. Use synthetic test records only; do not clone the current study or sermon data into test fixtures.

## Historical Supabase staging setup (superseded)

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

## Supabase release gates (not the active workflow)

Cloud integration is not ready for production until all of the following are true:

- An isolated staging backend is provisioned and the preview is independently verified to use it.
- Invitation-only authentication and RLS isolation tests pass.
- The Doctrine mixed-client compatibility test passes.
- Conflict detection and offline/retry tests pass without silent overwrites.
- Archive/restore and unknown metadata round trips pass.
- Browser acceptance is completed on desktop and mobile.
- The user explicitly approves any production rollout and any data transfer.

**Current status:** the MariaDB hosting route is under evaluation on a separate feature branch. Supabase remains unchanged and remains the source of truth. Production data and settings are unchanged.
