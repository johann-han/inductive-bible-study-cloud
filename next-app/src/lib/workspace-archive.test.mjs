import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWorkspaceArchive as buildWorkspaceArchiveWithOwner,
  validateWorkspaceArchive,
  planWorkspaceArchiveImport,
  applyWorkspaceArchiveImport,
  WORKSPACE_ARCHIVE_STORES
} from './workspace-archive.mjs';
import { SCRIPTURE_MARKUP_TYPES } from './scripture-markup.mjs';
import { conversationKey } from './ai-guide-storage.mjs';

const TEST_OWNER_ID = '2b5f8c9e-2d3a-4b91-8f11-8f1234567890';
const buildWorkspaceArchive = (stores, metadata = {}) => buildWorkspaceArchiveWithOwner(stores, { ownerUserId: TEST_OWNER_ID, ...metadata });

const dossierVersion = {
  id: 'version-1', tensionKey: 'Genesis|1::creation', tensionId: 'tension-1',
  studyPassage: 'Genesis 1', doctrinalClaim: 'Creation', versionNumber: 1,
  savedAt: '2026-11-17T08:00:00.000Z',
  dossier: {
    title: 'Research Conclusion and Resolution Dossier',
    generatedAt: '2026-11-17T08:00:00.000Z',
    passages: [{ label: 'Passage A', reference: 'Genesis 1:1', context: 'Beginning' }],
    evidence: [],
    history: []
  }
};

const sample = () => ({
  drafts: { 'Genesis|1': { observe: 'Observed', interpret: '', doctrine: '', apply: '', activeStage: 'observe' } },
  scriptureMarkup: { 'Genesis|1': { '1': ['key-word'] } },
  wordMarkup: { 'Genesis|1': { '1': [{ start: 0, end: 3, tags: ['key-word'] }] } },
  markupColors: { 'key-word': '#f5e7b9' },
  crossReferences: [{
    id: 'xref-1', sourceBook: 'Genesis', sourceChapter: 1, sourceVerse: 1,
    targetBook: 'John', targetChapter: 1, targetVerse: 1, note: 'Creation connection', createdAt: '2026-11-17T08:00:00.000Z'
  }],
  evidence: [{
    id: 'evidence-1', passageKey: 'Genesis|1', stage: 'interpret', claim: 'Creation',
    reference: 'Genesis 1:1', detail: 'Opening statement', source: 'BSB', createdAt: '2026-11-17T08:00:00.000Z'
  }],
  claimSynthesis: { 'Genesis 1::creation': { status: 'provisional', conclusion: 'Claim', reasoning: 'Reason', updatedAt: '2026-11-17T08:00:00.000Z' } },
  doctrineReviews: { 'Genesis 1::creation': { claimLevel: 'explicit', supportingPassages: 'Genesis 1:1', tensions: '', formulation: 'God created', unresolved: '', approved: false, updatedAt: '2026-11-17T08:00:00.000Z' } },
  theologicalTensions: { 'Genesis|1::creation': [{
    id: 'tension-1', passageA: 'Genesis 1:1', contextA: 'A', passageB: 'John 1:1', contextB: 'B',
    issue: 'Creation', analysis: 'Analysis', uncertainty: 'None',
    assessment: 'complementary', status: 'under_review', updatedAt: '2026-11-17T08:00:00.000Z',
    history: [{ id: 'history-1', recordedAt: '2026-11-17T08:00:00.000Z', eventType: 'initial_position',
      researcherPosition: 'Complementary', rationale: 'Contextual reading', assessment: 'complementary', status: 'under_review' }]
  }] },
  dossierVersions: [dossierVersion],
  wordStudies: [{
    id: 'word-study-1', strongsId: 'G3056', englishWord: 'Word', lemma: 'λόγος',
    transliteration: 'logos', partOfSpeech: 'Noun', gloss: 'word; message',
    senses: [{ gloss: 'word', definition: 'A spoken or written expression.' }],
    originalText: 'λόγον', wordStart: 18, wordEnd: 23, language: 'Greek', parsing: 'N-ASM',
    parsingFull: 'Noun - Accusative Singular Masculine',
    reference: { book: 'John', chapter: 1, verse: 1, translation: 'BSB' },
    verseText: 'In the beginning was the Word.',
    source: 'STEPBible Brief Lexicon', sourceUrl: 'https://www.stepbible.org/',
    notes: 'Compare its use in the immediate context.',
    createdAt: '2026-11-17T08:00:00.000Z', updatedAt: '2026-11-17T08:00:00.000Z'
  }]
});

test('workspace archives preserve validated study-focus verse selections and reject invalid focus data', () => {
  const stores = sample();
  stores.drafts['Genesis|1'].studyVerseNumbers = [1, 3, 5];
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(stores));
  assert.deepEqual(validated.stores.drafts['Genesis|1'].studyVerseNumbers, [1, 3, 5]);

  const invalid = sample();
  invalid.drafts['Genesis|1'].studyVerseNumbers = [1, 1, 0, '3'];
  assert.throws(() => buildWorkspaceArchive(invalid), /Workspace archive store \\"drafts\\" is unsupported or invalid/i);
});

