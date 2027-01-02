import { BIBLE_BOOKS, getBibleBook } from './bible.mjs';

const COMPLETE_TRANSLATION_IDS = Object.freeze({
  BSB: 'BSB',
  KJV: 'eng_kjv'
});
const STUDY_STAGES = Object.freeze(['observe', 'interpret', 'doctrine', 'apply']);
const STAGE_LABELS = Object.freeze({
  observe: 'Observation',
  interpret: 'Interpretation',
  doctrine: 'Doctrine',
  apply: 'Application'
});
const bibleSearchIndexCache = new Map();

function normalizeSearchText(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase();
}

function parseSearchQuery(query) {
  const raw = String(query || '').trim();
  if (!raw) return { phrase: '', terms: [] };
  const quoted = raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"');
  const phrase = quoted ? raw.slice(1, -1).trim() : '';
  const normalized = normalizeSearchText(phrase || raw);
  const terms = phrase ? [normalized] : normalized.split(/\s+/).filter(Boolean);
  return { phrase: quoted ? normalized : '', terms };
}

function makeExcerpt(text, terms, maxLength) {
  const source = String(text || '').replace(/\s+/g, ' ').trim();
  if (source.length <= maxLength) return source;
  const lower = normalizeSearchText(source);
  const firstMatch = terms.reduce((earliest, term) => {
    const position = lower.indexOf(term);
    return position >= 0 && (earliest < 0 || position < earliest) ? position : earliest;
  }, -1);
  const center = firstMatch < 0 ? 0 : firstMatch;
  let start = Math.max(0, center - Math.floor(maxLength * 0.35));
  let end = Math.min(source.length, start + maxLength);
  if (start > 0) {
    const boundary = source.indexOf(' ', start);
    if (boundary >= 0 && boundary < start + 28) start = boundary + 1;
  }
  if (end < source.length) {
    const boundary = source.lastIndexOf(' ', end);
    if (boundary > end - 28) end = boundary;
  }
  return (start > 0 ? '…' : '') + source.slice(start, end).trim() + (end < source.length ? '…' : '');
}

function matchesQuery(text, queryParts) {
  const normalized = normalizeSearchText(text);
  if (!normalized) return false;
  return queryParts.terms.length > 0 && queryParts.terms.every(term => normalized.includes(term));
}

export function getBibleSearchSourceId(translation) {
  const key = String(translation || '').trim().toUpperCase();
  const sourceId = COMPLETE_TRANSLATION_IDS[key];
  if (!sourceId) {
    throw new Error('Whole-Bible text search currently supports BSB and KJV. Choose one of these translations for Scripture search.');
  }
  return sourceId;
}

export function buildBibleSearchIndex(payload) {
  if (!payload || !Array.isArray(payload.books) || payload.books.length === 0) {
    throw new TypeError('The Bible source returned an invalid complete-translation response.');
  }

  const records = [];
  const canonicalOrder = new Map(BIBLE_BOOKS.map((book, index) => [book.name, index + 1]));
  payload.books.forEach((bookRow, bookIndex) => {
    if (!bookRow || typeof bookRow !== 'object') return;
    const bookName = String(bookRow.commonName || bookRow.name || '').trim();
    const canonicalBook = getBibleBook(bookName);
    if (!canonicalBook || !Array.isArray(bookRow.chapters)) return;

    bookRow.chapters.forEach(chapterRow => {
      const chapter = chapterRow && chapterRow.chapter;
      const chapterNumber = Number(chapter && chapter.number);
      if (!chapter || !Number.isInteger(chapterNumber) || !Array.isArray(chapter.content)) return;

      chapter.content.forEach(content => {
        if (!content || content.type !== 'verse') return;
        const verseNumber = Number(content.number);
        const text = typeof content.text === 'string' ? content.text.replace(/\s+/g, ' ').trim() : '';
        if (!Number.isInteger(verseNumber) || verseNumber < 1 || !text) return;
        records.push({
          id: canonicalBook.name + '|' + chapterNumber + '|' + verseNumber,
          book: canonicalBook.name,
          bookId: String(bookRow.id || canonicalBook.helloAoId),
          testament: canonicalBook.testament,
          bookOrder: canonicalOrder.get(canonicalBook.name) || bookIndex + 1,
          chapter: chapterNumber,
          verse: verseNumber,
          text
        });
      });
    });
  });

  records.sort((left, right) =>
    left.bookOrder - right.bookOrder ||
    left.chapter - right.chapter ||
    left.verse - right.verse
  );
  if (records.length === 0) {
    throw new TypeError('The complete Bible response contained no usable verse text.');
  }
  return records;
}

