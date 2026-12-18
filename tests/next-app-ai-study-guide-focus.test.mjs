import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
const guide = readFileSync(new URL('../next-app/src/AiStudyGuidePage.tsx', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('AI Study Guide receives the saved Active Study passage reference and selected verse numbers', () => {
  assert.ok(app.includes('passageReference={activeStudyPassage}'));
  assert.ok(app.includes('selectedVerses={hasStudyFocus ? studyFocusVerseNumbers : []}'));
});

test('AI Study Guide receives only the saved focused verses when a focus exists', () => {
  assert.match(app, /passageText=\{\(hasStudyFocus \? studyFocusVerses : \(bible\?\.verses \|\| \[\]\)\)\.map\(verse => verse\.number \+ '\. ' \+ verse\.text\)\.join\(/);
});

test('AI Study Guide displays the exact passage reference in its context header and welcome prompt', () => {
  assert.ok(guide.includes("<strong>{passageReference || book + ' ' + chapter}</strong>"));
  assert.ok(guide.includes("meaning of {passageReference || book + ' ' + chapter}"));
});

test('AI request forwards the selected passage reference, verse list and passage text', () => {
  assert.ok(guide.includes('passageReference,'));
  assert.ok(guide.includes('selectedVerses,'));
  assert.ok(guide.includes('passageText,'));
});

test('published AI endpoint preserves the exact passage reference in its validated context', () => {
  assert.equal((server.match(/passageReference: String\(context\.passageReference \|\| ''\)\.slice\(0, 120\)/g) || []).length, 1);
});

test('AI Study Guide treats the saved passage range as the authoritative analysis scope', () => {
  assert.ok(server.includes('PASSAGE SCOPE (authoritative)'));
  assert.ok(server.includes('exact passage focus selected by the student'));
  assert.ok(server.includes('The supplied passage text is the text to analyse'));
  assert.ok(server.includes('unless the user explicitly asks to examine the wider chapter or another passage'));
});

test('published AI retains approved-tester access and does not impose the preview administrator-only gate', () => {
  const start = server.indexOf("if (req.method === 'POST' && url.pathname === '/api/ibs/ai')");
  assert.ok(start >= 0);
  const nextRoute = server.indexOf("\n  if (req.method", start + 1);
  const route = server.slice(start, nextRoute > start ? nextRoute : undefined);
  assert.ok(route.includes('await ensureActiveTester(auth.user, auth.passwordAuthenticated)'));
  assert.ok(!route.includes('isConfiguredIbsAdmin'));
  assert.ok(!route.includes('Only the password-authenticated IBS preview administrator'));
});
