'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  buildChapterTargets,
  getStrongShardId,
  indexChapterPayload,
  normalizeStrongsId,
  sortOccurrenceShards
} = require('../lib/strongs-occurrence-index.cjs');

test('normalizes only valid base Greek and Hebrew Strong identifiers', () => {
  assert.equal(normalizeStrongsId('H430'), 'H0430');
  assert.equal(normalizeStrongsId('G3056'), 'G3056');
  assert.equal(normalizeStrongsId('H1961a'), 'H1961');
  assert.equal(normalizeStrongsId('H0000'), null);
  assert.equal(normalizeStrongsId('X0430'), null);
  assert.equal(normalizeStrongsId('not-a-number'), null);
  assert.equal(getStrongShardId('H430'), 'H0');
  assert.equal(getStrongShardId('G3056'), 'G3');
});

test('builds complete and validated chapter targets from dataset book metadata', () => {
  assert.deepEqual(buildChapterTargets([
    { id: 'GEN', numberOfChapters: 2 },
    { id: 'DAN', firstChapterNumber: 2, lastChapterNumber: 3, numberOfChapters: 2 }
  ]), [
    { book: 'GEN', chapter: 1 },
    { book: 'GEN', chapter: 2 },
    { book: 'DAN', chapter: 2 },
    { book: 'DAN', chapter: 3 }
  ]);
  assert.throws(() => buildChapterTargets([{ id: 'GEN', numberOfChapters: 2, firstChapterNumber: 1, lastChapterNumber: 3 }]), /inconsistent/);
});

test('indexes every explicit Strong-tagged token without inferring language', () => {
  const shards = new Map();
  const totals = indexChapterPayload(shards, { book: 'GEN', chapter: 1 }, 0, {
    chapter: { content: [
      { verse: 1, words: [
        { strongs: 'H0430', language: 'hebrew', text: 'אֱלֹהִים', transliteration: 'elohim', parsingFull: 'Noun - masculine plural', pos: 2 },
        { strongs: 'G3056', language: 'greek', text: 'λόγος', transliteration: 'logos', parsing: 'Noun', pos: 1 },
        { strongs: 'H0431', text: 'unknown-language', transliteration: 'not supplied', pos: 3 },
        { strongs: null, language: 'hebrew', text: 'untagged' }
      ] },
      { verse: 2, words: [{ strongs: 'H1254', language: 'hebrew', text: 'בָּרָא' }] }
    ] }
  });
  assert.deepEqual(totals, { wordTokens: 5, strongTokens: 4 });
  assert.deepEqual(shards.get('H0').get('H0430')[0], [0, 1, 1, 0, 'אֱלֹהִים', 'elohim', 'Noun - masculine plural', 2]);
  assert.equal(shards.get('H0').get('H0431')[0][3], 3);
  assert.equal(shards.get('G3').get('G3056')[0][4], 'λόγος');
  assert.deepEqual(shards.get('H1').get('H1254')[0].slice(0, 3), [0, 1, 2]);
});

test('sorts occurrences in canonical book, chapter, verse and source position order', () => {
  const rows = [
    [1, 1, 2, 0, 'x', '', '', 1],
    [0, 2, 1, 0, 'x', '', '', 2],
    [0, 1, 3, 0, 'x', '', '', 2],
    [0, 1, 1, 0, 'x', '', '', 3],
    [0, 1, 1, 0, 'x', '', '', 1]
  ];
  const strongEntries = new Map();
  strongEntries.set('H0430', rows);
  const shards = new Map();
  shards.set('H0', strongEntries);
  sortOccurrenceShards(shards);
  assert.deepEqual(shards.get('H0').get('H0430').map(row => [row[0], row[1], row[2], row[7]]), [
    [0, 1, 1, 1], [0, 1, 1, 3], [0, 1, 3, 2], [0, 2, 1, 2], [1, 1, 2, 1]
  ]);
});

test('rejects a chapter payload that cannot establish verse references', () => {
  const shards = new Map();
  assert.throws(() => indexChapterPayload(shards, { book: 'GEN', chapter: 1 }, 0, {
    chapter: { content: [{ verse: 1, words: null }] }
  }), /malformed/);
});
