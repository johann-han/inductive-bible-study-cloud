import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractLexiconStrongReferences,
  getStepBibleStrongSearchUrl,
  splitLexiconDefinition
} from './lexicon-references.mjs';

test('extracts unique explicit Greek and Hebrew Strong references from lexicon definitions', () => {
  const senses = [
    { definition: 'Compare G1343, H0430 and G1343; see also G02590A.' },
    { definition: 'A related form is H03068.' }
  ];
  assert.deepEqual(
    extractLexiconStrongReferences(senses, 'G02590'),
    ['G1343', 'H0430', 'H03068']
  );
});

test('does not link the current entry or invalid Strong numbers', () => {
  assert.deepEqual(
    extractLexiconStrongReferences([{ definition: 'G2590, G0000, G999999 and H0430.' }], 'G02590'),
    ['H0430']
  );
});

test('splits definitions into text and safe Strong reference segments without losing punctuation', () => {
  assert.deepEqual(
    splitLexiconDefinition('Compare G1343, then see H0430.', 'G2590'),
    [
      { type: 'text', text: 'Compare ' },
      { type: 'strongs', id: 'G1343', text: 'G1343' },
      { type: 'text', text: ', then see ' },
      { type: 'strongs', id: 'H0430', text: 'H0430' },
      { type: 'text', text: '.' }
    ]
  );
});

test('leaves definitions unchanged when they contain no linked Strong reference', () => {
  assert.deepEqual(
    splitLexiconDefinition('A word used in several contexts.', 'G02590'),
    [{ type: 'text', text: 'A word used in several contexts.' }]
  );
});

test('creates an official STEP Bible Strong search URL with a zero-padded identifier', () => {
  const value = getStepBibleStrongSearchUrl('G266');
  assert.equal(value, 'https://www.stepbible.org/?q=strong%3DG0266&skipwelcome');
  assert.equal(getStepBibleStrongSearchUrl('invalid'), null);
});
