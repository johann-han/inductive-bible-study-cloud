import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStudySyncPlan, changedCloudStudyKeys, requestStudyRows, saveStudyRowsInBatches } from './cloud-study-storage.mjs';
import { cloudRowToStudyRecord, studyRecordToCloudRow } from './study-records.mjs';
import { PREVIEW_DRAFTS_STORAGE_KEY, readPreviewDrafts, writePreviewDrafts } from './bible.mjs';

const owner = '9288ffb5-f08f-441f-92b4-2730e2d5d8f9';
const notes = {
  observe: 'Observe the passage.',
  interpret: 'Interpret the passage.',
  doctrine: 'Doctrine from the passage.',
  apply: 'Respond faithfully.',
  activeStage: 'doctrine'
};
function cloudRow(overrides = {}) {
  return studyRecordToCloudRow({
    book: 'Obadiah',
    chapter: 1,
    sections: {
      observe: notes.observe,
      interpret: notes.interpret,
      doctrine: notes.doctrine,
      apply: notes.apply
    },
    activeSection: 'doctrine',
    updatedAt: '2026-12-04T10:00:00.000Z'
  }, owner);
}
function localDraft(overrides = {}) {
  return { ...notes, updatedAt: '2026-12-04T10:00:00.000Z', ...overrides };
}

test('detects changed and newly added cloud studies without treating unchanged rows as updates', () => {
  const unchanged = cloudRow();
  const updated = cloudRow();
  updated.sections.observe = 'Changed in another browser.';
  updated.updated_at = '2026-12-19T12:00:00.000Z';
  const added = cloudRow();
  added.book = 'Genesis';
  added.chapter = 1;

  assert.deepEqual(
    changedCloudStudyKeys([unchanged], [unchanged, updated, added]),
    ['Obadiah|1', 'Genesis|1']
  );
});

test('plans a local-only study for upload with all four stages and Doctrine marker', () => {
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': localDraft({ updatedAt: null }) },
    cloudRows: [],
    now: '2026-12-04T12:00:00.000Z'
  });
  assert.equal(plan.conflicts.length, 0);
  assert.equal(plan.rows.length, 1);
  assert.deepEqual(plan.rows[0].sections.observe, notes.observe);
  assert.deepEqual(plan.rows[0].sections.interpret, notes.interpret);
  assert.deepEqual(plan.rows[0].sections.doctrine, notes.doctrine);
  assert.deepEqual(plan.rows[0].sections.apply, notes.apply);
  assert.equal(plan.rows[0].active_section, 'interpret');
  assert.equal(plan.rows[0].sections._activeStage, 'doctrine');
  assert.equal(plan.rows[0].sections._activeStageUpdatedAt, plan.rows[0].updated_at);
  assert.equal(plan.drafts['Obadiah|1'].updatedAt, '2026-12-04T12:00:00.000Z');
});

test('selected study-focus verses round-trip through the authenticated cloud study record', () => {
  const focus = [10, 11, 13, 14, 15, 17];
  const row = studyRecordToCloudRow({
    book: 'Romans',
    chapter: 10,
    sections: { observe: 'Observe the text.', interpret: '', doctrine: '', apply: '' },
    activeSection: 'observe',
    studyVerseNumbers: focus
  }, owner);
  assert.deepEqual(row.sections._studyVerseNumbers, focus);
  const restored = cloudRowToStudyRecord(row);
  assert.deepEqual(restored.studyVerseNumbers, focus);
});

test('imports a cloud-only study and retains unrecognised cloud metadata', () => {
  const row = cloudRow();
  row.sections._futureResearchField = { retained: true };
  const plan = buildStudySyncPlan({ userId: owner, localDrafts: {}, cloudRows: [row] });
  assert.equal(plan.conflicts.length, 0);
  assert.equal(plan.summary.mergedActive, 1);
  assert.equal(plan.drafts['Obadiah|1'].observe, notes.observe);
  assert.deepEqual(plan.drafts['Obadiah|1'].cloudMetadata.cloudSectionExtras._futureResearchField, { retained: true });
  assert.deepEqual(plan.rows[0].sections._futureResearchField, { retained: true });
});

