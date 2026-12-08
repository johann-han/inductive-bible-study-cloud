const test = require('node:test');
const assert = require('node:assert/strict');
const { getAdminDashboardUrl } = require('../lib/ibs-access-request-email');

test('access-request notification uses the configured new IBS origin', () => {
  assert.equal(
    getAdminDashboardUrl({ IBS_INVITE_REDIRECT_URL: 'https://ibs-preview.example.com/' }),
    'https://ibs-preview.example.com/admin'
  );
});

test('access-request notification normalizes the URL and removes path, query and fragment', () => {
  assert.equal(
    getAdminDashboardUrl({ IBS_INVITE_REDIRECT_URL: 'https://ibs.example.com/some/path?source=email#invite' }),
    'https://ibs.example.com/admin'
  );
});

test('access-request notification retains the existing dashboard fallback when no redirect is configured', () => {
  assert.equal(
    getAdminDashboardUrl({}),
    'https://study.woordvanlewe.co.za/admin'
  );
});

test('access-request notification rejects insecure non-local redirect origins', () => {
  assert.equal(
    getAdminDashboardUrl({ IBS_INVITE_REDIRECT_URL: 'http://ibs.example.com/' }),
    'https://study.woordvanlewe.co.za/admin'
  );
});

test('localhost development redirects remain supported', () => {
  assert.equal(
    getAdminDashboardUrl({ IBS_INVITE_REDIRECT_URL: 'http://localhost:3000/' }),
    'http://localhost:3000/admin'
  );
});
