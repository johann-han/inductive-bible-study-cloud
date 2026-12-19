'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveAiTier, selectAiProvider, DEFAULT_CLOUDFLARE_AI_MODEL } = require('../lib/ai-provider-routing');

test('free and testing accounts default to Cloudflare Workers AI', () => {
  const env = {
    CLOUDFLARE_ACCOUNT_ID: 'cloudflare-account-id',
    CLOUDFLARE_API_TOKEN: 'workers-ai-token',
    OPENROUTER_API_KEY: 'must-not-be-used-for-free-users'
  };
  const free = selectAiProvider('free', env);
  const testing = selectAiProvider('testing', env);
  assert.equal(free.provider, 'cloudflare');
  assert.equal(testing.provider, 'cloudflare');
  assert.equal(free.tier, 'free');
  assert.equal(free.model, DEFAULT_CLOUDFLARE_AI_MODEL);
  assert.equal(free.gatewayId, 'default');
  assert.equal(free.apiToken, 'workers-ai-token');
  assert.equal(free.accountId, 'cloudflare-account-id');
});

test('only the trusted Supabase app_metadata subscription flag selects OpenRouter', () => {
  assert.equal(resolveAiTier({ app_metadata: { ai_tier: 'subscription' } }), 'subscription');
  assert.equal(resolveAiTier({ user_metadata: { ai_tier: 'subscription' } }), 'free');
  assert.equal(resolveAiTier({ app_metadata: { ai_tier: 'free' }, user_metadata: { ai_tier: 'subscription' } }), 'free');
  assert.equal(resolveAiTier({}), 'free');
  const provider = selectAiProvider(resolveAiTier({ app_metadata: { ai_tier: 'subscription' } }), {
    OPENROUTER_API_KEY: 'openrouter-secret',
    OPENROUTER_MODEL: 'anthropic/claude-sonnet'
  });
  assert.equal(provider.provider, 'openrouter');
  assert.equal(provider.model, 'anthropic/claude-sonnet');
  assert.equal(provider.apiToken, undefined, 'provider credentials are not returned as public config');
});

test('free users never fall back to OpenRouter when Cloudflare is not configured', () => {
  const selected = selectAiProvider('free', { OPENROUTER_API_KEY: 'paid-provider-key' });
  assert.equal(selected.provider, 'cloudflare');
  assert.equal(selected.status, 503);
  assert.match(selected.error, /CLOUDFLARE_ACCOUNT_ID/);
});

test('subscription users never fall back to Cloudflare when OpenRouter is not configured', () => {
  const selected = selectAiProvider('subscription', {
    CLOUDFLARE_ACCOUNT_ID: 'cloudflare-account-id',
    CLOUDFLARE_API_TOKEN: 'cloudflare-token'
  });
  assert.equal(selected.provider, 'openrouter');
  assert.equal(selected.status, 503);
  assert.match(selected.error, /OPENROUTER_API_KEY/);
});
