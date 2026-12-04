'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  isDefaultSampleSermon,
  createUniqueSermonId,
  mergeSermons,
  buildUpsertRows,
  buildTombstoneRows,
  listDeletedSermons,
  buildRestoreRows,
  normalizeSourcePacketForDisplay
} = require('../sermon/cloud-sync');

const sample = {
  id: 'sermon-old-seed',
  title: 'Peace in the Storm',
  passage: 'Mark 4:35-41',
  text: 'On that day, when evening had come, he said to them, "Let us go across to the other side." And leaving the crowd, they took him with them in the boat, just as he was...',
  context: 'Mark sets this story right after parables of kingdom growth. Jesus is establishing his authority over cosmic chaos.',
  keywords: 'Galilee storms (seiche waves), "Cared not" (sigh), Peace! Be still! (phimōthi - silence/muzzle).',
  exeSubject: 'Jesus controlling the wind and waves',
  exeComplement: 'reveals his divine identity and power over fear',
  bigIdea: "When storms make you question God's care, trust the divine authority and presence of Jesus.",
  aim: 'To turn panic into worshipful trust during unexpected life trials.',
  outline: [
    { id: 1, reference: 'v. 35-38', statement: 'The Reality of Severe Storms', notes: 'Faith does not exempt believers from life storms.' },
    { id: 2, reference: 'v. 38b-39', statement: 'The Power of Divine Command', notes: 'Jesus commands creation with sovereign ease.' },
    { id: 3, reference: 'v. 40-41', statement: 'The Call to Fear-Replacing Faith', notes: 'The ultimate question: "Who then is this?"' }
  ],
  illustrations: [
    { id: 1, title: 'The Anchor in the Dark', content: 'Metaphor of ships anchoring not to visible waters, but deep seabed.' }
  ],
  appSeekers: 'Jesus offers genuine rest to those drowning in life beyond control.',
  appBelievers: "Examine where fear exposes a lack of trust in God's goodness.",
  appSuffering: 'He may be silent in your boat, but He is never absent.',
  manuscript: '# Peace in the Storm\n\n**Text:** Mark 4:35-41\n\n## Introduction\nWe all encounter storms...'
};

test('recognises only the unchanged built-in sample', () => {
  assert.equal(isDefaultSampleSermon(sample), true);
  assert.equal(isDefaultSampleSermon({ ...sample, bigIdea: 'A revised big idea' }), false);
  assert.equal(isDefaultSampleSermon({ ...sample, inductiveStudySource: { format: 'ibs' } }), false);
});


test('generates a distinct sermon id when creating a new record', () => {
  const existing = [{ id: 'sermon-fixed-id', title: 'Existing sermon' }];
  const id = createUniqueSermonId(existing, { randomUUID: () => 'fixed-id' });
  assert.equal(id, 'sermon-fixed-id-1');

  const rows = buildUpsertRows([
    existing[0],
    { id, title: 'New sermon' }
  ], 'user-1');
  assert.deepEqual(rows.map(row => row.sermon_id), ['sermon-fixed-id', 'sermon-fixed-id-1']);
  assert.equal(rows[1].sermon_data.title, 'New sermon');
});

test('imports local sermons when the cloud vault is empty', () => {
  const merged = mergeSermons([sample], []);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, sample.id);
});

test('does not add the fresh built-in placeholder to an existing cloud vault', () => {
  const cloud = [{
    sermon_id: 'sermon-cloud-1',
    sermon_data: { id: 'sermon-cloud-1', title: 'A saved sermon', passage: 'John 1:1' },
    updated_at: '2026-10-30T10:00:00.000Z',
    deleted_at: null
  }];
  const merged = mergeSermons([sample], cloud);
  assert.deepEqual(merged.map(item => item.id), ['sermon-cloud-1']);
});

test('uses the newest copy when local and cloud records have the same id', () => {
  const local = [{ id: 's1', title: 'Local newer', updated_at: '2026-10-30T12:00:00.000Z' }];
  const cloud = [{
    sermon_id: 's1',
    sermon_data: { id: 's1', title: 'Cloud older' },
    updated_at: '2026-10-30T11:00:00.000Z'
  }];
  assert.equal(mergeSermons(local, cloud)[0].title, 'Local newer');
});

test('a cloud deletion tombstone prevents an old local copy returning', () => {
  const local = [{ id: 's1', title: 'Old local copy', updated_at: '2026-10-30T12:00:00.000Z' }];
  const cloud = [{ sermon_id: 's1', sermon_data: { id: 's1' }, deleted_at: '2026-10-30T13:00:00.000Z' }];
  assert.deepEqual(mergeSermons(local, cloud), []);
});

test('builds per-user upsert and deletion rows', () => {
  const upserts = buildUpsertRows([{ id: 's1', title: 'Sermon' }], 'user-1');
  assert.equal(upserts[0].user_id, 'user-1');
  assert.equal(upserts[0].sermon_id, 's1');
  assert.equal(upserts[0].deleted_at, null);

  const tombstones = buildTombstoneRows([{ sermon_id: 's1', sermon_data: { title: 'Sermon' } }], 'user-1', '2026-10-30T13:00:00.000Z');
  assert.equal(tombstones[0].user_id, 'user-1');
  assert.equal(tombstones[0].sermon_id, 's1');
  assert.equal(tombstones[0].deleted_at, '2026-10-30T13:00:00.000Z');
});

