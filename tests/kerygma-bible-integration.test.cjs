const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const integration = require('../sermon-preview/bible-integration');
const data = require('../sermon-preview/data');
const books = data.BOOK_CHAPTERS;
const getBibleBook = name => Object.prototype.hasOwnProperty.call(books, name)
  ? { name, chapters: books[name] }
  : null;
const translations = ['KJV', 'BSB', 'ASV', 'WEB', 'BBE'];

test('Kerygma passage parser accepts chapter, single verse and verse-range references', () => {
  assert.deepEqual(integration.parsePassageReference('Romans 2', getBibleBook), {
    book: 'Romans', chapter: 2, startVerse: 1, endVerse: null, display: 'Romans 2'
  });
  assert.deepEqual(integration.parsePassageReference('Romans 2:1', getBibleBook), {
    book: 'Romans', chapter: 2, startVerse: 1, endVerse: 1, display: 'Romans 2:1'
  });
  assert.deepEqual(integration.parsePassageReference('Romans 2:1–16', getBibleBook), {
    book: 'Romans', chapter: 2, startVerse: 1, endVerse: 16, display: 'Romans 2:1–16'
  });
  assert.equal(integration.parsePassageReference('1 Corinthians 7:1-3', getBibleBook).display, '1 Corinthians 7:1–3');
});

test('Kerygma passage parser rejects non-canonical books, invalid chapters and excessive ranges', () => {
  assert.throws(() => integration.parsePassageReference('Tobit 4:7', getBibleBook), /66-book Bible canon/);
  assert.throws(() => integration.parsePassageReference('Romans 99:1', getBibleBook), /has 16 chapters/);
  assert.throws(() => integration.parsePassageReference('Romans 2:1-102', getBibleBook), /no more than 100 verses/);
  assert.throws(() => integration.parsePassageReference('Romans 2:0', getBibleBook), /valid verse range/);
});

test('Bible passage retrieval preserves translation, source and complete numbered verse text', async () => {
  const result = await integration.loadBiblePassage({
    reference: 'Romans 2:1–3',
    translation: 'BSB',
    getBibleBook,
    translations,
    fetchBibleChapter: async (book, chapter, translation) => ({
      book, chapter, translation, source: 'Free Use Bible API',
      verses: [
        { number: 1, text: 'Verse one.' },
        { number: 2, text: 'Verse two.' },
        { number: 3, text: 'Verse three.' },
        { number: 4, text: 'Not requested.' }
      ]
    })
  });
  assert.equal(result.reference, 'Romans 2:1–3');
  assert.equal(result.translation, 'BSB');
  assert.equal(result.source, 'Free Use Bible API');
  assert.equal(result.text, '1 Verse one.\n2 Verse two.\n3 Verse three.');
  assert.equal(result.verses.length, 3);
  assert.ok(Number.isFinite(Date.parse(result.retrievedAt)));
});

test('Bible passage retrieval refuses partial or non-contiguous source responses', async () => {
  await assert.rejects(() => integration.loadBiblePassage({
    reference: 'Romans 2:1–3', translation: 'KJV', getBibleBook, translations,
    fetchBibleChapter: async () => ({ verses: [
      { number: 1, text: 'Verse one.' }, { number: 3, text: 'Verse three.' }
    ] })
  }), /complete requested verse range/);
});

test('Bible passage retrieval rejects unsupported translations before making a source request', async () => {
  let called = false;
  await assert.rejects(() => integration.loadBiblePassage({
    reference: 'Romans 2:1', translation: 'NIV', getBibleBook, translations,
    fetchBibleChapter: async () => { called = true; return { verses: [] }; }
  }), /supported Bible translation/);
  assert.equal(called, false);
});

test('Kerygma retains Bible provenance through sermon normalization and local persistence', () => {
  const record = data.normalizeSermonForDisplay({
    id: 'sermon-bible-source',
    passage: 'Romans 2:1–3',
    text: '1 Verse one.',
    translation: 'BSB',
    bibleTextSource: {
      reference: 'Romans 2:1–3', translation: 'BSB', source: 'Free Use Bible API',
      retrievedAt: '2026-12-10T10:00:00.000Z', originalText: '1 Verse one.',
      modified: false, startVerse: 1, endVerse: 3
    }
  });
  assert.equal(record.translation, 'BSB');
  assert.equal(record.bibleTextSource.originalText, '1 Verse one.');
  assert.equal(record.bibleTextSource.modified, false);
  assert.equal(record.bibleTextSource.endVerse, 3);
  const values = new Map();
  const storage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  assert.equal(data.writeLocalSermons(storage, [record]), true);
  const restored = data.readLocalSermons(storage)[0];
  assert.equal(restored.bibleTextSource.originalText, '1 Verse one.');
  assert.equal(restored.bibleTextSource.translation, 'BSB');
});

test('Kerygma Bible retrieval endpoint and UI remain administrator-only and provenance-aware', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const app = fs.readFileSync(path.join(__dirname, '..', 'sermon-preview', 'app.js'), 'utf8');
  const gate = fs.readFileSync(path.join(__dirname, '..', 'sermon-preview', 'access-gate.js'), 'utf8');
  assert.match(server, /url\.pathname === '\/api\/kerygma\/bible-passage'/);
  assert.match(server, /Kerygma Bible retrieval is restricted to the configured IBS administrator/);
  assert.match(server, /!auth\.passwordAuthenticated \|\| !isConfiguredIbsAdmin\(auth\.user\)/);
  assert.match(server, /KerygmaBibleIntegration\.loadBiblePassage/);
  assert.match(server, /import\('\.\/next-app\/src\/lib\/bible\.mjs'\)/);
  assert.match(app, /fetch\('\/api\/kerygma\/bible-passage'/);
  assert.match(app, /scriptureSourcePromptContext\(sermon\)/);
  assert.match(app, /Text manually edited since retrieval/);
  assert.match(app, /'Translation: ' \+ \(sermon\.bibleTextSource\?\.translation/);
  assert.match(gate, /sermon-preview\/bible-integration\.js/);
  new vm.Script(server);
  new vm.Script(app);
});
