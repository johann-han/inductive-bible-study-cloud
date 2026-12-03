import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');

test('relationship connector categories live in a separate Bible Reader sidebar beside the passage', () => {
  assert.match(app, /className="reader-content-layout"/);
  assert.match(app, /className="reader-content-main"/);
  assert.match(app, /className="markup-relationship-sidebar"/);
  assert.match(app, /aria-label="Relationship conjunction and connecting word categories"/);
  assert.match(app, /relationshipMarkupTypes\.map\(type =>/);
  assert.match(app, /selectedTextMarkup\.text/);
  assert.match(app, /selectedTextMarkup\.verse/);
  assert.doesNotMatch(app, /className="markup-relationship-panel"/,
    'relationship categories must no longer be embedded above the passage');
});

test('relationship sidebar selection applies phrase or whole-verse categories through existing markup persistence', () => {
  assert.match(app, /toggleWordMarkup\(previous, passageDraftKey, selectedTextMarkup\.verse, selectedTextMarkup\.start, selectedTextMarkup\.end, type\.id\)/);
  assert.match(app, /toggleVerseMarkup\(next, passageDraftKey, verseNumber, type\.id\)/);
  assert.match(app, /data-relationship-sidebar|markup-relationship-sidebar/);
  assert.match(app, /setPreviewWordMarkup/);
  assert.match(app, /setPreviewMarkup/);
});

test('relationship sidebar remains sticky on desktop and becomes a compact sticky panel on mobile', () => {
  assert.match(css, /\.reader-content-layout\{[\s\S]*?grid-template-areas:"passage connectors"/);
  assert.match(css, /\.markup-relationship-sidebar\{[\s\S]*?position:sticky[\s\S]*?max-height:calc\(100dvh - 106px\)/);
  assert.match(css, /@media\(max-width:900px\)\{[\s\S]*?grid-template-areas:"connectors" "passage"/);
  assert.match(css, /@media\(max-width:900px\)\{[\s\S]*?\.markup-relationship-sidebar\{[\s\S]*?position:sticky[\s\S]*?max-height:38dvh/);
  assert.match(css, /relationship-panel-toggle/);
});

test('relationship sidebar can be hidden and shown with an accessible control', () => {
  assert.match(app, /const \[showRelationshipPanel, setShowRelationshipPanel\] = useState\(/);
  assert.match(app, /aria-expanded=\{showRelationshipPanel\}/);
  assert.match(app, /aria-controls="relationship-markup-sidebar"/);
  assert.match(app, /Show connecting words panel/);
  assert.match(app, /Hide connecting words panel/);
  assert.match(app, /aria-label="Hide connecting words panel"/);
});
