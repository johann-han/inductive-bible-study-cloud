'use strict';

const DEFAULT_WINDOW_MS = 60 * 60 * 1000;
const DEFAULT_LIMIT = 8;
const buckets = new Map();

/**
 * Lightweight, in-memory request limit for the isolated administrator-only
 * PR-preview AI test endpoint. This is not the production tester quota.
 */
function consumePreviewAiRequest(userId, options = {}) {
  const identity = String(userId || '').trim();
  if (!identity) return { allowed: false, requests_used: 0, requests_limit: DEFAULT_LIMIT, requests_remaining: 0, reset_at: null };

  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const windowMs = Number.isSafeInteger(options.windowMs) && options.windowMs > 0 ? options.windowMs : DEFAULT_WINDOW_MS;
  const limit = Number.isSafeInteger(options.limit) && options.limit > 0 ? options.limit : DEFAULT_LIMIT;

  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }

  let bucket = buckets.get(identity);
  if (!bucket || now >= bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(identity, bucket);
  }
  if (bucket.count >= limit) {
    return {
      allowed: false,
      requests_used: bucket.count,
      requests_limit: limit,
      requests_remaining: 0,
      reset_at: new Date(bucket.resetAt).toISOString()
    };
  }
  bucket.count += 1;
  return {
    allowed: true,
    requests_used: bucket.count,
    requests_limit: limit,
    requests_remaining: Math.max(0, limit - bucket.count),
    reset_at: new Date(bucket.resetAt).toISOString()
  };
}

module.exports = { consumePreviewAiRequest };
