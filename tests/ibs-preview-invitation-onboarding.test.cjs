'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const account = fs.readFileSync(path.join(__dirname, '..', 'next-app/src/AccountPage.tsx'), 'utf8');
const edgeFunction = fs.readFileSync(path.join(__dirname, '..', 'supabase/functions/ibs-preview-registration-admin/index.ts'), 'utf8');
const migration = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261218180000_ibs_preview_invitation_first_onboarding.sql'), 'utf8');
const grants = fs.readFileSync(path.join(__dirname, '..', 'supabase/migrations/20261218170000_ibs_preview_registration_service_role_select.sql'), 'utf8');

test('preview applicants request access without creating an authentication account', () => {
  assert.match(account, /config\?\.previewTesterProgramme && client/);
  assert.match(account, /ibs_preview_submit_registration/);
  assert.match(account, /Request access/);
  assert.match(account, /!config\?\.previewTesterProgramme[^\n]*Create account/);
  assert.match(migration, /invitation to create your IBS account/);
});

test('administrator approval uses the isolated server-side invitation function', () => {
  assert.match(account, /ibs-preview-registration-admin/);
  assert.match(account, /action:\s*'approve'/);
  assert.match(edgeFunction, /ibs_preview_admin_dashboard/);
  assert.match(edgeFunction, /inviteUserByEmail/);
  assert.match(edgeFunction, /ibs_preview_reserve_registration_invitation/);
  assert.match(edgeFunction, /ibs_preview_finish_registration_invitation/);
  assert.match(edgeFunction, /SUPABASE_SERVICE_ROLE_KEY/);
});

test('preview workspace access is activated only after password authentication and confirmed email', () => {
  assert.match(account, /signInWithPassword\(\{ email: inviteEmail, password: newPassword \}\)/);
  assert.match(account, /action:\s*'activate'/);
  assert.match(edgeFunction, /hasPasswordAuthentication\(accessToken, user\.id\)/);
  assert.match(edgeFunction, /email_confirmed_at/);
  assert.match(edgeFunction, /ibs_preview_activate_invited_tester/);
  assert.match(migration, /where r\.user_id = auth\.uid\(\)[\s\S]*?r\.status = 'approved'/);
});

test('invited places count against capacity but do not count as active testers', () => {
  assert.match(migration, /status in \('inviting', 'invited', 'approved', 'suspended'\)/);
  assert.match(migration, /where status = 'approved'\),/);
  assert.match(migration, /'invitedTesters', coalesce\(v_invited, 0\)/);
  assert.match(migration, /check \(status in \('pending', 'inviting', 'invited', 'approved'/);
});

test('administrator status controls cannot manually activate an unaccepted invitation', () => {
  assert.ok(migration.includes("if p_status not in ('approved', 'suspended', 'revoked')"));
  assert.ok(migration.includes("if p_status = 'approved' and v_registration.activated_at is null"));
  assert.ok(account.includes('<option value="invited" disabled>Invited — awaiting password setup</option>'));
  assert.ok(account.includes('<option value="approved" disabled={!tester.activated_at}>Active</option>'));
  assert.match(migration, /An invitation cannot be manually activated/);
});


test('invitation password completion releases the outer IBS recovery gate for access verification', () => {
  const appSource = fs.readFileSync(path.join(__dirname, '..', 'next-app/src/App.tsx'), 'utf8');
  assert.match(account, /onInvitationActivated\?\.\(acceptedSession\.access_token, acceptedSession\.user\.id\)/);
  assert.match(appSource, /recoveryLinkSessionPendingRef\.current = false/);
  assert.match(appSource, /onInvitationActivated=\{\(accessToken, userId\) =>/);
  assert.match(appSource, /void verifyAccess\(accessToken, userId\)/);
});


test('preview invitation service can read registrations without exposing them to ordinary clients', () => {
  assert.match(grants, /grant select on table public\.ibs_preview_tester_registrations to service_role/i);
  assert.doesNotMatch(grants, /grant\s+select[\s\S]*\bto\s+(anon|authenticated)\b/i);
});
