const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = fs.readFileSync(path.join(__dirname, '..', 'sermon-preview', 'app.js'), 'utf8');

function extractFunction(name) {
  const start = app.indexOf('  function ' + name + '(');
  assert.notEqual(start, -1, 'Expected ' + name + ' to exist');
  const opening = app.indexOf('{', start);
  let depth = 0;
  for (let i = opening; i < app.length; i++) {
    if (app[i] === '{') depth++;
    else if (app[i] === '}') {
      depth--;
      if (depth === 0) return app.slice(start, i + 1);
    }
  }
  assert.fail('Unclosed function: ' + name);
}

test('Kerygma exegesis receives bounded IBS word-study, markup and cross-reference evidence', () => {
  const formatter = vm.runInNewContext('(' + extractFunction('formatStructuredSourceEvidence') + ')');
  const packet = {
    verseMaps: {
      '4': { strongsId: 'G4102', lemma: 'pistis', parsingFull: 'Noun, feminine, singular', gloss: 'faith' }
    },
    scriptureMarkups: [{ verse: 4, type: 'repeated-word', label: 'faith' }],
    customCrossReferences: [{ reference: 'Hebrews 11:1', note: 'Compare context' }],
    relatedPassages: [{ reference: 'Galatians 5:6' }],
    standardCrossReferences: {
      available: true, dataset: 'Test dataset', license: 'CC BY',
      entries: [{ reference: 'Romans 4:5' }]
    },
    selectedVerses: ['Ephesians 2:8']
  };
  const result = formatter(packet, 'exegesis');
  assert.match(result, /G4102/);
  assert.match(result, /pistis/);
  assert.match(result, /Noun, feminine, singular/);
  assert.match(result, /SCRIPTURE MARKUPS/);
  assert.match(result, /Hebrews 11:1/);
  assert.match(result, /Galatians 5:6/);
  assert.match(result, /Test dataset/);
  assert.match(result, /Ephesians 2:8/);
  assert.match(result, /DO NOT ADD UNSUPPORTED LEXICAL CLAIMS/);
});

test('Kerygma does not invent empty evidence and applies profile-specific limits', () => {
  const formatter = vm.runInNewContext('(' + extractFunction('formatStructuredSourceEvidence') + ')');
  assert.equal(formatter({ verseMaps: {}, scriptureMarkups: [] }, 'exegesis'), '');
  assert.equal(formatter({ verseMaps: { '1': { strongsId: 'G1' } } }, 'applications'), '');
  const packet = { verseMaps: { '1': { strongsId: 'G1' } } };
  assert.match(formatter(packet, 'bigIdea'), /G1/);
  assert.doesNotMatch(formatter(packet, 'outline'), /G1/);
});

test('Kerygma source prompt includes the structured IBS evidence block', () => {
  assert.match(app, /formatStructuredSourceEvidence\(packet, profile\)/);
  assert.match(app, /IBS VERSE MAPS AND WORD-STUDY RECORDS/);
  assert.match(app, /IBS PERSONAL CROSS-REFERENCES/);
});
