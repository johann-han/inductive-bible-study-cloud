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

test('new IBS dashboard and study library use provider-aware copy rather than preview-only Azure wording', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /getWorkspaceStorageCopy\(storageProvider, cloudWorkspaceBound\)/);
  assert.match(app, /\{storageCopy\.sectionDescription\}/);
  assert.match(app, /\{storageCopy\.dashboardNote\}/);
  assert.match(app, /\{storageCopy\.libraryDescription\}/);
  assert.match(app, /INDUCTIVE BIBLE STUDY · TEST WORKSPACE/);
  assert.doesNotMatch(app, /linked to the isolated Azure SQL evaluation database\. Changes synchronise/);
  assert.doesNotMatch(app, /production Study Library remains separate/);
});

test('Cloud Sync confirmation note reflects whether this browser is already linked', async () => {
  const { readFileSync } = await import('node:fs');
  const panel = readFileSync(new URL('../next-app/src/CloudSyncPanel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /cloudConnected \? 'This browser workspace is already linked to this account/);
  assert.match(panel, /The first cloud write requires this separate confirmation/);
  assert.match(panel, /New study changes synchronise automatically/);
});

test('new IBS backup page uses workspace wording rather than legacy preview labels', async () => {
  const { readFileSync } = await import('node:fs');
  const app = readFileSync(new URL('../next-app/src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /Export or restore a saved IBS workspace archive/);
  assert.match(app, /Workspace archive download started/);
  assert.doesNotMatch(app, /Export this preview workspace/);
  assert.doesNotMatch(app, /Full preview workspace archive downloaded/);
});
