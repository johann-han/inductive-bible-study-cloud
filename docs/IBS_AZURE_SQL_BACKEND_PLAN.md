# IBS and Kerygma — Azure SQL evaluation backend

**Status:** The initial schema has been applied to the isolated `ibs_sql_evaluation` database, and the `ibs_app_user` table permissions have been verified. This child branch adds the server-side SQL Server driver, storage adapter and authenticated Render API. Browser clients are not switched yet; the API remains disabled unless `IBS_AZURE_SQL_ENABLED=true`. Supabase remains the production source of truth.

## 1. Evaluation resources

The user created the following dedicated Azure SQL evaluation resources on 3 December 2026:

| Resource | Value |
|---|---|
| Resource group | `ibs` |
| SQL server | `ibs-eval-jh-2026` |
| Server FQDN | `ibs-eval-jh-2026.database.windows.net` |
| Database | `ibs_sql_evaluation` |
| Region | South Africa North |
| Pricing | Free — General Purpose, Serverless, Gen5, 2 vCores |
| Maximum data size | 32 GB |
| Minimum / maximum vCores | 0.5 / 2 |
| Behaviour at free limit | Auto-pause until next month |
| Overage billing | Disabled |
| Backup redundancy | Locally redundant |
| Public access | Selected networks |
| Render firewall ranges | `74.220.48.0/24`, `74.220.56.0/24` |
| Allow Azure services | Disabled |

The user successfully connected through Microsoft Entra authentication and through SQL authentication as `ibs_app_user`. The account is a member of `ibs_app_role`. A permission check returned SELECT, INSERT, UPDATE and DELETE for the current role.

The first manual role setup granted DML at schema scope. The initial Azure SQL migration narrows this to object-level DML on only `dbo.study_records` and `dbo.kerygma_sermons`, and deliberately does not grant access to the migration table.

## 2. Scope of the first database phase

The first phase moves only the two existing cloud data contracts into an isolated Azure SQL evaluation database:

| Azure SQL table | Current Supabase source | Purpose |
|---|---|---|
| `dbo.study_records` | `public.study_records` | User-owned IBS passage records, all four stage bodies, JSON metadata and soft deletion |
| `dbo.kerygma_sermons` | `public.kerygma_sermons` | User-owned Kerygma sermon payloads, nested IBS source packet and soft deletion |
| `dbo.ibs_schema_migrations` | New | Records schema migration versions only |

The migration does **not** create a second access-request queue or a new user/password system.

### Why authentication remains in Supabase for this evaluation

The current IBS server already verifies Supabase bearer tokens through the Auth user endpoint. Keeping Supabase Auth temporarily preserves the existing invitation-only sign-in, session and administrator workflows while the data-storage adapter is evaluated separately.

- Supabase Auth remains the identity provider.
- `user_id` in Azure SQL stores the verified Supabase Auth UUID as a `UNIQUEIDENTIFIER`.
- The SQL identity `ibs_app_user` is a server-to-database service identity. It is not an end-user account.
- The browser must never receive the Azure SQL username, password or connection string.
- The current `ibs_access_requests`, invitation and administrator routes remain on Supabase during this phase. They are not included in this SQL migration.
- No user password hashes, Supabase Auth rows or invitation tokens are copied.

There is intentionally no foreign key from `user_id` to Azure SQL users: the authoritative user identities remain in Supabase Auth during the evaluation.

## 3. Data compatibility requirements

### IBS study records

The repository's current `next-app/src/lib/study-records.mjs` defines:

- Four stage bodies: `observe`, `interpret`, `doctrine`, and `apply`.
- The cloud `active_section` values remain `observe`, `interpret`, and `apply`.
- When Doctrine is active, `active_section` remains `interpret` for compatibility. The true stage is represented by `sections._activeStage = "doctrine"` and the matching `sections._activeStageUpdatedAt` timestamp.
- The timestamp marker must match `updated_at` before a reader trusts it. This prevents an older client from leaving a stale Doctrine marker after updating the row.
- Metadata fields and unrecognised JSON fields must be retained during round trips.

The Azure SQL schema preserves the same composite primary key `(user_id, book, chapter)`, the same three allowed `active_section` values, and the JSON object without flattening it. JSON is stored in `NVARCHAR(MAX)` with `ISJSON` and object-shape checks.

### Kerygma sermon records

The existing Kerygma cloud row contract uses:

