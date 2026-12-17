'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { findSupabaseAuthUserByEmail } = require('../lib/supabase-admin-user-lookup');

function jsonResponse(payload, ok = true, status = 200) {
  return {
    ok,
    status,
    async json() { return payload; }
  };
}

test('existing Supabase Auth lookup normalizes email and uses the service-only admin endpoint', async () => {
  let requestedUrl;
  let requestedOptions;
  const user = { id: 'user-1', email: 'Applicant@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' };
  const result = await findSupabaseAuthUserByEmail({
    supabaseUrl: 'https://project.supabase.co/',
    serviceKey: 'server-only-key',
    email: '  APPLICANT@EXAMPLE.COM  ',
    fetchImpl: async (url, options) => {
      requestedUrl = new URL(url);
      requestedOptions = options;
      return jsonResponse({ users: [user] });
    }
  });

  assert.equal(result, user);
  assert.equal(requestedUrl.origin, 'https://project.supabase.co');
  assert.equal(requestedUrl.pathname, '/auth/v1/admin/users');
  assert.equal(requestedUrl.searchParams.get('filter'), 'applicant@example.com');
  assert.equal(requestedUrl.searchParams.get('page'), '1');
  assert.equal(requestedUrl.searchParams.get('per_page'), '100');
  assert.equal(requestedOptions.method, 'GET');
  assert.equal(requestedOptions.headers.apikey, 'server-only-key');
  assert.equal(requestedOptions.headers.Authorization, 'Bearer server-only-key');
});

test('existing-account lookup requires an exact email match, not a filter substring match', async () => {
  const result = await findSupabaseAuthUserByEmail({
    supabaseUrl: 'https://project.supabase.co',
    serviceKey: 'server-only-key',
    email: 'person@example.com',
    fetchImpl: async () => jsonResponse({
      users: [
        { id: 'other-1', email: 'person@example.com.attacker.test', email_confirmed_at: '2026-01-01T00:00:00Z' },
        { id: 'other-2', email: 'xperson@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' },
        { id: 'exact', email: 'PERSON@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' }
      ]
    })
  });

  assert.equal(result.id, 'exact');
});

test('existing-account lookup returns null when no exact account exists', async () => {
  const result = await findSupabaseAuthUserByEmail({
    supabaseUrl: 'https://project.supabase.co',
    serviceKey: 'server-only-key',
    email: 'new@example.com',
    fetchImpl: async () => jsonResponse({
      users: [{ id: 'other', email: 'new@example.com.archive' }]
    })
  });

  assert.equal(result, null);
});

test('existing-account lookup fails closed when the Auth admin API is unavailable', async () => {
  await assert.rejects(
    findSupabaseAuthUserByEmail({
      supabaseUrl: 'https://project.supabase.co',
      serviceKey: 'server-only-key',
      email: 'person@example.com',
      fetchImpl: async () => jsonResponse({}, false, 403)
    }),
    error => error.statusCode === 502
  );
});

test('existing-account lookup rejects malformed Auth admin responses', async () => {
  await assert.rejects(
    findSupabaseAuthUserByEmail({
      supabaseUrl: 'https://project.supabase.co',
      serviceKey: 'server-only-key',
      email: 'person@example.com',
      fetchImpl: async () => jsonResponse({ users: 'not-an-array' })
    }),
    error => error.statusCode === 502
  );
});

test('existing-account lookup validates email and required server configuration', async () => {
  await assert.rejects(
    findSupabaseAuthUserByEmail({ supabaseUrl: 'https://project.supabase.co', serviceKey: 'server-only-key', email: 'not-an-email' }),
    error => error.statusCode === 400
  );
  await assert.rejects(
    findSupabaseAuthUserByEmail({ supabaseUrl: 'https://project.supabase.co', email: 'person@example.com' }),
    error => error.statusCode === 503
  );
});

test('administrator approval links confirmed existing accounts instead of sending a duplicate invite', () => {
  const server = fs.readFileSync(require.resolve('../server'), 'utf8');
  const actionStart = server.indexOf('const accessRequestAction');
  const actionEnd = server.indexOf("if (req.method === 'GET' && url.pathname === '/api/config')", actionStart);
  const action = server.slice(actionStart, actionEnd);
  assert.match(server, /findSupabaseAuthUserByEmail/);
  assert.match(server, /activateExistingTesterAccount\(email, existingUser\.id\)/);
  assert.match(action, /existingUser && !\(existingUser\.email_confirmed_at \|\| existingUser\.confirmed_at\)/);
  assert.match(action, /if \(existingUser\)[\s\S]*?activateExistingTesterAccount/);
  assert.match(action, /else \{[\s\S]*?sendIbsInvitation\(email, serviceKey\)/);
  assert.ok(action.includes("updateBody = action === 'invite'"));
  assert.ok(action.includes("? { status: 'invited', reviewed_at: reviewedAt, invited_at: reviewedAt, invited_by: auth.user.id }"));
  assert.ok(action.includes("The existing confirmed account for ' + request.email + ' is already active or has been linked to the tester programme."));
});

test('existing-account tester linking only activates the reserved invitation row and binds its Auth user id', () => {
  const server = fs.readFileSync(require.resolve('../server'), 'utf8');
  const start = server.indexOf('async function activateExistingTesterAccount');
  const end = server.indexOf('async function revokeTesterReservation', start);
  const linker = server.slice(start, end);
  assert.match(linker, /email', 'eq\.' \+ String\(email\)\.trim\(\)\.toLowerCase\(\)/);
  assert.match(linker, /status', 'eq\.invited/);
  assert.match(linker, /user_id: userId/);
  assert.match(linker, /status: 'active'/);
  assert.match(linker, /activated_at: new Date\(\)\.toISOString\(\)/);
  assert.match(linker, /if \(!account \|\| account\.user_id !== userId \|\| account\.status !== 'active'\)/);
});
