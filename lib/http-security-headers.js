'use strict';

const IBS_PRODUCTION_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://bible.helloao.org https://bible-api.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "upgrade-insecure-requests"
].join('; ');

const IBS_KERYGMA_CONTENT_SECURITY_POLICY = IBS_PRODUCTION_CONTENT_SECURITY_POLICY.replace(
  "script-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net blob:"
);

function applyIbsProductionSecurityHeaders(req, res, enabled = true) {
  if (!enabled || !res || typeof res.setHeader !== 'function') return;

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  const requestPath = String(req && req.url || '/').split('?')[0];
  const isKerygmaPreview = requestPath === '/sermon-preview' || requestPath.startsWith('/sermon-preview/');
  res.setHeader('Content-Security-Policy', isKerygmaPreview ? IBS_KERYGMA_CONTENT_SECURITY_POLICY : IBS_PRODUCTION_CONTENT_SECURITY_POLICY);

  // Render terminates TLS before forwarding to the Node service. Set HSTS
  // only when the trusted platform indicates that the public request was HTTPS.
  const forwardedProtocol = String(req && req.headers && req.headers['x-forwarded-proto'] || '')
    .split(',')[0].trim().toLowerCase();
  if (forwardedProtocol === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }
}

module.exports = {
  IBS_PRODUCTION_CONTENT_SECURITY_POLICY,
  IBS_KERYGMA_CONTENT_SECURITY_POLICY,
  applyIbsProductionSecurityHeaders
};
