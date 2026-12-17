import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStudySyncPlan } from '../next-app/src/lib/cloud-study-storage.mjs';
import { studyRecordToCloudRow } from '../next-app/src/lib/study-records.mjs';

const USER_ID = '7af0d51a-6f26-43f2-a6fc-2e6a4db7ad1d';
const FOCUS = [6, 7, 8];
const BOOK = 'Micah';
const CHAPTER = 6;

function cloudRow({ updatedAt, studyVerseNumbers } = {}) {
  return studyRecordToCloudRow({
    book: BOOK,
    chapter: CHAPTER,
    sections: { observe: 'Observation notes.', interpret: '', doctrine: '', apply: '' },
    activeSection: 'observe',
    updatedAt,
    ...(Array.isArray(studyVerseNumbers) ? { studyVerseNumbers } : {})
  }, USER_ID);
}

function localDraft({ updatedAt, studyVerseNumbers, cloudMetadata } = {}) {
  return {
    observe: 'Observation notes.',
    interpret: '',
    doctrine: '',
    apply: '',
    activeStage: 'observe',
    updatedAt,
    ...(Array.isArray(studyVerseNumbers) ? { studyVerseNumbers } : {}),
    ...(cloudMetadata ? { cloudMetadata } : {})
  };
}

test('cloud sync keeps local Micah 6:6–8 focus in the top-level Active Study draft', () => {
  const plan = buildStudySyncPlan({
    userId: USER_ID,
    localDrafts: { [BOOK + '|' + CHAPTER]: localDraft({
      updatedAt: '2026-12-17T11:00:00.000Z',
      studyVerseNumbers: FOCUS
    }) },
    cloudRows: [cloudRow({ updatedAt: '2026-12-17T10:00:00.000Z' })],
    now: '2026-12-17T11:01:00.000Z'
  });
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.drafts[BOOK + '|' + CHAPTER].studyVerseNumbers, FOCUS);
  assert.equal(plan.drafts[BOOK + '|' + CHAPTER].cloudMetadata?.studyVerseNumbers, undefined);
  assert.deepEqual(plan.rows[0].sections._studyVerseNumbers, FOCUS);
});

test('cloud sync restores the saved Micah 6:6–8 focus to the top-level Active Study draft', () => {
  const plan = buildStudySyncPlan({
    userId: USER_ID,
    localDrafts: { [BOOK + '|' + CHAPTER]: localDraft({ updatedAt: '2026-12-17T10:00:00.000Z' }) },
    cloudRows: [cloudRow({
      updatedAt: '2026-12-17T11:00:00.000Z',
      studyVerseNumbers: FOCUS
    })],
    now: '2026-12-17T11:01:00.000Z'
  });
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.drafts[BOOK + '|' + CHAPTER].studyVerseNumbers, FOCUS);
  assert.equal(plan.drafts[BOOK + '|' + CHAPTER].cloudMetadata?.studyVerseNumbers, undefined);
  assert.deepEqual(plan.rows[0].sections._studyVerseNumbers, FOCUS);
});

test('sync migrates an earlier nested cloudMetadata study focus to the first-class draft field', () => {
  const plan = buildStudySyncPlan({
    userId: USER_ID,
    localDrafts: {
      [BOOK + '|' + CHAPTER]: localDraft({
        updatedAt: '2026-12-17T11:00:00.000Z',
        cloudMetadata: { studyVerseNumbers: FOCUS }
      })
    },
    cloudRows: [cloudRow({ updatedAt: '2026-12-17T10:00:00.000Z' })],
    now: '2026-12-17T11:01:00.000Z'
  });
  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.drafts[BOOK + '|' + CHAPTER].studyVerseNumbers, FOCUS);
  assert.equal(plan.drafts[BOOK + '|' + CHAPTER].cloudMetadata?.studyVerseNumbers, undefined);
  assert.deepEqual(plan.rows[0].sections._studyVerseNumbers, FOCUS);
});