test('blocks different local and cloud content when local has no trustworthy timestamp', () => {
  const local = localDraft({ observe: 'Local unsynchronised observation.', updatedAt: null });
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [cloudRow()]
  });
  assert.equal(plan.conflicts.length, 1);
  assert.match(plan.conflicts[0].reason, /No data was changed/);
  assert.equal(plan.rows.length, 0);
});

test('reports which study fields differ when equal timestamps prevent a safe automatic merge', () => {
  const local = localDraft({
    observe: 'Local observation variant.',
    activeStage: 'interpret',
    updatedAt: '2026-12-04T10:00:00.000Z'
  });
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [cloudRow()]
  });
  assert.equal(plan.conflicts.length, 1);
  assert.deepEqual(plan.conflicts[0].differences.stageDifferences, ['observe']);
  assert.equal(plan.conflicts[0].differences.activeStageDifferent, true);
  assert.deepEqual(plan.conflicts[0].differences.metadataDifferences, []);
  assert.equal(plan.conflicts[0].localUpdatedAt, plan.conflicts[0].cloudUpdatedAt);
  assert.equal(plan.rows.length, 0);
});

test('merges distinct local and cloud version-history snapshots when the four study stages match', () => {
  const first = {
    id: 'history-cloud-1',
    savedAt: '2026-12-03T09:00:00.000Z',
    activeStage: 'observe',
    sections: { observe: 'Older observation.', interpret: 'Older interpretation.', doctrine: 'Older doctrine.', apply: 'Older application.' }
  };
  const second = {
    id: 'history-local-2',
    savedAt: '2026-12-04T09:00:00.000Z',
    activeStage: 'observe',
    sections: { observe: 'Another saved observation.', interpret: 'Older interpretation.', doctrine: 'Older doctrine.', apply: 'Older application.' }
  };
  const remote = cloudRow();
  remote.sections._versionHistory = [first];
  const local = localDraft({
    cloudMetadata: { versionHistory: [second] }
  });
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [remote]
  });
  assert.equal(plan.conflicts.length, 0);
  assert.equal(plan.rows.length, 1);
  assert.deepEqual(
    plan.rows[0].sections._versionHistory.map(item => item.id),
    ['history-local-2', 'history-cloud-1']
  );
  assert.deepEqual(
    plan.drafts['Obadiah|1'].versionHistory.map(item => item.id),
    ['history-local-2', 'history-cloud-1']
  );
  assert.equal(plan.decisions[0].source, 'combined');
  assert.equal(plan.decisions[0].label, 'Version histories combined');
  assert.equal(plan.decisions[0].source, 'combined');
  assert.equal(plan.decisions[0].label, 'Version histories combined');
});

test('blocks duplicate version-history IDs when the snapshots have different content', () => {
  const remote = cloudRow();
  remote.sections._versionHistory = [{
    id: 'same-history-id',
    savedAt: '2026-12-03T09:00:00.000Z',
    activeStage: 'observe',
    sections: { observe: 'Cloud snapshot.', interpret: '', doctrine: '', apply: '' }
  }];
  const local = localDraft({
    cloudMetadata: {
      versionHistory: [{
        id: 'same-history-id',
        savedAt: '2026-12-03T09:00:00.000Z',
        activeStage: 'observe',
        sections: { observe: 'Different local snapshot.', interpret: '', doctrine: '', apply: '' }
      }]
    }
  });
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [remote]
  });
  assert.equal(plan.conflicts.length, 1);
  assert.match(plan.conflicts[0].reason, /reuse an ID for different snapshots/);
  assert.deepEqual(plan.conflicts[0].differences.conflictingVersionHistoryIds, ['same-history-id']);
  assert.equal(plan.conflicts[0].canResolve, true);
  assert.equal(plan.conflicts[0].resolutionKey, 'Obadiah|1');
  assert.equal(plan.conflicts[0].differences.versionHistoryConflicts[0].local.sections.observe, 'Different local snapshot.');
  assert.equal(plan.conflicts[0].differences.versionHistoryConflicts[0].cloud.sections.observe, 'Cloud snapshot.');
  assert.equal(plan.rows.length, 0);
});

