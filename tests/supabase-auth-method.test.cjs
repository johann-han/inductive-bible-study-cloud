'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hasPasswordAuthMethod } = require('../lib/supabase-auth-method');

const USER_ID = '1be7dff0-0416-4d89-95a2-9a3c70e629a1';

function tokenWithAmr(amr, overrides = {}) {
  const claims = { sub: USER_ID, role: 'authenticated', amr, ...overrides };
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return header + '.' + payload + '.test-signature';
}

test('accepts detailed object AMR for a password sign-in', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr([{ method: 'password', timestamp: 1765900000 }]), USER_ID), true);
});

test('accepts RFC-8176 string AMR for a password sign-in', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['password']), USER_ID), true);
});

test('accepts refreshed password sessions in either AMR format', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['token_refresh', 'password']), USER_ID), true);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr([
    { method: 'token_refresh', timestamp: 1765900100 },
    { method: 'password', timestamp: 1765900000 }
  ]), USER_ID), true);
});

test('accepts supported MFA factors after password authentication', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['totp', 'password']), USER_ID), true);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['mfa/webauthn', 'password']), USER_ID), true);
});

test('rejects passwordless primary methods even when an older password is present', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['otp', 'password']), USER_ID), false);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['magiclink', 'password']), USER_ID), false);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['invite']), USER_ID), false);
});

test('rejects an invalid user, role, AMR claim or token', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['password'], { sub: 'another-user' }), USER_ID), false);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['password'], { role: 'anon' }), USER_ID), false);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(undefined), USER_ID), false);
  assert.equal(hasPasswordAuthMethod('not-a-jwt', USER_ID), false);
});
