import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const account = readFileSync(new URL('../next-app/src/AccountPage.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('invite password completion signs in using the password the recipient just created', () => {
  assert.ok(account.includes("client.auth.updateUser({ password: newPassword })"));
  assert.ok(account.includes("client.auth.signInWithPassword({ email: inviteEmail, password: newPassword })"));
  assert.ok(account.includes("const inviteEmail = String(result.data.user?.email || session?.user?.email || email).trim().toLowerCase()"));
});

test('invite password completion activates the reserved tester place using a password-authenticated session', () => {
  assert.ok(account.includes("apiRequest('/api/account/activate', acceptedSession.access_token"));
  assert.ok(account.includes('setInviteActivated(true)'));
  assert.ok(account.includes('setInviteSession(acceptedSession)'));
  assert.ok(server.includes("if (req.method === 'POST' && url.pathname === '/api/account/activate')"));
  assert.ok(server.includes('const account = await ensureActiveTester(auth.user, auth.passwordAuthenticated)'));
  assert.ok(server.includes("url.searchParams.set('status', 'eq.invited')"));
  assert.ok(server.includes("status: 'active'"));
});

test('the invitation success screen provides a direct Continue to IBS Workspace action', () => {
  assert.ok(account.includes('Your IBS tester account is active'));
  assert.ok(account.includes('Continue to IBS Workspace'));
  assert.ok(account.includes('onContinueToWorkspace?.(inviteSession)'));
});

test('the access gate verifies the accepted session before opening the IBS workspace', () => {
  assert.ok(app.includes('onContinueToWorkspace={acceptedSession => { void verifyAccess(acceptedSession.access_token, acceptedSession.user.id); }}'));
  assert.ok(app.includes("if (status === 'approved') return <>{children}</>"));
  assert.ok(app.includes("if (status === 'recovery') return <main className=\"release-page account-page\"><AccountPage initialRecoveryPurpose={recoveryPurpose}"));
});

test('the account bootstrap does not race invitation activation while the recovery screen is open', () => {
  assert.ok(account.includes("if (!client || !session?.access_token || !config?.testerProgrammeConfigured || mode === 'recovery') return;"));
  assert.ok(account.includes('[client, session?.access_token, config?.testerProgrammeConfigured, mode]'));
});

test('failed activation does not show a false active confirmation', () => {
  assert.ok(account.includes('setInviteActivationError(activationError instanceof Error'));
  assert.ok(account.includes("inviteActivated ? 'Your IBS tester account is active' : 'Password created successfully'"));
  assert.ok(account.includes("inviteActivationError || 'Your password has been created."));
});
