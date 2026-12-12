'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const bootstrap = fs.readFileSync(path.join(root, 'scripts/start.js'), 'utf8');

test('PR preview startup builds the local Strong occurrence index before the frontend', () => {
  assert.match(bootstrap, /if \(process\.env\.IS_PULL_REQUEST === 'true'\)/);
  assert.match(bootstrap, /const \{ execFileSync \} = require\('node:child_process'\)/);
  assert.match(bootstrap, /execFileSync\(process\.execPath, \[occurrenceBuilder\]/);
  assert.match(bootstrap, /build-strongs-occurrences-index\.mjs/);
  assert.match(bootstrap, /await build\(\{ configFile: viteConfig \}\)/);
  assert.ok(
    bootstrap.indexOf('execFileSync(process.execPath, [occurrenceBuilder]') <
    bootstrap.indexOf("await build({ configFile: viteConfig })")
  );
  assert.match(bootstrap, /require\('node:fs'\)\.existsSync\(previewIndex\)/);
  assert.match(bootstrap, /next-preview\/index\.html/);
});

test('production startup leaves preview-only index and frontend builds outside the normal server startup path', () => {
  assert.match(bootstrap, /if \(process\.env\.IS_PULL_REQUEST === 'true'\)/);
  assert.match(bootstrap, /require\(path\.join\(root, 'server\.js'\)\)/);
});