test('exports a versioned workspace archive with exact per-store counts', () => {
  const archive = buildWorkspaceArchive(sample(), { exportedAt: '2026-11-17T08:00:00.000Z' });
  const validated = validateWorkspaceArchive(archive);
  assert.equal(archive.format, 'ibs-workspace-archive');
  assert.equal(archive.archiveVersion, 4);
  assert.equal(validated.counts.dossierVersions, 1);
  assert.equal(validated.counts.theologicalTensions, 1);
  assert.equal(validated.counts.drafts, 1);
  assert.equal(validated.counts.wordStudies, 1);
  assert.equal(Object.keys(WORKSPACE_ARCHIVE_STORES).length, 13);
});


test('exports and restores every supported observation and relationship markup type and colour', () => {
  const allTags = SCRIPTURE_MARKUP_TYPES.map(type => type.id);
  const allColours = Object.fromEntries(allTags.map(tag => [tag, '#abcdef']));
  const stores = {
    ...sample(),
    scriptureMarkup: { 'Genesis|1': { '1': allTags } },
    wordMarkup: { 'Genesis|1': { '1': [{ start: 0, end: 5, tags: allTags }] } },
    markupColors: allColours
  };

  const archive = buildWorkspaceArchive(stores, { exportedAt: '2026-12-08T08:00:00.000Z' });
  const validated = validateWorkspaceArchive(archive);

  assert.deepEqual(validated.stores.markupColors, allColours);
  assert.deepEqual(validated.stores.scriptureMarkup['Genesis|1']['1'], allTags);
  assert.deepEqual(validated.stores.wordMarkup['Genesis|1']['1'][0].tags, allTags);
  assert.equal(allTags.some(tag => tag.startsWith('relationship-')), true);
});

test('rejects malformed JSON, unsupported versions, count tampering and unknown stores', () => {
  assert.throws(() => validateWorkspaceArchive('{'), /valid JSON/);
  const archive = buildWorkspaceArchive(sample());
  assert.throws(() => validateWorkspaceArchive({ ...archive, archiveVersion: 99 }), /Unsupported/);
  assert.throws(() => validateWorkspaceArchive({ ...archive, counts: { ...archive.counts, evidence: 3 } }), /count/);
  assert.throws(() => validateWorkspaceArchive({ ...archive, stores: { ...archive.stores, surprise: {} } }), /unsupported store/);
});


test('version-4 archives validate and restore AI Guide conversations with account and passage metadata', () => {
  const userId = TEST_OWNER_ID;
  const conversations = [{
    id: conversationKey(userId, 'Colossians', 1, 'BSB'),
    userId,
    book: 'Colossians',
    chapter: 1,
    translation: 'BSB',
    messages: [
      { role: 'user', content: 'What does the repeated contrast contribute?' },
      { role: 'assistant', content: '**It develops the author’s argument.**' }
    ]
  }];
  const archive = buildWorkspaceArchive({ ...sample(), aiGuideConversations: conversations });
  const validated = validateWorkspaceArchive(archive);
  assert.equal(validated.archiveVersion, 4);
  assert.deepEqual(validated.stores.aiGuideConversations, conversations);
  assert.equal(validated.counts.aiGuideConversations, 1);

  const current = { ...sample(), aiGuideConversations: [] };
  const restored = applyWorkspaceArchiveImport(validated, current, {}, 'merge');
  assert.deepEqual(restored.aiGuideConversations, conversations);
});

test('AI Guide archive validator rejects cross-account IDs, unsupported translations and unsafe messages', () => {
  const userId = '2b5f8c9e-2d3a-4b91-8f11-8f1234567890';
  const valid = {
    id: conversationKey(userId, 'Colossians', 1, 'BSB'),
    userId, book: 'Colossians', chapter: 1, translation: 'BSB',
    messages: [{ role: 'user', content: 'A valid question?' }]
  };
  for (const mutate of [
    item => { item.userId = 'not-a-user-id'; },
    item => { item.id = conversationKey('3c6f9d0a-4e5b-4c82-9a22-9a2345678901', 'Colossians', 1, 'BSB'); },
    item => { item.translation = 'UNKNOWN'; },
    item => { item.messages[0].role = 'system'; },
    item => { item.messages[0].content = ''; },
    item => { item.messages[0] = JSON.parse('{"role":"user","content":"safe","__proto__":{"polluted":true}}'); }
  ]) {
    const invalid = structuredClone(valid);
    mutate(invalid);
    assert.throws(() => buildWorkspaceArchive({ ...sample(), aiGuideConversations: [invalid] }), /unsupported or invalid/);
  }
});

test('passage history reuse between different Bible studies is flagged without changing archive records', () => {
  const reusedObservation = "Paul identifies himself as an apostle of Christ Jesus by God's will. He addresses the saints and faithful believers in Christ at Colossae and gives thanks for their faith and love among the saints.";
  const drafts = {
    'Colossians|1': {
      observe: reusedObservation, interpret: '', doctrine: '', apply: '', activeStage: 'observe',
      versionHistory: []
    },
    'Genesis|1': {
      observe: '', interpret: '', doctrine: '', apply: '', activeStage: 'observe',
      versionHistory: [{
        id: 'genesis-history-copy',
        savedAt: '2026-12-07T17:07:33.359Z',
        activeStage: 'observe',
        sections: { observe: reusedObservation, interpret: '', doctrine: '', apply: '' }
      }]
    }
  };
  const archive = buildWorkspaceArchive({ ...sample(), drafts });
  const validated = validateWorkspaceArchive(archive);
  assert.equal(validated.warnings.length, 1);
  assert.equal(validated.warnings[0].code, 'history_matches_other_passage');
  assert.equal(validated.warnings[0].passageKey, 'Genesis|1');
  assert.equal(validated.warnings[0].relatedPassageKey, 'Colossians|1');
  assert.deepEqual(validated.stores.drafts, drafts);
});

