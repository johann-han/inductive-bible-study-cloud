import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');

test('Active Study presents a clear five-step Observation method before the notes editor', () => {
  const guide = app.indexOf('className="observation-method-guide"');
  const notes = app.indexOf('className="active-study-notes-toolbar"');
  const markups = app.indexOf('className="observations-made-panel"');
  const evidenceDisclosure = app.indexOf('<details className="advanced-study-tools">');
  const stageFooter = app.indexOf('className="stage-footer"', notes);
  assert.ok(guide >= 0, 'the Observation guide is present');
  assert.ok(notes > guide, 'the written notes follow the Observation guide');
  assert.ok(markups > notes, 'verse markups follow the written notes');
  assert.ok(evidenceDisclosure > markups, 'advanced research follows verse markups');
  assert.ok(stageFooter > evidenceDisclosure, 'stage navigation remains at the end of the workflow');
  assert.match(app, /Work through the passage in five steps/);
  assert.match(app, /stageMethod\.observe\.steps\.map/);
  assert.match(app, /YOUR OBSERVATION NOTES/);
  assert.match(app, /Include verse references and describe what the text says/);
  assert.match(app, /value=\{note\} onChange=\{event => \{ updateStudyNote\(event.target.value\)/);
  assert.match(app, /appendStudyNoteVersionSnapshot/);
});

test('Observation explicitly distinguishes textual findings from interpretation and application', () => {
  assert.match(app, /Stay with what the passage actually says/);
  assert.match(app, /Keep Observation separate from Interpretation/);
  assert.match(app, /What does the text say\?/);
  assert.match(app, /What does the text mean\?/);
  assert.match(app, /leave explanations of meaning for Interpretation/);
});

test('Bible Reader markups are labelled as reference aids, not as the student\'s written observations', () => {
  assert.match(app, /VERSE MARKUPS/);
  assert.match(app, /Marked verses and phrases/);
  assert.match(app, /the markings do not replace your notes/);
  assert.match(app, /You can still write your observations below without making any markups/);
});

test('advanced evidence and claim-synthesis tools are collapsed behind a labelled disclosure', () => {
  const disclosure = app.indexOf('<details className="advanced-study-tools">');
  const evidence = app.indexOf('<section className="evidence-manager"');
  const close = app.indexOf('</details>', evidence);
  assert.ok(disclosure >= 0);
  assert.ok(evidence > disclosure);
  assert.ok(close > evidence);
  assert.match(app, /Advanced research and evidence tools/);
  assert.match(app, /currentPassageEvidence\.length/);
});

test('the Observation guide and advanced tools remain responsive and keyboard-operable', () => {
  assert.match(css, /\.observation-method-steps\{display:grid/);
  assert.match(css, /@media\(max-width:640px\)\{[\s\S]*?\.observation-method-steps\{grid-template-columns:minmax\(0,1fr\);gap:6px\}/);
  assert.match(css, /\.advanced-study-tools>summary/);
  assert.match(css, /\.advanced-study-tools\[open\]>summary:after/);
  assert.match(css, /\.advanced-study-tools>summary::-webkit-details-marker/);
});
