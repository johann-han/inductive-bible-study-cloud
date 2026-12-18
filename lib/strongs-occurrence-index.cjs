'use strict';

const CANONICAL_BOOK_IDS = Object.freeze([
  'GEN','EXO','LEV','NUM','DEU','JOS','JDG','RUT','1SA','2SA','1KI','2KI',
  '1CH','2CH','EZR','NEH','EST','JOB','PSA','PRO','ECC','SNG','ISA','JER',
  'LAM','EZK','DAN','HOS','JOL','AMO','OBA','JON','MIC','NAM','HAB','ZEP',
  'HAG','ZEC','MAL','MAT','MRK','LUK','JHN','ACT','ROM','1CO','2CO','GAL',
  'EPH','PHP','COL','1TH','2TH','1TI','2TI','TIT','PHM','HEB','JAS','1PE',
  '2PE','1JN','2JN','3JN','JUD','REV'
]);

const ALLOWED_SHARD_IDS = Object.freeze([
  ...Array.from({ length: 10 }, (_, index) => 'H' + index),
  ...Array.from({ length: 10 }, (_, index) => 'G' + index)
]);

const LANGUAGE_CODES = Object.freeze({ hebrew: 0, aramaic: 1, greek: 2 });

function normalizeStrongsId(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().toUpperCase().match(/^([HG])(\d{1,5})[A-Z]?$/);
  if (!match) return null;
  const number = Number(match[2]);
  if (!Number.isInteger(number) || number <= 0 || number > 99999) return null;
  return match[1] + match[2].padStart(4, '0');
}

function getStrongShardId(value) {
  const id = normalizeStrongsId(value);
  return id ? id.slice(0, 2) : null;
}

function validateCanonicalBookCatalog(books) {
  if (!Array.isArray(books) || books.length !== CANONICAL_BOOK_IDS.length) {
    throw new Error('The BSB interlinear book catalogue must contain the complete 66-book Bible canon.');
  }
  books.forEach((book, index) => {
    if (!book || book.id !== CANONICAL_BOOK_IDS[index] || book.order !== index + 1) {
      throw new Error('The BSB interlinear book catalogue does not match the canonical Bible order at position ' + (index + 1) + '.');
    }
  });
  return CANONICAL_BOOK_IDS;
}

function buildChapterTargets(books) {
  if (!Array.isArray(books) || books.length === 0) {
    throw new Error('The BSB interlinear books response did not contain a non-empty books array.');
  }
  const targets = [];
  const seen = new Set();
  for (const book of books) {
    if (!book || typeof book.id !== 'string' || !book.id.trim() ||
        !Number.isInteger(book.numberOfChapters) || book.numberOfChapters < 1) {
      throw new Error('The BSB interlinear books response contains invalid book metadata.');
    }
    const first = Number.isInteger(book.firstChapterNumber) ? book.firstChapterNumber : 1;
    const last = Number.isInteger(book.lastChapterNumber)
      ? book.lastChapterNumber
      : first + book.numberOfChapters - 1;
    if (first < 1 || last < first || last - first + 1 !== book.numberOfChapters) {
      throw new Error('The published chapter range is inconsistent for ' + book.id + '.');
    }
    for (let chapter = first; chapter <= last; chapter += 1) {
      const key = book.id + ':' + chapter;
      if (seen.has(key)) throw new Error('Duplicate interlinear chapter target: ' + key);
      seen.add(key);
      targets.push({ book: book.id, chapter });
    }
  }
  return targets;
}

function validateWordCount(actual, expected) {
  if (!Number.isInteger(actual) || actual < 0) {
    throw new Error('The interlinear word total is not a valid non-negative integer.');
  }
  if (expected !== null && expected !== undefined &&
      (!Number.isInteger(expected) || expected < 0 || actual !== expected)) {
    throw new Error('The index contains ' + actual + ' interlinear words, but the published dataset metadata reports ' + expected + '.');
  }
  return true;
}

