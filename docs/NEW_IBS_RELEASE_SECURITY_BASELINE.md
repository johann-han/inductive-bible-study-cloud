# New IBS release security baseline

This document records the browser and HTTP controls applied to the separate new IBS production service. It is not a substitute for a penetration test or verification of live provider settings.

## Production response policy

- `Content-Security-Policy` restricts scripts to the bundled application, styles to the app/Google Fonts, and browser connections to the configured Supabase and Scripture sources.
- `@supabase/supabase-js` is pinned to version `2.120.0` in `package.json` and bundled by Vite; the new IBS no longer downloads a mutable SDK from a third-party CDN at page load.
- `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'` and `form-action 'self'` reduce plugin, framing and injection risks.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` and `X-Permitted-Cross-Domain-Policies` are set on all new-IBS production responses.
- HSTS is emitted only when Render identifies the external request as HTTPS.
- Legacy IBS and Kerygma responses are not changed by the new-IBS-only header policy.

## Request handling

- Request URLs use a fixed local parsing base rather than the incoming Host header.
- Malformed request URLs and invalid percent-encoding return HTTP 400 instead of escaping the request handler.
- Header receive time, request receive time, keep-alive duration and maximum header count are bounded.
- JSON request bodies retain explicit byte limits and route-level field validation.

## Existing controls reviewed

- New-IBS production API routes require a verified Supabase session, with active tester or configured administrator checks where required.
- The Supabase service-role key is server-side; the browser receives only the public anon key.
- Study data tables use owner-scoped RLS policies based on `auth.uid()`; server stores also validate owner UUIDs and parameterize SQL values.
- Pull-request preview APIs are disabled unless dedicated preview Auth credentials and the approved evaluation database are configured.
- AI quota reservation/release is performed server-side and the test programme has daily request and shared budget limits.

## Remaining release-security checks

1. Verify the live Supabase migration state, table grants, RLS flags and policies directly in the production project.
2. Confirm the Render secret values are present, scoped to the new IBS service, and not duplicated into preview or legacy services.
3. Add a committed npm lockfile and switch CI/Render installs to reproducible `npm ci` once the lockfile can be generated and reviewed. The current dependency audit runs against the CI-resolved dependency tree, but the repository still has no committed `package-lock.json`.
4. Perform authenticated cross-account tests for read, write, update and deletion of study records.
5. Test backup/restore against an isolated test account and verify that a restore cannot overwrite another account's data.
6. Verify admin and tester suspension/revocation behavior, including existing sessions.
7. Perform a focused external security review before expanding beyond the limited test cohort.