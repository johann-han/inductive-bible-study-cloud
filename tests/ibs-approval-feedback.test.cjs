'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const account = fs.readFileSync(
  path.join(__dirname, '..', 'next-app/src/AccountPage.tsx'),
  'utf8'
);

test('IBS registration approval errors are displayed beside the affected request', () => {
  assert.match(account, /requestFeedback/);
  assert.match(account, /role=\{requestFeedback\[item\.id\]\.kind === 'error' \? 'alert' : 'status'\}/);
  assert.match(account, /requestFeedback\[item\.id\]\.message/);
  assert.match(account, /reviewingRequest\?\.id === item\.id/);
});

test('a successful approval is not reported as a failed action when a later refresh fails', () => {
  assert.match(account, /Promise\.allSettled\(\[/);
  assert.match(account, /The approval succeeded, but the administrator view could not fully refresh/);
  assert.match(account, /The action completed, but the registration list could not be refreshed/);
});
