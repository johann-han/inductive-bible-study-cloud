import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');

test('Active Study displays every verse from the current loaded Scripture chapter in its right-hand source panel', () => {
  assert.match(app, /className="active-study-source"/);
  assert.match(app, /className="active-study-source-preview"[^>]*aria-label=\{book \+ ' ' \+ chapter \+ ' full Scripture passage'\}/);
  assert.match(app, /bible\?\.verses\.length \? bible\.verses\.map\(verse =>/);
  assert.doesNotMatch(app, /bible\?\.verses\.slice\(0,\s*3\)/,
    'the study source panel must not truncate the passage to three verses');
  assert.match(app, /<span>\{verse\.text\}<\/span>/);
});

test('verses in the Active Study reference panel can be selected for evidence and show existing observation markings', () => {
  assert.match(app, /className=\{selected \? 'active-study-source-verse selected' : 'active-study-source-verse'\}/);
  assert.match(app, /setSelectedVerseNumbers\(\[verse\.number\]\)/);
  assert.match(app, /verseSelectionAnchorRef\.current = verse\.number/);
  assert.match(app, /const verseTags = previewMarkup\[passageDraftKey\]/);
  assert.match(app, /verseTags\.map\(tag => scriptureMarkupLabel\(tag\)\)/);
  assert.match(app, /Use selected verses as evidence/);
});

test('the complete Active Study reference passage stays sticky with its own scroll area on desktop', () => {
  assert.match(css, /\.active-study-source\{[\s\S]*?position:sticky[\s\S]*?max-height:calc\(100dvh - 106px\)[\s\S]*?overflow:hidden/);
  assert.match(css, /\.active-study-source-preview\{[\s\S]*?flex:1 1 auto[\s\S]*?overflow:auto[\s\S]*?overscroll-behavior:contain/);
  assert.match(css, /\.active-study-source-verse\{/);
  assert.match(css, /\.active-study-source-verse\.selected\{/);
});

test('the reference passage remains accessible above the notes editor on tablet and phone layouts', () => {
  assert.match(css, /@media\(max-width:900px\)\{[\s\S]*?\.active-study-source\{[\s\S]*?grid-row:1[\s\S]*?position:sticky[\s\S]*?max-height:40dvh[\s\S]*?\.active-study-editor\{grid-row:2\}/);
  assert.match(css, /@media\(max-width:560px\)\{[\s\S]*?\.active-study-source\{top:60px;max-height:38dvh/);
});
