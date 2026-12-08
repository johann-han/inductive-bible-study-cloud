import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../next-app/index.html', import.meta.url), 'utf8');
const auth = readFileSync(new URL('../next-app/src/lib/ibs-auth.ts', import.meta.url), 'utf8');
const security = readFileSync(new URL('../lib/http-security-headers.js', import.meta.url), 'utf8');

test('Supabase JS is a precisely pinned application dependency', () => {
  assert.equal(packageJson.dependencies['@supabase/supabase-js'], '2.120.0');
});

test('new IBS creates its Supabase client from the bundled SDK, not a runtime global', () => {
  assert.ok(auth.includes("import { createClient } from '@supabase/supabase-js'"));
  assert.ok(auth.includes('cachedClient = createClient(url, anonKey'));
  assert.ok(auth.includes('persistSession: true, autoRefreshToken: true, detectSessionInUrl: true'));
  assert.ok(!auth.includes('window.supabase'));
  assert.ok(!auth.includes('declare global'));
});
test('new IBS HTML does not fetch Supabase JavaScript from a third-party CDN at runtime', () => {
  const resourceUrls = [...html.matchAll(/<(?:script|link)\\b[^>]*(?:src|href)=["']([^"']+)["'][^>]*>/gi)]
    .map(([, resource]) => new URL(resource, 'https://ibs.local'));
  assert.ok(!resourceUrls.some(resource => resource.hostname.toLowerCase() === 'cdn.jsdelivr.net'));
  assert.ok(!html.includes('supabase-js@2'));
});
test('production CSP allows scripts only from the bundled IBS application', () => {
  assert.ok(security.includes('"script-src \'self\'"'));
  const securityUrls = [...security.matchAll(/https?:\\/\\/[^\\s'"]+/g)]
    .map(([source]) => new URL(source));
  assert.ok(!securityUrls.some(source => source.hostname.toLowerCase() === 'cdn.jsdelivr.net'));
});
