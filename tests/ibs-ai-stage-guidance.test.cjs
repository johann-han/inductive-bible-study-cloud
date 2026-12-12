const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, '..', 'next-app', 'src', 'App.tsx'), 'utf8');

const promptStart = server.indexOf('const ibsStudyGuidePrompt =');
const promptEnd = server.indexOf('async function fetchValidatedStandardCrossReferenceSource', promptStart);
const prompt = promptStart >= 0 && promptEnd > promptStart ? server.slice(promptStart, promptEnd) : '';

test('new IBS AI Study Guide defines the four authoritative study stages', () => {
  assert.ok(prompt, 'new IBS Study Guide prompt must be present');
  assert.match(prompt, /FOUR-STAGE IBS METHODOLOGY/);
  assert.match(prompt, /observe = Observation/);
  assert.match(prompt, /interpret = Interpretation/);
  assert.match(prompt, /doctrine = Doctrine/);
  assert.match(prompt, /apply = Discipleship/);
  assert.match(prompt, /supersedes any shorter description of the study process/);
});

test('AI Study Guide keeps Observation distinct from Interpretation, Doctrine and Discipleship', () => {
  assert.match(prompt, /OBSERVATION: Help the student describe what is actually present/);
  assert.match(prompt, /Do not present an interpretation, doctrinal conclusion or personal application as an observation/);
  assert.match(prompt, /INTERPRETATION: Explain the author's meaning/);
  assert.match(prompt, /DOCTRINE: Begin with the meaning established by the passage/);
  assert.match(prompt, /DISCIPLESHIP \(activeStudyStage=apply\)/);
});

test('AI Study Guide requires evidence boundaries for doctrinal and practical conclusions', () => {
  assert.match(prompt, /what the text states directly/);
  assert.match(prompt, /what necessarily follows/);
  assert.match(prompt, /broader theological inference/);
  assert.match(prompt, /Distinguish enduring biblical principles from details specific to the original audience/);
  assert.match(prompt, /without inventing commands/);
});

test('unknown stages are not guessed and narrow questions are not forced into a checklist', () => {
  assert.match(prompt, /If activeStudyStage is absent or is not one of observe, interpret, doctrine or apply, do not guess/);
  assert.match(prompt, /Respect a direct, narrow question/);
  assert.match(prompt, /When the user deliberately asks about a different stage/);
});

test('AI-generated guidance remains separate from student-authored notes and review status', () => {
  assert.match(prompt, /The Study Guide is a tutor, not the author of the student's work/);
  assert.match(prompt, /Do not claim that the student has completed or reviewed a stage/);
  assert.match(prompt, /Do not write generated material into study notes or claim it has been saved/);
});

test('the frontend supplies the active stage and passage context, and the server uses the stage-aware prompt', () => {
  assert.match(app, /<AiStudyGuidePage book=\{book\} chapter=\{chapter\} translation=\{translation\} stage=\{stage\}/);
  assert.match(server, /activeStudyStage: String\(context\.activeStudyStage \|\| ''\)\.slice\(0, 30\)/);
  assert.match(server, /\{ role: 'system', content: ibsStudyGuidePrompt \}/);
});


test('AI Study Guide provides in-place previous and next stage navigation', () => {
  const guide = fs.readFileSync(path.join(__dirname, '..', 'next-app', 'src', 'AiStudyGuidePage.tsx'), 'utf8');
  assert.match(guide, /aria-label="Study stage navigation"/);
  assert.match(guide, /Previous stage/);
  assert.match(guide, /Next stage/);
  assert.match(guide, /onStageChange\(STAGE_ORDER\[STAGE_ORDER\.indexOf\(stage\) \+ 1\]\)/);
  assert.match(guide, /onStageChange\(STAGE_ORDER\[STAGE_ORDER\.indexOf\(stage\) - 1\]\)/);
  assert.match(guide, /disabled=\{STAGE_ORDER\.indexOf\(stage\) === STAGE_ORDER\.length - 1 \|\| working\}/);
  assert.match(app, /onStageChange=\{changeStage\}/);
});
