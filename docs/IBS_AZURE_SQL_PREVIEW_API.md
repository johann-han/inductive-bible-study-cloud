# New IBS — isolated Render preview API

## Purpose

Render pull-request previews remain API-locked by default. This policy permits only three API routes when a preview is deliberately configured with a separate Supabase Auth project and the approved Azure SQL evaluation database:

- GET /api/config
- GET or PUT /api/storage/studies
- GET or PUT /api/storage/sermons
- GET /api/storage/diagnostics (authenticated, read-only DNS/TCP test plus owner-scoped study SELECT against the fixed evaluation SQL endpoint)

Every other /api route remains disabled in a pull-request preview. This includes admin status and invitations, access requests, AI Mentor, sermon AI and standard cross-reference fetching.

## Required preview-only Render variables

Render automatically sets IS_PULL_REQUEST=true for a pull-request preview. Do not add or change that variable manually.

After the PR preview service has been created, open that specific preview service in the Render Dashboard and add the variables below to that preview service's Environment settings. Do not add these preview secrets to the live production service or to an environment group linked to the live service. Render initially copies the base service's settings, including environment variables, into a new preview, so explicitly set these isolated preview values on the preview instance itself.

| Variable | Value |
|---|---|
| IBS_PREVIEW_API_ENABLED | true |
| IBS_PREVIEW_STORAGE_PROVIDER | azure_sql |
| IBS_PREVIEW_SUPABASE_URL | URL of a separate Supabase project created for preview testing |
| IBS_PREVIEW_SUPABASE_ANON_KEY | anon/publishable key for that same preview project |
| IBS_PREVIEW_AZURE_SQL_SERVER | ibs-eval-jh-2026.database.windows.net |
| IBS_PREVIEW_AZURE_SQL_DATABASE | ibs_sql_evaluation |
| IBS_PREVIEW_AZURE_SQL_USER | ibs_app_user |
| IBS_PREVIEW_AZURE_SQL_PASSWORD | the password for the evaluation database application login |
| IBS_PREVIEW_AZURE_SQL_PORT | optional; defaults to 1433 |

Do not use the production Supabase project for the preview Auth variables. The policy refuses to enable preview APIs if the preview URL or anon key matches the ordinary production Supabase values.

The preview SQL target is intentionally fixed to the named evaluation server, database and app login. A missing value, different database name, different SQL server, incorrect login, invalid port or non-HTTPS Auth URL disables the preview API. There is no fallback to the ordinary SUPABASE_* or AZURE_SQL_* values.

The API process uses only the IBS_PREVIEW_AZURE_SQL_* values to create its SQL connection in preview mode. The browser receives the preview Supabase URL, preview anon key and storageProvider=azure_sql only. It never receives the SQL username, password, server or database name.

## Separate preview Auth project

Create a separate Supabase project for preview testing. Do not reuse the production IBS Auth project.

Create one temporary test account in the preview project's Auth users. Use only that test account when signing into the PR preview. This project is used for authentication and user UUID issuance only; the actual study and sermon records live in the Azure evaluation database.

The preview's Supabase URL must differ from the ordinary SUPABASE_URL. Its anon key must differ from SUPABASE_ANON_KEY.

## Storage ownership and data

The Render API verifies each access token against the preview Supabase Auth project. The user UUID returned by that verification is the only owner ID passed to Azure SQL. A user_id supplied in the browser payload is ignored.

The Azure SQL application login is a server credential and is not an end-user account. Queries still filter on the verified user UUID. Do not use actual production content for preview testing. Create synthetic studies and sermons with the temporary preview account.

The evaluation database is isolated from the production Supabase tables. It currently contains the schema and permission setup, not a copy of production rows.

## Enabling and disabling

Keep IBS_PREVIEW_API_ENABLED unset or false until the preview Supabase project, temporary test user and Azure SQL credentials are ready.

To disable the exception, set IBS_PREVIEW_API_ENABLED=false or remove any required IBS_PREVIEW_* value. The standard pull-request-preview API lock then applies again.

Do not set IBS_AZURE_SQL_ENABLED or IBS_STORAGE_PROVIDER for this preview policy; those are ordinary service flags. The preview uses only the explicit IBS_PREVIEW_* values.

## Limits and known preview functionality

- Preview Auth and Azure SQL storage are enabled only in the Render PR preview process.
- The preview API provides storage only; AI and administrator endpoints remain disabled.
- The standard cross-reference API remains disabled in the preview. This is outside the storage validation scope.
- No production records are migrated or changed by this preview policy.
- A successful CI run is not a live Azure SQL connection test. Live validation for this release must verify the new IBS sign-in, study create/read/update, four-stage persistence, soft-delete/restore and second-user isolation. The Kerygma sermon storage route remains available at the server boundary but no Kerygma client is connected or included in this release.

## Manual preview test checklist

1. Sign into the PR preview using the temporary preview Auth user.
2. Create a synthetic IBS study and save content in Observe, Interpret, Doctrine and Apply.
3. Refresh the preview and confirm all four stages and the Doctrine active-stage marker are retained.
4. Refresh the new IBS preview and confirm all four note stages, the active-stage marker and note history are retained.
5. Test soft-delete, Recently Deleted and restore using only the synthetic study; verify Azure SQL retains the stage payload while `deleted_at` changes.
6. Confirm the same preview account sees only its own records and a second test account in a separate browser profile cannot see them.
7. Confirm `/api/admin/status`, `/api/mentor` and AI routes remain unavailable in this preview.
8. Confirm the live IBS and Kerygma production services and their production Supabase records remain unchanged.

The connectivity diagnostic tests DNS, TCP reachability, SQL authentication and the owner-scoped study SELECT. It reports the row count, limited passage identities and sanitised SQL error metadata, never study content. Kerygma client acceptance is not part of this PR. Do not open or test the legacy Kerygma interface as part of this release path.