test('lists deleted sermons with their complete retained cloud payload', () => {
  const rows = [
    {
      sermon_id: 'old',
      sermon_data: { id: 'old', title: 'Older deleted sermon', manuscript: 'Older content' },
      updated_at: '2026-10-30T10:00:00.000Z',
      deleted_at: '2026-10-30T11:00:00.000Z'
    },
    {
      sermon_id: 'live',
      sermon_data: { id: 'live', title: 'Active sermon' },
      updated_at: '2026-10-30T12:00:00.000Z',
      deleted_at: null
    },
    {
      sermon_id: 'new',
      sermon_data: { id: 'new', title: 'Newer deleted sermon', manuscript: 'Full saved manuscript' },
      updated_at: '2026-10-30T13:00:00.000Z',
      deleted_at: '2026-10-30T14:00:00.000Z'
    }
  ];

  const deleted = listDeletedSermons(rows);
  assert.deepEqual(deleted.map(item => item.id), ['new', 'old']);
  assert.equal(deleted[0].manuscript, 'Full saved manuscript');
  assert.equal(deleted[0].deleted_at, '2026-10-30T14:00:00.000Z');
});

test('restores a deleted sermon with the same id and complete content', () => {
  const deleted = listDeletedSermons([{
    sermon_id: 's1',
    sermon_data: {
      id: 's1',
      title: 'Restorable sermon',
      passage: 'Genesis 1:1–5',
      bigIdea: 'God creates by His word.',
      manuscript: 'Full manuscript content',
      inductiveStudySource: { sections: { observe: 'Observation', doctrine: 'Doctrine' } }
    },
    updated_at: '2026-10-30T10:00:00.000Z',
    deleted_at: '2026-10-30T11:00:00.000Z'
  }]);
  const rows = buildRestoreRows(deleted, 'user-1', '2026-10-30T12:00:00.000Z');

  assert.equal(rows.length, 1);
  assert.equal(rows[0].user_id, 'user-1');
  assert.equal(rows[0].sermon_id, 's1');
  assert.equal(rows[0].updated_at, '2026-10-30T12:00:00.000Z');
  assert.equal(rows[0].deleted_at, null);
  assert.equal(rows[0].sermon_data.id, 's1');
  assert.equal(rows[0].sermon_data.manuscript, 'Full manuscript content');
  assert.deepEqual(rows[0].sermon_data.inductiveStudySource.sections, {
    observe: 'Observation',
    doctrine: 'Doctrine'
  });
  assert.equal(Object.hasOwn(rows[0].sermon_data, 'deleted_at'), false);
  assert.equal(mergeSermons([], rows)[0].id, 's1');
});

test('renders legacy IBS source packets with missing optional collections safely', () => {
  const packet = normalizeSourcePacketForDisplay({
    sermonPassage: 'Romans 2',
    translation: 'KJV',
    sections: { observe: 'Existing observation notes', interpret: 'Existing interpretation notes' },
    passageOutline: { title: 'Romans 2' },
    verseMaps: { '1': { verseText: 'Therefore...' } }
  });

  assert.equal(packet.sections.observe, 'Existing observation notes');
  assert.equal(packet.sections.interpret, 'Existing interpretation notes');
  assert.equal(packet.sections.doctrine, '');
  assert.deepEqual(packet.passageOutline.sections, []);
  assert.deepEqual(packet.scriptureMarkups, []);
  assert.deepEqual(packet.customCrossReferences, []);
  assert.deepEqual(packet.relatedPassages, []);
  assert.deepEqual(packet.standardCrossReferences.entries, []);
  assert.deepEqual(packet.selectedVerses, []);
});

test('filters malformed optional related-passage verse collections', () => {
  const packet = normalizeSourcePacketForDisplay({
    relatedPassages: [
      { reference: 'Ephesians 2:12', verses: 'not-an-array' },
      null,
      { reference: 'Romans 2:14', verses: [{ number: 14, text: 'For...' }, null] }
    ]
  });

  assert.equal(packet.relatedPassages.length, 2);
  assert.deepEqual(packet.relatedPassages[0].verses, []);
  assert.deepEqual(packet.relatedPassages[1].verses, [{ number: 14, text: 'For...' }]);
});


test('exposes cloud-backed Recently Deleted recovery in Kerygma', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'sermon', 'index.html'), 'utf8');
  assert.match(html, /id="kerygma-recently-deleted-btn"/);
  assert.match(html, /id="kerygma-recently-deleted-modal"/);
  assert.match(html, /listDeletedSermons\(cloudRows \|\| \[\]\)/);
  assert.match(html, /buildRestoreRows\(\[deleted\], this\.cloudUserId/);
  assert.match(html, /requestAzureSqlSermonStorage\(rows, session\.access_token\)/);
  assert.match(html, /deletedSermons = this\.deletedSermons\.filter/);
  assert.match(html, /Sermon restored successfully\./);
});


test('Kerygma creates distinct sermons and permits moving the sole sermon to Recently Deleted', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'sermon', 'index.html'), 'utf8');
  assert.match(html, /createUniqueSermonId\(this\.sermons\)/);
  assert.match(html, /id="sermon-new-button"/);
  assert.match(html, /Create a new sermon/);
  assert.match(html, /createBlankSermonRecord\(\)/);
  assert.match(html, /if \(!this\.sermons\.length\)[\s\S]*?createBlankSermonRecord\(\)/);
  assert.match(html, /confirm\([\s\S]*?Recently Deleted/);
  assert.doesNotMatch(html, /this\.sermons\.length <= 1\) return/);
  assert.doesNotMatch(html, /this\.sermons\.length > 1 \?/);
  assert.match(html, /<span>Delete<\/span>/);
  assert.match(html, /bg-red-50[\s\S]*?text-red-700/);
});

test('loads the Kerygma cloud helper with a versioned, non-cacheable URL', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'sermon', 'index.html'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  assert.ok(html.includes('src="/sermon/cloud-sync.js?v=kerygma-recovery-20261204b"'));
  assert.ok(server.includes("'manifest.webmanifest', 'cloud-sync.js'"));
});
