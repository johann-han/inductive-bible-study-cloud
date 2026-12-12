# Isolated IBS preview AI testing

## Purpose

This enables real AI Study Guide responses in a Render pull-request preview without enabling production AI routes or reusing production Cloudflare credentials.

The feature is disabled by default. It is enabled only when the PR preview has its isolated Azure evaluation storage and preview Supabase Auth configuration **and** the explicit preview AI settings below.

## Render environment variables

Set these variables on the dedicated **ibs-preview PR #238** service only:

| Variable | Value |
|---|---|
| `IBS_PREVIEW_AI_ENABLED` | `true` |
| `IBS_PREVIEW_CLOUDFLARE_ACCOUNT_ID` | The Cloudflare account ID used for Workers AI |
| `IBS_PREVIEW_CLOUDFLARE_API_TOKEN` | A separate Cloudflare Workers AI API token for preview testing |
| `IBS_PREVIEW_CLOUDFLARE_AI_MODEL` | Optional. Defaults to `@cf/google/gemma-4-26b-a4b-it` |

Do not copy the production `CLOUDFLARE_API_TOKEN` into the preview. The preview token must be different from the production token. The application rejects identical values when the production token is also present in the preview environment; the current PR preview does not inherit that production secret, so the administrator must ensure that a newly created token is used. The preview settings have no production-variable fallback.

Create the token in the Cloudflare dashboard under **Workers AI → Use REST API → Create a Workers AI API Token**. Cloudflare's provided Workers AI token flow supplies the required permissions for the REST API. Keep the token in Render's secret environment-variable field; never place it in GitHub, application source, a Vite variable, or the browser. See the [Cloudflare Workers AI REST API setup](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) and [API token permission reference](https://developers.cloudflare.com/fundamentals/api/reference/permissions/).

The account ID may be the same account used by the existing published service. The API token must be a separate token with Workers AI access. Cloudflare usage from preview requests is still usage on that Cloudflare account and may incur normal account usage charges.

## Access controls

- The route is available only in a Render PR preview.
- The preview must be positively configured with its own Supabase Auth project and the approved Azure SQL evaluation database.
- The request must carry a valid bearer token from that preview Supabase project.
- The user must have a password-authenticated session and match the configured, email-confirmed IBS administrator address.
- Ordinary preview testers cannot call the preview AI endpoint.
- The endpoint has an in-memory limit of eight requests per administrator per hour on the preview service.
- Preview AI uses a 900-token output cap and the same four-stage IBS Study Guide prompt.
- No production tester quota tables, production Supabase service key, or production Cloudflare token are used by this route.
- The client receives only `aiConfigured`, `aiProvider` and `previewAiMode`; it never receives the provider token or account ID.

The hourly limit is a test safeguard, not a durable billing ledger. It resets after the preview process restarts. Cloudflare's account usage remains authoritative.

## Test procedure

1. Add the four preview variables to the **ibs-preview PR #238** Render service only. Do not add them to the main IBS preview or published service.
2. Redeploy that preview service and verify that `/api/config` reports AI as configured, without exposing credentials.
3. Sign in to the PR preview using the password-authenticated preview administrator account.
4. Open the AI Study Guide while each of the four stages is active: Observation, Interpretation, Doctrine and Discipleship.
5. Ask one passage-specific question in each stage. Confirm that the response respects the stage, uses the supplied passage and does not claim to have saved notes or marked a stage reviewed.
6. Move to another stage and ask a follow-up. Confirm the transcript remains visible but messages from earlier stages are not included in the model history for the new stage.
7. Confirm a non-administrator preview account receives HTTP 403 from the AI endpoint.
8. Confirm the ninth request within the same hourly window is blocked and reports the reset time.
9. Confirm the main IBS preview and published new IBS service retain their existing environment variables and deployment commits.

No database migration, production deployment, tester invitation, or production-data operation is part of this procedure.
