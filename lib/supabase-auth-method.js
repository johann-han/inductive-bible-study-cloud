'use strict';

/**
 * Check that a previously verified Supabase JWT represents a password-based
 * primary sign-in. The caller must validate the JWT with Supabase Auth before
 * using this function. Supabase orders AMR entries newest first.
 */
function hasPasswordAuthMethod(accessToken, userId) {
  try {
    const parts = String(accessToken || '').split('.');
    if (parts.length !== 3) return false;
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (claims.sub !== userId || claims.role !== 'authenticated' || !Array.isArray(claims.amr)) return false;

    // Supabase JWTs may encode AMR using either RFC-8176 strings
    // (["password", "token_refresh"]) or detailed objects
    // ([{ method: "password", timestamp: 123 }]). Accept both formats.
    const methods = claims.amr.map(entry => {
      if (typeof entry === 'string') return entry;
      return entry && typeof entry.method === 'string' ? entry.method : null;
    }).filter(method => typeof method === 'string');
    const passwordIndex = methods.indexOf('password');
    if (passwordIndex < 0) return false;

    // Token refresh and MFA factors may follow a password sign-in. A newer
    // passwordless primary method (OTP, magic link, invite, OAuth, recovery)
    // must not inherit access merely because an older password exists in AMR.
    const allowedAfterPassword = new Set([
      'token_refresh',
      'totp',
      'mfa/totp',
      'mfa/phone',
      'mfa/webauthn',
      'mfa/recovery_code'
    ]);
    return methods.slice(0, passwordIndex).every(method => allowedAfterPassword.has(method));
  } catch (_) {
    return false;
  }
}

module.exports = { hasPasswordAuthMethod };