- `user_id`
- `sermon_id`
- `sermon_data` (the complete JSON object, including nested `inductiveStudySource`)
- `updated_at`
- `deleted_at`

The Azure SQL table retains the composite key `(user_id, sermon_id)` and stores the full sermon payload as JSON in `NVARCHAR(MAX)`. No fields are flattened or discarded.

### Soft deletion

Both tables retain nullable `deleted_at`. A normal deletion operation must preserve the record as a tombstone/soft-deleted row. Permanent deletion remains a separate, explicitly authorised application operation.

## 4. API and security architecture

The existing Render-hosted Node server is the preferred first API host. No additional Azure API hosting service is required for this evaluation.

Implemented server-side request flow:

1. The browser sends its existing Supabase access token to the Render API.
2. The server validates it using the existing Supabase Auth verification path.
3. The server takes the owner UUID only from the verified Auth response. It must not trust a `user_id` supplied by the browser.
4. The Node API uses a pinned SQL Server driver and the server-only `ibs_app_user` credential to access Azure SQL over TLS.
5. Every study and sermon SELECT, INSERT, UPDATE, soft-delete and restore query must include a parameterised owner filter for the verified `user_id`.
6. All SQL values must be parameterised. Never concatenate user-supplied values into SQL.
7. The Azure SQL server, database, username and password stay in Render server environment variables. They must not be put in `VITE_*` variables, browser bundles, GitHub, logs or support screenshots.

The Azure SQL app role must have DML access only to the two application tables. It must not receive schema alteration, database ownership, migration-table access or administrator privileges.

The existing Render outbound ranges are shared service egress ranges, not exclusive identities. SQL authentication and strict API ownership checks remain mandatory. Do not enable unrestricted public access or the Azure-services firewall exception.

## 5. Migration and rollout boundaries

The schema proposal was applied manually to the isolated evaluation database and its three tables were confirmed. This child branch adds the dormant, feature-flagged Render API adapter. It does not:

- Add Azure SQL credentials to Render.
- Modify either browser Supabase client.
- Enable Azure SQL storage on the live Render service.
- Change the production Render service.
- Change Supabase authentication, tables, policies or credentials.
- Export, import, copy or modify any existing user records.
- Change either existing WordPress database or the Theological Journal's AWS S3 storage.
- Modify `main`, merge another PR, or change the current production route.

Supabase remains the production source of truth. The previously audited 10 study records (8 active, 2 soft-deleted) and 3 sermon records must remain untouched. Re-count and prepare a private, checksummed manifest at the time of any future approved migration; do not treat an old aggregate count as a migration manifest.

## 6. Validation and next gates

The SQL migration is designed to be safe to run more than once and contains no DROP or ALTER TABLE statements. It created the two empty data tables, indexes and migration marker, and narrowed the app role's DML grant to table-specific DML. The user has verified the three tables and all eight required DML permissions.

The disposable SQL Server CI test uses synthetic UUIDs and sermon data inside a transaction, then rolls back. It verifies:

- All expected tables and the migration marker exist.
- `ibs_app_role` has SELECT, INSERT, UPDATE and DELETE on both application tables.
- The app role does not have access to the migration table.
- Four IBS stage bodies and the timestamped Doctrine marker round-trip.
- Unknown IBS JSON metadata and nested Kerygma source data survive.
- Study soft-delete and restore operations work.
- Test data is rolled back.

The adapter's Node unit tests use a fake SQL driver to verify configuration, validation, owner scoping, parameter binding and transaction handling. They do not claim a live connection test against Azure SQL. The existing schema workflow continues to validate the schema and permissions in a disposable SQL Server instance.

The next gate is a separate browser-client integration PR that switches IBS and Kerygma to these API routes behind an explicit storage-provider flag. After that, a controlled Render preview must demonstrate create, read, update, delete/restore and conflict behaviour for both apps without reading or writing existing production records. Only after that preview passes should the feature be deliberately enabled for an evaluation deployment. Any real data export, transfer, production environment change or cutover requires separate explicit approval.

## 7. Related evaluation branches

- `feat/ibs-azure-sql-backend`: this Azure SQL evaluation proposal.
- `feat/ibs-mariadb-backend` / PR #193: separate MariaDB proposal; left untouched and unmerged.
- `feat/ibs-local-supabase-development` / PR #192: local Supabase proposal; left untouched and unmerged.
- Kerygma redesign PR #191 remains separate.

No alternative branch or open PR is merged by this work.
