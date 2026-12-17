import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { formatCopiedVerses, formatVerseReference } from '../next-app/src/lib/verse-copy-format.mjs';
import {
  BIBLE_BOOKS,
  fetchBibleChapter,
  fetchStrongsLexicon,
  getPreviewStageEvidence,
  getPreviewStageSearchMatches,
  getPreviewWrittenStages,
  listPreviewDraftEntries,
  summarizePreviewDraftEntries,
  LAST_READING_STORAGE_KEY,
  PREVIEW_DRAFTS_STORAGE_KEY,
  readPreviewDrafts,
  readSavedPassage,
  writePreviewDrafts,
  writeSavedPassage
} from '../next-app/src/lib/bible.mjs';

function response(payload, ok = true, status = 200) {
  return { ok, status, json: async () => payload };
}

test('Bible canon contains all 66 books with correct opening and closing books', () => {
  assert.equal(BIBLE_BOOKS.length, 66);
  assert.equal(BIBLE_BOOKS[0].name, 'Genesis');
  assert.equal(BIBLE_BOOKS[0].chapters, 50);
  assert.equal(BIBLE_BOOKS[65].name, 'Revelation');
  assert.equal(BIBLE_BOOKS[65].chapters, 22);
});

test('KJV loads the complete returned chapter from the existing HelloAO source', async () => {
  let requestedUrl = '';
  const result = await fetchBibleChapter('Genesis', 1, 'KJV', {
    fetcher: async (url) => {
      if (url.endsWith('/1.simple.json')) {
        requestedUrl = url;
        return response({ chapter: { content: [
          { type: 'heading', text: 'Creation' },
          { type: 'verse', number: 2, text: 'And the earth was without form.' },
          { type: 'verse', number: 1, text: 'In the beginning God created.' }
        ] } });
      }
      if (url.endsWith('/1.words.simple.json')) return response({ verses: {} });
      throw new Error('Unexpected source URL: ' + url);
    }
  });
  assert.match(requestedUrl, /eng_kjv\/GEN\/1\.simple\.json$/);
  assert.equal(result.source, 'Free Use Bible API');
  assert.deepEqual(result.verses.map((verse) => verse.number), [1, 2]);
  assert.equal(result.verses.length, 2);
});

test('BSB uses its dedicated HelloAO translation source', async () => {
  let requestedUrl = '';
  const result = await fetchBibleChapter('Matthew', 1, 'BSB', {
    fetcher: async (url) => {
      if (url.endsWith('/1.simple.json')) {
        requestedUrl = url;
        return response({ chapter: { content: [
          { type: 'verse', number: 1, text: 'This is the BSB text.' }
        ] } });
      }
      if (url.includes('bsb-interlinear')) return response({ chapter: { content: [] } });
      throw new Error('Unexpected source URL: ' + url);
    }
  });
  assert.match(requestedUrl, /\/BSB\/MAT\/1\.simple\.json$/);
  assert.equal(result.translation, 'BSB');
});

test('BSB failure does not silently substitute another translation', async () => {
  const requested = [];
  await assert.rejects(
    fetchBibleChapter('Matthew', 1, 'BSB', {
      fetcher: async (url) => { requested.push(url); return response({}, false, 503); }
    }),
    /no other translation was substituted/
  );
  assert.equal(requested.length, 1);
  assert.match(requested[0], /\/BSB\/MAT\/1\.simple\.json$/);
});

test('KJV uses the existing bible-api fallback when the primary source is unavailable', async () => {
  const requested = [];
  const result = await fetchBibleChapter('John', 3, 'KJV', {
    fetcher: async (url) => {
      requested.push(url);
      if (requested.length === 1) return response({}, false, 502);
      return response({ verses: [{ verse: 16, text: '16 For God so loved the world.' }] });
    }
  });
  assert.equal(requested.length, 2);
  assert.match(requested[1], /bible-api\.com\/John%203\?translation=kjv/);
  assert.equal(result.source, 'bible-api.com · KJV fallback');
  assert.equal(result.verses[0].number, 16);
  assert.equal(result.verses[0].text, 'For God so loved the world.');
});