test('passage history integrity scanner does not flag distinct notes or short repeated phrases', () => {
  const drafts = {
    'Colossians|1': { observe: 'A sufficiently long current observation about Colossians that is not repeated in the other study.', versionHistory: [] },
    'Genesis|1': {
      observe: 'A different current observation about Genesis and its creation sequence.',
      versionHistory: [{
        id: 'genesis-history-1',
        savedAt: '2026-12-07T17:07:33.359Z',
        activeStage: 'observe',
        sections: { observe: 'A different historical observation about Genesis and its creation sequence.', interpret: '', doctrine: '', apply: '' }
      }]
    }
  };
  const validated = validateWorkspaceArchive(buildWorkspaceArchive({ ...sample(), drafts }));
  assert.deepEqual(validated.warnings, []);
});

test('existing version-2 and version-3 workspace archives remain importable after the version-4 upgrade', () => {
  const versionTwo = buildWorkspaceArchive(sample());
  versionTwo.archiveVersion = 2;
  delete versionTwo.ownerUserId;
  const validatedTwo = validateWorkspaceArchive(versionTwo);
  assert.equal(validatedTwo.archiveVersion, 2);
  assert.equal(validatedTwo.ownerUserId, null);
  assert.equal(validatedTwo.counts.drafts, 1);

  const versionThree = buildWorkspaceArchive(sample());
  versionThree.archiveVersion = 3;
  delete versionThree.ownerUserId;
  const validatedThree = validateWorkspaceArchive(versionThree);
  assert.equal(validatedThree.archiveVersion, 3);
  assert.equal(validatedThree.ownerUserId, null);
  assert.equal(validatedThree.counts.drafts, 1);
});


test('version-4 archive owner metadata is required and binds every included AI transcript', () => {
  const ownedConversation = {
    id: conversationKey(TEST_OWNER_ID, 'John', 1, 'BSB'),
    userId: TEST_OWNER_ID,
    book: 'John',
    chapter: 1,
    translation: 'BSB',
    messages: [{ role: 'user', content: 'Question?' }]
  };
  const valid = buildWorkspaceArchive({ ...sample(), aiGuideConversations: [ownedConversation] }, { ownerUserId: TEST_OWNER_ID });
  assert.equal(valid.archiveVersion, 4);
  assert.equal(valid.ownerUserId, TEST_OWNER_ID);
  assert.equal(validateWorkspaceArchive(valid).ownerUserId, TEST_OWNER_ID);

  assert.throws(
    () => buildWorkspaceArchiveWithOwner(sample(), { ownerUserId: '' }),
    /valid signed-in account ID/
  );

  const otherUserId = '3c6f9d0a-4e5b-4c82-9a22-9a2345678901';
  const conversation = {
    id: conversationKey(otherUserId, 'John', 1, 'BSB'),
    userId: otherUserId,
    book: 'John',
    chapter: 1,
    translation: 'BSB',
    messages: [{ role: 'user', content: 'Question?' }]
  };
  assert.throws(
    () => buildWorkspaceArchive({ ...sample(), aiGuideConversations: [conversation] }),
    /must belong to the owning account/
  );

  const tampered = structuredClone(valid);
  tampered.ownerUserId = otherUserId;
  assert.throws(() => validateWorkspaceArchive(tampered), /does not belong to the workspace archive owner/);
});

test('version-3 archives infer their owner from a single account-scoped AI transcript', () => {
  const conversation = {
    id: conversationKey(TEST_OWNER_ID, 'Colossians', 1, 'BSB'),
    userId: TEST_OWNER_ID,
    book: 'Colossians',
    chapter: 1,
    translation: 'BSB',
    messages: [{ role: 'assistant', content: 'A saved response.' }]
  };
  const legacy = buildWorkspaceArchive({ ...sample(), aiGuideConversations: [conversation] });
  legacy.archiveVersion = 3;
  delete legacy.ownerUserId;
  assert.equal(validateWorkspaceArchive(legacy).ownerUserId, TEST_OWNER_ID);
});

test('supports the existing dossier-only archive format', () => {
  const legacy = {
    format: 'ibs-theological-dossier-archive', archiveVersion: 1,
    exportedAt: '2026-11-17T08:00:00.000Z', dossierVersionCount: 1,
    dossierVersions: [dossierVersion]
  };
  const validated = validateWorkspaceArchive(legacy);
  assert.equal(validated.kind, 'dossier');
  assert.deepEqual(validated.stores.dossierVersions, [dossierVersion]);
});

test('rejects invalid Scripture references, invalid history, and malformed evidence', () => {
  const archive = buildWorkspaceArchive(sample());
  const badXref = structuredClone(archive);
  badXref.stores.crossReferences[0].sourceChapter = 999;
  assert.throws(() => validateWorkspaceArchive(badXref), /crossReferences/);
  const badHistory = structuredClone(archive);
  badHistory.stores.theologicalTensions['Genesis|1::creation'][0].history[0].eventType = 'invented';
  assert.throws(() => validateWorkspaceArchive(badHistory), /theologicalTensions/);
  const badEvidence = structuredClone(archive);
  badEvidence.stores.evidence[0].stage = 'unknown';
  assert.throws(() => validateWorkspaceArchive(badEvidence), /evidence/);
});

