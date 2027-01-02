'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {
  ALLOWED_SHARD_IDS,
  CANONICAL_BOOK_IDS,
  buildChapterTargets,
  getStrongShardId,
  indexChapterPayload,
  normalizeStrongsId,
  sortOccurrenceShards,
  validateCanonicalBookCatalog,
  validateWordCount
} = require('../lib/strongs-occurrence-index.cjs');

function chapterPayload(content, book = 'GEN', chapter = 1) {
  return {
    dataset: { id: 'bsb-interlinear' },
    book: { id: book },
    chapter: { number: chapter, content }
  };
}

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

test('uses the complete canonical book list and rejects altered source order', () => {
  const books = CANONICAL_BOOK_IDS.map((id, index) => ({ id, order: index + 1 }));
  assert.equal(CANONICAL_BOOK_IDS.length, 66);
  assert.deepEqual(validateCanonicalBookCatalog(books), CANONICAL_BOOK_IDS);
  const reordered = books.slice();
  [reordered[0], reordered[1]] = [reordered[1], reordered[0]];
  assert.throws(() => validateCanonicalBookCatalog(reordered), /canonical Bible order/);
});

test('the shard filename list is a fixed allowlist', () => {
  assert.equal(ALLOWED_SHARD_IDS.length, 20);
  assert.deepEqual(ALLOWED_SHARD_IDS.slice(0, 10), Array.from({ length: 10 }, (_, index) => 'H' + index));
  assert.deepEqual(ALLOWED_SHARD_IDS.slice(10), Array.from({ length: 10 }, (_, index) => 'G' + index));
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

test('rejects a dataset word count that does not match the indexed corpus', () => {
  assert.equal(validateWordCount(443625, 443625), true);
  assert.throws(() => validateWordCount(443624, 443625), /reports 443625/);
  assert.throws(() => validateWordCount(-1, 443625), /non-negative integer/);
});

test('indexes every explicit Strong-tagged token without inferring language', () => {
  const shards = new Map();
  const totals = indexChapterPayload(shards, { book: 'GEN', chapter: 1 }, 0, chapterPayload([
    { verse: 1, words: [
      { strongs: 'H0430', language: 'hebrew', text: 'אֱלֹהִים', transliteration: 'elohim', parsingFull: 'Noun - masculine plural', pos: 2 },
      { strongs: 'G3056', language: 'greek', text: 'λόγος', transliteration: 'logos', parsing: 'Noun', pos: 1 },
      { strongs: 'H0431', text: 'unknown-language', transliteration: 'not supplied', pos: 3 },
      { strongs: null, language: 'hebrew', text: 'untagged' }
    ] },
    { verse: 2, words: [{ strongs: 'H1254', language: 'hebrew', text: 'בָּרָא' }] }
  ]));
  assert.deepEqual(totals, { wordTokens: 5, strongTokens: 4 });
  assert.deepEqual(shards.get('H0').get('H0430')[0], [0, 1, 1, 0, 'אֱלֹהִים', 'elohim', 'Noun - masculine plural', 2]);
  assert.equal(shards.get('H0').get('H0431')[0][3], 3);
  assert.equal(shards.get('G3').get('G3056')[0][4], 'λόγος');
  assert.deepEqual(shards.get('H1').get('H1254')[0].slice(0, 3), [0, 1, 2]);
});

test('rejects chapter payloads whose dataset or passage metadata does not match the request', () => {
  const shards = new Map();
  const payload = chapterPayload([{ verse: 1, words: [] }]);
  assert.throws(() => indexChapterPayload(shards, { book: 'GEN', chapter: 1 }, 0, {
    ...payload, dataset: { id: 'other-dataset' }
  }), /metadata does not match/);
  assert.throws(() => indexChapterPayload(shards, { book: 'GEN', chapter: 1 }, 0, {
    ...payload, book: { id: 'EXO' }
  }), /metadata does not match/);
  assert.throws(() => indexChapterPayload(shards, { book: 'GEN', chapter: 1 }, 0, {
    ...payload, chapter: { ...payload.chapter, number: 2 }
  }), /metadata does not match/);
});

test('rejects malformed word records rather than silently omitting them', () => {
  const shards = new Map();
  assert.throws(() => indexChapterPayload(shards, { book: 'GEN', chapter: 1 }, 0,
    chapterPayload([{ verse: 1, words: [null] }])), /word record is malformed/);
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
  assert.throws(() => indexChapterPayload(shards, { book: 'GEN', chapter: 1 }, 0, chapterPayload([
    { verse: 1, words: null }
  ])), /verse is malformed/);
});
