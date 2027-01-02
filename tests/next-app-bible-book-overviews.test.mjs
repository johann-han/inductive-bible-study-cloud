import test from 'node:test';
import assert from 'node:assert/strict';
import { BIBLE_BOOKS } from '../next-app/src/lib/bible.mjs';
import { BIBLE_BOOK_OVERVIEWS, getBibleBookOverview } from '../next-app/src/lib/bible-book-overviews.mjs';

test('book overviews cover all 66 books in the Bible Reader canon', () => {
  assert.equal(Object.keys(BIBLE_BOOK_OVERVIEWS).length, 66);
  for (const bibleBook of BIBLE_BOOKS) {
    const overview = getBibleBookOverview(bibleBook.name);
    assert.ok(overview, 'Missing overview for ' + bibleBook.name);
    assert.ok(overview.genre.length > 0);
    assert.ok(overview.overview.length > 80);
    assert.ok(overview.purpose.length > 30);
    assert.ok(overview.centralTheme.length > 20);
    assert.ok(overview.keyThemes.length >= 3);
    assert.ok(overview.outline.length >= 1);
  }
});

test('every book outline covers each chapter exactly once in canonical order', () => {
  for (const bibleBook of BIBLE_BOOKS) {
    const overview = getBibleBookOverview(bibleBook.name);
    let nextExpectedChapter = 1;
    for (const section of overview.outline) {
      assert.ok(section.title.length > 0, bibleBook.name + ' has an untitled outline section');
      assert.ok(section.summary.length > 25, bibleBook.name + ' has an empty outline summary');
      assert.equal(section.startChapter, nextExpectedChapter, bibleBook.name + ' outline has a gap or overlap before ' + section.title);
      assert.ok(Number.isInteger(section.startChapter));
      assert.ok(Number.isInteger(section.endChapter));
      assert.ok(section.endChapter >= section.startChapter);
      assert.equal(section.range, section.startChapter === section.endChapter
        ? String(section.startChapter)
        : section.startChapter + '–' + section.endChapter);
      nextExpectedChapter = section.endChapter + 1;
    }
    assert.equal(nextExpectedChapter - 1, bibleBook.chapters, bibleBook.name + ' outline does not reach the final chapter');
  }
});

test('unknown books do not return a fabricated book overview', () => {
  assert.equal(getBibleBookOverview('Not a Bible book'), undefined);
});
