# IBS local Supabase development

**Purpose:** Run an isolated Supabase stack on the development computer without creating a billable hosted branch.

## What this setup does

- Runs Postgres 17, Supabase Auth, the local API and Supabase Studio in Docker.
- Builds a fresh local schema from the repository's existing supabase_schema.sql bootstrap file.
- Uses synthetic local accounts and records for database tests.
- Tests row-level security for study records and Kerygma sermons.
- Keeps the hosted IBS Supabase project, its 13 existing records, credentials and settings outside the local workflow.

The local CLI project ID in supabase/config.toml is a local namespace. It is not the hosted project reference.

## Requirements on Windows

1. Install and start Docker Desktop. Wait until Docker reports that its engine is running.
2. Install the Supabase CLI. The recommended Windows route is Scoop:

       scoop bucket add supabase https://github.com/supabase/scoop-bucket.git
       scoop install supabase
       supabase --version

   Use Supabase CLI 3.5.0 or later. The CLI installed through npm requires Node.js 20 or later; the Scoop installation avoids that Node runtime requirement.

3. Open PowerShell in the repository root. The folder must contain package.json, supabase_schema.sql and supabase/config.toml.

## First local start

Run these commands in PowerShell:

    node scripts/bootstrap-local-supabase.mjs
    supabase start
    supabase db reset
    supabase test db
    supabase status

The bootstrap script uses the Supabase CLI migration-new command to create a timestamped migration, then copies the repository's complete schema snapshot into that generated file. It does not link a hosted project, sign in to Supabase, read remote settings, or perform remote database operations.

The first reset creates the local tables and policies from scratch. It does not import production study or sermon records. The pgTAP test creates two synthetic users and records inside a transaction and rolls them back.

## Local service addresses

- Supabase API: http://127.0.0.1:54321
- Postgres: 127.0.0.1:54322
- Supabase Studio: http://127.0.0.1:54323
- Local Auth email inbox (Mailpit): http://127.0.0.1:54324
- IBS Node application: http://127.0.0.1:8787

The CLI prints local publishable/anon keys and database credentials when the stack starts. Those are local development credentials only. Do not put a hosted service-role or secret key in the browser or in a VITE_ variable.

## Daily workflow

Start the stack:

    supabase start

Rebuild the local database from the checked-in migrations:

    supabase db reset

Run database tests:

    supabase test db

Open Studio:

    http://127.0.0.1:54323

Stop the stack:

    supabase stop

A database reset deletes local database contents and replays local migrations. Keep only synthetic test data in this local stack.

## Adding a schema change

Create migrations through the CLI:

    supabase migration new descriptive_change_name

Edit the timestamped SQL file under supabase/migrations, then run:

    supabase db reset
    supabase test db

Commit the migration file with the application change. Do not edit the archived historical SQL files.

## Important hosted-project boundary

Do not run any of these commands as part of local setup:

- supabase link
- supabase db pull --remote
- supabase db push --remote
- supabase migration repair --remote

The two previously tracked SQL migrations are preserved in supabase/archived-remote-migrations because their filenames do not match the versions reported by the hosted project's migration history. The active local migration is a clean baseline generated from the repository schema snapshot. It is for local development only.

Before any future migration is deployed to a hosted Supabase project, the local baseline and archived remote history must be reconciled in a separate reviewed change. No hosted database migration, record transfer, credential change or production rollout is authorized by this local-development setup.

## Continuous integration

The Supabase local database workflow installs CLI 3.5.0 in GitHub Actions, generates the same local baseline, starts the local stack, resets the database and runs the pgTAP RLS tests. It uses the CI runner's Docker environment and does not connect to the hosted IBS project.
