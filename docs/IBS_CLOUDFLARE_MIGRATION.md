# IBS migration to Cloudflare Workers

## Target

The new React IBS application is moving to Cloudflare Workers as its application runtime and hosting platform. The legacy IBS and legacy Kerygma services are outside this migration and must remain unchanged.

## Current routing baseline

- Cloudflare Static Assets serves the new IBS application under `/next-preview/`.
- The Cloudflare Worker runs the existing Node HTTP application through `cloudflare:node` and `httpServerHandler`.
- The Worker already installs the native `cloudflare:sockets` connector used by the Azure SQL adapter.
- At this staged checkpoint, only `/api/storage/diagnostics` runs directly inside Cloudflare. It performs DNS/TCP checks and an owner-scoped read-only SQL query.
- Study and sermon reads/writes still use the temporary Render proxy until direct Worker-to-Azure SQL connectivity is verified.
- No saved study, sermon or account data is copied, rewritten or migrated by this checkpoint.

## Staged migration gates

### Gate 1 — direct connectivity (read-only)

1. Route the authenticated `GET /api/storage/diagnostics` endpoint directly through the Cloudflare Worker.
2. Verify that the Worker has the dedicated preview Supabase Auth values and the dedicated Azure SQL evaluation credentials as Cloudflare secrets.
3. Use the existing Cloud Sync **Test SQL connection** control on the Cloudflare preview.
4. Require DNS resolution, TCP reachability, TLS/TDS negotiation, authentication and the owner-scoped SELECT to succeed.
5. Confirm the result states that no records were changed.

Do not proceed to data reads/writes if this gate fails. Diagnose Worker egress, Azure SQL firewall and secret configuration first.

### Gate 2 — direct study reads

1. Route `GET /api/storage/studies` directly through the Worker.
2. Compare the returned record identities and counts with the existing Render-backed result for the same authenticated preview account.
3. Do not write, delete, merge or alter any user record during this comparison.

### Gate 3 — direct study writes

1. Route `PUT /api/storage/studies` directly through the Worker only after Gate 2 passes.
2. Use a clearly identified synthetic test record and obtain explicit user approval before performing the live write.
3. Verify persistence, refresh/reload and owner isolation.
4. Preserve the existing first-sync review, metadata merge and conflict protections.

### Gate 4 — remove Render dependency

1. Switch the sermon storage API to the same verified Worker-side SQL connection, subject to its administrator-only authorization checks.
2. Remove the Render storage proxy, its origin variable and related tests only after study and sermon routes pass acceptance.
3. Confirm the Cloudflare Worker handles all new-IBS API routes and static assets without calling the Render preview.
4. Make Cloudflare the canonical new-IBS preview URL; keep Render available only as a rollback target until acceptance is complete.

## Secrets and security

The Worker requires the following values as encrypted Cloudflare secrets or equivalent protected bindings, never as committed plaintext:

- `IBS_PREVIEW_SUPABASE_URL`
- `IBS_PREVIEW_SUPABASE_ANON_KEY`
- `IBS_PREVIEW_AZURE_SQL_SERVER`
- `IBS_PREVIEW_AZURE_SQL_DATABASE`
- `IBS_PREVIEW_AZURE_SQL_USER`
- `IBS_PREVIEW_AZURE_SQL_PASSWORD`

The existing API policy requires the exact isolated evaluation server, database and application login. The browser receives only the preview Supabase URL, public anon key and storage-provider label. SQL credentials remain server-side.

Cloudflare TCP socket egress must be tested against the Azure SQL firewall. Do not widen the Azure SQL firewall or place credentials in `wrangler.jsonc` to make the connection work. Confirm an appropriately restricted network path before treating the direct connection as production-ready.

## Rollback

Until the direct storage acceptance gates pass, the two study/sermon storage routes remain on the Render proxy. If a later direct route fails, restore the proxy route on a feature branch and redeploy the Worker. No production or legacy service changes are part of this plan.
