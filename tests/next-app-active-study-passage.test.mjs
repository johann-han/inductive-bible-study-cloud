import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');

test('Active Study displays saved study-focus verses by default while retaining access to the full chapter', () => {
  assert.match(app, /className="active-study-source"/);
  assert.match(app, /notesByStage\.studyVerseNumbers/);
  assert.match(app, /const sourceVersesForStudy = hasStudyFocus && !showFullChapterInStudy \? studyFocusVerses : \(bible\?\.verses \|\| \[\]\)/);
  assert.match(app, /sourceVersesForStudy\.length \? sourceVersesForStudy\.map\(verse =>/);
  assert.match(app, /Show full chapter context/);
  assert.match(app, /Show selected verses only/);
  assert.match(app, /aria-label=\{book \+ ' ' \+ chapter \+ \(hasStudyFocus && !showFullChapterInStudy \? ' selected study verses' : ' full Scripture passage'\)\}/);
  assert.match(app, /bible\?\.verses\.length \|\| 0/);
  assert.doesNotMatch(app, /bible\?\.verses\.slice\(0,\s*3\)/,
    'the focus panel must show every selected verse, not an arbitrary truncated excerpt');
});

test('Active Study source verses retain clickable evidence and observation-marking controls', () => {
  assert.match(app, /className=\{classNames\}/);
  assert.match(app, /const inStudyFocus = hasStudyFocus && studyFocusVerseNumbers\.includes\(verse\.number\)/);
  assert.match(app, /setSelectedVerseNumbers\(\[verse\.number\]\)/);
  assert.match(app, /verseSelectionAnchorRef\.current = verse\.number/);
  assert.match(app, /const verseTags = previewMarkup\[passageDraftKey\]/);
  assert.match(app, /verseTags\.map\(tag => scriptureMarkupLabel\(tag\)\)/);
  assert.match(app, /Use selected verses as evidence/);
});

test('Bible Reader can save a multi-verse selection as persistent study focus without replacing notes', () => {
  assert.match(app, /Set study focus/);
  assert.match(app, /const setStudyFocusFromSelection = \(\) =>/);
  assert.match(app, /studyVerseNumbers: verseNumbers/);
  assert.match(app, /const editStudyFocusInReader = \(\) =>/);
  assert.match(app, /const clearStudyFocus = \(\) =>/);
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


test('Active Study heading identifies the saved verse range rather than only the chapter', () => {
  assert.ok(app.includes(`<h1>{book} <em>{chapter}{hasStudyFocus ? ':' + studyFocusCitation : ''}</em></h1>`));
});

test('Active Study explains when selected evidence verses have not yet been saved as the study focus', () => {
  assert.ok(app.includes('!hasStudyFocus && selectedVerseRecords.length > 0'));
  assert.ok(app.includes('Selected verses are not yet the study focus'));
  assert.ok(app.includes('onClick={setStudyFocusFromSelection}'));
  assert.ok(app.includes('Set {selectedVerseCitation} as study focus'));
});


test('Active Study note prompts and history identify the saved verse-range focus', () => {
  assert.ok(app.includes("const activeStudyPassage = hasStudyFocus ? book + ' ' + chapter + ':' + studyFocusCitation : book + ' ' + chapter;"));
  assert.ok(app.includes('notePlaceholder(activeStudyPassage)'));
  assert.ok(app.includes('Study Note History · {activeStudyPassage}'));
});


test('clearing the study focus also removes the legacy nested cloud-metadata copy', () => {
  const start = app.indexOf('const clearStudyFocus = () =>');
  const end = app.indexOf('const addVerseAsObservation = () =>', start);
  assert.ok(start >= 0 && end > start, 'the study-focus clearing handler should be present');
  const handler = app.slice(start, end);
  assert.ok(handler.includes('delete currentDraft.studyVerseNumbers'));
  assert.ok(handler.includes('delete cloudMetadata.studyVerseNumbers'));
});
