'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const migration = fs.readFileSync(
  path.join(__dirname, '..', 'database', 'supabase-preview', '001_ibs_preview_cloud_storage.sql'),
  'utf8'
);

test('preview cloud storage enables RLS on both owner-scoped tables', () => {
  assert.match(migration, /alter table public\.study_records enable row level security/i);
  assert.match(migration, /alter table public\.kerygma_sermons enable row level security/i);
  assert.match(migration, /primary key \(user_id, book, chapter\)/i);
  assert.match(migration, /primary key \(user_id, sermon_id\)/i);
});

test('study policies require the authenticated owner and approved workspace access', () => {
  assert.match(migration, /create policy "Users can read their own studies"[\s\S]*?\(select auth\.uid\(\)\) = user_id[\s\S]*?ibs_preview_has_workspace_access[\s\S]*?ibs_preview_has_password_auth/i);
  assert.match(migration, /create policy "Users can insert their own studies"[\s\S]*?with check[\s\S]*?\(select auth\.uid\(\)\) = user_id/i);
  assert.match(migration, /create policy "Users can update their own studies"[\s\S]*?using[\s\S]*?with check/i);
});

test('sermon policies use the private administrator check, not a public definer RPC', () => {
  assert.match(migration, /grant execute on function private\.ibs_preview_is_admin\(\) to authenticated/i);
  assert.match(migration, /create policy "Users can read their own Kerygma sermons"[\s\S]*?private\.ibs_preview_is_admin\(\)/i);
  assert.match(migration, /create policy "Users can insert their own Kerygma sermons"[\s\S]*?private\.ibs_preview_is_admin\(\)/i);
  assert.match(migration, /create policy "Users can update their own Kerygma sermons"[\s\S]*?private\.ibs_preview_is_admin\(\)/i);
  assert.doesNotMatch(migration, /create or replace function public\.ibs_preview_can_use_sermon_storage/i);
  assert.match(migration, /drop function if exists public\.ibs_preview_can_use_sermon_storage\(\)/i);
});

test('browser roles cannot delete cloud records and anonymous access is revoked', () => {
  assert.match(migration, /revoke all on table public\.study_records from public, anon/i);
  assert.match(migration, /revoke all on table public\.kerygma_sermons from public, anon/i);
  assert.match(migration, /revoke delete on table public\.study_records from authenticated/i);
  assert.match(migration, /revoke delete on table public\.kerygma_sermons from authenticated/i);
});