test('preflight distinguishes new, identical and conflicting duplicate records', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const current = sample();
  current.evidence[0].detail = 'Changed local detail';
  current.evidence.push({ ...sample().evidence[0], id: 'evidence-existing-identical' });
  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.evidence.conflicting, 1);
  assert.equal(report.evidence.newItems, 0);
  assert.equal(report.dossierVersions.identical, 1);
});

test('merge defaults to keep local conflicts and adds new records', () => {
  const incoming = sample();
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const current = sample();
  current.evidence = [{ ...current.evidence[0], detail: 'Keep local' }];
  const merged = applyWorkspaceArchiveImport(validated, current);
  assert.equal(merged.evidence[0].detail, 'Keep local');
  assert.equal(merged.evidence.length, 1);
  assert.equal(merged.crossReferences.length, 1);
});

test('explicit replace and duplicate decisions are applied to conflicting IDs', () => {
  const incoming = sample();
  incoming.evidence.push({ ...incoming.evidence[0], id: 'evidence-new', detail: 'New record' });
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const current = sample();
  current.evidence[0].detail = 'Local value';
  const replaced = applyWorkspaceArchiveImport(validated, current, { 'evidence:evidence-1': 'replace' });
  assert.equal(replaced.evidence[0].detail, 'Opening statement');
  const duplicated = applyWorkspaceArchiveImport(validated, current, { 'evidence:evidence-1': 'duplicate' });
  assert.equal(duplicated.evidence.length, 3);
  assert.notEqual(duplicated.evidence[2].id, 'evidence-1');
});

test('keyed-store conflicts are retained, replaced or duplicated without losing unrelated keys', () => {
  const incoming = sample();
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const current = sample();
  current.claimSynthesis['Genesis 1::creation'].conclusion = 'Local claim';
  current.claimSynthesis.other = { status: 'under_review', conclusion: 'Keep', reasoning: '', updatedAt: '' };
  const merged = applyWorkspaceArchiveImport(validated, current, { 'claimSynthesis:Genesis 1::creation': 'replace' });
  assert.equal(merged.claimSynthesis['Genesis 1::creation'].conclusion, 'Claim');
  assert.equal(merged.claimSynthesis.other.conclusion, 'Keep');
});

test('replace mode requires explicit conflict resolution and does not mutate the input', () => {
  const incoming = sample();
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const current = sample();
  current.evidence[0].detail = 'Local edit';
  assert.throws(() => applyWorkspaceArchiveImport(validated, current, {}, 'replace'), /Resolve every duplicate conflict/);
  const result = applyWorkspaceArchiveImport(validated, current, { 'evidence:evidence-1': 'replace' }, 'replace');
  assert.equal(result.evidence[0].detail, 'Opening statement');
  assert.equal(current.evidence[0].detail, 'Local edit');
});

test('preserves unknown extension properties inside validated research records', () => {
  const archive = buildWorkspaceArchive(sample());
  archive.stores.theologicalTensions['Genesis|1::creation'][0].futureExtension = { retained: true };
  const validated = validateWorkspaceArchive(archive);
  const restored = applyWorkspaceArchiveImport(validated, {});
  assert.deepEqual(restored.theologicalTensions['Genesis|1::creation'][0].futureExtension, { retained: true });
});


test('replace mode honours keep and duplicate conflict decisions', () => {
  const incoming = sample();
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const current = sample();
  current.evidence[0].detail = 'Local evidence';
  current.claimSynthesis['Genesis 1::creation'].conclusion = 'Local claim';
  const kept = applyWorkspaceArchiveImport(validated, current, {
    'evidence:evidence-1': 'keep',
    'claimSynthesis:Genesis 1::creation': 'keep'
  }, 'replace');
  assert.equal(kept.evidence[0].detail, 'Local evidence');
  assert.equal(kept.claimSynthesis['Genesis 1::creation'].conclusion, 'Local claim');
  const duplicated = applyWorkspaceArchiveImport(validated, current, {
    'evidence:evidence-1': 'duplicate',
    'claimSynthesis:Genesis 1::creation': 'keep'
  }, 'replace');
  assert.equal(duplicated.evidence.length, 2);
  assert.equal(duplicated.evidence[0].detail, 'Local evidence');
  assert.notEqual(duplicated.evidence[1].id, 'evidence-1');
  assert.equal(duplicated.claimSynthesis['Genesis 1::creation'].conclusion, 'Local claim');
  assert.equal(Object.keys(duplicated.claimSynthesis).length, 1);
});

test('archive validation checks exact count coverage, valid passage keys and unique record IDs', () => {
  const archive = buildWorkspaceArchive(sample());
  const missingCount = structuredClone(archive);
  delete missingCount.counts.evidence;
  assert.throws(() => validateWorkspaceArchive(missingCount), /counts do not match/);

  const invalidPassage = structuredClone(archive);
  invalidPassage.stores.drafts['Atlantis|1'] = { observe: 'Invalid book' };
  invalidPassage.counts.drafts += 1;
  assert.throws(() => validateWorkspaceArchive(invalidPassage), /drafts/);

  const duplicateEvidence = structuredClone(archive);
  duplicateEvidence.stores.evidence.push({ ...duplicateEvidence.stores.evidence[0] });
  duplicateEvidence.counts.evidence += 1;
  assert.throws(() => validateWorkspaceArchive(duplicateEvidence), /evidence/);
});