function optionalSourceText(value, label, passage) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') {
    throw new Error(passage + ': the source ' + label + ' field must be a string or null.');
  }
  return value;
}

function indexChapterPayload(shards, target, bookIndex, payload) {
  const passage = target.book + ' ' + target.chapter;
  if (!Number.isInteger(bookIndex) || bookIndex < 0 || bookIndex >= CANONICAL_BOOK_IDS.length) {
    throw new Error('A valid canonical book index is required for ' + passage + '.');
  }
  if (!payload || !payload.dataset || payload.dataset.id !== 'bsb-interlinear' ||
      !payload.book || payload.book.id !== target.book ||
      !payload.chapter || Number(payload.chapter.number) !== target.chapter) {
    throw new Error(passage + ': the response dataset, book or chapter metadata does not match the requested passage.');
  }
  const content = payload.chapter.content;
  if (!Array.isArray(content)) {
    throw new Error(passage + ': expected chapter.content array.');
  }

  let wordTokens = 0;
  let strongTokens = 0;
  for (const verse of content) {
    const verseNumber = Number(verse && verse.verse);
    if (!Number.isInteger(verseNumber) || verseNumber < 1 || !Array.isArray(verse.words)) {
      throw new Error(passage + ': an interlinear verse is malformed.');
    }
    for (const word of verse.words) {
      if (!word || typeof word !== 'object' || Array.isArray(word)) {
        throw new Error(passage + ':' + verseNumber + ': an interlinear word record is malformed.');
      }
      wordTokens += 1;
      if (word.strongs !== null && word.strongs !== undefined && typeof word.strongs !== 'string') {
        throw new Error(passage + ':' + verseNumber + ': the Strong identifier must be a string or null.');
      }
      const id = normalizeStrongsId(word.strongs);
      if (!id) continue;

      const language = typeof word.language === 'string' ? word.language.trim().toLowerCase() : '';
      const languageCode = Object.prototype.hasOwnProperty.call(LANGUAGE_CODES, language)
        ? LANGUAGE_CODES[language]
        : 3;
      const position = Number(word.pos);
      const originalText = optionalSourceText(word.text, 'text', passage);
      const transliteration = optionalSourceText(word.transliteration, 'transliteration', passage);
      const parsing = optionalSourceText(
        word.parsingFull || word.parsing,
        'parsing',
        passage
      );
      const row = [
        bookIndex,
        target.chapter,
        verseNumber,
        languageCode,
        originalText,
        transliteration,
        parsing,
        Number.isInteger(position) && position > 0 ? position : null
      ];
      const shardId = id.slice(0, 2);
      if (!ALLOWED_SHARD_IDS.includes(shardId)) {
        throw new Error(passage + ':' + verseNumber + ': the normalized Strong identifier produced an unsupported shard.');
      }
      if (!shards.has(shardId)) shards.set(shardId, new Map());
      const entries = shards.get(shardId);
      if (!entries.has(id)) entries.set(id, []);
      entries.get(id).push(row);
      strongTokens += 1;
    }
  }
  return { wordTokens, strongTokens };
}

function sortOccurrenceShards(shards) {
  for (const entries of shards.values()) {
    for (const rows of entries.values()) {
      rows.sort((a, b) =>
        a[0] - b[0] || a[1] - b[1] || a[2] - b[2] ||
        ((a[7] === null ? Number.MAX_SAFE_INTEGER : a[7]) -
         (b[7] === null ? Number.MAX_SAFE_INTEGER : b[7]))
      );
    }
  }
}

module.exports = {
  ALLOWED_SHARD_IDS,
  CANONICAL_BOOK_IDS,
  buildChapterTargets,
  getStrongShardId,
  indexChapterPayload,
  normalizeStrongsId,
  sortOccurrenceShards,
  validateCanonicalBookCatalog,
  validateWordCount
};