test('selects the newer local revision when both copies have explicit timestamps', () => {
  const local = localDraft({
    observe: 'The latest local observation.',
    updatedAt: '2026-12-04T12:00:00.000Z'
  });
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [cloudRow()]
  });
  assert.equal(plan.conflicts.length, 0);
  assert.equal(plan.rows[0].sections.observe, 'The latest local observation.');
  assert.equal(plan.rows[0].updated_at, '2026-12-04T12:00:00.000Z');
});

test('describes the exact source selected for each planned study row', () => {
  const local = localDraft({
    observe: 'The latest local observation.',
    updatedAt: '2026-12-04T12:00:00.000Z'
  });
  const cloudOnly = cloudRow();
  cloudOnly.book = 'Micah';
  cloudOnly.chapter = 6;
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: {
      'Obadiah|1': local,
      'Genesis|1': localDraft({ updatedAt: '2026-12-04T09:00:00.000Z' })
    },
    cloudRows: [cloudRow(), cloudOnly],
    conflictResolutions: { 'Obadiah|1': 'local' },
    preserveDistinctMetadata: true
  });
  assert.equal(plan.decisions.length, 3);
  const byKey = Object.fromEntries(plan.decisions.map(item => [item.key, item]));
  assert.equal(byKey['Genesis|1'].source, 'browser');
  assert.equal(byKey['Micah|6'].source, 'cloud');
  assert.equal(byKey['Obadiah|1'].source, 'browser');
  assert.match(byKey['Obadiah|1'].label, /Browser notes selected/);
  assert.deepEqual(byKey['Obadiah|1'].differences.stageDifferences, ['observe']);
  assert.equal(plan.rows.length, 3);
});


test('keeps differing Observation notes for review while combining unique history, focus verses and visual markups', () => {
  const cloudHistory = {
    id: 'history-cloud',
    savedAt: '2026-12-04T09:00:00.000Z',
    activeStage: 'observe',
    sections: { observe: 'Cloud snapshot.', interpret: '', doctrine: '', apply: '' }
  };
  const localHistory = {
    id: 'history-browser',
    savedAt: '2026-12-04T11:00:00.000Z',
    activeStage: 'observe',
    sections: { observe: 'Browser snapshot.', interpret: '', doctrine: '', apply: '' }
  };
  const cloudMarkup = { id: 'visual-cloud', title: 'Cloud drawing', savedAt: '2026-12-04T09:00:00.000Z' };
  const localMarkup = { id: 'visual-browser', title: 'Browser drawing', savedAt: '2026-12-04T11:00:00.000Z' };
  const remote = cloudRow();
  remote.updated_at = '2026-12-04T10:00:00.000Z';
  remote.sections._versionHistory = [cloudHistory];
  remote.sections._studyVerseNumbers = [21, 22];
  remote.sections._visualMarkups = [cloudMarkup];
  remote.sections._scriptureMarkups = { '1 Corinthians|9': { '21': ['key-word'] } };
  const local = localDraft({
    observe: 'The browser Observation notes.',
    updatedAt: '2026-12-04T12:00:00.000Z',
    studyVerseNumbers: [20, 21],
    cloudMetadata: {
      versionHistory: [localHistory],
      visualMarkups: [localMarkup],
      scriptureMarkups: { '1 Corinthians|9': { '20': ['promise'] } }
    }
  });
  const options = {
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [remote],
    preserveDistinctMetadata: true
  };

  const preview = buildStudySyncPlan(options);
  assert.equal(preview.conflicts.length, 1);
  assert.equal(preview.rows.length, 0);
  assert.deepEqual(preview.conflicts[0].differences.stageDifferences, ['observe']);
  assert.equal(preview.conflicts[0].differences.stageContentDifferences[0].local, 'The browser Observation notes.');
  assert.equal(preview.conflicts[0].differences.stageContentDifferences[0].cloud, notes.observe);
  assert.deepEqual(preview.conflicts[0].differences.versionHistory.localOnlyCount, 1);
  assert.deepEqual(preview.conflicts[0].differences.versionHistory.cloudOnlyCount, 1);

  const resolved = buildStudySyncPlan({
    ...options,
    conflictResolutions: { 'Obadiah|1': 'local' },
    now: '2026-12-04T12:05:00.000Z'
  });
  assert.equal(resolved.conflicts.length, 0);
  assert.equal(resolved.rows[0].sections.observe, 'The browser Observation notes.');
  assert.deepEqual(resolved.rows[0].sections._versionHistory.map(item => item.id).sort(), ['history-browser', 'history-cloud']);
  assert.deepEqual(resolved.rows[0].sections._studyVerseNumbers, [20, 21, 22]);
  assert.deepEqual(resolved.rows[0].sections._visualMarkups.map(item => item.id).sort(), ['visual-browser', 'visual-cloud']);
  assert.deepEqual(resolved.rows[0].sections._scriptureMarkups['1 Corinthians|9']['20'], ['promise']);
  assert.deepEqual(resolved.rows[0].sections._scriptureMarkups['1 Corinthians|9']['21'], ['key-word']);
});

