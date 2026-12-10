'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { resolveStaticFilePath } = require('../lib/static-route-resolver');

const rootDir = path.resolve(__dirname, '..');
const staticRoot = path.join(rootDir, 'next-app-dist');

test('serves the rebuilt Kerygma index and assets from the shared IBS origin', () => {
  const index = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon-preview/' });
  const app = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon-preview/app.js' });
  const styles = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon-preview/styles.css' });

  assert.equal(index.filePath, path.join(rootDir, 'sermon-preview', 'index.html'));
  assert.equal(app.filePath, path.join(rootDir, 'sermon-preview', 'app.js'));
  assert.equal(styles.filePath, path.join(rootDir, 'sermon-preview', 'styles.css'));
  assert.equal(index.route, 'kerygma-preview');
  assert.equal(app.isKerygmaAsset, true);
});

test('serves the existing Kerygma cloud-sync adapter from its shared-origin path', () => {
  const result = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/sermon/cloud-sync.js' });
  assert.equal(result.filePath, path.join(rootDir, 'sermon', 'cloud-sync.js'));
  assert.equal(result.route, 'kerygma-cloud-sync');
  assert.equal(result.isKerygmaAsset, true);
});

test('leaves ordinary IBS assets rooted in the production frontend build', () => {
  const result = resolveStaticFilePath({ rootDir, staticRoot, pathname: '/assets/index.js' });
  assert.equal(result.filePath, path.join(staticRoot, 'assets', 'index.js'));
  assert.equal(result.route, 'application');
  assert.equal(result.isKerygmaAsset, false);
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

test('rejects traversal attempts within the shared Kerygma sync script route', () => {
  const result = resolveStaticFilePath({
    rootDir,
    staticRoot,
    pathname: '/sermon/cloud-sync.js/../../server.js'
  });
  assert.equal(result.forbidden, true);
});
