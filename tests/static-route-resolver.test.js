'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { resolveStaticFilePath } = require('../lib/static-route-resolver');

const rootDir = path.resolve(__dirname, '..');
const staticRoot = path.join(rootDir, 'next-app-dist');

test('serves the new React IBS preview entry page and its nested build assets', () => {
  const index = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/next-preview/' });
  const noSlash = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/next-preview' });
  const asset = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/next-preview/assets/index.js' });

  assert.equal(index.filePath, path.join(rootDir, 'next-preview', 'index.html'));
  assert.equal(noSlash.filePath, path.join(rootDir, 'next-preview', 'index.html'));
  assert.equal(asset.filePath, path.join(rootDir, 'next-preview', 'assets', 'index.js'));
  assert.equal(index.route, 'next-generation-preview');
  assert.equal(asset.route, 'next-generation-preview');
  assert.equal(index.requiresKerygmaAdmin, false);
  assert.equal(index.isKerygmaAsset, false);
});

test('serves the Kerygma entry page and access gate without exposing application modules', () => {
  const index = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon-preview/' });
  const gate = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon-preview/access-gate.js' });
  const styles = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon-preview/styles.css' });
  const app = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon-preview/app.js' });

  assert.equal(index.filePath, path.join(rootDir, 'sermon-preview', 'index.html'));
  assert.equal(gate.filePath, path.join(rootDir, 'sermon-preview', 'access-gate.js'));
  assert.equal(styles.filePath, path.join(rootDir, 'sermon-preview', 'styles.css'));
  assert.equal(app.filePath, path.join(rootDir, 'sermon-preview', 'app.js'));
  assert.equal(index.requiresKerygmaAdmin, false);
  assert.equal(gate.requiresKerygmaAdmin, false);
  assert.equal(styles.requiresKerygmaAdmin, false);
  assert.equal(app.requiresKerygmaAdmin, true);
  assert.equal(app.isKerygmaAsset, true);
});

test('does not treat nested paths with a public asset filename as public entry resources', () => {
  const result = resolveStaticFilePath({
    rootDir,
    staticRoot,
    pathname: '/sermon-preview/nested/access-gate.js'
  });
  assert.equal(result.requiresKerygmaAdmin, true);
});

test('protects the shared Kerygma cloud adapter through a dedicated route', () => {
  const result = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon-preview/cloud-sync.js' });
  assert.equal(result.filePath, path.join(rootDir, 'sermon', 'cloud-sync.js'));
  assert.equal(result.route, 'kerygma-preview');
  assert.equal(result.requiresKerygmaAdmin, true);
  assert.equal(result.isKerygmaAsset, true);
});

test('leaves the legacy Kerygma cloud-sync path available to the legacy application', () => {
  const result = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon/cloud-sync.js' });
  assert.equal(result.filePath, path.join(rootDir, 'sermon', 'cloud-sync.js'));
  assert.equal(result.route, 'legacy-kerygma-cloud-sync');
  assert.equal(result.requiresKerygmaAdmin, false);
});

test('leaves ordinary IBS assets rooted in the production frontend build', () => {
  const result = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/assets/index.js' });
  assert.equal(result.filePath, path.join(staticRoot, 'assets', 'index.js'));
  assert.equal(result.route, 'application');
  assert.equal(result.isKerygmaAsset, false);
  assert.equal(result.requiresKerygmaAdmin, false);
});

test('rejects traversal attempts within the Kerygma static route', () => {
  const result = resolveStaticFilePath({
    rootDir,
    staticRoot,
    pathname: '/sermon-preview/../../server.js'
  });
  assert.equal(result.forbidden, true);
  assert.equal(result.filePath, undefined);
});

test('rejects descendant paths beneath the legacy cloud-sync script route', () => {
  const result = resolveStaticFilePath({
    rootDir,
    staticRoot,
    pathname: '/sermon/cloud-sync.js/../../server.js'
  });
  assert.equal(result.forbidden, true);
});