test('merge resolves tension conflicts by ID across different claim groups', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const source = sample().theologicalTensions['Genesis|1::creation'][0];
  const current = sample();
  current.theologicalTensions = {
    'John|1::incarnation': [{ ...source, issue: 'Locally revised issue' }],
    'Genesis|1::creation': [{ ...source, id: 'local-only', issue: 'Local-only record' }],
    'Romans|8::hope': [{ ...source, id: 'outside-archive', issue: 'Outside archive group' }]
  };

  const kept = applyWorkspaceArchiveImport(validated, current, {
    'theologicalTensions:tension-1': 'keep'
  });
  assert.equal(kept.theologicalTensions['John|1::incarnation'][0].issue, 'Locally revised issue');
  assert.equal(kept.theologicalTensions['Genesis|1::creation'].some(item => item.id === 'tension-1'), false);

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    'theologicalTensions:tension-1': 'replace'
  });
  assert.equal(replaced.theologicalTensions['John|1::incarnation'], undefined);
  assert.equal(replaced.theologicalTensions['Genesis|1::creation'].find(item => item.id === 'tension-1').issue, 'Creation');
  assert.equal(replaced.theologicalTensions['Genesis|1::creation'].some(item => item.id === 'local-only'), true);

  const duplicated = applyWorkspaceArchiveImport(validated, current, {
    'theologicalTensions:tension-1': 'duplicate'
  });
  assert.equal(duplicated.theologicalTensions['John|1::incarnation'][0].issue, 'Locally revised issue');
  const importedCopy = duplicated.theologicalTensions['Genesis|1::creation'].find(item => item.id !== 'local-only');
  assert.ok(importedCopy);
  assert.notEqual(importedCopy.id, 'tension-1');
  assert.equal(duplicated.theologicalTensions['Romans|8::hope'][0].id, 'outside-archive');
});

test('replace mode replaces included tension groups but preserves groups absent from the archive', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const source = sample().theologicalTensions['Genesis|1::creation'][0];
  const current = sample();
  current.theologicalTensions['Genesis|1::creation'].push({
    ...source, id: 'local-only', issue: 'Should be removed by group replacement'
  });
  current.theologicalTensions['Romans|8::hope'] = [{
    ...source, id: 'outside-archive', issue: 'Must remain'
  }];

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    'theologicalTensions:tension-1': 'keep'
  }, 'replace');
  assert.deepEqual(replaced.theologicalTensions['Genesis|1::creation'].map(item => item.id), ['tension-1']);
  assert.equal(replaced.theologicalTensions['Romans|8::hope'][0].id, 'outside-archive');
});

test('duplicate decisions are rejected for single-value records that cannot retain a separate copy', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const cases = [
    ['drafts', 'Genesis|1', current => { current.drafts['Genesis|1'].observe = 'Local draft'; }],
    ['markupColors', 'key-word', current => { current.markupColors['key-word'] = '#000000'; }],
    ['claimSynthesis', 'Genesis 1::creation', current => { current.claimSynthesis['Genesis 1::creation'].conclusion = 'Local claim'; }],
    ['doctrineReviews', 'Genesis 1::creation', current => { current.doctrineReviews['Genesis 1::creation'].formulation = 'Local formulation'; }]
  ];
  for (const [store, id, mutate] of cases) {
    const current = sample();
    mutate(current);
    assert.throws(
      () => applyWorkspaceArchiveImport(validated, current, { [store + ':' + id]: 'duplicate' }),
      /separate copy is not supported/
    );
  }
});

test('duplicate verse-markup decisions combine distinct tags without redundant copies', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const current = sample();
  current.scriptureMarkup['Genesis|1']['1'] = ['contrast'];
  current.wordMarkup['Genesis|1']['1'] = [{ start: 0, end: 3, tags: ['contrast'] }];

  const result = applyWorkspaceArchiveImport(validated, current, {
    'scriptureMarkup:Genesis|1:1': 'duplicate',
    'wordMarkup:Genesis|1:1': 'duplicate'
  });
  assert.deepEqual(result.scriptureMarkup['Genesis|1']['1'].sort(), ['contrast', 'key-word']);
  assert.deepEqual(result.wordMarkup['Genesis|1']['1'], [
    { start: 0, end: 3, tags: ['contrast', 'key-word'] }
  ]);
});

test('draft preflight counts each passage once and merge decisions operate on the whole study draft', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const current = sample();
  current.drafts['Genesis|1'].observe = 'Local draft';
  current.drafts['John|1'] = { observe: 'Unrelated local study', interpret: '', doctrine: '', apply: '', activeStage: 'observe' };

  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.drafts.incomingCount, 1);
  assert.equal(report.drafts.conflicting, 1);
  assert.equal(report.drafts.conflicts[0].id, 'Genesis|1');

  const kept = applyWorkspaceArchiveImport(validated, current);
  assert.equal(kept.drafts['Genesis|1'].observe, 'Local draft');
  assert.equal(kept.drafts['John|1'].observe, 'Unrelated local study');

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    'drafts:Genesis|1': 'replace'
  });
  assert.equal(replaced.drafts['Genesis|1'].observe, 'Observed');
  assert.equal(replaced.drafts['John|1'].observe, 'Unrelated local study');
});

