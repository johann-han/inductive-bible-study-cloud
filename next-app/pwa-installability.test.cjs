'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appRoot = path.join(__dirname, 'public');
const manifest = JSON.parse(fs.readFileSync(path.join(appRoot, 'manifest.webmanifest'), 'utf8'));
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const entry = fs.readFileSync(path.join(__dirname, 'src', 'main.tsx'), 'utf8');
const worker = fs.readFileSync(path.join(appRoot, 'sw.js'), 'utf8');

test('new React IBS has a root-scoped standalone PWA manifest', () => {
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some(icon => icon.sizes === '192x192' && icon.type === 'image/png'));
  assert.ok(manifest.icons.some(icon => icon.sizes === '512x512' && icon.type === 'image/png'));
  for (const icon of ['icon-192.png', 'icon-512.png', 'favicon.svg']) {
    assert.ok(fs.existsSync(path.join(appRoot, icon)), icon + ' must be present in the production public assets');
  }
});

test('production entry links the manifest and registers the root service worker', () => {
  assert.ok(html.includes('rel="manifest" href="/manifest.webmanifest"'));
  assert.ok(html.includes('apple-mobile-web-app-capable'));
  assert.ok(entry.includes("serviceWorker.register('/sw.js', { scope: '/' })"));
});

test('service worker excludes API and authentication responses from caching', () => {
  assert.ok(worker.includes("url.pathname.startsWith('/api/')"));
  assert.ok(worker.includes("url.pathname.startsWith('/auth/')"));
  assert.ok(worker.includes("url.pathname.startsWith('/assets/')"));
  assert.ok(!worker.includes("caches.open('/api/"));
});


test('service worker invalidates the previous installed IBS app shell on update', () => {
  assert.ok(worker.includes("const CACHE_NAME = 'ibs-next-app-shell-v2'"));
  assert.ok(worker.includes("key.startsWith('ibs-next-app-shell-') && key !== CACHE_NAME"));
  assert.ok(worker.includes("fetch(request, { cache: 'no-cache' })"));
});
