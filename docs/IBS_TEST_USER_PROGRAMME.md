# New IBS test-user programme

This document describes the approval-based account and feedback workflow for the new React IBS application. It does not apply to the legacy IBS or legacy Kerygma interfaces.

## Initial tester policy

- Maximum reserved places: **10**.
- New access requests are reviewed by an administrator before any Supabase Auth invitation is sent.
- Each new tester starts with **5 AI requests per UTC day**.
- All testers share a **10,000-neuron daily AI reservation budget**.
- The administrator can change the cohort size, default per-user request allowance and shared daily neuron budget from Account & Registration.
- Individual tester accounts can be set to Invited, Active, Suspended or Revoked and have their own daily AI request limit.
- Suspended testers continue to reserve a place until revoked. Revoked testers no longer occupy a place.

The quota is enforced server-side through Postgres RPCs and a service-role-only usage ledger. The browser never receives the Supabase service key or Cloudflare token.

## Production environment configuration

The new Account and Feedback pages are part of `next-app/`. They are not enabled by changing the legacy root page.

Configure the following variables on the **separate published new IBS service**:

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Production Supabase project URL |
| `SUPABASE_ANON_KEY` | Production Supabase publishable/anon key; safe to return as public config |
| `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) | Server-only access to access requests, tester roster, quotas and feedback |
| `IBS_ADMIN_EMAILS` | Comma-separated, verified administrator email addresses |
| `IBS_INVITE_REDIRECT_URL` | Exact HTTPS URL of the **published new React IBS application**; required, with no fallback to the legacy site root |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |
| `CLOUDFLARE_API_TOKEN` | Server-only Workers AI token with Workers AI permissions |
| `CLOUDFLARE_AI_MODEL` | Optional; defaults to `@cf/google/gemma-4-26b-a4b-it` |
| `RESEND_API_KEY`, `IBS_NOTIFICATION_FROM` | Optional access-request notification email settings |

Do not put service keys or Cloudflare tokens in Vite variables, browser configuration, source control, or the client bundle.

Supabase Auth must have email confirmation enabled, a verified SMTP sender configured, and the final new IBS URL added to its allowed redirect URLs. Public self-registration remains disabled: the public form only creates an access request. The administrator invitation endpoint sends the actual Supabase Auth invite only after a database seat has been reserved.

## Database migration

Before enabling production invitations, review and apply:

1. Existing access-request migration: `supabase/migrations/20261105190000_ibs_access_requests.sql`.
2. New tester programme migration: `supabase/migrations/20261206191500_ibs_test_user_programme.sql`.

Apply these migrations to the **production Supabase project used by the published new IBS**, not the Azure SQL evaluation database. The migrations create separate tables for tester settings, tester accounts, feedback and daily AI usage. Browser roles receive no table privileges; server routes use the server-only service role.

The tester settings row starts with a 10-place cohort, five AI requests per user per UTC day and a 10,000-neuron daily shared reservation cap. The reservation RPC locks the singleton settings row before counting seats or reserving shared AI budget, preventing concurrent approvals or requests from overshooting the configured values.

## Cloudflare AI usage

The new IBS AI endpoint calls Workers AI server-side. The default model is Gemma 4 26B A4B Instruct. The app applies both the per-user daily request allowance and a shared daily reservation ceiling. Estimated reservations are a safety control; Cloudflare's Workers AI dashboard remains the authoritative source for actual consumption and billing.

Cloudflare's published Workers AI documentation lists a 10,000-neuron daily free allocation, reset at 00:00 UTC, and per-model Gemma 4 pricing of $0.10 per million input tokens and $0.30 per million output tokens. Review current Cloudflare usage and pricing before increasing the tester cohort or daily limits.

## Preview and production separation

- PR previews continue to use the dedicated IBS Azure Preview Auth project and Azure SQL evaluation database.
- The new Account, registration, feedback and Cloudflare AI endpoints are deliberately not on the PR-preview API allowlist.
- The production tester migration is not applied by this PR.
- No tester invitation should be sent until `IBS_INVITE_REDIRECT_URL` points to the deployed new React IBS URL.
- The old root IBS and old Kerygma interfaces remain legacy/reference builds and are not modified by this feature.

## Pre-publication verification

1. Apply both migrations to the intended production Supabase project and verify RLS/advisor results.
2. Configure production SMTP, redirect URLs, administrator email and all server secrets.
3. Submit an access request; verify that it appears only in the administrator queue.
4. Approve a request; verify a single seat is reserved and the invitation goes to the new IBS URL.
5. Accept the invitation, confirm email and sign in through Account & Registration.
6. Verify account activation, password reset and sign-out.
7. Submit feedback; verify it is saved with user ID, category, app version, page and timestamp.
8. Verify that a second test user cannot read another user's study data or feedback.
9. Exercise the AI endpoint; verify per-user daily limits, shared daily budget, failure quota release and daily reset.
10. Confirm that production settings and feedback are never exposed to PR previews.
