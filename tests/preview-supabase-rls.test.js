'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const sql = fs.readFileSync(
  path.join(__dirname, '..', 'database', 'supabase-preview', '001_ibs_preview_cloud_storage.sql'),
  'utf8'
);

test('preview study RLS requires ownership, tester approval and password authentication', () => {
  assert.match(sql, /create policy "Users can read their own studies"[\s\S]*?auth\.uid\(\)[\s\S]*?ibs_preview_has_workspace_access\(\)[\s\S]*?ibs_preview_has_password_auth\(\)/);
  assert.match(sql, /create policy "Users can insert their own studies"[\s\S]*?auth\.uid\(\)[\s\S]*?ibs_preview_has_workspace_access\(\)[\s\S]*?ibs_preview_has_password_auth\(\)/);
  assert.match(sql, /create policy "Users can update their own studies"[\s\S]*?auth\.uid\(\)[\s\S]*?ibs_preview_has_workspace_access\(\)[\s\S]*?ibs_preview_has_password_auth\(\)/);
});

test('preview Kerygma RLS requires ownership, the configured administrator and password authentication', () => {
  assert.match(sql, /create policy "Users can read their own Kerygma sermons"[\s\S]*?auth\.uid\(\)[\s\S]*?ibs_preview_can_use_sermon_storage\(\)[\s\S]*?ibs_preview_has_password_auth\(\)/);
  assert.match(sql, /create policy "Users can insert their own Kerygma sermons"[\s\S]*?ibs_preview_can_use_sermon_storage\(\)[\s\S]*?ibs_preview_has_password_auth\(\)/);
  assert.match(sql, /create policy "Users can update their own Kerygma sermons"[\s\S]*?ibs_preview_can_use_sermon_storage\(\)[\s\S]*?ibs_preview_has_password_auth\(\)/);
});

test('preview cloud storage does not grant direct hard-delete privileges', () => {
  assert.match(sql, /revoke delete on table public\.study_records from authenticated/i);
  assert.match(sql, /revoke delete on table public\.kerygma_sermons from authenticated/i);
  assert.doesNotMatch(sql, /grant\s+[^;]*\bdelete\b[^;]*on table public\.(study_records|kerygma_sermons)/i);
  assert.doesNotMatch(sql, /for delete to authenticated/i);
});

test('password-auth helper accepts only password sign-in followed by approved refresh or MFA methods', () => {
  assert.match(sql, /array_position\(v_methods, 'password'\)/);
  assert.match(sql, /'token_refresh'/);
  assert.match(sql, /'mfa\/totp'/);
  assert.match(sql, /'mfa\/phone'/);
  assert.match(sql, /'mfa\/webauthn'/);
  assert.match(sql, /'mfa\/recovery_code'/);
});
