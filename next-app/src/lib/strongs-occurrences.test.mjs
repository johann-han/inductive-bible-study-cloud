import test from 'node:test';
import assert from 'node:assert/strict';
import { clearStrongsOccurrenceCache, fetchStrongsOccurrences } from './strongs-occurrences.mjs';

test('loads the manifest and only the requested Strong shard', async () => {
  clearStrongsOccurrenceCache();
  const calls = [];
  const mockFetch = async url => {
    calls.push(String(url));
    if (String(url).endsWith('/manifest.json')) {
      return {
        ok: true,
        json: async () => ({
          schemaVersion: 1,
          dataset: 'bsb-interlinear',
          books: ['GEN', 'JHN'],
          shards: ['H0'],
          coverage: { chapterCount: 1189 },
          source: { name: 'BSB Interlinear', url: 'https://example.test', license: 'Public domain' }
        })
      };
    }
    return {
      ok: true,
      json: async () => ({
        schemaVersion: 1,
        shard: 'H0',
        entries: {
          H0430: [
            [0, 1, 1, 0, 'אֱלֹהִים', 'elohim', 'Noun - masculine plural', 2],
            [0, 2, 3, 0, 'אֱלֹהִים', null, null, null]
          ]
        }
      })
    };
  };

  const result = await fetchStrongsOccurrences('H430', { fetcher: mockFetch, baseUrl: '/assets/' });
  assert.equal(result.id, 'H0430');
  assert.equal(result.occurrences.length, 2);
  assert.deepEqual(result.occurrences[0], {
    bookId: 'GEN',
    chapter: 1,
    verse: 1,
    language: 'hebrew',
    originalText: 'אֱלֹהִים',
    transliteration: 'elohim',
    parsing: 'Noun - masculine plural',
    position: 2
  });
  assert.equal(result.occurrences[1].position, null);
  assert.equal(result.occurrences[1].transliteration, '');
  assert.deepEqual(calls, [
    '/assets/strongs-occurrences/manifest.json',
    '/assets/strongs-occurrences/H0.json'
  ]);
});

test('returns an empty occurrence list when the requested shard has no published entry', async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      schemaVersion: 1, dataset: 'bsb-interlinear',
      books: ['GEN'], shards: ['G3'], coverage: null, source: null
    })
  });
  const result = await fetchStrongsOccurrences('H0430', { fetcher: mockFetch, baseUrl: '/empty/' });
  assert.deepEqual(result.occurrences, []);
});

test('rejects malformed identifiers and an unavailable index without making external lookups', async () => {
  let calls = 0;
  const mockFetch = async () => { calls += 1; return { ok: false, status: 404 }; };
  await assert.rejects(() => fetchStrongsOccurrences('bad-id', { fetcher: mockFetch }), /invalid/);
  await assert.rejects(() => fetchStrongsOccurrences('H0430', { fetcher: mockFetch, baseUrl: '/missing/' }), /has not been built/);
  assert.equal(calls, 1);
});
