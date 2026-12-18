import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { IBS_PRODUCTION_CONTENT_SECURITY_POLICY, IBS_KERYGMA_CONTENT_SECURITY_POLICY } = require('../lib/http-security-headers.js');

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../next-app/index.html', import.meta.url), 'utf8');
const auth = readFileSync(new URL('../next-app/src/lib/ibs-auth.ts', import.meta.url), 'utf8');

test('Supabase JS is a precisely pinned application dependency', () => {
  assert.equal(packageJson.dependencies['@supabase/supabase-js'], '2.120.0');
});

test('new IBS creates its Supabase client from the bundled SDK, not a runtime global', () => {
  assert.ok(auth.includes("import { createClient } from '@supabase/supabase-js'"));
  assert.ok(auth.includes('cachedClient = createClient(url, anonKey'));
  assert.match(auth, /storageKey:\s*'sb-'\s*\+\s*projectRef\s*\+\s*'-auth-token'/);
  assert.match(auth, /persistSession:\s*true,[\s\S]*?autoRefreshToken:\s*true,[\s\S]*?detectSessionInUrl:\s*true/);
  assert.ok(!auth.includes('window.supabase'));
  assert.ok(!auth.includes('declare global'));
});

test('new IBS HTML does not fetch Supabase JavaScript from a third-party CDN at runtime', () => {
  const resourceUrls = [...html.matchAll(/<(?:script|link)\b[^>]*(?:src|href)=["']([^"']+)["'][^>]*>/gi)]
    .map(([, resource]) => new URL(resource, 'https://ibs.local'));
  assert.ok(!resourceUrls.some(resource => resource.hostname.toLowerCase() === 'cdn.jsdelivr.net'));
  assert.ok(!html.includes('supabase-js@2'));
});

test('the production IBS CSP remains limited to bundled scripts while Kerygma has its own route-specific exception', () => {
  const scriptDirective = policy => policy
    .split(';')
    .map(item => item.trim())
    .find(item => item.startsWith('script-src '));

  assert.equal(scriptDirective(IBS_PRODUCTION_CONTENT_SECURITY_POLICY), "script-src 'self'");
  assert.equal(
    scriptDirective(IBS_KERYGMA_CONTENT_SECURITY_POLICY),
    "script-src 'self' https://cdn.jsdelivr.net blob:"
  );
});
