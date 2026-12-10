'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const bootstrap = fs.readFileSync(path.join(root, 'scripts/start.js'), 'utf8');
const buildScript = fs.readFileSync(path.join(root, 'scripts/build-pr-preview.js'), 'utf8');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('PR preview frontend is built during deployment, not during server startup', () => {
  assert.equal(packageJson.scripts.postinstall, 'node scripts/build-pr-preview.js');
  assert.match(buildScript, /if \(process\.env\.IS_PULL_REQUEST !== 'true'\) return/);
  assert.match(buildScript, /await build\(\{ configFile: viteConfig \}\)/);
  assert.match(buildScript, /next-preview\/index\.html/);
  assert.match(bootstrap, /if \(process\.env\.IS_PULL_REQUEST === 'true' && !fs\.existsSync\(previewIndex\)\)/);
  assert.doesNotMatch(bootstrap, /require\('vite'\)/);
  assert.doesNotMatch(bootstrap, /await build\(/);
});

test('production startup leaves the frontend build outside the normal server startup path', () => {
  assert.match(bootstrap, /require\(path\.join\(root, 'server\.js'\)\)/);
  assert.match(buildScript, /process\.env\.IS_PULL_REQUEST !== 'true'/);
});