test('ASV, WEB and BBE use the existing translation-aware provider', async () => {
  for (const translation of ['ASV', 'WEB', 'BBE']) {
    let requestedUrl = '';
    const result = await fetchBibleChapter('Romans', 8, translation, {
      fetcher: async (url) => {
        requestedUrl = url;
        return response({ verses: [{ verse: 1, text: '1 There is therefore now no condemnation.' }] });
      }
    });
    assert.match(requestedUrl, new RegExp('translation=' + translation.toLowerCase()));
    assert.equal(result.translation, translation);
  }
});

test('invalid book and chapter requests are rejected before fetching', async () => {
  let calls = 0;
  const fetcher = async () => { calls += 1; return response({}); };
  await assert.rejects(fetchBibleChapter('Unknown Book', 1, 'KJV', { fetcher }), /66-book Bible canon/);
  await assert.rejects(fetchBibleChapter('Genesis', 51, 'KJV', { fetcher }), /has 50 chapters/);
  assert.equal(calls, 0);
});

test('last-read passage uses and preserves the existing localStorage contract', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  assert.deepEqual(readSavedPassage(storage), null);
  values.set(LAST_READING_STORAGE_KEY, JSON.stringify({ book: 'Genesis', chapter: 1 }));
  assert.deepEqual(readSavedPassage(storage), { book: 'Genesis', chapter: 1, translation: 'BSB' });
  values.set(LAST_READING_STORAGE_KEY, JSON.stringify({ book: 'Genesis', chapter: 1, translation: 'unknown' }));
  assert.deepEqual(readSavedPassage(storage), { book: 'Genesis', chapter: 1, translation: 'BSB' });
  values.delete(LAST_READING_STORAGE_KEY);
  assert.equal(writeSavedPassage({ book: 'Ephesians', chapter: 2, translation: 'BSB' }, storage), true);
  assert.equal(values.has(LAST_READING_STORAGE_KEY), true);
  assert.deepEqual(readSavedPassage(storage), { book: 'Ephesians', chapter: 2, translation: 'BSB' });
  assert.equal(writeSavedPassage({ book: 'Genesis', chapter: 51, translation: 'KJV' }, storage), false);
  values.set(LAST_READING_STORAGE_KEY, JSON.stringify({ book: 'Genesis', chapter: 999, translation: 'KJV' }));
  assert.equal(readSavedPassage(storage), null);
});


test('KJV word annotations retain only valid character offsets and real Strong’s ids', async () => {
  const result = await fetchBibleChapter('Genesis', 1, 'KJV', {
    fetcher: async (url) => {
      if (url.endsWith('/1.simple.json')) return response({ chapter: { content: [{ type: 'verse', number: 1, text: 'In the beginning God created.' }] } });
      if (url.endsWith('.words.simple.json')) return response({ verses: {
        '1': [
          { start: 7, end: 16, strongs: ['H7225'] },
          { start: -2, end: 4, strongs: ['H0430'] },
          { start: 17, end: 20, strongs: ['bogus'] },
          { start: 17, end: 20, strongs: ['H0430'] }
        ]
      } });
      throw new Error('Unexpected source URL: ' + url);
    }
  });
  assert.deepEqual(result.annotations['1'].map(item => [item.start, item.end, item.strongs[0]]), [
    [7, 16, 'H7225'], [17, 20, 'H0430']
  ]);
});

