'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { consumePreviewAiRequest } = require('../lib/preview-ai-quota');

test('preview AI request allowance is scoped to the authenticated user and bounded per hour', () => {
  const userId = 'preview-ai-test-admin-' + Date.now();
  let result;
  for (let index = 0; index < 8; index++) {
    result = consumePreviewAiRequest(userId, { now: 1000, limit: 8, windowMs: 3600000 });
    assert.equal(result.allowed, true);
    assert.equal(result.requests_remaining, 7 - index);
  }
  const blocked = consumePreviewAiRequest(userId, { now: 1001, limit: 8, windowMs: 3600000 });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.requests_remaining, 0);
  assert.equal(blocked.requests_used, 8);
});

test('preview AI request allowance resets after the hourly window and isolates other accounts', () => {
  const firstUser = 'preview-ai-window-a-' + Date.now();
  const secondUser = firstUser + '-other';
  assert.equal(consumePreviewAiRequest(firstUser, { now: 1000, limit: 1, windowMs: 1000 }).allowed, true);
  assert.equal(consumePreviewAiRequest(firstUser, { now: 1500, limit: 1, windowMs: 1000 }).allowed, false);
  assert.equal(consumePreviewAiRequest(secondUser, { now: 1500, limit: 1, windowMs: 1000 }).allowed, true);
  assert.equal(consumePreviewAiRequest(firstUser, { now: 2000, limit: 1, windowMs: 1000 }).allowed, true);
});

test('preview AI quota rejects missing user identities', () => {
  const result = consumePreviewAiRequest('');
  assert.equal(result.allowed, false);
  assert.equal(result.requests_remaining, 0);
});
