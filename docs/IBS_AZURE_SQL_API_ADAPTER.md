# IBS and Kerygma — Azure SQL API adapter

## Status

The initial Azure SQL schema has been applied to the isolated ibs_sql_evaluation database and its application-table permissions have been verified.

This release branch adds the server-side SQL Server driver, storage adapter and authenticated storage API, and connects the **new React IBS preview** through the dedicated `CloudSyncPanel` and `cloud-study-storage` adapter. The legacy IBS page and the legacy Kerygma studio are intentionally not modified or switched to Azure SQL. Kerygma client integration is outside this branch.

No production data is copied, deleted or modified by this adapter.

## Architecture

- Supabase Auth remains the identity provider.
- Every storage request requires the existing Supabase bearer access token.
- The Render server verifies the token against Supabase Auth and obtains the authoritative user UUID from the verified response.
- The server ignores any user_id included in a submitted row and supplies the verified owner UUID to SQL itself.
- Azure SQL credentials and the SQL Server driver are server-only.
- All values are passed as typed SQL parameters. Study and sermon batches are committed in a database transaction.
- Queries are restricted by the verified owner UUID. The ibs_app_user role is expected to have DML rights only on dbo.study_records and dbo.kerygma_sermons.

## API

The API is dormant unless IBS_AZURE_SQL_ENABLED=true.

| Method | Route | Purpose |
|---|---|---|
| GET | /api/storage/studies | Return the authenticated user's IBS study rows |
| PUT | /api/storage/studies | Upsert a batch of IBS study rows |
| GET | /api/storage/sermons | Return the authenticated user's Kerygma sermon rows |
| PUT | /api/storage/sermons | Upsert a batch of Kerygma sermon rows |

PUT request bodies have the shape { "rows": [ ... ] }. Batches are limited to 200 rows and a 8 MiB request body. Each route returns { "rows": [...] } for GET and { "ok": true, "saved": n } for PUT.

The row payloads retain the current study_records and kerygma_sermons field contracts. JSON content, including unknown/future metadata and nested IBS source packets, is stored without flattening.

## Render environment variables

Configure these values only on the dedicated Render pull-request preview service. Do not add or enable them on the live production Render service.

Required server-only variables:

- IBS_AZURE_SQL_ENABLED — set to true only when intentionally enabling the API.
- AZURE_SQL_SERVER — ibs-eval-jh-2026.database.windows.net
- AZURE_SQL_DATABASE — ibs_sql_evaluation
- AZURE_SQL_USER — ibs_app_user
- AZURE_SQL_PASSWORD — the password for ibs_app_user; never commit or paste it into chat.
- AZURE_SQL_PORT — optional; defaults to 1433.

The existing SUPABASE_URL and SUPABASE_ANON_KEY are still required for session verification. Do not add a Supabase service-role key for this feature.

The API uses encrypted connections and does not trust an unverified server certificate. The current implementation does not accept a connection string, so special characters in the SQL password do not need connection-string escaping.

IBS_STORAGE_PROVIDER=azure_sql is a separate client-selection flag reserved for the later browser-client integration. Setting it now does not switch the existing browser clients.

## Preview and rollout safeguards

- The existing pull-request-preview guard continues to disable /api/* routes. This branch therefore cannot accidentally use production Auth, SQL, admin or AI APIs in the PR preview.
- The API is feature-flagged off by default.
- The new React IBS preview is the only browser client connected to this isolated storage route. The legacy IBS page and legacy Kerygma studio are not changed.
- Supabase stays the current source of truth.
- The schema migration and API adapter do not export or copy existing Supabase records.
- Real data migration, production provider switching and cutover require a separate implementation, a fresh record manifest, explicit approval and rollback plan.

## Verification

The Node test suite includes unit tests for:

- Required configuration and TLS enforcement.
- Study and sermon payload validation.
- Preservation of unknown JSON metadata.
- Owner scoping and parameterised queries.
- Transaction commit and rollback behaviour.
- Rejection of invalid owner IDs and oversized batches.

The separate Azure SQL schema workflow continues to validate the SQL schema and app-role permissions using a disposable SQL Server instance. This adapter's unit tests use a fake driver; they do not claim to be a live connection test against the Azure evaluation database.