test('BSB word alignment follows source order and leaves unmatched glosses untagged', async () => {
  const result = await fetchBibleChapter('Genesis', 1, 'BSB', {
    fetcher: async (url) => {
      if (url.endsWith('/1.simple.json')) return response({ chapter: { content: [
        { type: 'verse', number: 1, text: 'In the beginning God created the heavens and the earth.' }
      ] } });
      if (url.includes('bsb-interlinear')) return response({ chapter: { content: [
        { verse: 1, words: [
          { bsbPos: 1, pos: 1, strongs: 'G1722', gloss: 'In', text: 'ἐν', transliteration: 'en', parsingFull: 'Preposition' },
          { bsbPos: 2, pos: 2, strongs: 'G3588', gloss: 'the', text: 'τῇ' },
          { bsbPos: 3, pos: 3, strongs: 'G746', gloss: 'beginning', text: 'ἀρχῇ' },
          { bsbPos: 4, pos: 4, strongs: 'G2316', gloss: 'God', text: 'θεός' },
          { bsbPos: 5, pos: 5, strongs: 'G99999', gloss: 'not-in-text', text: 'x' }
        ] }
      ] } });
      throw new Error('Unexpected source URL: ' + url);
    }
  });
  assert.deepEqual(result.annotations['1'].map(item => item.gloss), ['In', 'the', 'beginning', 'God']);
  assert.equal(result.annotations['1'][0].transliteration, 'en');
  assert.equal(result.annotations['1'][2].originalText, 'ἀρχῇ');
});

test('optional KJV annotation failure does not make valid chapter text unavailable', async () => {
  const result = await fetchBibleChapter('Genesis', 1, 'KJV', {
    fetcher: async (url) => {
      if (url.endsWith('/1.simple.json')) return response({ chapter: { content: [{ type: 'verse', number: 1, text: 'In the beginning.' }] } });
      return response({}, false, 503);
    }
  });
  assert.equal(result.verses.length, 1);
  assert.deepEqual(result.annotations, {});
});

test('Strong’s lexicon uses the published source and returns its supplied senses', async () => {
  let requestedUrl = '';
  const entry = await fetchStrongsLexicon('H7225', {
    fetcher: async (url) => {
      requestedUrl = url;
      return response({ entry: { id: 'H7225', senses: [
        { lemma: 'רֵאשִׁית', transliteration: 'reshith', partOfSpeech: 'N', gloss: 'beginning', definition: 'The first part or starting point.' },
        { gloss: 'first', definition: 'First in order or sequence.' }
      ] } });
    }
  });
  assert.match(requestedUrl, /stepbible-lexicon\/lexicon\/H7225\.json$/);
  assert.equal(entry.id, 'H7225');
  assert.equal(entry.senses.length, 2);
  assert.match(entry.source, /Tyndale House/);
});

test('missing Strong’s lexicon data is an error rather than an invented definition', async () => {
  await assert.rejects(
    fetchStrongsLexicon('G3056', { fetcher: async () => response({ entry: { senses: [] } }) }),
    /No verified lexicon entry/
  );
});


test('preview-only stage notes persist per passage without using the existing study-library key', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const drafts = {
    'Genesis|1': { observe: 'Repeated words are visible.', interpret: 'The passage opens with creation.', doctrine: 'God is the Creator.', apply: '', activeStage: 'doctrine' },
    'John|1': { observe: 'The Word is introduced.', interpret: '', doctrine: '', apply: '', activeStage: 'observe' }
  };
  assert.equal(writePreviewDrafts(drafts, storage), true);
  assert.equal(values.has(PREVIEW_DRAFTS_STORAGE_KEY), true);
  const restored = readPreviewDrafts(storage);
  assert.equal(restored['Genesis|1'].observe, 'Repeated words are visible.');
  assert.equal(restored['Genesis|1'].doctrine, 'God is the Creator.');
  assert.equal(restored['Genesis|1'].activeStage, 'doctrine');
  assert.equal(restored['John|1'].observe, 'The Word is introduced.');
});

test('preview draft persistence normalizes and restores a selected study-focus verse set', () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const drafts = {
    'Romans|10': {
      observe: '', interpret: '', doctrine: '', apply: '', activeStage: 'observe',
      studyVerseNumbers: [17, 10, 13, 14, 15, 11, 13, 0, 177, '12']
    }
  };
  assert.equal(writePreviewDrafts(drafts, storage), true);
  assert.deepEqual(readPreviewDrafts(storage)['Romans|10'].studyVerseNumbers, [10, 11, 13, 14, 15, 17]);
  assert.deepEqual(readPreviewDrafts({
    getItem: () => JSON.stringify({
      'Romans|10': {
        observe: '', interpret: '', doctrine: '', apply: '', activeStage: 'observe',
        cloudMetadata: { studyVerseNumbers: [17, 10, 13, 14, 15, 11] }
      }
    }),
    setItem: () => {}
  })['Romans|10'].studyVerseNumbers, [10, 11, 13, 14, 15, 17]);
});