test('tension records moved between claim groups are treated as conflicts and Replace moves rather than duplicates them', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const tension = sample().theologicalTensions['Genesis|1::creation'][0];
  const unrelated = { ...tension, id: 'john-local', issue: 'Separate local John claim' };
  const current = sample();
  current.theologicalTensions = {
    'John|1::incarnation': [
      { ...tension },
      unrelated
    ],
    'Romans|8::hope': [{ ...tension, id: 'outside-archive', issue: 'Must remain' }]
  };

  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.theologicalTensions.conflicting, 1);
  assert.equal(report.theologicalTensions.identical, 0);

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    'theologicalTensions:tension-1': 'replace'
  }, 'replace');

  assert.equal(replaced.theologicalTensions['John|1::incarnation'].some(item => item.id === 'tension-1'), false);
  assert.equal(replaced.theologicalTensions['John|1::incarnation'][0].id, 'john-local');
  assert.equal(replaced.theologicalTensions['Genesis|1::creation'].filter(item => item.id === 'tension-1').length, 1);
  assert.equal(replaced.theologicalTensions['Romans|8::hope'][0].id, 'outside-archive');
});

test('rejects prototype-sensitive keys in imported keyed research records', () => {
  const unsafeClaims = buildWorkspaceArchive(sample());
  unsafeClaims.stores.claimSynthesis = JSON.parse(JSON.stringify({
    ...unsafeClaims.stores.claimSynthesis,
    ['__proto__']: { status: 'provisional', conclusion: 'Injected', reasoning: '', updatedAt: '' }
  }));
  unsafeClaims.counts.claimSynthesis = Object.keys(unsafeClaims.stores.claimSynthesis).length;
  assert.throws(() => validateWorkspaceArchive(unsafeClaims), /claimSynthesis/);

  const unsafeTensions = buildWorkspaceArchive(sample());
  const tension = unsafeTensions.stores.theologicalTensions['Genesis|1::creation'][0];
  unsafeTensions.stores.theologicalTensions = JSON.parse(
    JSON.stringify({ ['__proto__']: [tension] })
  );
  unsafeTensions.counts.theologicalTensions = 1;
  assert.throws(() => validateWorkspaceArchive(unsafeTensions), /theologicalTensions/);
});

test('merge output maps cannot inherit or mutate a malicious local prototype key', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const unsafeLocalClaims = JSON.parse(
    '{"__proto__":{"status":"under_review","conclusion":"Local legacy value","reasoning":"","updatedAt":""}}'
  );
  const current = sample();
  current.claimSynthesis = unsafeLocalClaims;

  const merged = applyWorkspaceArchiveImport(validated, current);
  assert.equal(Object.getPrototypeOf(merged.claimSynthesis), null);
  assert.equal(merged.claimSynthesis['__proto__'].conclusion, 'Local legacy value');
  assert.equal(merged.claimSynthesis['Genesis 1::creation'].conclusion, 'Claim');
});


test('accepts and preserves validated four-stage study note history', () => {
  const archive = buildWorkspaceArchive(sample());
  const snapshot = {
    id: 'note-version-1',
    savedAt: '2026-11-17T12:00:00.000Z',
    activeStage: 'interpret',
    sections: {
      observe: 'Earlier observation',
      interpret: 'Earlier interpretation',
      doctrine: '',
      apply: ''
    }
  };
  archive.stores.drafts['Genesis|1'].versionHistory = [snapshot];
  const validated = validateWorkspaceArchive(archive);
  const merged = applyWorkspaceArchiveImport(validated, {});
  assert.deepEqual(merged.drafts['Genesis|1'].versionHistory, [snapshot]);
  assert.deepEqual(validateWorkspaceArchive(buildWorkspaceArchive(merged)).stores.drafts['Genesis|1'].versionHistory, [snapshot]);
});

test('rejects malformed nested note history without rejecting legacy drafts that have no history', () => {
  const legacy = buildWorkspaceArchive(sample());
  assert.equal(validateWorkspaceArchive(legacy).counts.drafts, 1);

  const invalidDate = structuredClone(legacy);
  invalidDate.stores.drafts['Genesis|1'].versionHistory = [{
    id: 'bad-date',
    savedAt: 'not-a-date',
    activeStage: 'observe',
    sections: { observe: 'Old', interpret: '', doctrine: '', apply: '' }
  }];
  assert.throws(() => validateWorkspaceArchive(invalidDate), /drafts/);

  const missingSection = structuredClone(legacy);
  missingSection.stores.drafts['Genesis|1'].versionHistory = [{
    id: 'missing-stage',
    savedAt: '2026-11-17T12:00:00.000Z',
    activeStage: 'observe',
    sections: { observe: 'Old', interpret: '', doctrine: '' }
  }];
  assert.throws(() => validateWorkspaceArchive(missingSection), /drafts/);

  const duplicateIds = structuredClone(legacy);
  const snapshot = {
    id: 'duplicate',
    savedAt: '2026-11-17T12:00:00.000Z',
    activeStage: 'observe',
    sections: { observe: 'Old', interpret: '', doctrine: '', apply: '' }
  };
  duplicateIds.stores.drafts['Genesis|1'].versionHistory = [snapshot, snapshot];
  assert.throws(() => validateWorkspaceArchive(duplicateIds), /drafts/);

  const tooMany = structuredClone(legacy);
  tooMany.stores.drafts['Genesis|1'].versionHistory = Array.from({ length: 9 }, (_, index) => ({
    id: 'version-' + index,
    savedAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
    activeStage: 'observe',
    sections: { observe: 'Old', interpret: '', doctrine: '', apply: '' }
  }));
  assert.throws(() => validateWorkspaceArchive(tooMany), /drafts/);
});

