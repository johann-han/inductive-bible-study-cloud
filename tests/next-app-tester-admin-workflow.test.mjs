import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const account = readFileSync(new URL('../next-app/src/AccountPage.tsx', import.meta.url), 'utf8');
const migration = readFileSync(new URL('../supabase/migrations/20261206183433_ibs_test_user_programme.sql', import.meta.url), 'utf8');
const accessMigration = readFileSync(new URL('../supabase/migrations/20261105180551_ibs_access_requests.sql', import.meta.url), 'utf8');

test('administrator can invite a tester directly from the new account-management screen', () => {
  assert.ok(account.includes('tester-invite-panel'));
  assert.ok(account.includes('Invite a tester'));
  assert.ok(account.includes("'/api/admin/invite'"));
  assert.ok(account.includes('JSON.stringify({ email: normalizedEmail })'));
  assert.ok(account.includes('setInviteEmail'));
  assert.ok(server.includes("url.pathname === '/api/admin/invite'"));
  const routeStart = server.indexOf("url.pathname === '/api/admin/invite'");
  const routeEnd = server.indexOf('const accessRequestAction', routeStart);
  const route = server.slice(routeStart, routeEnd);
  assert.ok(route.includes('isConfiguredIbsAdmin(auth.user)'));
  assert.ok(route.includes('reserveTesterSeat(email)'));
  assert.ok(route.includes('sendIbsInvitation(email, serviceKey)'));
});

test('direct invitations reject existing Auth accounts and require the public access-request process', () => {
  const routeStart = server.indexOf("url.pathname === '/api/admin/invite'");
  const routeEnd = server.indexOf('const accessRequestAction', routeStart);
  const route = server.slice(routeStart, routeEnd);
  assert.ok(route.includes('findSupabaseAuthUserByEmail'));
  assert.ok(route.includes('if (existingUser)'));
  assert.ok(route.includes('submit the public Request access form from Account & registration'));
  assert.ok(route.includes('No tester place was reserved.'));
  assert.ok(!route.includes('activateExistingTesterAccount'));
  assert.ok(!route.includes("status: 'active'"));
  assert.ok(account.includes('Existing account holders must submit the Request access form below and wait for administrator approval.'));
  assert.ok(account.includes("working ? 'Sending…' : 'Invite new account'"));
});

test('a sign-in account created during an invitation race is not activated and its seat is released', () => {
  const routeStart = server.indexOf("url.pathname === '/api/admin/invite'");
  const routeEnd = server.indexOf('const accessRequestAction', routeStart);
  const route = server.slice(routeStart, routeEnd);
  assert.ok(route.includes('if (racedUser)'));
  assert.ok(route.includes('await revokeTesterReservation(email)'));
  assert.ok(route.includes('No tester access was activated and the reserved place was released.'));
  assert.ok(!route.includes('activateExistingTesterAccount(email, racedUser.id)'));
});

test('tester programme dashboard reports active, invited, suspended and revoked records', () => {
  assert.ok(server.includes('suspendedTesters: rows.filter(row => row.status === \'suspended\').length'));
  assert.ok(server.includes('revokedTesters: rows.filter(row => row.status === \'revoked\').length'));
  assert.ok(server.includes('hasUserAccount: !!row.user_id'));
  assert.ok(account.includes('dashboard.suspendedTesters'));
  assert.ok(account.includes('dashboard.revokedTesters'));
});

test('tester capacity cannot be reduced below already reserved places', () => {
  assert.ok(server.includes('maxTesters < currentDashboard.seatsUsed'));
  assert.ok(server.includes('Maximum tester capacity cannot be lower than the '));
});

test('invited accounts cannot be activated before they accept and link a confirmed sign-in account', () => {
  assert.ok(server.includes('body.status === \'active\' && !current.user_id'));
  assert.ok(server.includes('The tester must create a password and sign in before the account can be activated.'));
});

test('revoked tester access can only be restored by the invitation workflow', () => {
  assert.ok(server.includes("current.status === 'revoked' && body.status !== 'revoked'"));
  assert.ok(server.includes('must be invited again through the invitation workflow'));
  assert.ok(server.includes('existingTester && [\'active\', \'invited\', \'suspended\'].includes(existingTester.status)'));
});


test('unaccepted suspended invitations can return to invited without reopening active accounts', () => {
  assert.ok(server.includes("body.status === 'invited' && !(current.status === 'suspended' && !current.user_id)"));
  assert.ok(account.includes("tester.status === 'suspended' && !tester.hasUserAccount"));
  assert.ok(server.includes("body.status === 'active' && !current.user_id"));
});

test('access-request approval uses only statuses allowed by the live request table constraint', () => {
  const routeStart = server.indexOf('const accessRequestAction');
  const routeEnd = server.indexOf("if (req.method === 'GET' && url.pathname === '/api/admin/tester-feedback')", routeStart);
  const route = server.slice(routeStart, routeEnd);
  assert.ok(route.includes("{ status: 'invited', reviewed_at: reviewedAt, invited_at: reviewedAt, invited_by: auth.user.id }"));
  assert.ok(!route.includes("status: 'approved'"));
  assert.ok(route.includes('invitationAlreadyReserved'));
});

test('tester invitation and registration accept standard email addresses', () => {
  const standardEmailPattern = '/' + '^' + '\\S+@\\S+\\.\\S+$' + '/';
  assert.ok(account.includes('if (!' + standardEmailPattern + '.test(normalizedEmail))'));
  assert.ok(account.includes('disabled={working || !' + standardEmailPattern + '.test(inviteEmail.trim()) || dashboard.seatsUsed >= dashboard.maxTesters}'));
  assert.ok(account.includes('fullName.trim().length < 2 || !' + standardEmailPattern + '.test(normalizedEmail)'));
  assert.equal(account.includes('/^' + '\\\\S+@\\\\S+\\\\.\\\\S+$' + '/'), false);
});

test('access requests, tester roster, settings and quota ledger remain server-only', () => {
  for (const table of ['ibs_access_requests', 'ibs_tester_settings', 'ibs_tester_accounts', 'ibs_tester_feedback', 'ibs_ai_usage_daily']) {
    const source = table === 'ibs_access_requests' ? accessMigration : migration;
    assert.ok(source.includes('alter table public.' + table + ' enable row level security'));
  }
  assert.ok(accessMigration.includes('revoke all on table public.ibs_access_requests from anon'));
  assert.ok(accessMigration.includes('revoke all on table public.ibs_access_requests from authenticated'));
  for (const table of ['ibs_tester_settings', 'ibs_tester_accounts', 'ibs_tester_feedback', 'ibs_ai_usage_daily']) {
    assert.ok(migration.includes('revoke all on public.' + table + ' from public, anon, authenticated'));
  }
  assert.ok(server.includes('const publicApiPaths = new Set([\'/api/config\', \'/api/access-requests\'])'));
  assert.ok(server.includes('if (!isConfiguredIbsAdmin(auth.user)) return send(res, 403, { error: \'You are not authorised to invite IBS users.\' })'));
});
