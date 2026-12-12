const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const integration = require('../sermon-preview/bible-integration');
const previewPolicy = require('../lib/preview-api-policy');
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
  assert.match(app, /data-bible-provenance/);
  assert.match(app, /updateBibleProvenanceStatus\(sermon\)/);
  assert.match(app, /aria-live', 'polite'/);
  assert.match(app, /'Translation: ' \+ \(sermon\.bibleTextSource\?\.translation/);
  assert.match(gate, /sermon-preview\/bible-integration\.js/);
  new vm.Script(server);
  new vm.Script(app);
});


test('isolated Kerygma preview allows only its admin check and Bible retrieval APIs', () => {
  assert.equal(previewPolicy.isPreviewApiPathAllowed('/api/config'), true);
  assert.equal(previewPolicy.isPreviewApiPathAllowed('/api/admin/status'), true);
  assert.equal(previewPolicy.isPreviewApiPathAllowed('/api/kerygma/bible-passage'), true);
  assert.equal(previewPolicy.isPreviewApiPathAllowed('/api/kerygma/sermon-ai'), false);
  assert.equal(previewPolicy.isPreviewApiPathAllowed('/api/kerygma/sermon-ai', true), true);
  assert.equal(previewPolicy.isPreviewApiPathAllowed('/api/admin/invite'), false);
});

test('isolated Kerygma preview requires dedicated Auth and evaluation database settings', () => {
  const config = previewPolicy.getPreviewApiConfiguration({
    IS_PULL_REQUEST: 'true',
    IBS_PREVIEW_API_ENABLED: 'true',
    IBS_PREVIEW_STORAGE_PROVIDER: 'azure_sql',
    IBS_PREVIEW_SUPABASE_URL: 'https://ibs-preview-auth.supabase.co',
    IBS_PREVIEW_SUPABASE_ANON_KEY: 'preview-anon-key',
    SUPABASE_URL: 'https://ibs-production-auth.supabase.co',
    SUPABASE_ANON_KEY: 'production-anon-key',
    IBS_PREVIEW_AZURE_SQL_SERVER: 'ibs-eval-jh-2026.database.windows.net',
    IBS_PREVIEW_AZURE_SQL_DATABASE: 'ibs_sql_evaluation',
    IBS_PREVIEW_AZURE_SQL_USER: 'ibs_app_user',
    IBS_PREVIEW_AZURE_SQL_PASSWORD: 'preview-db-password',
    IBS_PREVIEW_AZURE_SQL_PORT: '1433'
  });
  assert.equal(config.enabled, true);
  assert.equal(config.storageProvider, 'azure_sql');
  assert.equal(config.clientConfig.supabaseUrl, 'https://ibs-preview-auth.supabase.co');
  assert.equal(config.clientConfig.aiConfigured, false);

  const unsafe = previewPolicy.getPreviewApiConfiguration({
    IS_PULL_REQUEST: 'true',
    IBS_PREVIEW_API_ENABLED: 'true',
    IBS_PREVIEW_STORAGE_PROVIDER: 'azure_sql',
    IBS_PREVIEW_SUPABASE_URL: 'https://ibs-production-auth.supabase.co',
    IBS_PREVIEW_SUPABASE_ANON_KEY: 'production-anon-key',
    SUPABASE_URL: 'https://ibs-production-auth.supabase.co',
    SUPABASE_ANON_KEY: 'production-anon-key',
    IBS_PREVIEW_AZURE_SQL_SERVER: 'ibs-eval-jh-2026.database.windows.net',
    IBS_PREVIEW_AZURE_SQL_DATABASE: 'ibs_sql_evaluation',
    IBS_PREVIEW_AZURE_SQL_USER: 'ibs_app_user',
    IBS_PREVIEW_AZURE_SQL_PASSWORD: 'preview-db-password',
    IBS_PREVIEW_AZURE_SQL_PORT: '1433'
  });
  assert.equal(unsafe.enabled, false);
});

test('Kerygma administrator status, Bible retrieval and protected assets use preview Auth', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(server, /url\.pathname !== '\/api\/admin\/status'[\s\S]*url\.pathname !== '\/api\/kerygma\/bible-passage'/);
  assert.match(server, /url\.pathname === '\/api\/admin\/status'[\s\S]*verifySupabaseRequestUser\(req, IS_PULL_REQUEST_PREVIEW \?/);
  assert.match(server, /url\.pathname === '\/api\/kerygma\/bible-passage'[\s\S]*verifySupabaseRequestUser\(req, IS_PULL_REQUEST_PREVIEW \?/);
  assert.match(server, /staticRoute\.requiresKerygmaAdmin && \(IS_NEXT_APP_PRODUCTION \|\| IS_PULL_REQUEST_PREVIEW\)/);
  assert.match(server, /Kerygma preview access requires isolated preview credentials/);
});
