'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261222133122_ibs_preview_exact_ibs_study_migration_rpc.sql'),
  'utf8'
);

test('five-study migration RPC uses a private security-definer function and public invoker wrapper', () => {
  assert.match(migration, /CREATE OR REPLACE FUNCTION private\\.ibs_preview_migrate_azure_studies\\(p_studies jsonb\\)/);
  assert.match(migration, /private\\.ibs_preview_migrate_azure_studies[\\s\\S]*?SECURITY DEFINER/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\\.ibs_preview_migrate_azure_studies\\(p_studies jsonb\\)[\\s\\S]*?SECURITY INVOKER/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\\.ibs_preview_migrate_azure_studies\\(jsonb\\) FROM PUBLIC, anon/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\\.ibs_preview_migrate_azure_studies\\(jsonb\\) TO authenticated/);
  assert.match(migration, /REVOKE ALL ON FUNCTION private\\.ibs_preview_migrate_azure_studies\\(jsonb\\) FROM PUBLIC, anon/);
});

test('migration RPC requires the exact administrator, password authentication and the approved tester account', () => {
  assert.match(migration, /auth\\.uid\\(\\) IS DISTINCT FROM v_admin_id/);
  assert.match(migration, /private\\.ibs_preview_is_admin\\(\\)/);
  assert.match(migration, /public\\.ibs_preview_has_password_auth\\(\\)/);
  assert.match(migration, /ibs-admin@woordvanlewe\\.co\\.za/);
  assert.match(migration, /phd-survey@woordvanlewe\\.co\\.za/);
  assert.match(migration, /status = 'approved'/);
});

test('migration RPC accepts only the five exact source owner and passage keys', () => {
  for (const key of [
    \"(v_admin_id, '1 Corinthians', 9)\",
    \"(v_admin_id, 'Genesis', 1)\",
    \"(v_admin_id, 'Micah', 6)\",
    \"(v_tester_id, 'Colossians', 1)\",
    \"(v_tester_id, 'Micah', 6)\"
  ]) assert.ok(migration.includes(key));
  assert.match(migration, /v_payload_count <> 5/);
  assert.match(migration, /v_admin_count <> 3/);
  assert.match(migration, /v_tester_count <> 2/);
});

test('migration RPC refuses a non-empty destination and performs insert-only copying', () => {
  assert.match(migration, /LOCK TABLE public\\.study_records, public\\.kerygma_sermons IN SHARE ROW EXCLUSIVE MODE/);
  assert.match(migration, /IF EXISTS \\(SELECT 1 FROM public\\.study_records\\)[\\s\\S]*?IF EXISTS \\(SELECT 1 FROM public\\.kerygma_sermons\\)/);
  assert.match(migration, /INSERT INTO public\\.study_records/);
  assert.doesNotMatch(migration, /ON CONFLICT|UPDATE public\\.study_records|DELETE FROM public\\./i);
  assert.match(migration, /destination\\.sections = source\\.value->'sections'/);
  assert.match(migration, /destination\\.updated_at = \\(source\\.value->>'updated_at'\\)::timestamptz/);
  assert.match(migration, /contentAndTimestampMatchCount/);
  assert.match(migration, /recordContentsReturned', false/);
});