test('preview draft restoration ignores malformed passages and non-text note values', () => {
  const values = new Map([[PREVIEW_DRAFTS_STORAGE_KEY, JSON.stringify({
    'Genesis|1': { observe: 'Valid note', interpret: 7, doctrine: null, apply: '' },
    'Genesis|51': { observe: 'Invalid chapter' },
    'Unknown|1': { observe: 'Unknown book' },
    'Matthew|1|2': { observe: 'Malformed key' }
  })]]);
  const restored = readPreviewDrafts({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  });
  assert.deepEqual(restored['Genesis|1'], { observe: 'Valid note', interpret: '', doctrine: '', apply: '', activeStage: 'observe' });
  assert.equal(restored['Genesis|51'], undefined);
  assert.equal(restored['Unknown|1'], undefined);
});

test('preview draft storage failures are reported rather than claimed as saved', () => {
  const storage = {
    getItem: () => null,
    setItem: () => { throw new Error('Storage quota exceeded'); }
  };
  assert.equal(writePreviewDrafts({ 'Genesis|1': { observe: 'A note', interpret: '', doctrine: '', apply: '' } }, storage), false);
});


test('preview study library lists every valid active draft, including empty drafts', () => {
  const entries = listPreviewDraftEntries({
    'John|1': { observe: 'The Word was with God.', interpret: 'John introduces the Word.', doctrine: '', apply: '', activeStage: 'interpret' },
    'Genesis|1': { observe: 'God created.', interpret: '', doctrine: 'God is Creator.', apply: '', activeStage: 'doctrine' },
    'Mark|1': { observe: '', interpret: '', doctrine: '', apply: '', activeStage: 'observe' },
    'Genesis|51': { observe: 'Invalid chapter', interpret: '', doctrine: '', apply: '', activeStage: 'observe' }
  });
  assert.deepEqual(entries.map(entry => entry.book + '|' + entry.chapter), ['Genesis|1', 'Mark|1', 'John|1']);
  assert.equal(entries[0].activeStage, 'doctrine');
  assert.equal(entries[0].stageCount, 2);
  assert.equal(entries[0].wordCount, 5);
  assert.match(entries[0].preview, /God is Creator/);
  assert.equal(entries[1].activeStage, 'observe');
  assert.equal(entries[1].stageCount, 0);
  assert.equal(entries[1].wordCount, 0);
  assert.equal(entries[1].preview, '');
  assert.equal(entries[2].activeStage, 'interpret');
  assert.equal(entries[2].stageCount, 2);
});


test('Study Library search index includes note text from all four stages, not only the preview excerpt', () => {
  const [entry] = listPreviewDraftEntries({
    'Romans|8': {
      observe: 'Opening observation is visible in the card preview.',
      interpret: 'Distinctive interpretive phrase searchable beyond the preview.',
      doctrine: 'Doctrinal conclusion should also be searchable.',
      apply: 'Concrete discipleship response should also be searchable.',
      activeStage: 'observe'
    }
  });

  assert.match(entry.preview, /Opening observation/);
  assert.doesNotMatch(entry.preview, /Distinctive interpretive phrase/);
  for (const phrase of [
    'Opening observation',
    'Distinctive interpretive phrase',
    'Doctrinal conclusion',
    'Concrete discipleship response'
  ]) {
    assert.ok(entry.searchText.includes(phrase), 'search index is missing: ' + phrase);
  }
  assert.equal(entry.searchTextByStage.observe, 'Opening observation is visible in the card preview.');
  assert.equal(entry.searchTextByStage.interpret, 'Distinctive interpretive phrase searchable beyond the preview.');
  assert.equal(entry.searchTextByStage.doctrine, 'Doctrinal conclusion should also be searchable.');
  assert.equal(entry.searchTextByStage.apply, 'Concrete discipleship response should also be searchable.');

  const appSource = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
  assert.match(appSource, /entry\.searchText\.toLocaleLowerCase\(\)\.includes\(query\)/,
    'Study Library filtering must use the complete note search index');
  assert.match(appSource, /getPreviewStageSearchMatches\(entry\.searchTextByStage, searchQuery\)/,
    'search result cards should derive context from the matching stage text');
  assert.match(appSource, /preview-study-search-match/,
    'matching stage labels should be visible on search result cards');
  assert.match(appSource, /preview-study-search-excerpt/,
    'search result cards should show a contextual excerpt from each matched stage');
  assert.match(appSource, /preview-search-highlight/,
    'the matching search phrase should be highlighted within the contextual excerpt');
  assert.match(appSource, /const openPreviewDraftStage = \(entry: PreviewDraftEntry, targetStage: Stage\) =>/,
    'the library should be able to open a study at a requested stage');
  assert.match(appSource, /setStage\(targetStage\);[\s\S]*?setView\('study'\);/,
    'direct stage navigation should open the study workspace at the requested stage');
  assert.match(appSource, /openPreviewDraftStage\(entry, match\.stage\)/,
    'each matching-stage excerpt should open that exact stage');
  assert.match(appSource, /openPreviewDraftStage\(entry, entry\.activeStage\)/,
    'the existing Resume study action should continue to use the saved active stage');
});


