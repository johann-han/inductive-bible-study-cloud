import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStudySyncPlan } from '../next-app/src/lib/cloud-study-storage.mjs';
import { studyRecordToCloudRow } from '../next-app/src/lib/study-records.mjs';

const USER_ID = 'c2c3f02d-0b3c-4e50-94b1-8e50ebc1e099';
const FOCUS = [6, 7, 8];
const BOOK = 'Micah';
const CHAPTER = 6;

function cloudRow({ updatedAt, studyVerseNumbers } = {}) {
  return studyRecordToCloudRow({
    book: BOOK,
    chapter: CHAPTER,
    sections: {
      observe: 'The LORD calls His people to account.',
      interpret: '',
      doctrine: '',
      apply: ''
    },
    activeSection: 'observe',
    updatedAt,
    ...(Array.isArray(studyVerseNumbers) ? { studyVerseNumbers } : {})
  }, USER_ID);
}

function localDraft({ updatedAt, studyVerseNumbers } = {}) {
  return {
    observe: 'The LORD calls His people to account.',
    interpret: '',
    doctrine: '',
    apply: '',
    activeStage: 'observe',
    updatedAt,
    ...(Array.isArray(studyVerseNumbers) ? { studyVerseNumbers } : {})
  };
}

test('automatic sync keeps the local selected verse range in the top-level Active Study draft', () => {
  const plan = buildStudySyncPlan({
    userId: USER_ID,
    localDrafts: {
      [BOOK + '|' + CHAPTER]: localDraft({
        updatedAt: '2026-12-17T11:00:00.000Z',
        studyVerseNumbers: FOCUS
      })
    },
    cloudRows: [cloudRow({ updatedAt: '2026-12-17T10:00:00.000Z' })],
    now: '2026-12-17T11:01:00.000Z'
  });

  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.drafts[BOOK + '|' + CHAPTER].studyVerseNumbers, FOCUS);
  assert.deepEqual(plan.drafts[BOOK + '|' + CHAPTER].cloudMetadata.studyVerseNumbers, FOCUS);
  assert.deepEqual(plan.rows[0].sections._studyVerseNumbers, FOCUS);
});

test('automatic sync restores the cloud verse range to the top-level Active Study draft', () => {
  const plan = buildStudySyncPlan({
    userId: USER_ID,
    localDrafts: {
      [BOOK + '|' + CHAPTER]: localDraft({
        updatedAt: '2026-12-17T10:00:00.000Z'
      })
    },
    cloudRows: [cloudRow({
      updatedAt: '2026-12-17T11:00:00.000Z',
      studyVerseNumbers: FOCUS
    })],
    now: '2026-12-17T11:01:00.000Z'
  });

  assert.deepEqual(plan.conflicts, []);
  assert.deepEqual(plan.drafts[BOOK + '|' + CHAPTER].studyVerseNumbers, FOCUS);
  assert.deepEqual(plan.drafts[BOOK + '|' + CHAPTER].cloudMetadata.studyVerseNumbers, FOCUS);
  assert.deepEqual(plan.rows[0].sections._studyVerseNumbers, FOCUS);
});
