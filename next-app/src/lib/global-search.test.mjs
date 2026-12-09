import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBibleSearchIndex,
  clearBibleSearchIndexCache,
  getBibleSearchSourceId,
  loadBibleSearchIndex,
  searchBibleIndex,
  searchStudyNotes
} from './global-search.mjs';

const complete = {
  translation: { id: 'BSB' },
  books: [
    {
      id: 'GEN',
      commonName: 'Genesis',
      chapters: [
        { chapter: { number: 1, content: [
          { type: 'heading', text: 'The Beginning' },
          { type: 'verse', number: 1, text: 'In the beginning God created the heavens and the earth.' },
          { type: 'verse', number: 2, text: 'Now the earth was formless and void.' }
        ] } }
      ]
    },
    {
      id: 'JHN',
      commonName: 'John',
      chapters: [
        { chapter: { number: 3, content: [
          { type: 'verse', number: 16, text: 'For God so loved the world that He gave His one and only Son.' }
        ] } }
      ]
    }
  ]
};

test('complete Bible parsing indexes canonical verse text and ignores non-verse content', () => {
  const index = buildBibleSearchIndex(complete);
  assert.equal(index.length, 3);
  assert.deepEqual(index[0], {
    id: 'Genesis|1|1',
    book: 'Genesis',
    bookId: 'GEN',
    testament: 'OT',
    bookOrder: 1,
    chapter: 1,
    verse: 1,
    text: 'In the beginning God created the heavens and the earth.'
  });
  assert.equal(index[2].book, 'John');
  assert.equal(index[2].verse, 16);
});

test('whole-Bible search is case-insensitive and requires every unquoted term', () => {
  const index = buildBibleSearchIndex(complete);
  const result = searchBibleIndex(index, 'GOD world');
  assert.equal(result.total, 1);
  assert.equal(result.results[0].book, 'John');
  assert.equal(searchBibleIndex(index, '"the beginning"').total, 1);
  assert.equal(searchBibleIndex(index, 'created sea').total, 0);
});

test('Bible search supports book and testament filters and caps results', () => {
  const index = buildBibleSearchIndex(complete);
  assert.equal(searchBibleIndex(index, 'God', { testament: 'OT' }).total, 1);
  assert.equal(searchBibleIndex(index, 'God', { book: 'John' }).total, 1);
  const capped = searchBibleIndex(index, 'the', { limit: 1 });
  assert.equal(capped.results.length, 1);
  assert.equal(capped.truncated, true);
});

test('study-note search includes all four stages and returns safe excerpts', () => {
  const drafts = {
    'Genesis|1': {
      observe: 'God creates the heavens and the earth.',
      interpret: 'The passage presents God as the Creator.',
      doctrine: '',
      apply: 'Trust God as Creator.',
      activeStage: 'observe'
    },
    'John|3': {
      observe: '',
      interpret: 'God loved the world and gave His Son.',
      doctrine: '',
      apply: '',
      activeStage: 'interpret'
    }
  };
  const result = searchStudyNotes(drafts, 'God Creator');
  assert.equal(result.length, 2);
  assert.deepEqual(result.map(item => item.stage), ['observe', 'interpret']);
  assert.equal(searchStudyNotes(drafts, 'God', { limit: 1 }).length, 1);
});

test('whole-Bible source mapping is explicit and rejects unsupported translations', () => {
  assert.equal(getBibleSearchSourceId('BSB'), 'BSB');
  assert.equal(getBibleSearchSourceId('KJV'), 'eng_kjv');
  assert.throws(() => getBibleSearchSourceId('WEB'), /supports BSB and KJV/);
});

test('complete translation fetch uses one simplified whole-Bible request and caches successful results', async () => {
  clearBibleSearchIndexCache();
  let calls = 0;
  const fetcher = async url => {
    calls += 1;
    assert.equal(url, 'https://bible.helloao.org/api/BSB/complete.simple.json');
    return { ok: true, json: async () => complete };
  };
  const first = await loadBibleSearchIndex('BSB', { fetcher });
  const second = await loadBibleSearchIndex('BSB', { fetcher });
  assert.equal(first.length, 3);
  assert.equal(second.length, 3);
  assert.equal(calls, 1);
  clearBibleSearchIndexCache();
});

test('failed complete Bible request is not retained in the index cache', async () => {
  clearBibleSearchIndexCache();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    return { ok: false, status: 503, json: async () => ({}) };
  };
  await assert.rejects(loadBibleSearchIndex('BSB', { fetcher }), /HTTP 503/);
  await assert.rejects(loadBibleSearchIndex('BSB', { fetcher }), /HTTP 503/);
  assert.equal(calls, 2);
  clearBibleSearchIndexCache();
});