test('Study Library search results provide a contextual excerpt from each matching stage', () => {
  const longContext = 'Earlier textual context remains available to the researcher. '.repeat(5);
  const query = 'distinctive theological phrase';
  const matches = getPreviewStageSearchMatches({
    observe: 'The opening observation contains no target phrase.',
    interpret: longContext + query + ' followed by the interpretive conclusion. ' + 'Later context remains important to the overall argument. '.repeat(3),
    doctrine: 'A separate ' + query + ' appears in the doctrine notes.',
    apply: 'The practical response contains no matching phrase.'
  }, query);

  assert.deepEqual(matches.map(match => match.stage), ['interpret', 'doctrine']);
  for (const match of matches) {
    assert.ok(match.excerpt.toLocaleLowerCase().includes(query));
    assert.equal(match.excerpt.slice(match.matchStart, match.matchEnd).toLocaleLowerCase(), query);
  }
  assert.equal(matches[0].hasLeadingEllipsis, true);
  assert.equal(matches[0].hasTrailingEllipsis, true);
  assert.match(matches[0].excerpt, /Earlier textual context/);
  assert.match(matches[0].excerpt, /interpretive conclusion/);
  assert.equal(getPreviewStageSearchMatches({ observe: 'No match here.' }, 'missing phrase').length, 0);
  assert.equal(getPreviewStageSearchMatches({ observe: 'Text only.' }, '   ').length, 0);
});

test('Study Library search excerpts are case-insensitive and preserve canonical stage order', () => {
  const matches = getPreviewStageSearchMatches({
    apply: 'DISCIPLESHIP response',
    doctrine: 'A DOCTRINAL conclusion',
    interpret: 'The INTERPRETATION develops',
    observe: 'An OBSERVATION begins'
  }, 'observation');

  assert.deepEqual(matches.map(match => match.stage), ['observe']);
  const allMatches = getPreviewStageSearchMatches({
    apply: 'DISCIPLESHIP response',
    doctrine: 'A DOCTRINAL conclusion',
    interpret: 'The INTERPRETATION develops',
    observe: 'An OBSERVATION begins'
  }, 'i');
  assert.deepEqual(allMatches.map(match => match.stage), ['observe', 'interpret', 'doctrine', 'apply']);
});


test('preview dashboard summary counts all active drafts but only populated stage notes', () => {
  const entries = listPreviewDraftEntries({
    'Romans|2': {
      observe: 'The audience is identified.',
      interpret: 'Paul exposes partiality.',
      doctrine: '',
      apply: '',
      activeStage: 'interpret'
    },
    'John|1': {
      observe: 'The Word is introduced.',
      interpret: '',
      doctrine: 'The Word is God.',
      apply: '',
      activeStage: 'doctrine'
    },
    'Mark|1': { observe: '', interpret: '', doctrine: '', apply: '', activeStage: 'observe' }
  });
  const summary = summarizePreviewDraftEntries(entries);
  assert.deepEqual(summary, {
    studyCount: 3,
    stageNoteCount: 4,
    wordCount: 15,
    stageCounts: { observe: 2, interpret: 1, doctrine: 1, apply: 0 }
  });
});

