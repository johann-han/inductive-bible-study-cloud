#!/usr/bin/env node
/**
 * Build a local IBS Strong's occurrence index from the published HelloAO BSB
 * interlinear dataset. Every listed chapter must be retrieved successfully;
 * partial indexes are never published.
 */
import { createRequire } from 'node:module';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  ALLOWED_SHARD_IDS,
  CANONICAL_BOOK_IDS,
  buildChapterTargets,
  indexChapterPayload,
  sortOccurrenceShards,
  validateCanonicalBookCatalog,
  validateWordCount
} = require('../lib/strongs-occurrence-index.cjs');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API_BASE = (process.env.HELLOAO_API_BASE || 'https://bible.helloao.org/api').replace(/\/$/, '');
const CONCURRENCY = Math.max(1, Math.min(8, Number.parseInt(process.env.HELLOAO_CONCURRENCY || '4', 10) || 4));
const RETRIES = Math.max(0, Math.min(5, Number.parseInt(process.env.HELLOAO_RETRIES || '2', 10) || 0));
const TIMEOUT_MS = Math.max(5000, Number.parseInt(process.env.HELLOAO_TIMEOUT_MS || '30000', 10) || 30000);
const OUTPUT_DIR = path.join(ROOT, 'next-app', 'public', 'strongs-occurrences');
const STAGING_DIR = OUTPUT_DIR + '.tmp-' + process.pid;
const BACKUP_DIR = OUTPUT_DIR + '.previous';

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + url);
  return response.json();
}

async function fetchWithRetry(url) {
  let lastError;
  for (let attempt = 0; attempt <= RETRIES; attempt += 1) {
    try {
      return await fetchJson(url);
    } catch (error) {
      lastError = error;
      if (attempt < RETRIES) await delay(500 * (2 ** attempt));
    }
  }
  throw lastError;
}

async function runPool(items, worker, concurrency) {
  let cursor = 0;
  let completed = 0;
  const failures = [];
  async function runWorker() {
    while (true) {
      const index = cursor++;
      if (index >= items.length) return;
      try {
        await worker(items[index]);
      } catch (error) {
        failures.push({
          passage: items[index].book + ' ' + items[index].chapter,
          error: error instanceof Error ? error.message : String(error)
        });
      }
      completed += 1;
      if (completed % 100 === 0 || completed === items.length) {
        process.stderr.write('Indexed ' + completed + '/' + items.length + ' chapters\n');
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker()));
  return failures;
}

async function replaceDirectoryAtomically(staging, output) {
  await rm(BACKUP_DIR, { recursive: true, force: true });
  let hadPrevious = false;
  try {
    await rename(output, BACKUP_DIR);
    hadPrevious = true;
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw error;
  }
  try {
    await rename(staging, output);
    if (hadPrevious) await rm(BACKUP_DIR, { recursive: true, force: true });
  } catch (error) {
    if (hadPrevious) await rename(BACKUP_DIR, output).catch(() => {});
    throw error;
  }
}

async function main() {
  const booksPayload = await fetchWithRetry(API_BASE + '/d/bsb-interlinear/books.json');
  const books = booksPayload && booksPayload.books;
  const dataset = booksPayload && booksPayload.dataset || {};
  const canonicalBookIds = validateCanonicalBookCatalog(books);
  const targets = buildChapterTargets(books);
  const expectedChapters = Number.isInteger(dataset.totalNumberOfChapters)
    ? dataset.totalNumberOfChapters
    : targets.length;
  if (expectedChapters !== targets.length) {
    throw new Error('Dataset metadata lists ' + expectedChapters + ' chapters but the books index lists ' + targets.length + '.');
  }

  const bookIndexes = new Map(canonicalBookIds.map((id, index) => [id, index]));
  const shards = new Map();
  const totals = { wordTokens: 0, strongTokens: 0, chapters: 0 };
  const failures = await runPool(targets, async target => {
    const url = API_BASE + '/d/bsb-interlinear/' + encodeURIComponent(target.book) + '/' + target.chapter + '.json';
    const payload = await fetchWithRetry(url);
    const chapterTotals = indexChapterPayload(shards, target, bookIndexes.get(target.book), payload);
    totals.wordTokens += chapterTotals.wordTokens;
    totals.strongTokens += chapterTotals.strongTokens;
    totals.chapters += 1;
  }, CONCURRENCY);

  if (failures.length || totals.chapters !== targets.length) {
    const sample = failures.slice(0, 12).map(item => item.passage + ': ' + item.error).join('\n');
    throw new Error('Occurrence index build stopped: ' + failures.length + ' of ' + targets.length +
      ' chapters failed. No partial index was published.\n' + sample);
  }

  const expectedWords = Number.isInteger(dataset.totalNumberOfWords) ? dataset.totalNumberOfWords : null;
  validateWordCount(totals.wordTokens, expectedWords);
  sortOccurrenceShards(shards);
  await rm(STAGING_DIR, { recursive: true, force: true });
  await mkdir(STAGING_DIR, { recursive: true });

  // Output filenames come exclusively from this fixed allowlist, never from
  // a book ID, Strong value, or other network-controlled path component.
  const shardIds = ALLOWED_SHARD_IDS.filter(shardId => shards.has(shardId));
  for (const shardId of shardIds) {
    const entries = Object.fromEntries(shards.get(shardId));
    await writeFile(
      path.join(STAGING_DIR, shardId + '.json'),
      JSON.stringify({ schemaVersion: 1, shard: shardId, entries }),
      'utf8'
    );
  }

  // The manifest's book and shard names are canonical local constants. The
  // counts have been checked against the dataset catalogue before serialization.
  const manifest = {
    schemaVersion: 1,
    dataset: 'bsb-interlinear',
    generatedAt: new Date().toISOString(),
    source: {
      name: 'Berean Standard Bible Interlinear · HelloAO Free Use Bible API',
      url: 'https://bible.helloao.org/docs/reference/datasets/',
      license: 'The BSB interlinear tables are public domain; the API states that the data was reformatted for its API.'
    },
    coverage: {
      bookCount: CANONICAL_BOOK_IDS.length,
      chapterCount: totals.chapters,
      expectedChapterCount: expectedChapters,
      wordTokenCount: totals.wordTokens,
      expectedWordTokenCount: expectedWords,
      strongTaggedTokenCount: totals.strongTokens,
      wordCountMatchesDatasetMetadata: expectedWords === null ? null : expectedWords === totals.wordTokens
    },
    books: CANONICAL_BOOK_IDS,
    shards: shardIds
  };
  await writeFile(path.join(STAGING_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  await replaceDirectoryAtomically(STAGING_DIR, OUTPUT_DIR);

  process.stdout.write(JSON.stringify({
    output: path.relative(ROOT, OUTPUT_DIR),
    books: CANONICAL_BOOK_IDS.length,
    chapters: totals.chapters,
    wordTokens: totals.wordTokens,
    strongTaggedTokens: totals.strongTokens,
    shardCount: shardIds.length,
    wordCountMatchesDatasetMetadata: manifest.coverage.wordCountMatchesDatasetMetadata
  }, null, 2) + '\n');
}

main().catch(async error => {
  await rm(STAGING_DIR, { recursive: true, force: true });
  process.stderr.write((error instanceof Error ? error.stack : String(error)) + '\n');
  process.exitCode = 1;
});
