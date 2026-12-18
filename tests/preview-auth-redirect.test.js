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

test('Cloudflare Workers preview authentication callbacks stay on the active preview origin', async () => {
  const { getIbsAuthRedirectUrl } = await import(
    '../next-app/src/lib/ibs-auth-redirect.mjs'
  );

  assert.equal(
    getIbsAuthRedirectUrl({
      previewTesterProgramme: true,
      origin: 'https://ibs-preview-cloudflare.example.workers.dev',
      pathname: '/'
    }),
    'https://ibs-preview-cloudflare.example.workers.dev/next-preview'
  );
  assert.equal(
    getIbsAuthRedirectUrl({
      previewTesterProgramme: true,
      origin: 'https://ibs-preview-cloudflare.example.workers.dev',
      pathname: '/',
      purpose: 'invite'
    }),
    'https://ibs-preview-cloudflare.example.workers.dev/next-preview?ibs_auth=invite'
  );
});

test('unrelated Workers hosts cannot capture IBS preview authentication callbacks', async () => {
  const { getIbsAuthRedirectUrl } = await import(
    '../next-app/src/lib/ibs-auth-redirect.mjs'
  );

  assert.equal(
    getIbsAuthRedirectUrl({
      previewTesterProgramme: true,
      origin: 'https://another-app.example.workers.dev',
      pathname: '/'
    }),
    'https://ibs-preview.onrender.com/next-preview'
  );
  assert.equal(
    getIbsAuthRedirectUrl({
      previewTesterProgramme: true,
      origin: 'http://ibs-preview-cloudflare.example.workers.dev',
      pathname: '/'
    }),
    'https://ibs-preview.onrender.com/next-preview'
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