test('validates, merges and preserves source-attributed word studies', () => {
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(sample()));
  const current = sample();
  current.wordStudies[0].notes = 'Retain this local research note.';
  const merged = applyWorkspaceArchiveImport(validated, current);
  assert.equal(merged.wordStudies[0].notes, 'Retain this local research note.');
  const replaced = applyWorkspaceArchiveImport(validated, current, { 'wordStudies:word-study-1': 'replace' });
  assert.equal(replaced.wordStudies[0].notes, 'Compare its use in the immediate context.');
  const duplicated = applyWorkspaceArchiveImport(validated, current, { 'wordStudies:word-study-1': 'duplicate' });
  assert.equal(duplicated.wordStudies.length, 2);
  assert.notEqual(duplicated.wordStudies[1].id, 'word-study-1');
  const invalid = structuredClone(buildWorkspaceArchive(sample()));
  invalid.stores.wordStudies[0].sourceUrl = 'javascript:alert(1)';
  assert.throws(() => validateWorkspaceArchive(invalid), /wordStudies/);
});

test('imports legacy version-1 workspace archives without disturbing current word studies', () => {
  const legacy = buildWorkspaceArchive(sample());
  legacy.archiveVersion = 1;
  delete legacy.stores.wordStudies;
  delete legacy.counts.wordStudies;
  const validated = validateWorkspaceArchive(legacy);
  assert.equal(validated.archiveVersion, 1);
  assert.equal(Object.hasOwn(validated.stores, 'wordStudies'), false);
  const current = sample();
  current.wordStudies[0].notes = 'Existing local lexical research remains untouched.';
  const merged = applyWorkspaceArchiveImport(validated, current, {}, 'merge');
  assert.deepEqual(merged.wordStudies, current.wordStudies);
});


const deletedStudyFixture = () => ({
  id: 'deleted-study-genesis-1-1794988800000',
  book: 'Genesis',
  chapter: 1,
  deletedAt: '2026-11-18T08:00:00.000Z',
  record: {
    observe: 'The opening account identifies God as Creator.',
    interpret: 'The passage presents God as the one who creates.',
    doctrine: 'God is the Creator.',
    apply: 'Respond with trust and worship.',
    activeStage: 'doctrine',
    versionHistory: [{
      id: 'note-version-1',
      savedAt: '2026-11-17T08:00:00.000Z',
      activeStage: 'observe',
      sections: { observe: 'An earlier observation.', interpret: '', doctrine: '', apply: '' }
    }]
  }
});

test('archive v2 validates, counts and restores Recently Deleted studies with all note stages and history', () => {
  const source = sample();
  source.deletedStudies = [deletedStudyFixture()];
  const archive = buildWorkspaceArchive(source, { exportedAt: '2026-11-18T09:00:00.000Z' });
  const validated = validateWorkspaceArchive(archive);

  assert.equal(validated.counts.deletedStudies, 1);
  assert.deepEqual(validated.stores.deletedStudies, source.deletedStudies);

  const current = sample();
  current.deletedStudies = [];
  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.deletedStudies.newItems, 1);
  assert.equal(report.deletedStudies.conflicting, 0);

  const restored = applyWorkspaceArchiveImport(validated, current);
  assert.deepEqual(restored.deletedStudies, source.deletedStudies);
});

test('archive import resolves deleted-study conflicts by ID in merge and replace modes', () => {
  const incoming = sample();
  incoming.deletedStudies = [deletedStudyFixture()];
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const current = sample();
  current.deletedStudies = [{
    ...deletedStudyFixture(),
    record: { ...deletedStudyFixture().record, observe: 'Local version to preserve.' }
  }];

  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.deletedStudies.conflicting, 1);

  const kept = applyWorkspaceArchiveImport(validated, current);
  assert.equal(kept.deletedStudies[0].record.observe, 'Local version to preserve.');

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + deletedStudyFixture().id]: 'replace'
  });
  assert.equal(replaced.deletedStudies[0].record.observe, 'The opening account identifies God as Creator.');

  assert.throws(() => applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + deletedStudyFixture().id]: 'duplicate'
  }), /separate copy is not supported/);
});