export function searchBibleIndex(index, query, options = {}) {
  const queryParts = parseSearchQuery(query);
  if (!Array.isArray(index) || queryParts.terms.length === 0) {
    return { results: [], total: 0, truncated: false };
  }

  const selectedBook = typeof options.book === 'string' ? options.book.trim() : '';
  const testament = options.testament === 'OT' || options.testament === 'NT' ? options.testament : '';
  const requestedLimit = Number.isFinite(options.limit) ? Math.floor(options.limit) : 100;
  const limit = Math.max(1, Math.min(500, requestedLimit));
  const results = [];
  let total = 0;

  for (const verse of index) {
    if (selectedBook && verse.book !== selectedBook) continue;
    if (testament && verse.testament !== testament) continue;
    if (!matchesQuery(verse.text, queryParts)) continue;
    total += 1;
    if (results.length < limit) {
      results.push({
        ...verse,
        excerpt: makeExcerpt(verse.text, queryParts.terms, 220)
      });
    }
  }

  return { results, total, truncated: total > results.length };
}

export function searchStudyNotes(drafts, query, options = {}) {
  const queryParts = parseSearchQuery(query);
  if (!drafts || typeof drafts !== 'object' || Array.isArray(drafts) || queryParts.terms.length === 0) return [];

  const requestedLimit = Number.isFinite(options.limit) ? Math.floor(options.limit) : 100;
  const limit = Math.max(1, Math.min(500, requestedLimit));
  const bookOrder = new Map(BIBLE_BOOKS.map((book, index) => [book.name, index]));
  const results = [];

  Object.entries(drafts).forEach(([key, draft]) => {
    const separator = key.lastIndexOf('|');
    if (separator < 1 || !draft || typeof draft !== 'object' || Array.isArray(draft)) return;
    const book = key.slice(0, separator);
    const chapter = Number(key.slice(separator + 1));
    if (!getBibleBook(book) || !Number.isInteger(chapter) || chapter < 1) return;

    STUDY_STAGES.forEach(stage => {
      const text = typeof draft[stage] === 'string' ? draft[stage].trim() : '';
      if (!text || !matchesQuery(text, queryParts)) return;
      results.push({
        id: 'study|' + book + '|' + chapter + '|' + stage,
        book,
        chapter,
        stage,
        stageLabel: STAGE_LABELS[stage],
        updatedAt: typeof draft.updatedAt === 'string' ? draft.updatedAt : null,
        excerpt: makeExcerpt(text, queryParts.terms, 220)
      });
    });
  });

  results.sort((left, right) =>
    (bookOrder.get(left.book) ?? 999) - (bookOrder.get(right.book) ?? 999) ||
    left.chapter - right.chapter ||
    STUDY_STAGES.indexOf(left.stage) - STUDY_STAGES.indexOf(right.stage)
  );
  return results.slice(0, limit);
}

export function loadBibleSearchIndex(translation, options = {}) {
  const sourceId = getBibleSearchSourceId(translation);
  const cacheKey = String(translation).toUpperCase();
  if (options.cache !== false && bibleSearchIndexCache.has(cacheKey)) {
    return bibleSearchIndexCache.get(cacheKey);
  }

  const fetcher = options.fetcher || fetch;
  const url = 'https://bible.helloao.org/api/' + sourceId + '/complete.simple.json';
  const request = Promise.resolve()
    .then(() => fetcher(url, { headers: { Accept: 'application/json' } }))
    .then(response => {
      if (!response || !response.ok) {
        throw new Error('The Scripture search source returned HTTP ' + (response ? response.status : 'unknown') + '.');
      }
      return response.json();
    })
    .then(buildBibleSearchIndex);

  if (options.cache !== false) {
    bibleSearchIndexCache.set(cacheKey, request);
    request.catch(() => {
      if (bibleSearchIndexCache.get(cacheKey) === request) bibleSearchIndexCache.delete(cacheKey);
    });
  }
  return request;
}

export function clearBibleSearchIndexCache() {
  bibleSearchIndexCache.clear();
}
