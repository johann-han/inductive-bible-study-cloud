'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const accountPage = fs.readFileSync(
  path.join(__dirname, '..', 'next-app', 'src', 'AccountPage.tsx'),
  'utf8'
);

test('preview authentication redirects ignore localhost and use the permanent hosted preview', async () => {
  const { getIbsAuthRedirectUrl, IBS_PREVIEW_AUTH_REDIRECT_URL } = await import(
    '../next-app/src/lib/ibs-auth-redirect.mjs'
  );

  assert.equal(
    IBS_PREVIEW_AUTH_REDIRECT_URL,
    'https://ibs-preview.onrender.com/next-preview'
  );
  assert.equal(
    getIbsAuthRedirectUrl({
      previewTesterProgramme: true,
      origin: 'http://localhost:3000',
      pathname: '/'
    }),
    'https://ibs-preview.onrender.com/next-preview'
  );
});

test('preview password-reset redirects also use the permanent hosted preview', async () => {
  const { getIbsAuthRedirectUrl } = await import(
    '../next-app/src/lib/ibs-auth-redirect.mjs'
  );

  assert.equal(
    getIbsAuthRedirectUrl({
      previewTesterProgramme: true,
      origin: 'http://localhost:3000',
      pathname: '/',
      purpose: 'reset'
    }),
    'https://ibs-preview.onrender.com/next-preview?ibs_auth=reset'
  );
});

test('non-preview authentication redirects retain the current application origin and path', async () => {
  const { getIbsAuthRedirectUrl } = await import(
    '../next-app/src/lib/ibs-auth-redirect.mjs'
  );

  assert.equal(
    getIbsAuthRedirectUrl({
      previewTesterProgramme: false,
      origin: 'https://study.example.org',
      pathname: '/account'
    }),
    'https://study.example.org/account'
  );
});

test('registration and password-reset flows both use the shared redirect helper', () => {
  assert.match(accountPage, /emailRedirectTo\s*\n?\s*\}/);
  assert.match(accountPage, /previewTesterProgramme:\s*Boolean\(config\.previewTesterProgramme\)/);
  assert.match(accountPage, /purpose:\s*'reset'/);
  assert.match(accountPage, /getIbsAuthRedirectUrl\(/);
});