test('combines compatible metadata automatically when study-note text matches', () => {
  const remote = cloudRow();
  remote.sections._studyVerseNumbers = [22, 23];
  remote.sections._visualMarkups = [{ id: 'visual-cloud', title: 'Cloud drawing', savedAt: '2026-12-04T09:00:00.000Z' }];
  const local = localDraft({
    studyVerseNumbers: [20, 22],
    cloudMetadata: {
      visualMarkups: [{ id: 'visual-browser', title: 'Browser drawing', savedAt: '2026-12-04T11:00:00.000Z' }]
    }
  });
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [remote],
    preserveDistinctMetadata: true
  });
  assert.equal(plan.conflicts.length, 0);
  assert.deepEqual(plan.rows[0].sections._studyVerseNumbers, [20, 22, 23]);
  assert.deepEqual(plan.rows[0].sections._visualMarkups.map(item => item.id).sort(), ['visual-browser', 'visual-cloud']);
  assert.equal(plan.decisions[0].source, 'combined');
});

test('requires a choice for duplicate visual markup IDs and keeps unique drawings from both copies', () => {
  const remote = cloudRow();
  remote.sections._visualMarkups = [
    { id: 'same-drawing', title: 'Cloud version', savedAt: '2026-12-04T09:00:00.000Z' },
    { id: 'cloud-only', title: 'Cloud-only drawing', savedAt: '2026-12-04T09:00:00.000Z' }
  ];
  const local = localDraft({
    updatedAt: '2026-12-04T12:00:00.000Z',
    cloudMetadata: {
      visualMarkups: [
        { id: 'same-drawing', title: 'Browser version', savedAt: '2026-12-04T11:00:00.000Z' },
        { id: 'browser-only', title: 'Browser-only drawing', savedAt: '2026-12-04T11:00:00.000Z' }
      ]
    }
  });
  const options = { userId: owner, localDrafts: { 'Obadiah|1': local }, cloudRows: [remote], preserveDistinctMetadata: true };
  const preview = buildStudySyncPlan(options);
  assert.equal(preview.conflicts.length, 1);
  assert.deepEqual(preview.conflicts[0].differences.conflictingVisualMarkupIds, ['same-drawing']);
  const resolved = buildStudySyncPlan({ ...options, conflictResolutions: { 'Obadiah|1': 'local' } });
  assert.equal(resolved.conflicts.length, 0);
  assert.deepEqual(
    Object.fromEntries(resolved.rows[0].sections._visualMarkups.map(item => [item.id, item.title])),
    {
      'same-drawing': 'Browser version',
      'cloud-only': 'Cloud-only drawing',
      'browser-only': 'Browser-only drawing'
    }
  );
});

