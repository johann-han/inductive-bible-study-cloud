'use strict';

const LANGUAGE_CODES = Object.freeze({ hebrew: 0, aramaic: 1, greek: 2 });
const LANGUAGE_NAMES = Object.freeze(['hebrew', 'aramaic', 'greek', 'unknown']);

function normalizeStrongsId(value) {
  const match = String(value || '').trim().toUpperCase().match(/^([HG])(\d{1,5})[A-Z]?$/);
  if (!match) return null;
  const number = Number(match[2]);
  if (!Number.isInteger(number) || number <= 0 || number > 99999) return null;
  return match[1] + match[2].padStart(4, '0');
}

function getStrongShardId(value) {
  const id = normalizeStrongsId(value);
  return id ? id.slice(0, 2) : null;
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

function indexChapterPayload(shards, target, bookIndex, payload) {
  if (!Number.isInteger(bookIndex) || bookIndex < 0) {
    throw new Error('A valid canonical book index is required for ' + target.book + '.');
  }
  const content = payload && payload.chapter && payload.chapter.content;
  if (!Array.isArray(content)) {
    throw new Error(target.book + ' ' + target.chapter + ': expected chapter.content array.');
  }

  let wordTokens = 0;
  let strongTokens = 0;
  for (const verse of content) {
    const verseNumber = Number(verse && verse.verse);
    if (!Number.isInteger(verseNumber) || verseNumber < 1 || !Array.isArray(verse.words)) {
      throw new Error(target.book + ' ' + target.chapter + ': an interlinear verse is malformed.');
    }
    for (const word of verse.words) {
      wordTokens += 1;
      if (!word || typeof word !== 'object' || Array.isArray(word)) continue;
      const id = normalizeStrongsId(word.strongs);
      if (!id) continue;

      const language = String(word.language || '').trim().toLowerCase();
      const languageCode = Object.prototype.hasOwnProperty.call(LANGUAGE_CODES, language)
        ? LANGUAGE_CODES[language]
        : 3;
      const position = Number(word.pos);
      const row = [
        bookIndex,
        target.chapter,
        verseNumber,
        languageCode,
        String(word.text || ''),
        String(word.transliteration || ''),
        String(word.parsingFull || word.parsing || ''),
        Number.isInteger(position) && position > 0 ? position : null
      ];
      const shardId = id.slice(0, 2);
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
  LANGUAGE_NAMES,
  buildChapterTargets,
  getStrongShardId,
  indexChapterPayload,
  normalizeStrongsId,
  sortOccurrenceShards
};
