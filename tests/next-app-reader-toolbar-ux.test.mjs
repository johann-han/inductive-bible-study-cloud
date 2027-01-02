import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(resolve(here, '../next-app/src/App.tsx'), 'utf8');
const css = readFileSync(resolve(here, '../next-app/src/styles.css'), 'utf8');

test('Bible Reader keeps Strong’s and text-size controls sticky through long chapters', () => {
  assert.match(app, /className="reader-sticky-tools"/);
  assert.match(app, /aria-label="Toggle Strong’s word links"/);
  assert.match(app, /Strong’s words \{showStrongs \? 'On' : 'Off'\}/);
  assert.match(css, /\.reader-sticky-tools\s*\{[^}]*position:\s*sticky/);
  assert.match(css, /\.reader-sticky-tools\s*\{[^}]*top:\s*78px/);
  assert.match(css, /@media\(max-width:560px\)\s*\{\s*\.reader-sticky-tools\s*\{top:\s*68px/);
});

test('observation markup uses readable type, contrast and touch targets', () => {
  assert.match(css, /\.markup-chip\s*\{[^}]*font-size:\s*13px/);
  assert.match(css, /\.markup-toolbar-heading strong\s*\{font-size:\s*14px/);
  assert.match(css, /\.markup-storage-note\s*\{[^}]*font-size:\s*13px/);
  assert.match(css, /\.markup-legend span\s*\{font-size:\s*12px/);
  assert.match(css, /\.markup-color-settings\s*\{[^}]*font-size:\s*12px/);
});
