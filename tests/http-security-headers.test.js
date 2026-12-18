'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  IBS_PRODUCTION_CONTENT_SECURITY_POLICY,
  IBS_KERYGMA_CONTENT_SECURITY_POLICY,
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

test('only the shared-origin Kerygma page receives permission for its Supabase client CDN script', () => {
  const kerygmaResponse = makeResponse();
  applyIbsProductionSecurityHeaders({
    url: '/sermon-preview/index.html',
    headers: { 'x-forwarded-proto': 'https' }
  }, kerygmaResponse, true);
  const kerygmaCsp = kerygmaResponse.headers.get('content-security-policy');
  assert.equal(kerygmaCsp, IBS_KERYGMA_CONTENT_SECURITY_POLICY);
  const kerygmaScriptDirective = kerygmaCsp.split(';').map(item => item.trim()).find(item => item.startsWith('script-src '));
  assert.equal(kerygmaScriptDirective, "script-src 'self' https://cdn.jsdelivr.net blob:");

  const ibsResponse = makeResponse();
  applyIbsProductionSecurityHeaders({
    url: '/',
    headers: { 'x-forwarded-proto': 'https' }
  }, ibsResponse, true);
  const ibsCsp = ibsResponse.headers.get('content-security-policy');
  assert.equal(ibsCsp, IBS_PRODUCTION_CONTENT_SECURITY_POLICY);
  const ibsScriptDirective = ibsCsp.split(';').map(item => item.trim()).find(item => item.startsWith('script-src '));
  assert.equal(ibsScriptDirective, "script-src 'self'");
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
  const directives = Object.fromEntries(csp.split(';').map(directive => {
    const [name, ...sources] = directive.trim().split(/\s+/);
    return [name, sources];
  }));
  const externalHosts = Object.values(directives).flat()
    .filter(source => source.startsWith('http://') || source.startsWith('https://'))
    .map(source => new URL(source).hostname.toLowerCase());
  const connectHosts = (directives['connect-src'] || [])
    .filter(source => source.startsWith('http://') || source.startsWith('https://'))
    .map(source => new URL(source).hostname.toLowerCase());

  assert.ok((directives['script-src'] || []).some(source => source === "'self'"));
  assert.ok(!externalHosts.some(host => host === 'cdn.jsdelivr.net'));
  assert.deepEqual(directives['style-src'], ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com']);
  assert.deepEqual(directives['font-src'], ["'self'", 'data:', 'https://fonts.gstatic.com']);
  assert.ok(connectHosts.some(host => host === '*.supabase.co'));
  assert.ok(connectHosts.some(host => host === 'bible.helloao.org'));
  assert.ok(connectHosts.some(host => host === 'bible-api.com'));
  assert.deepEqual(directives['object-src'], ["'none'"]);
  assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
  assert.deepEqual(directives['upgrade-insecure-requests'], []);
  assert.ok(!csp.includes('unsafe-eval'));
  assert.ok(!(directives['script-src'] || []).some(source => source === "'unsafe-inline'"));
});test('production HTTP server applies the security policy before routing every request', () => {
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
