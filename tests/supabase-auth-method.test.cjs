'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { hasPasswordAuthMethod } = require('../lib/supabase-auth-method');

const USER_ID = 'c2c3f02d-0b3c-4e50-94b1-8e50ebc1e099';

function tokenWithAmr(amr, overrides = {}) {
  const claims = {
    sub: USER_ID,
    role: 'authenticated',
    amr,
    ...overrides
  };
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return header + '.' + payload + '.test-signature';
}

test('accepts the detailed Supabase AMR object format for password sign-in', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr([
    { method: 'password', timestamp: 1765900000 }
  ]), USER_ID), true);
});

test('accepts the RFC-8176 Supabase AMR string format for password sign-in', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['password']), USER_ID), true);
});

test('accepts a refreshed password session in either AMR format', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['token_refresh', 'password']), USER_ID), true);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr([
    { method: 'token_refresh', timestamp: 1765900100 },
    { method: 'password', timestamp: 1765900000 }
  ]), USER_ID), true);
});

test('accepts supported MFA methods after a password primary sign-in', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['totp', 'password']), USER_ID), true);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['mfa/webauthn', 'password']), USER_ID), true);
});

test('rejects passwordless methods even when an older password method exists', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['otp', 'password']), USER_ID), false);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['magiclink', 'password']), USER_ID), false);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['invite']), USER_ID), false);
});

test('rejects tokens with the wrong user, role or missing AMR', () => {
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['password'], { sub: 'another-user' }), USER_ID), false);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(['password'], { role: 'anon' }), USER_ID), false);
  assert.equal(hasPasswordAuthMethod(tokenWithAmr(undefined), USER_ID), false);
  assert.equal(hasPasswordAuthMethod('not-a-jwt', USER_ID), false);
});
