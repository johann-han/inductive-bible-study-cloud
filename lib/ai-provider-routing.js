'use strict';

const DEFAULT_CLOUDFLARE_AI_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

function resolveAiTier(user) {
  const appMetadata = user && user.app_metadata && typeof user.app_metadata === 'object'
    ? user.app_metadata : {};
  // Only Supabase app_metadata is trusted here. user_metadata is user-editable.
  return String(appMetadata.ai_tier || '').trim().toLowerCase() === 'subscription'
    ? 'subscription'
    : 'free';
}

function selectAiProvider(tierOrUser, env = process.env) {
  const tier = tierOrUser === 'subscription'
    ? 'subscription'
    : tierOrUser === 'free' || tierOrUser === 'testing'
      ? 'free'
      : resolveAiTier(tierOrUser);
  if (tier === 'subscription') {
    if (!String(env.OPENROUTER_API_KEY || '').trim()) {
      return {
        error: 'OpenRouter is not configured for subscription accounts. Add OPENROUTER_API_KEY to the server environment.',
        status: 503,
        tier,
        provider: 'openrouter'
      };
    }
    return {
      tier,
      provider: 'openrouter',
      model: String(env.OPENROUTER_MODEL || 'openai/gpt-4o-mini').trim()
    };
  }

  if (!String(env.CLOUDFLARE_ACCOUNT_ID || '').trim() ||
      !String(env.CLOUDFLARE_API_TOKEN || '').trim()) {
    return {
      error: 'Cloudflare Workers AI is not configured for free/testing accounts. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN to the server environment.',
      status: 503,
      tier,
      provider: 'cloudflare'
    };
  }
  return {
    tier,
    provider: 'cloudflare',
    model: String(env.CLOUDFLARE_AI_MODEL || DEFAULT_CLOUDFLARE_AI_MODEL).trim(),
    accountId: String(env.CLOUDFLARE_ACCOUNT_ID).trim(),
    apiToken: String(env.CLOUDFLARE_API_TOKEN).trim(),
    gatewayId: String(env.CLOUDFLARE_AI_GATEWAY_ID || 'default').trim()
  };
}

module.exports = {
  DEFAULT_CLOUDFLARE_AI_MODEL,
  resolveAiTier,
  selectAiProvider
};
