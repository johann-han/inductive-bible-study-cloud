import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../next-app/src/styles.css', import.meta.url), 'utf8');

test('all four Active Study stages display their own five-step guide before the notes editor', () => {
  const guide = app.indexOf('className="stage-method-guide"');
  const notes = app.indexOf('className="active-study-notes-toolbar"');
  const markups = app.indexOf('className="observations-made-panel"');
  assert.ok(guide >= 0, 'the shared stage method guide is present');
  assert.ok(notes > guide, 'the written notes follow the guide');
  assert.ok(markups > notes, 'Observation verse markups follow the written notes');
  assert.match(app, /stageGuide\[stage\]\.eyebrow/);
  assert.match(app, /stageGuide\[stage\]\.heading/);
  assert.match(app, /stageMethod\[stage\]\.steps\.map/);
  assert.match(app, /stageMethod\[stage\]\.review\.map/);
  assert.doesNotMatch(app, /stage === 'observe' && <section className="stage-method-guide"/);
  for (const stage of ['observe','interpret','doctrine','apply']) {
    assert.match(app, new RegExp('^  ' + stage + ': \\{', 'm'), stage + ' guide content exists');
  }
  assert.match(app, /YOUR OBSERVATION NOTES/);
  assert.match(app, /active-study-notes-toolbar/);
});

test('Observation teaches users to record textual details before explaining meaning', () => {
  assert.match(app, /Observation asks, “What does the text say\?” Interpretation asks, “What does the text mean\?”/);
  assert.match(app, /Write each observation in your own words and attach a verse reference/);
  assert.match(app, /Keep Observation separate from Interpretation/);
});

test('Interpretation teaches context, authorial flow, grammar, connections and evidence-based conclusions', () => {
  assert.match(app, /HOW TO INTERPRET/);
  assert.match(app, /original author communicated to the original audience/);
  assert.match(app, /Trace the author’s argument or account/);
  assert.match(app, /Examine important words and grammar in their sentences/);
  assert.match(app, /what linking words connect/);
  assert.match(app, /State the meaning in your own words/);
  assert.match(app, /kept interpretation distinct from doctrinal conclusions and personal application/);
});

test('Doctrine teaches the difference between explicit teaching, implication and inference', () => {
  assert.match(app, /HOW TO FORM DOCTRINE/);
  assert.match(app, /Start with the interpretation you have established/);
  assert.match(app, /what the passage states directly, what necessarily follows from that teaching, and what is a broader theological inference/);
  assert.match(app, /Compare your conclusion with relevant Scripture/);
  assert.match(app, /Write a concise doctrinal statement in your own words/);
  assert.match(app, /Discipleship asks how you will respond; that comes next/);
});

test('Discipleship guides users from established truth to a specific, practical response', () => {
  assert.match(app, /HOW TO RESPOND IN DISCIPLESHIP/);
  assert.match(app, /Begin with the meaning and doctrinal truth established in the earlier stages/);
  assert.match(app, /Consider the original audience and your own situation/);
  assert.match(app, /Choose a specific response/);
  assert.match(app, /what you will do, when you will do it/);
  assert.match(app, /Do not turn a descriptive detail into a command without textual warrant/);
});

test('each stage provides its own note-writing help and placeholder', () => {
  assert.match(app, /stageGuide\[stage\]\.noteHelp/);
  assert.match(app, /stageGuide\[stage\]\.notePlaceholder\(book \+ ' ' \+ chapter\)/);
  assert.match(app, /Explain the author’s meaning in your own words/);
  assert.match(app, /State the theological truth established by the passage/);
  assert.match(app, /Describe a specific response to the passage/);
});

test('Bible Reader markups remain separate from written Observation notes', () => {
  assert.match(app, /VERSE MARKUPS/);
  assert.match(app, /Marked verses and phrases/);
  assert.match(app, /the markings do not replace your notes/);
  assert.match(app, /You can still write your observations below without making any markups/);
});

test('advanced evidence and claim-synthesis tools remain collapsed behind a labelled disclosure', () => {
  const disclosure = app.indexOf('<details className="advanced-study-tools">');
  const evidence = app.indexOf('<section className="evidence-manager"');
  const close = app.indexOf('</details>', evidence);
  assert.ok(disclosure >= 0);
  assert.ok(evidence > disclosure);
  assert.ok(close > evidence);
  assert.match(app, /Advanced research and evidence tools/);
  assert.match(app, /currentPassageEvidence\.length/);
});

test('stage guides and advanced tools remain responsive and keyboard-operable', () => {
  assert.match(css, /\.stage-method-steps\{display:grid/);
  assert.match(css, /@media\(max-width:640px\)\{[\s\S]*?\.stage-method-steps\{grid-template-columns:minmax\(0,1fr\);gap:6px\}/);
  assert.match(css, /\.advanced-study-tools>summary/);
  assert.match(css, /\.advanced-study-tools\[open\]>summary:after/);
  assert.match(css, /\.advanced-study-tools>summary::-webkit-details-marker/);
});

test('existing note editing, history and save behavior remain wired to the current stage', () => {
  assert.match(app, /value=\{note\} onChange=\{event => \{ updateStudyNote\(event.target.value\)/);
  assert.match(app, /appendStudyNoteVersionSnapshot/);
  assert.match(app, /restoreStudyNoteVersionFromHistory/);
});
