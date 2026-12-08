'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  IBS_PRODUCTION_CONTENT_SECURITY_POLICY,
  applyIbsProductionSecurityHeaders
} = require('../lib/http-security-headers');

function makeResponse() {
  const headers = new Map();
  return {
    headers,
    setHeader(name, value) { headers.set(name.toLowerCase(), value); }
  };
}

test('new IBS production responses receive browser security headers', () => {
  const response = makeResponse();
  applyIbsProductionSecurityHeaders({ headers: { 'x-forwarded-proto': 'https' } }, response, true);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  assert.equal(response.headers.get('x-permitted-cross-domain-policies'), 'none');
  assert.equal(response.headers.get('strict-transport-security'), 'max-age=31536000');
  assert.equal(response.headers.get('content-security-policy'), IBS_PRODUCTION_CONTENT_SECURITY_POLICY);
});

test('HSTS is not set on requests that the hosting platform did not identify as HTTPS', () => {
  for (const protocol of ['', 'http', 'http,https']) {
    const response = makeResponse();
    applyIbsProductionSecurityHeaders({ headers: { 'x-forwarded-proto': protocol } }, response, true);
    assert.equal(response.headers.has('strict-transport-security'), false);
  }
});

test('security headers are not imposed on legacy or non-production preview services', () => {
  const response = makeResponse();
  applyIbsProductionSecurityHeaders({ headers: { 'x-forwarded-proto': 'https' } }, response, false);
  assert.equal(response.headers.size, 0);
});

test('content security policy permits only the external resources required by the new IBS reader', () => {
  const csp = IBS_PRODUCTION_CONTENT_SECURITY_POLICY;
  assert.match(csp, /script-src 'self'/);
  assert.doesNotMatch(csp, /cdn\\.jsdelivr\\.net/);
  assert.match(csp, /style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/);
  assert.match(csp, /font-src 'self' data: https:\/\/fonts\.gstatic\.com/);
  assert.match(csp, /https:\/\/\*\.supabase\.co/);
  assert.match(csp, /https:\/\/bible\.helloao\.org/);
  assert.match(csp, /https:\/\/bible-api\.com/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /upgrade-insecure-requests/);
  assert.doesNotMatch(csp, /unsafe-eval/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/);
});

test('production HTTP server applies the security policy before routing every request', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const handler = server.indexOf('const server = http.createServer');
  const apply = server.indexOf('applyIbsProductionSecurityHeaders(req, res, IS_NEXT_APP_PRODUCTION && !IS_PULL_REQUEST_PREVIEW)', handler);
  const route = server.indexOf('const previewConfig =', handler);
  assert.ok(handler >= 0 && apply > handler && route > apply);
  assert.match(server, /url = new URL\(req\.url, 'http:\/\/localhost'\)/);
  assert.match(server, /Invalid request URL/);
  assert.match(server, /Invalid URL path encoding/);
  assert.match(server, /server\.headersTimeout = 30_000/);
  assert.match(server, /server\.requestTimeout = 120_000/);
  assert.match(server, /server\.maxHeadersCount = 100/);
});
