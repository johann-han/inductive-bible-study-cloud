# IBS Next-generation front end

This is the new React + TypeScript + Vite IBS application. Pull-request builds are served at `/next-preview/` for isolated evaluation. The published application is deployed as a separate Render service with its own root build and URL. It does not replace or modify the legacy IBS service.

## Local development

From the repository root:

```sh
npm install
npm run build:next
npm start
```

Open `http://localhost:8787/next-preview/index.html`.

## Isolated Azure SQL preview

When the Render pull-request preview has been explicitly configured with the dedicated `IBS_PREVIEW_*` authentication and Azure SQL evaluation settings, the new IBS top bar exposes **Cloud sync**. The signed-in panel includes **Test SQL connection**, a read-only DNS and TCP reachability check followed by the owner-scoped study SELECT against the fixed evaluation SQL hostname and port. It reports a count and limited passage identities, not study content.

The cloud workflow requires an invited account in the separate IBS Azure Preview Supabase Auth project. Signing in alone does not read or write study records. The user must first inspect the read-only cloud merge preview and separately confirm the initial merge. The new client sends the Supabase access token to the same-origin storage API; Azure SQL credentials remain server-side.

The preview storage target is fixed by the server policy to the isolated `ibs_sql_evaluation` database. Never configure these preview credentials on the live production service.

The first cloud adapter release covers study-stage notes, active-stage state, note history and supported study metadata. Other research stores, including some markups, evidence, word studies and dossier records, remain in the browser workspace and are included in the full workspace archive. They must not be described as cloud-synchronised until their own storage adapters are implemented and verified.

A successful build or CI run is not a live storage acceptance test. Complete the documented synthetic-record round-trip, soft-delete/recovery and second-user isolation checks in the Render preview before treating cloud storage as release-ready.


## Published new IBS service

The Render Blueprint defines a second service, `inductive-bible-study-next`, for the new React IBS. It builds from `next-app/vite.production.config.ts` into `next-app-dist/` and sets `IBS_NEXT_APP_PRODUCTION=true`. The original `inductive-bible-study-workspace` service remains the legacy/reference service and is not replaced by this service.

The published new IBS uses the existing production Supabase `study_records` table through the server-side Supabase PostgREST adapter. The adapter uses the signed-in user's access token and the existing RLS policies; it forces the owner ID from the verified token and does not accept a browser-supplied owner. PR previews continue to use the dedicated preview Auth project and Azure SQL evaluation database.

For the new service, configure `IBS_STORAGE_PROVIDER=supabase` and `IBS_AZURE_SQL_ENABLED=false`. Do not use the Azure SQL evaluation credentials on the published service. The production Account, tester roster, feedback and AI quota services are enabled only when `IBS_NEXT_APP_PRODUCTION=true`.
