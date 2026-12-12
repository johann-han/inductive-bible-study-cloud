(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.KerygmaBibleIntegration = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  function parsePassageReference(reference, getBibleBook) {
    const value = typeof reference === 'string' ? reference.trim().replace(/\u2011/g, '-') : '';
    const match = value.match(/^(.+?)\s+(\d{1,3})(?::(\d{1,3})(?:[-\u2013\u2014-](\d{1,3}))?)?$/);
    if (!match) throw new Error('Enter a passage such as Romans 2:1–16.');
    const book = getBibleBook(match[1].trim());
    const chapter = Number(match[2]);
    const startVerse = match[3] ? Number(match[3]) : 1;
    const endVerse = match[4] ? Number(match[4]) : (match[3] ? startVerse : null);
    if (!book) throw new Error('Choose a book from the 66-book Bible canon.');
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) {
      throw new Error(book.name + ' has ' + book.chapters + ' chapters. Choose a valid chapter.');
    }
    if (startVerse < 1 || (endVerse !== null && (endVerse < startVerse || endVerse - startVerse > 99))) {
      throw new Error('Enter a valid verse range of no more than 100 verses.');
    }
    return {
      book: book.name,
      chapter,
      startVerse,
      endVerse,
      display: book.name + ' ' + chapter + (match[3] ? ':' + startVerse + (endVerse !== startVerse ? '–' + endVerse : '') : '')
    };
  }

  async function loadBiblePassage(options) {
    const getBibleBook = options && options.getBibleBook;
    const translations = options && options.translations;
    const fetchBibleChapter = options && options.fetchBibleChapter;
    if (typeof getBibleBook !== 'function' || typeof fetchBibleChapter !== 'function' || !Array.isArray(translations)) {
      throw new Error('The Bible retrieval service is not configured.');
    }
    const parsed = parsePassageReference(options.reference, getBibleBook);
    const translation = String(options.translation || '').trim().toUpperCase();
    if (!translations.includes(translation)) throw new Error('Choose a supported Bible translation.');
    const chapter = await fetchBibleChapter(parsed.book, parsed.chapter, translation, { signal: options.signal });
    const available = Array.isArray(chapter && chapter.verses) ? chapter.verses : [];
    const verses = available.filter(verse => verse.number >= parsed.startVerse &&
      (parsed.endVerse === null || verse.number <= parsed.endVerse));
    if (!verses.length || verses[0].number !== parsed.startVerse ||
        (parsed.endVerse !== null && (verses[verses.length - 1].number !== parsed.endVerse ||
          verses.length !== parsed.endVerse - parsed.startVerse + 1)) ||
        verses.some((verse, index) => index > 0 && verse.number !== verses[index - 1].number + 1)) {
      throw new Error('The source did not return the complete requested verse range. No partial passage was imported.');
    }
    const text = verses.map(verse => verse.number + ' ' + verse.text).join('\n');
    return {
      reference: parsed.display,
      book: parsed.book,
      chapter: parsed.chapter,
      startVerse: parsed.startVerse,
      endVerse: parsed.endVerse,
      translation,
      text,
      verses,
      source: String(chapter.source || 'IBS Bible text service'),
      retrievedAt: new Date().toISOString()
    };
  }

  return { parsePassageReference, loadBiblePassage };
});
