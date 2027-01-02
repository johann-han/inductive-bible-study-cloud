# IBS production Cloudflare Worker

This is the production Worker configuration, separate from the isolated `ibs-preview-cloudflare` Worker and the Render production fallback.

## Runtime

- Production code is built from `feat/ibs-test-user-onboarding-feedback`, the branch currently deployed by the published `inductive-bible-study-next` Render service.
- The production React build is written to `next-app-dist` and staged into `cloudflare-production/public`.

Production deployments are opt-in. The deployment workflow runs only when `.cloudflare-production-deploy` is changed on `feat/ibs-test-user-onboarding-feedback`. This avoids relying on `workflow_dispatch` from the repository's non-default production branch and keeps `main` untouched. Ordinary production branch commits do not deploy the Worker.
- Kerygma's public entry files and its protected scripts are staged under `sermon-preview/`.
- API and health requests run through the existing production Node HTTP server using Cloudflare's `httpServerHandler`.
- Static files are served by Workers Static Assets. Client-side routes use SPA fallback.
- Kerygma's private assets are served only after `/api/admin/status` confirms an authenticated, password-authenticated configured administrator.
- The production Node server does not open a process socket or read `.env` when running inside Workers. Render retains its current Node listener.

## Production Worker variables

The non-secret production flags and deployment target are in `wrangler.production.jsonc`:

- `IBS_NEXT_APP_PRODUCTION=true`
- `IBS_STORAGE_PROVIDER=supabase`
- `IBS_AZURE_SQL_ENABLED=false`
- `IBS_CLOUDFLARE_WORKERS=true`

Before enabling the production hostname, configure these Worker secrets/variables in Cloudflare **Workers & Pages → ibs-production-cloudflare → Settings → Variables and Secrets**:

| Name | Type | Purpose |
|---|---|---|
| `SUPABASE_URL` | Variable | Existing production Supabase URL |
| `SUPABASE_ANON_KEY` | Secret | Existing production public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Existing production service-role key; server-side only |
| `CLOUDFLARE_ACCOUNT_ID` | Variable/Secret | Existing Cloudflare account ID used by Workers AI |
| `CLOUDFLARE_API_TOKEN` | Secret | Existing Workers AI API token |

Copy the values from the existing Render service settings directly into the Cloudflare dashboard. Do not paste secret values into chat, GitHub files, or this repository. The deployment workflow uses the existing GitHub Actions deployment secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` to publish the Worker; those do not automatically become Worker runtime secrets.

## Safety boundaries

- This configuration is production-mode and uses the existing production Supabase project. It must not use the isolated preview Supabase project.
- The Render production service remains active as the rollback target.
- The preview Worker, preview database, and preview deployment workflow are unchanged.
- The first deployment is published only to the Worker `workers.dev` hostname. No custom domain is configured in `wrangler.production.jsonc`.
- The first deployment creates the Worker so its runtime secrets can be configured in the Cloudflare dashboard.
- DNS and custom-domain attachment are not modified by this workflow.
- Do not attach `study.woordvanlewe.co.za` until the production Worker is deployed, its runtime secrets have been configured, and the Worker has been verified.
