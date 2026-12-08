import test from 'node:test';
import assert from 'node:assert/strict';
import { getWorkspaceStorageCopy } from '../next-app/src/lib/workspace-storage-copy.mjs';

test('production Supabase workspace copy identifies the actual production database', () => {
  const copy = getWorkspaceStorageCopy('supabase', true);
  assert.equal(copy.sectionTitle, 'Cloud-linked studies');
  assert.equal(copy.studyCardLabel, 'SUPABASE CLOUD STUDY');
  assert.match(copy.sectionDescription, /production Supabase database/);
  assert.match(copy.dashboardNote, /production Supabase database/);
  assert.doesNotMatch(copy.dashboardNote, /Azure SQL|evaluation database|production Study Library remains separate/);
});

test('isolated Azure SQL evaluation copy identifies the correct test database', () => {
  const copy = getWorkspaceStorageCopy('azure_sql', true);
  assert.equal(copy.studyCardLabel, 'AZURE SQL TEST STUDY');
  assert.match(copy.sectionDescription, /isolated Azure SQL evaluation database/);
  assert.match(copy.dashboardNote, /separate from the production Supabase database/);
  assert.doesNotMatch(copy.dashboardNote, /production Supabase database and cached/);
});

test('unbound workspace copy does not claim cloud synchronisation', () => {
  const copy = getWorkspaceStorageCopy('supabase', false);
  assert.equal(copy.sectionTitle, 'Saved study drafts');
  assert.equal(copy.studyCardLabel, 'BROWSER DRAFT');
  assert.match(copy.sectionDescription, /saved in this browser only/);
  assert.match(copy.dashboardNote, /confirm the first merge/);
  assert.doesNotMatch(copy.dashboardNote, /synchronised with the production Supabase database/);
});

test('unknown or not-yet-loaded storage configuration fails closed to browser-only wording', () => {
  for (const provider of ['', 'unknown', null, undefined]) {
    const copy = getWorkspaceStorageCopy(provider, true);
    assert.equal(copy.studyCardLabel, 'BROWSER DRAFT');
    assert.match(copy.dashboardNote, /saved in this browser only/);
    assert.doesNotMatch(copy.dashboardNote, /Supabase database|Azure SQL/);
  }
});