test('preview dashboard summary safely handles missing or malformed entry collections', () => {
  assert.deepEqual(summarizePreviewDraftEntries(null), {
    studyCount: 0,
    stageNoteCount: 0,
    wordCount: 0,
    stageCounts: { observe: 0, interpret: 0, doctrine: 0, apply: 0 }
  });
  const result = summarizePreviewDraftEntries([
    { writtenStages: ['observe', 'observe', 'unknown'], wordCount: -5 }
  ]);
  assert.deepEqual(result, {
    studyCount: 1,
    stageNoteCount: 1,
    wordCount: 0,
    stageCounts: { observe: 1, interpret: 0, doctrine: 0, apply: 0 }
  });
});


test('stage evidence handoff carries only populated notes from earlier stages in workflow order', () => {
  const draft = {
    observe: '  Repeated phrase: the word of the Lord.  ',
    interpret: 'The repeated phrase introduces the source of the message.',
    doctrine: 'God speaks and reveals his purpose.',
    apply: 'Respond with attentive obedience.',
    activeStage: 'apply'
  };
  assert.deepEqual(getPreviewStageEvidence(draft, 'apply'), [
    { stage: 'observe', text: 'Repeated phrase: the word of the Lord.', wordCount: 7 },
    { stage: 'interpret', text: 'The repeated phrase introduces the source of the message.', wordCount: 9 },
    { stage: 'doctrine', text: 'God speaks and reveals his purpose.', wordCount: 6 }
  ]);
});

test('stage evidence handoff excludes the active and future stages and ignores blank earlier notes', () => {
  const draft = {
    observe: '   ',
    interpret: 'The argument develops from the opening observation.',
    doctrine: 'God is faithful.',
    apply: 'Act faithfully.'
  };
  assert.deepEqual(getPreviewStageEvidence(draft, 'doctrine'), [
    { stage: 'interpret', text: 'The argument develops from the opening observation.', wordCount: 7 }
  ]);
  assert.deepEqual(getPreviewStageEvidence(draft, 'observe'), []);
  assert.deepEqual(getPreviewStageEvidence(draft, 'unknown'), []);
});


test('saved-stage indicators are derived from non-empty notes in canonical workflow order', () => {
  assert.deepEqual(getPreviewWrittenStages({
    observe: '  What does the text say?  ',
    interpret: '',
    doctrine: 'God is faithful.',
    apply: '   ',
    activeStage: 'doctrine'
  }), ['observe', 'doctrine']);
  assert.deepEqual(getPreviewWrittenStages(null), []);
  assert.deepEqual(getPreviewWrittenStages({ observe: 12, interpret: ' ', doctrine: [], apply: '' }), []);
});


const nextAppSource = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');

test('empty active drafts have a clear start state on the dashboard and in the Study Library', () => {
  assert.match(nextAppSource, /entry\.stageCount === 0 \? 'Not started' : entry\.wordCount \+ ' words'/);
  assert.match(nextAppSource, /entry\.stageCount === 0 \? 'No notes yet · Begin in Observe'/);
  assert.match(nextAppSource, /entry\.preview \|\| 'This passage is saved as a draft, but no study notes have been recorded yet\.'/);
  assert.match(nextAppSource, /entry\.stageCount === 0 \? 'Start study' : 'Resume study'/);
});

test('preview draft persistence retains validated note history with the four stage bodies', () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const saved = {
    observe: 'Current observation',
    interpret: 'Current interpretation',
    doctrine: '',
    apply: '',
    activeStage: 'interpret',
    versionHistory: [{
      id: 'note-v1',
      savedAt: '2026-11-17T12:00:00.000Z',
      activeStage: 'observe',
      sections: { observe: 'Earlier observation', interpret: '', doctrine: '', apply: '' }
    }]
  };
  assert.equal(writePreviewDrafts({ 'John|1': saved }, storage), true);
  const restored = readPreviewDrafts(storage)['John|1'];
  assert.deepEqual(restored, saved);
  assert.equal(listPreviewDraftEntries({ 'John|1': restored })[0].wordCount, 4);
});

