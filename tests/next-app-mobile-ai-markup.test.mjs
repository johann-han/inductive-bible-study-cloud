import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeAiArrowNotation } from '../next-app/src/lib/ai-markdown.mjs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');
const markdown = readFileSync(new URL('../next-app/src/AiMarkdown.tsx', import.meta.url), 'utf8');

test('AI Markdown converts LaTeX arrow commands in ordinary prose and table cells', () => {
  assert.equal(normalizeAiArrowNotation(String.raw`Connects (Idea A) $\rightarrow$ (Idea B)`),
    'Connects (Idea A) → (Idea B)');
  assert.equal(normalizeAiArrowNotation(String.raw`A $\Rightarrow$ B; C $\leftrightarrow$ D`),
    'A ⇒ B; C ↔ D');
  assert.equal(normalizeAiArrowNotation(String.raw`A $\\rightarrow$ B`), 'A → B');
  assert.equal(normalizeAiArrowNotation('No arrow command here.'), 'No arrow command here.');
});

test('AI Markdown applies arrow normalization to plain, bold and emphasized inline text', () => {
  assert.match(markdown, /normalizeAiArrowNotation\(part\)/);
  assert.match(markdown, /normalizeAiArrowNotation\(part\.slice\(2, -2\)\)/);
  assert.match(markdown, /normalizeAiArrowNotation\(part\.slice\(1, -1\)\)/);
});

test('phone workspace toolbar keeps AI Guide first and allows other controls to be swiped into view', () => {
  assert.match(app, /className="soft-button topbar-ai-guide-button"/);
  assert.match(app, /aria-label="Open AI Study Guide"/);
  assert.match(css, /@media\(max-width:900px\)[\s\S]*?\.top-actions\{[\s\S]*?overflow-x:auto/);
  assert.match(css, /\.top-actions>\.topbar-ai-guide-button\{[\s\S]*?order:-1/);
  assert.match(css, /@media\(max-width:560px\)[\s\S]*?\.top-actions\{width:min\(48vw,190px\)/);
  assert.match(css, /\.ai-guide-page \.ai-stage-navigation\{display:grid/);
});

test('Bible Reader listens for native touch text-selection changes and resolves the selected verse', () => {
  assert.match(app, /document\.addEventListener\('selectionchange', captureVerseTextSelection\)/);
  assert.match(app, /document\.removeEventListener\('selectionchange', captureVerseTextSelection\)/);
  assert.match(app, /document\.querySelectorAll<HTMLElement>\('\.verse-list \.verse p'\)/);
  assert.match(app, /paragraph\.contains\(range\.startContainer\) \|\| !paragraph\.contains\(range\.endContainer\)/);
  assert.match(app, /paragraph\.closest<HTMLElement>\('\.verse'\)\?\.dataset\.verseNumber/);
  assert.match(app, /data-verse-number=\{verse\.number\}/);
  assert.match(app, /setSelectedTextMarkup\(current =>/);
});

test('Observation and connecting-word categories both apply to the same mobile-selected word range', () => {
  assert.match(app, /toggleWordMarkup\(previous, passageDraftKey, selectedTextMarkup\.verse, selectedTextMarkup\.start, selectedTextMarkup\.end, type\.id\)/);
  assert.match(app, /className="selected-text-markup-dock"/);
  assert.match(app, /className="markup-relationship-sidebar"/);
  assert.match(app, /SELECTED CONNECTING WORD/);
});
