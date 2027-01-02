# IBS Cloudflare preview

This is the isolated Cloudflare preview Worker for the new IBS application and Kerygma preview. It does not replace the published IBS service, change DNS, or use production Supabase credentials.

The preview is deployed from the `ibs-preview` branch through GitHub Actions. It is separate from the Render preview, which remains available as a fallback.

## Runtime layout

- Cloudflare Workers runs the existing Node HTTP application through `httpServerHandler`.
- Workers Static Assets serves the IBS application at `/next-preview/` and the Kerygma preview at `/sermon-preview/`.
- The IBS static-app paths are included in `assets.run_worker_first`. The Worker serves those files through its `ASSETS` binding so the edge security-header middleware is applied to the HTML document and static assets.
- API routes remain at the origin root, including `/api/config`, `/api/account/activate`, and the study/sermon storage endpoints.
- Kerygma's public entry HTML, access-gate script and styles load from Static Assets. Private Kerygma scripts are returned only after the Worker asks the Node server to validate the isolated preview Supabase password session and configured administrator identity.
- Browser responses receive the Worker security headers, including Content Security Policy, HSTS on HTTPS, frame protection, MIME sniffing protection, referrer policy and permissions policy.

## Authentication and storage

The Cloudflare preview uses the isolated **IBS Azure Preview Supabase project** for authentication and Supabase Postgres for IBS study and Kerygma sermon storage.

- Study and sermon API requests are handled by the Cloudflare Worker and the existing Node API. They are not proxied through Render.
- Requests use the signed-in user's Supabase bearer token and the preview project's public anon key. Supabase Row Level Security remains responsible for account-level data isolation.
- The Worker configuration selects `IBS_PREVIEW_STORAGE_PROVIDER=supabase`.
- The active preview API allowlist exposes the study and sermon storage routes, but excludes Azure SQL diagnostics, migration, cleanup and synthetic probe routes.
- AI remains disabled in this preview: `IBS_PREVIEW_AI_ENABLED=false`.

Do not add production Supabase credentials, production service-role keys, Azure SQL credentials or production storage-provider settings to the Cloudflare Worker.

### Worker variables and secrets

The non-secret preview flags and Worker name are defined in `wrangler.jsonc`. The Worker also requires the dedicated preview Supabase bindings in Cloudflare **Settings → Variables and Secrets**:

| Name | Type | Source |
|---|---|---|
| `IBS_PREVIEW_SUPABASE_URL` | Variable | IBS Azure Preview Supabase project URL |
| `IBS_PREVIEW_SUPABASE_ANON_KEY` | Secret | IBS Azure Preview public anon key |

Do not expose or place a Supabase service-role key in the Worker.

### GitHub deployment credentials

The Cloudflare deployment workflow uses these GitHub Actions repository secrets:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN` with permission to deploy Workers Scripts in this Cloudflare account

These are deployment credentials, not application storage or AI credentials.

## Invitation callback

After deployment, the isolated preview Supabase Auth redirect allow-list must include the exact HTTPS Cloudflare Worker origin.

The Supabase Edge Function secret `IBS_PREVIEW_AUTH_REDIRECT_ORIGIN` must use that same origin. The registration function validates the HTTPS origin before constructing the invitation callback:

`https://<worker-host>/next-preview?ibs_auth=invite`

The known Render preview callback remains available separately for the Render fallback.

## Render fallback and Azure SQL preservation

The Render preview at `https://ibs-preview.onrender.com/next-preview` remains a separate fallback environment. The Cloudflare Worker does not automatically fail over to Render and does not send its study or sermon storage requests to Render.

The original Azure SQL source records remain preserved as a rollback source. Azure SQL compatibility and credentials needed by the separate Render fallback are not being removed by this Cloudflare preview deployment. Do not delete the Azure SQL source, its rollback configuration, or the Render service as part of the Cloudflare preview work.

## Acceptance checks before any production migration

1. `/healthz` returns HTTP 200.
2. `/next-preview/` and its static assets load through the Worker and receive the security headers.
3. `/api/config` returns the dedicated preview Supabase Auth configuration, not production credentials.
4. Password sign-in and the invitation password-creation/activation flow work with the isolated preview Auth project.
5. Study and sermon storage requests go directly through the Cloudflare Node API to Supabase, with RLS enforcing account ownership.
6. The Bible Reader, Strong's lookup, verse notes and study workspace remain functional.
7. Kerygma's public entry screen loads, while private scripts remain restricted to the configured preview administrator.
8. Regression tests, Cloudflare Worker validation, CI and CodeQL pass.

No production domain, production database, Render fallback or Azure SQL source changes are part of this preview deployment.