test('preview draft persistence discards invalid note history without discarding the study notes', () => {
  const values = new Map([[PREVIEW_DRAFTS_STORAGE_KEY, JSON.stringify({
    'John|1': {
      observe: 'Keep this note', interpret: '', doctrine: '', apply: '',
      activeStage: 'observe',
      versionHistory: [{
        id: 'bad-history', savedAt: 'not-a-date', activeStage: 'observe',
        sections: { observe: 'Bad', interpret: '', doctrine: '', apply: '' }
      }]
    }
  })]]);
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  const restored = readPreviewDrafts(storage)['John|1'];
  assert.equal(restored.observe, 'Keep this note');
  assert.equal(restored.versionHistory, undefined);
});


test('Bible Reader keeps verse selection on the verse-number control and text selection independent', () => {
  const appSource = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
  const verseRender = appSource.slice(appSource.indexOf("bible?.verses.map(verse => {"), appSource.indexOf("!bible?.verses.length"));
  assert.match(verseRender, /<div key=\{verse\.number\} className=\{selectedVerseNumbers\.includes\(verse\.number\)\?['"]verse selected-verse['"]:['"]verse['"]\}(?: data-verse-number=\{verse\.number\})?>/);
  assert.match(verseRender, /<button type="button" className="verse-number"[\s\S]*?toggleVerseSelection/);
  assert.doesNotMatch(verseRender, /<div key=\{verse\.number\} role="button"/);
  assert.match(verseRender, /onMouseUp=\{event=>\{[\s\S]*?setSelectedVerseNumbers\(\[\]\);[\s\S]*?setSelectedTextMarkup\(/);
  assert.match(verseRender, /onKeyUp=\{event=>\{[\s\S]*?setSelectedVerseNumbers\(\[\]\);[\s\S]*?setSelectedTextMarkup\(/);
});


test('selected verse references compact consecutive numbers into readable ranges', () => {
  assert.equal(formatVerseReference([1, 2, 3, 4, 5, 6]), '1–6');
  assert.equal(formatVerseReference([1, 2, 4, 5, 8]), '1–2,4–5,8');
});

test('copied single verse includes its verse number and full reference after the text', () => {
  assert.equal(
    formatCopiedVerses('Luke', 9, 'BSB', [{ number: 23, text: 'Then Jesus said to all of them, “If anyone wants to come after Me, he must deny himself and take up his cross daily and follow Me.”' }]),
    '23 Then Jesus said to all of them, “If anyone wants to come after Me, he must deny himself and take up his cross daily and follow Me.” — Luke 9:23 (BSB)'
  );
});

test('copied consecutive verses are numbered on separate lines with one range citation', () => {
  assert.equal(
    formatCopiedVerses('Luke', 9, 'BSB', [
      { number: 26, text: 'If anyone is ashamed of Me and My words, the Son of Man will be ashamed of him when He comes in His glory and in the glory of the Father and of the holy angels.' },
      { number: 24, text: 'For whoever wants to save his life will lose it, but whoever loses his life for My sake will save it.' },
      { number: 25, text: 'What does it profit a man to gain the whole world, yet lose or forfeit his very self?' }
    ]),
    '24 For whoever wants to save his life will lose it, but whoever loses his life for My sake will save it.\n25 What does it profit a man to gain the whole world, yet lose or forfeit his very self?\n26 If anyone is ashamed of Me and My words, the Son of Man will be ashamed of him when He comes in His glory and in the glory of the Father and of the holy angels. — Luke 9:24–26 (BSB)'
  );
});

test('copied non-consecutive verses use an accurate comma-separated reference', () => {
  assert.equal(
    formatCopiedVerses('Luke', 9, 'BSB', [
      { number: 26, text: 'Verse twenty-six.' },
      { number: 24, text: 'Verse twenty-four.' }
    ]),
    '24 Verse twenty-four.\n26 Verse twenty-six. — Luke 9:24,26 (BSB)'
  );
});

test('cloud sync exposes automatic-save progress and completion status', () => {
  const cloudSync = readFileSync(new URL('../next-app/src/CloudSyncPanel.tsx', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
  assert.match(cloudSync, /Unsaved changes · cloud save scheduled/);
  assert.match(cloudSync, /Saving changes to cloud/);
  assert.match(cloudSync, /Saved to cloud · changes are up to date/);
  assert.match(cloudSync, /Cloud save failed · browser data remains available/);
  assert.match(app, /cloud-sync-live-status/);
});


test('Verse of the Day is selected consistently from the local calendar date', async () => {
  const dailyVerse = await import('../next-app/src/lib/daily-verse.mjs');
  const morning = new Date(2026, 11, 16, 5, 0, 0);
  const evening = new Date(2026, 11, 16, 22, 0, 0);
  assert.equal(dailyVerse.getLocalDateKey(morning), '2026-12-16');
  assert.deepEqual(dailyVerse.getDailyVerseReference(morning), dailyVerse.getDailyVerseReference(evening));
  assert.notDeepEqual(dailyVerse.getDailyVerseReference(morning), dailyVerse.getDailyVerseReference(new Date(2026, 11, 17, 5, 0, 0)));
  assert.equal(dailyVerse.DAILY_VERSE_REFERENCES.length, 31);
});

test('Verse of the Day opens once per local day after the first-use introduction', () => {
  const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /DAILY_VERSE_STORAGE_KEY/);
  assert.match(app, /getLocalDateKey\(new Date\(\)\)/);
  assert.match(app, /if \(showWorkspaceIntroduction\) return/);
  assert.match(app, /role="dialog" aria-modal="true" aria-labelledby="daily-verse-title"/);
  assert.match(app, /getWorkspaceStorage\(\)\.setItem\(DAILY_VERSE_STORAGE_KEY, dailyVerseDate\)/);
  assert.match(app, /fetchBibleChapter\(reference\.book, reference\.chapter, 'BSB'/);
});

test('cloud sync automatically resumes for an already-bound workspace and preserves manual review', () => {
  const cloudSync = readFileSync(new URL('../next-app/src/CloudSyncPanel.tsx', import.meta.url), 'utf8');
  assert.match(cloudSync, /setCloudConnected\(true\)/);
  assert.match(cloudSync, /if \(!cloudConnected \|\| !client \|\| !session \|\| working\) return/);
  assert.match(cloudSync, /Saving changes to cloud/);
  assert.match(cloudSync, /Manual sync · review cloud studies/);
  assert.match(cloudSync, /Automatic sync runs when IBS opens/);
});


test('every daily verse reference uses a valid canonical Bible book and chapter', async () => {
  const dailyVerse = await import('../next-app/src/lib/daily-verse.mjs');
  const bible = await import('../next-app/src/lib/bible.mjs');
  for (const reference of dailyVerse.DAILY_VERSE_REFERENCES) {
    const book = bible.getBibleBook(reference.book);
    assert.ok(book, 'Unknown Bible book in daily verse: ' + reference.book);
    assert.ok(reference.chapter >= 1 && reference.chapter <= book.chapters,
      'Invalid chapter in daily verse: ' + reference.book + ' ' + reference.chapter);
    assert.ok(Number.isInteger(reference.verse) && reference.verse > 0,
      'Invalid verse number in daily verse: ' + reference.book + ' ' + reference.chapter + ':' + reference.verse);
  }
});


test('Verse of the Day reference opens its exact verse in the Bible Reader', () => {
  const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /className="daily-verse-reference daily-verse-reference-link"/);
  assert.match(app, /onClick={openDailyVerseInReader}/);
  assert.match(app, /referenceNavigationRef\.current = \{/);
  assert.match(app, /start: target\.verse,\s*end: target\.verse/);
  assert.match(app, /setTranslation\('BSB'\)/);
  assert.match(app, /setView\('reader'\)/);
  assert.match(app, /aria-label={`Open \$\{dailyVerseReference\.book\}/);
});
