import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, '../next-app/src/styles.css'), 'utf8');

test('visual Scripture markup toolbar stays available while scrolling long passages', () => {
  assert.match(css, /\.visual-markup-controls\s*\{[^}]*position:\s*sticky/);
  assert.match(css, /\.visual-markup-controls\s*\{[^}]*top:\s*146px/);
  assert.match(css, /\.visual-markup-controls\s*\{[^}]*z-index:\s*12/);
  assert.match(css, /@media\s*\(max-width:\s*560px\)\s*\{\s*\.visual-markup-controls\s*\{\s*top:\s*136px/);
  assert.doesNotMatch(css, /\.visual-markup-controls\s*\{[^}]*position:\s*fixed/);
});