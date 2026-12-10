'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('PR preview root opens the new IBS workspace while production routing remains unchanged', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /if \(pathname === '\/'\) pathname = IS_PULL_REQUEST_PREVIEW \? '\/next-preview\/index\.html' : '\/index\.html';/);
});