test('imports cloud soft deletions into the local Recently Deleted store without losing stage content', () => {
  const row = cloudRow({ deleted_at: '2026-12-04T11:00:00.000Z' });
  row.deleted_at = '2026-12-04T11:00:00.000Z';
  const plan = buildStudySyncPlan({ userId: owner, localDrafts: {}, cloudRows: [row] });
  assert.equal(plan.conflicts.length, 0);
  assert.equal(plan.drafts['Obadiah|1'], undefined);
  assert.equal(plan.deletedStudies.length, 1);
  assert.equal(plan.deletedStudies[0].book, 'Obadiah');
  assert.equal(plan.deletedStudies[0].record.observe, notes.observe);
  assert.equal(plan.deletedStudies[0].record.interpret, notes.interpret);
  assert.equal(plan.deletedStudies[0].record.doctrine, notes.doctrine);
  assert.equal(plan.deletedStudies[0].record.apply, notes.apply);
  assert.equal(plan.rows[0].deleted_at, '2026-12-04T11:00:00.000Z');
});

test('a newer local tombstone wins over an older active cloud row', () => {
  const deleted = {
    id: 'deleted-obadiah',
    book: 'Obadiah',
    chapter: 1,
    deletedAt: '2026-12-04T12:00:00.000Z',
    record: { ...notes, updatedAt: '2026-12-04T10:00:00.000Z' }
  };
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: {},
    localDeletedStudies: [deleted],
    cloudRows: [cloudRow()]
  });
  assert.equal(plan.conflicts.length, 0);
  assert.equal(plan.drafts['Obadiah|1'], undefined);
  assert.equal(plan.deletedStudies.length, 1);
  assert.equal(plan.rows[0].deleted_at, deleted.deletedAt);
  assert.equal(plan.rows[0].sections.observe, notes.observe);
});

test('requires an authenticated access token and sends it only as a bearer header', async () => {
  await assert.rejects(() => requestStudyRows({}), /signed-in preview/);
  let captured;
  const result = await requestStudyRows({
    accessToken: 'preview-access-token',
    fetcher: async (url, options) => {
      captured = { url, options };
      return { ok: true, json: async () => ({ rows: [cloudRow()] }) };
    }
  });
  assert.equal(captured.url, '/api/storage/studies');
  assert.equal(captured.options.headers.Authorization, 'Bearer preview-access-token');
  assert.equal(captured.options.method, 'GET');
  assert.equal(result.rows.length, 1);
});

test('saves cloud rows in bounded batches', async () => {
  const batches = [];
  const rows = Array.from({ length: 405 }, (_, index) => ({ book: 'Test', chapter: index + 1 }));
  const result = await saveStudyRowsInBatches({
    accessToken: 'preview-access-token',
    rows,
    fetcher: async (_url, options) => {
      const count = JSON.parse(options.body).rows.length;
      batches.push(count);
      return { ok: true, json: async () => ({ ok: true, saved: count }) };
    }
  });
  assert.deepEqual(batches, [200, 200, 5]);
  assert.equal(result.saved, 405);
});


test('browser draft storage retains cloud timestamps and extension metadata across reloads', () => {
  const values = new Map();
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
  const draft = localDraft({
    updatedAt: '2026-12-04T13:00:00.000Z',
    cloudMetadata: {
      cloudSectionExtras: { futureField: { preserve: 'yes' } },
      scriptureMarkups: [{ id: 'markup-1', verse: 2 }]
    }
  });
  assert.equal(writePreviewDrafts({ 'Obadiah|1': draft }, storage), true);
  assert.ok(values.has(PREVIEW_DRAFTS_STORAGE_KEY));
  const restored = readPreviewDrafts(storage)['Obadiah|1'];
  assert.equal(restored.updatedAt, draft.updatedAt);
  assert.deepEqual(restored.cloudMetadata, draft.cloudMetadata);
});


