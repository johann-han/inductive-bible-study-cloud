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
  assert.match(auth, /import \{ createClient \} from '@supabase\/supabase-js'/);
  assert.match(auth, /cachedClient = createClient\(url, anonKey/);
  assert.match(auth, /persistSession: true, autoRefreshToken: true, detectSessionInUrl: true/);
  assert.doesNotMatch(auth, /window\.supabase/);
  assert.doesNotMatch(auth, /declare global/);
});

test('new IBS HTML does not fetch Supabase JavaScript from a third-party CDN at runtime', () => {
  assert.doesNotMatch(html, /cdn\.jsdelivr\.net/);
  assert.doesNotMatch(html, /supabase-js@2/);
});

test('production CSP allows scripts only from the bundled IBS application', () => {
  assert.match(security, /"script-src 'self'"/);
  assert.doesNotMatch(security, /cdn\.jsdelivr\.net/);
});
