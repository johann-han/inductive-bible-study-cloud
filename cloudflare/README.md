# IBS Cloudflare preview

This deployment is a separate preview Worker. It does not replace Render, alter the published IBS service, change DNS, or use production Supabase credentials.

## Runtime layout

- Cloudflare Workers runs the existing Node HTTP application through `httpServerHandler`.
- Workers Static Assets serves the Vite build at `/next-preview/` and the Kerygma preview files at `/sermon-preview/`.
- The build workflow stages both static applications in `cloudflare/public` before Wrangler validation or deployment.
- The existing API routes remain at the origin root, for example `/api/config` and `/api/account/activate`.
- Kerygma entry HTML, its access-gate script and styles are public as before; private Kerygma scripts are returned only after the Worker asks the Node server to validate the preview Supabase password session and administrator identity.
- The preview continues to use the isolated IBS Azure Preview Supabase Auth project and the existing Azure SQL evaluation database.
- The Azure SQL adapter uses Workers DNS-over-HTTPS plus a direct TCP socket so Tedious does not call the unsupported `dns.lookup()` implementation.

## Required Worker variables and secrets

The non-secret preview mode flags and port are already in `wrangler.jsonc`. Add the following under the Worker’s Settings → Variables and Secrets before testing account flows:

| Name | Type | Source |
|---|---|---|
| `IBS_PREVIEW_SUPABASE_URL` | Variable | IBS Azure Preview Supabase project URL |
| `IBS_PREVIEW_SUPABASE_ANON_KEY` | Secret | IBS Azure Preview anon key |
| `IBS_PREVIEW_AZURE_SQL_SERVER` | Variable | Existing Azure SQL evaluation server |
| `IBS_PREVIEW_AZURE_SQL_DATABASE` | Variable | Existing Azure SQL evaluation database |
| `IBS_PREVIEW_AZURE_SQL_USER` | Variable | Existing Azure SQL evaluation login |
| `IBS_PREVIEW_AZURE_SQL_PASSWORD` | Secret | Existing Azure SQL evaluation password |

Do not add production Supabase URLs, production keys, production SQL credentials, or the production storage-provider setting to this Worker.

Preview AI remains disabled until a separate preview-only Workers AI credential is deliberately configured. The current setting is `IBS_PREVIEW_AI_ENABLED=false`.

## GitHub deployment credentials

The manual deployment workflow expects these GitHub Actions repository secrets:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` with permission to deploy Workers Scripts in this Cloudflare account

These are deployment credentials and are separate from the application’s Workers AI API token.

## First deployment and invitation callback

After the Worker has been deployed, its `workers.dev` URL will be shown in the Cloudflare dashboard. Add that exact HTTPS origin to the isolated preview Supabase Auth redirect allow-list.

Then set the Supabase Edge Function secret `IBS_PREVIEW_AUTH_REDIRECT_ORIGIN` to the same origin and redeploy `ibs-preview-registration-admin`. The function validates that the configured origin is HTTPS and either the known Render preview or a `workers.dev` host before constructing an invitation callback.

The invite callback then becomes:

`https://<worker-host>/next-preview?ibs_auth=invite`

## Acceptance checks before any production migration

1. `/healthz` returns HTTP 200.
2. `/next-preview/` and versioned assets load without 404s.
3. `/api/config` returns the dedicated preview Auth URL and enables the preview tester programme.
4. Kerygma's public access screen loads, but private Kerygma scripts are denied to non-admin users and load for the configured IBS administrator.
5. Password sign-in and the invitation password-creation screen work.
6. The preview Azure SQL diagnostics and read/write cloud study storage work.
7. The preview registration changes from `invited` to `approved` only after password authentication and activation.
8. Study sync, Bible Reader, Strong’s lookup, AI Guide and Kerygma preview regression checks pass.

No production domain or production database changes are part of this preview.