test('lets the user explicitly keep the local copy when equal revision timestamps conflict', () => {
  const local = localDraft({
    observe: 'The browser copy chosen by the user.',
    updatedAt: '2026-12-04T10:00:00.000Z'
  });
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [cloudRow()],
    conflictResolutions: { 'Obadiah|1': 'local' }
  });
  assert.equal(plan.conflicts.length, 0);
  assert.equal(plan.rows.length, 1);
  assert.equal(plan.rows[0].sections.observe, 'The browser copy chosen by the user.');
  assert.equal(plan.drafts['Obadiah|1'].observe, 'The browser copy chosen by the user.');
});

test('lets the user explicitly keep the cloud copy when equal revision timestamps conflict', () => {
  const local = localDraft({
    observe: 'The stale browser variant.',
    updatedAt: '2026-12-04T10:00:00.000Z'
  });
  const plan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [cloudRow()],
    conflictResolutions: { 'Obadiah|1': 'cloud' }
  });
  assert.equal(plan.conflicts.length, 0);
  assert.equal(plan.rows.length, 1);
  assert.equal(plan.rows[0].sections.observe, notes.observe);
  assert.equal(plan.drafts['Obadiah|1'].observe, notes.observe);
});

test('explicit copy selection resolves conflicting version-history IDs without mixing snapshots', () => {
  const remote = cloudRow();
  remote.sections._versionHistory = [{
    id: 'same-history-id',
    savedAt: '2026-12-03T09:00:00.000Z',
    activeStage: 'observe',
    sections: { observe: 'Cloud snapshot.', interpret: '', doctrine: '', apply: '' }
  }];
  const local = localDraft({
    cloudMetadata: {
      versionHistory: [{
        id: 'same-history-id',
        savedAt: '2026-12-03T09:00:00.000Z',
        activeStage: 'observe',
        sections: { observe: 'Local snapshot.', interpret: '', doctrine: '', apply: '' }
      }]
    }
  });
  const localPlan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [remote],
    conflictResolutions: { 'Obadiah|1': 'local' }
  });
  const cloudPlan = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [remote],
    conflictResolutions: { 'Obadiah|1': 'cloud' }
  });
  assert.equal(localPlan.conflicts.length, 0);
  assert.equal(cloudPlan.conflicts.length, 0);
  assert.equal(localPlan.rows[0].sections._versionHistory[0].sections.observe, 'Local snapshot.');
  assert.equal(cloudPlan.rows[0].sections._versionHistory[0].sections.observe, 'Cloud snapshot.');
});

test('explicit conflict choices preserve the chosen active or deleted state', () => {
  const local = localDraft({ updatedAt: '2026-12-04T10:00:00.000Z' });
  const deletedCloud = cloudRow({ deleted_at: '2026-12-04T10:00:00.000Z' });
  deletedCloud.deleted_at = '2026-12-04T10:00:00.000Z';
  const keepLocal = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [deletedCloud],
    conflictResolutions: { 'Obadiah|1': 'local' }
  });
  const keepCloud = buildStudySyncPlan({
    userId: owner,
    localDrafts: { 'Obadiah|1': local },
    cloudRows: [deletedCloud],
    conflictResolutions: { 'Obadiah|1': 'cloud' }
  });
  assert.equal(keepLocal.conflicts.length, 0);
  assert.ok(keepLocal.drafts['Obadiah|1']);
  assert.equal(keepLocal.deletedStudies.length, 0);
  assert.equal(keepCloud.conflicts.length, 0);
  assert.equal(keepCloud.drafts['Obadiah|1'], undefined);
  assert.equal(keepCloud.deletedStudies.length, 1);
});
