# IBS Cloudflare storage without paid Azure Functions

## Decision

Do not provision Azure Functions Premium, a NAT Gateway, a new Azure API, or any other paid compute/networking resources for this migration.

The new IBS application remains on the existing Cloudflare Worker and Static Assets deployment. Storage is served by the already-existing isolated Supabase Auth/Postgres project over HTTPS using the user's signed-in bearer token and Postgres Row Level Security (RLS). No additional function service is required.

## Current live configuration

The current permanent Cloudflare preview remains configured for the Azure SQL evaluation store and the temporary Render proxy while this migration is prepared. This feature branch does not change the live provider selection. The Azure SQL database and the existing Render-backed storage route remain unchanged until the Supabase schema and data have been verified.

## What this branch adds

- A preview storage policy that accepts either the existing Azure SQL provider or the isolated Supabase provider.
- A Supabase PostgREST adapter for both study records and Kerygma sermon records.
- Preview API routing to the isolated Supabase URL and anon key, never to production Supabase variables.
- Supabase storage requests use the verified user's bearer token; RLS enforces \`auth.uid() = user_id\`.
- The verified user UUID is used as the owner on every upsert; browser-supplied owner IDs are ignored.
- Kerygma sermon storage remains administrator-only at the API boundary and is additionally protected by RLS.
- Cloudflare Worker routing calls the Worker-local API when \`IBS_PREVIEW_STORAGE_PROVIDER=supabase\`; the Render proxy remains as the temporary route while Azure SQL is still selected.
- A preview-only SQL schema script is located at \`database/supabase-preview/001_ibs_preview_cloud_storage.sql\`. It must be applied only to the existing isolated **IBS Azure Preview** Supabase project, never production.

## Data-preservation rule

This branch does not copy, delete, overwrite or migrate any existing Azure SQL rows. The provider is not switched in this branch.

Before cutover:
1. Confirm the isolated preview Supabase project has the existing tester-registration/authentication functions and the correct users.
2. Apply the preview-only storage schema to that project.
3. Inspect the current Azure evaluation rows per account and preserve a backup/export.
4. Compare source and destination record identities and counts.
5. Migrate each account's studies and (for the administrator) sermons without overwriting conflicting destination content.
6. Verify every user's rows are owner-scoped and can be read back through Cloudflare.
7. Only then set \`IBS_PREVIEW_STORAGE_PROVIDER=supabase\` in the Cloudflare Worker environment and deploy the Worker.

The cutover is not complete until the Azure SQL source rows have been accounted for and the existing user confirms the destination records. Keep the old Azure SQL database unchanged as a rollback/backup source during acceptance.

## Applying the schema

Open the SQL Editor for the existing **IBS Azure Preview** project and run:

\`database/supabase-preview/001_ibs_preview_cloud_storage.sql\`

The script is idempotent for the two storage tables. It does not create or alter Supabase Auth users, tester registration tables, invitations, or production data.

## Cost and hosting

This approach uses the existing Cloudflare Worker and the existing Supabase project. It does not provision a new Azure Function, NAT Gateway, dedicated public IP, Container App, or other paid Azure compute/networking resource. Existing provider usage still remains subject to that provider's existing plan limits.

## Rollback

Until the provider variable is changed, the existing Azure SQL/Render storage route remains active. If the Supabase cutover later encounters a problem, restore \`IBS_PREVIEW_STORAGE_PROVIDER=azure_sql\` and the current Render proxy route. Do not delete Azure SQL records during the transition.
