'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261222133122_ibs_preview_exact_ibs_study_migration_rpc.sql'),
  'utf8'
);

test('five-study migration RPC uses private definer and public invoker functions', () => {
  assert.ok(migration.includes('CREATE OR REPLACE FUNCTION private.ibs_preview_migrate_azure_studies(p_studies jsonb)'));
  assert.ok(migration.includes('CREATE OR REPLACE FUNCTION public.ibs_preview_migrate_azure_studies(p_studies jsonb)'));
  assert.ok(migration.includes('SECURITY DEFINER'));
  assert.ok(migration.includes('SECURITY INVOKER'));
  assert.ok(migration.includes('REVOKE ALL ON FUNCTION public.ibs_preview_migrate_azure_studies(jsonb) FROM PUBLIC, anon'));
  assert.ok(migration.includes('GRANT EXECUTE ON FUNCTION public.ibs_preview_migrate_azure_studies(jsonb) TO authenticated'));
  assert.ok(migration.includes('REVOKE ALL ON FUNCTION private.ibs_preview_migrate_azure_studies(jsonb) FROM PUBLIC, anon'));
});

test('migration RPC requires the exact administrator, password authentication and the approved tester account', () => {
  assert.ok(migration.includes('auth.uid() IS DISTINCT FROM v_admin_id'));
  assert.ok(migration.includes('private.ibs_preview_is_admin()'));
  assert.ok(migration.includes('public.ibs_preview_has_password_auth()'));
  assert.ok(migration.includes('ibs-admin@woordvanlewe.co.za'));
  assert.ok(migration.includes('phd-survey@woordvanlewe.co.za'));
  assert.ok(migration.includes("status = 'approved'"));
});

test('migration RPC accepts only the five exact source owner and passage keys', () => {
  for (const key of [
    "(v_admin_id, '1 Corinthians', 9)",
    "(v_admin_id, 'Genesis', 1)",
    "(v_admin_id, 'Micah', 6)",
    "(v_tester_id, 'Colossians', 1)",
    "(v_tester_id, 'Micah', 6)"
  ]) assert.ok(migration.includes(key));
  assert.ok(migration.includes('v_payload_count <> 5'));
  assert.ok(migration.includes('v_admin_count <> 3'));
  assert.ok(migration.includes('v_tester_count <> 2'));
});

test('migration RPC refuses a non-empty destination and performs insert-only copying', () => {
  assert.ok(migration.includes('LOCK TABLE public.study_records, public.kerygma_sermons IN SHARE ROW EXCLUSIVE MODE'));
  assert.ok(migration.includes('IF EXISTS (SELECT 1 FROM public.study_records)'));
  assert.ok(migration.includes('OR EXISTS (SELECT 1 FROM public.kerygma_sermons)'));
  assert.ok(migration.includes('INSERT INTO public.study_records'));
  assert.ok(!/ON CONFLICT|UPDATE public\.study_records|DELETE FROM public\./i.test(migration));
  assert.ok(migration.includes("destination.sections = source.value->'sections'"));
  assert.ok(migration.includes("destination.updated_at = (source.value->>'updated_at')::timestamptz"));
  assert.ok(migration.includes("'contentAndTimestampMatchCount'"));
  assert.ok(migration.includes("'recordContentsReturned', false"));
});
