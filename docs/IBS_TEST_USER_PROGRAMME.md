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

The checked-in `render.yaml` defines a separate `inductive-bible-study-next` service. The active Render Blueprint currently points to `main` and manages only `inductive-bible-study-workspace` (the legacy service). The live `inductive-bible-study-next` service was created separately, is configured on `feat/ibs-test-user-onboarding-feedback`, and has auto-deploy disabled. Changes to this feature-branch `render.yaml` do not update that live service automatically. Its existing Render Dashboard build command is `npm install && npm run build:next:production`. The package manifest now pins Rollup 4.70.0 and declares the matching Linux x64 native package as an optional dependency, so that existing build command can resolve the native binary through the normal install step; this must be confirmed by the current CI run before deployment. A committed npm lockfile and `npm ci` remain the preferred reproducible-install improvement. The latest live deployment is still commit `e42397fb693918d6d2b4d8ef6ed4d45512d765f6`, not the current PR #203 head. No Render Blueprint sync or deployment has been performed.

Configure the following variables on the **separate published new IBS service**:

| Variable | Purpose |
|---|---|
| `IBS_NEXT_APP_PRODUCTION` | Must be `true`; enables only the new IBS production account, feedback and quota APIs |
| `IBS_STORAGE_PROVIDER` | Set to `supabase` for the published service |
| `IBS_AZURE_SQL_ENABLED` | Set to `false` on the production service; the Azure SQL database is for PR evaluation |
| `SUPABASE_URL` | Production Supabase project URL |
| `SUPABASE_ANON_KEY` | Production Supabase publishable/anon key; safe to return as public config |
| `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) | Server-only access to access requests, tester roster, quotas and feedback |
| `IBS_ADMIN_EMAILS` | Initial administrator: `ibs-admin@woordvanlewe.co.za`. The address must belong to an email-confirmed Supabase Auth account. Additional verified administrators may be comma-separated. |
| `IBS_INVITE_REDIRECT_URL` | Exact HTTPS URL of the **published new React IBS application**; required, with no fallback to the legacy site root |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |
| `CLOUDFLARE_API_TOKEN` | Server-only Workers AI token with Workers AI permissions |
| `CLOUDFLARE_AI_MODEL` | Optional; defaults to `@cf/google/gemma-4-26b-a4b-it` |
| `RESEND_API_KEY`, `IBS_NOTIFICATION_FROM` | Optional access-request notification email settings |

Do not put service keys or Cloudflare tokens in Vite variables, browser configuration, source control, or the client bundle.

Supabase Auth must have email confirmation enabled, a verified SMTP sender configured, and the final new IBS URL added to its allowed redirect URLs. The Auth minimum password length is 10 characters. Every account, including administrators, must authenticate with an email-and-password session before the server grants access to IBS APIs or mounts the study workspace. The server first validates the access token with Supabase Auth, then checks the signed JWT's `amr` (Authentication Methods Reference) claim for `method: password`. OTP, magic-link and invitation sessions do not unlock the workspace. Invitation and password-reset sessions can set a password, but the user is then signed out and must sign in again with that password. Public self-registration remains disabled: the public form only creates an access request. The administrator invitation endpoint sends the actual Supabase Auth invite only after a database seat has been reserved. During administrator approval, the production service first checks whether the email already belongs to a Supabase Auth user. If an exact-match existing account is email-confirmed, approval reserves a tester place and links that Auth user ID to the tester record without sending a duplicate invitation; the account becomes active immediately and the user signs in with the existing email and password. An existing but unconfirmed account remains pending until its email is confirmed. Only applicants with no existing Auth account receive a new-user invitation.

## Database migration

Before enabling production invitations, verify the migrations are recorded in the intended production project:

1. Existing access-request migration: `ibs_access_requests`.
2. New tester programme migration: `ibs_test_user_programme`.

For a **fresh project**, apply the corresponding repository migration files in order. For the existing production project named below, both migrations are already recorded; do not re-apply them.

The published new IBS uses the existing production Supabase `study_records` table for cloud study data. The new Node storage adapter sends the verified user's access token to PostgREST, forces the owner ID from the verified session and relies on the existing owner-scoped RLS policies. This keeps the Azure SQL evaluation database out of production.

**Applied on 6 December 2026** to the production Supabase project `oepxacbujcyecslsodak` (the project named “johann-han's Inductive Study App”). The migration is recorded as `ibs_test_user_programme` at version `20261206183433`, matching the repository filename `supabase/migrations/20261206183433_ibs_test_user_programme.sql`. The SQL stored in the production migration history was verified to be byte-for-byte identical to that file. Post-migration checks confirmed all four new tables exist with RLS enabled, neither `anon` nor `authenticated` has table privileges or RPC execution rights, and only `service_role` has the required permissions. The default settings row was verified as 10 places, five AI requests per user per day and a 10,000-neuron shared daily budget.

The migration was applied to the **production Supabase project used by the published new IBS**, not the Azure SQL evaluation database. The pre-existing `ibs_access_requests` table and owner-scoped `study_records` RLS policies were also verified before application. No full schema import was run over existing production data.

The tester settings row starts with a 10-place cohort, five AI requests per user per UTC day and a 10,000-neuron daily shared reservation cap. The reservation RPC locks the singleton settings row before counting seats or reserving shared AI budget, preventing concurrent approvals or requests from overshooting the configured values.

## Cloudflare AI usage

The new IBS AI endpoint calls Workers AI server-side. The default model is Gemma 4 26B A4B Instruct. The app applies both the per-user daily request allowance and a shared daily reservation ceiling. Estimated reservations are a safety control; Cloudflare's Workers AI dashboard remains the authoritative source for actual consumption and billing.

Cloudflare's published Workers AI documentation lists a 10,000-neuron daily free allocation, reset at 00:00 UTC, and per-model Gemma 4 pricing of $0.10 per million input tokens and $0.30 per million output tokens. Review current Cloudflare usage and pricing before increasing the tester cohort or daily limits.

## Supabase Auth settings still required before invitations open

The production tester tables and grants are installed, but Supabase Auth delivery and redirect settings are not managed by this repository migration. Before sending invitations:

1. Keep public self-registration disabled. The app's public Account page submits an access request only; administrator approval sends the Supabase Auth invitation.
2. Enable email confirmations in **Authentication → Providers → Email**.
3. Configure a verified custom SMTP sender in **Authentication → SMTP Settings** and use a sender on a trusted domain. The custom SMTP service must be able to deliver invitation and password-recovery messages.
4. Add the exact deployed new IBS origin to **Authentication → URL Configuration → Redirect URLs** and set the Site URL appropriately. Set the Render variable `IBS_INVITE_REDIRECT_URL` to the same final new-IBS URL. Access-request notification emails derive their `/admin` link from this configured origin; when it is absent or invalid, the existing `https://study.woordvanlewe.co.za/admin` fallback is used.
5. The initial administrator is `ibs-admin@woordvanlewe.co.za`. Create/invite this account in production Supabase Auth, ensure the user accepts the invitation and confirms the email, and verify the address matches `IBS_ADMIN_EMAILS`.

