import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const guide = readFileSync(new URL('../next-app/src/AiStudyGuidePage.tsx', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('AI Study Guide receives the saved Active Study passage reference and selected verse numbers', () => {
  assert.match(app, /passageReference=\{activeStudyPassage\}/);
  assert.match(app, /selectedVerses=\{hasStudyFocus \? studyFocusVerseNumbers : \[\]\}/);
});

test('AI Study Guide receives only the focused verses when a saved study focus exists', () => {
  assert.match(app, /passageText=\{\(hasStudyFocus \? studyFocusVerses : \(bible\?\.verses \|\| \[\]\)\)\.map\(verse => verse\.number \+ '\. ' \+ verse\.text\)/);
});

test('AI Study Guide displays the exact study focus instead of only the chapter heading', () => {
  assert.match(guide, /<strong>\{passageReference \|\| book \+ ' ' \+ chapter\}<\/strong>/);
  assert.match(guide, /meaning of \{passageReference \|\| book \+ ' ' \+ chapter\}/);
});

test('AI request includes focused reference and selected verse numbers', () => {
  assert.match(guide, /passageReference,/);
  assert.match(guide, /selectedVerses,/);
  assert.match(guide, /passageText,/);
});

test('preview and published AI endpoints retain the exact passage reference in safe context', () => {
  assert.equal((server.match(/passageReference: String\(context\.passageReference \|\| ''\)\.slice\(0, 120\)/g) || []).length, 2);
});

test('AI Study Guide treats the saved passage reference as the authoritative analysis scope', () => {
  assert.match(server, /PASSAGE SCOPE \(authoritative\)/);
  assert.match(server, /exact passage focus selected by the student/);
  assert.match(server, /The supplied `passage` text is the text to analyse/);
  assert.match(server, /unless the user explicitly asks to examine the wider chapter or another passage/);
});