test('archive validation rejects malformed or ambiguous Recently Deleted records before import', () => {
  const archive = buildWorkspaceArchive({ deletedStudies: [deletedStudyFixture()] });
  const invalidChapter = structuredClone(archive);
  invalidChapter.stores.deletedStudies[0].chapter = 999;
  assert.throws(() => validateWorkspaceArchive(invalidChapter), /deletedStudies/);

  const invalidHistory = structuredClone(archive);
  invalidHistory.stores.deletedStudies[0].record.versionHistory[0].activeStage = 'unknown';
  assert.throws(() => validateWorkspaceArchive(invalidHistory), /deletedStudies/);

  const duplicatePassage = structuredClone(archive);
  duplicatePassage.stores.deletedStudies.push({
    ...deletedStudyFixture(),
    id: 'deleted-study-genesis-1-another'
  });
  duplicatePassage.counts.deletedStudies += 1;
  assert.throws(() => validateWorkspaceArchive(duplicatePassage), /deletedStudies/);
});


test('deleted-study preflight and merge detect a same-passage record with a different deletion ID', () => {
  const incoming = sample();
  incoming.deletedStudies = [deletedStudyFixture()];
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const local = {
    ...deletedStudyFixture(),
    id: 'local-deleted-genesis-1',
    deletedAt: '2026-11-18T07:00:00.000Z',
    record: { ...deletedStudyFixture().record, observe: 'Local copy to preserve.' }
  };
  const current = sample();
  current.deletedStudies = [local];

  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.deletedStudies.newItems, 0);
  assert.equal(report.deletedStudies.conflicting, 1);
  assert.equal(report.deletedStudies.conflicts[0].id, deletedStudyFixture().id);
  assert.equal(report.deletedStudies.conflicts[0].description, 'Genesis 1');

  const kept = applyWorkspaceArchiveImport(validated, current);
  assert.equal(kept.deletedStudies.length, 1);
  assert.equal(kept.deletedStudies[0].id, local.id);
  assert.equal(kept.deletedStudies[0].record.observe, 'Local copy to preserve.');

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + deletedStudyFixture().id]: 'replace'
  });
  assert.equal(replaced.deletedStudies.length, 1);
  assert.equal(replaced.deletedStudies[0].id, deletedStudyFixture().id);
  assert.equal(replaced.deletedStudies[0].record.observe, 'The opening account identifies God as Creator.');
});

test('deleted-study preflight and merge detect a reused ID that points to a different passage', () => {
  const incoming = sample();
  incoming.deletedStudies = [deletedStudyFixture()];
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const local = { ...deletedStudyFixture(), book: 'John', chapter: 1 };
  const current = sample();
  current.deletedStudies = [local];

  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.deletedStudies.conflicting, 1);
  assert.equal(report.deletedStudies.conflicts[0].id, deletedStudyFixture().id);
  assert.equal(report.deletedStudies.conflicts[0].description, 'Genesis 1');

  const kept = applyWorkspaceArchiveImport(validated, current);
  assert.equal(kept.deletedStudies.length, 1);
  assert.equal(kept.deletedStudies[0].book, 'John');

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + deletedStudyFixture().id]: 'replace'
  });
  assert.equal(replaced.deletedStudies.length, 1);
  assert.equal(replaced.deletedStudies[0].book, 'Genesis');
});

test('replace import preserves a shared deleted-study conflict only once and rejects incompatible Keep/Replace combinations', () => {
  const incoming = sample();
  const original = deletedStudyFixture();
  incoming.deletedStudies = [
    { ...original, book: 'John', chapter: 1 },
    { ...original, id: 'incoming-genesis-copy' }
  ];
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const current = sample();
  current.deletedStudies = [original];

  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.deletedStudies.conflicting, 2);

  const kept = applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + original.id]: 'keep',
    'deletedStudies:incoming-genesis-copy': 'keep'
  }, 'replace');
  assert.deepEqual(kept.deletedStudies, [original]);

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + original.id]: 'replace',
    'deletedStudies:incoming-genesis-copy': 'replace'
  }, 'replace');
  assert.deepEqual(replaced.deletedStudies, incoming.deletedStudies);

  assert.throws(() => applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + original.id]: 'keep',
    'deletedStudies:incoming-genesis-copy': 'replace'
  }, 'replace'), /Keep\/Replace choices conflict/);
  assert.throws(() => applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + original.id]: 'replace',
    'deletedStudies:incoming-genesis-copy': 'keep'
  }, 'replace'), /Keep\/Replace choices conflict/);
});


test('Replace preflight keeps every local trash record in a shared ID-and-passage collision group', () => {
  const base = deletedStudyFixture();
  const secondLocal = {
    ...base,
    id: 'local-john-deleted',
    book: 'John',
    chapter: 1,
    deletedAt: '2026-11-18T06:00:00.000Z'
  };
  const incoming = sample();
  incoming.deletedStudies = [{ ...base, book: 'John', chapter: 1 }];
  const validated = validateWorkspaceArchive(buildWorkspaceArchive(incoming));
  const current = sample();
  current.deletedStudies = [base, secondLocal];

  const report = planWorkspaceArchiveImport(validated, current);
  assert.equal(report.deletedStudies.conflicting, 1);
  assert.equal(report.deletedStudies.conflicts[0].id, base.id);

  const kept = applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + base.id]: 'keep'
  }, 'replace');
  assert.deepEqual(kept.deletedStudies, [base, secondLocal]);

  const replaced = applyWorkspaceArchiveImport(validated, current, {
    ['deletedStudies:' + base.id]: 'replace'
  }, 'replace');
  assert.deepEqual(replaced.deletedStudies, incoming.deletedStudies);
});