The production Security Advisor currently reports **Leaked Password Protection Disabled**. Supabase documentation says checking new passwords against HaveIBeenPwned is available on the Pro plan and above. Enable it in the Auth password settings if the project plan supports it. Until then, keep the app's 10-character minimum and configure the strongest password requirements available in Auth settings. This is a hardening warning, not evidence of unauthorised access or a failure of the database RLS checks.

Official configuration references:
- [Supabase production checklist](https://supabase.com/docs/guides/deployment/going-into-prod)
- [Supabase password security and leaked-password protection](https://supabase.com/docs/guides/auth/password-security)
- [Supabase custom SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase Auth redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

## Preview and production separation

- PR previews continue to use the dedicated IBS Azure Preview Auth project and Azure SQL evaluation database.
- The new Account, registration, feedback and Cloudflare AI endpoints are deliberately not on the PR-preview API allowlist.
- The production tester migration is not applied by this PR.
- No tester invitation should be sent until `IBS_INVITE_REDIRECT_URL` points to the deployed new React IBS URL.
- The old root IBS and old Kerygma interfaces remain legacy/reference builds and are not modified by this feature.
- The new service uses a separate compiled static root (`next-app-dist/`) and the `IBS_NEXT_APP_PRODUCTION=true` flag. The old Render service is not switched to the new root page.
- Existing legacy invitation routes preserve their prior behavior when called by the legacy service; tester-seat reservation and new tester APIs are activated only on the new IBS service.

## Pre-publication verification

1. Verify both existing migrations are recorded in the intended production Supabase project and verify RLS/advisor results. Apply them only when provisioning a separate fresh project.
2. Configure production SMTP, redirect URLs, administrator email and all server secrets.
3. Submit an access request; verify that it appears only in the administrator queue.
4. Approve a request; verify a single seat is reserved and the invitation goes to the new IBS URL.
5. Accept the invitation, confirm email, set a password of at least 10 characters and sign in through Account & Registration.
6. Verify that OTP, magic-link and invitation sessions cannot access workspace APIs; after creating or resetting a password, the user must sign in with that password before the workspace opens.
7. Verify account activation, password reset and sign-out.
8. Submit feedback; verify it is saved with user ID, category, app version, page and timestamp.
9. Verify that a second test user cannot read another user's study data or feedback.
10. Exercise the AI endpoint; verify per-user daily limits, shared daily budget, failure quota release and daily reset.
11. Confirm that production settings and feedback are never exposed to PR previews.
