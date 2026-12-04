'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const ibs = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const kerygma = fs.readFileSync(path.join(root, 'sermon', 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

test('IBS selects Azure SQL only from the server-provided storage provider', () => {
  assert.match(ibs, /storageProvider:\s*'supabase'/);
  assert.match(ibs, /cloudSyncState\.storageProvider\s*=\s*config\.storageProvider\s*===\s*'azure_sql'\s*\?\s*'azure_sql'\s*:\s*'supabase'/);
  assert.match(ibs, /fetch\('\/api\/storage\/studies'/);
});

test('IBS retains Supabase storage as the fallback provider', () => {
  assert.match(ibs, /if \(cloudSyncState\.storageProvider === 'azure_sql'\)[\s\S]*?requestAzureSqlStudyStorage\(\)[\s\S]*?else[\s\S]*?\.from\('study_records'\)/);
  assert.match(ibs, /if \(cloudSyncState\.storageProvider === 'azure_sql'\)[\s\S]*?requestAzureSqlStudyStorage\(rowsToUpsert\)[\s\S]*?else[\s\S]*?\.from\('study_records'\)[\s\S]*?\.upsert\(rowsToUpsert/);
});

test('IBS preserves Doctrine state and unknown study JSON metadata on Azure SQL round trips', () => {
  assert.match(ibs, /cloudSections\._activeStage === 'doctrine'/);
  assert.match(ibs, /markerUpdatedAt === normalizeTimestamp\(row\.updated_at\)/);
  assert.match(ibs, /nextCloudSections\._activeStage = 'doctrine'/);
  assert.match(ibs, /nextCloudSections\._activeStageUpdatedAt = updatedAt/);
  assert.match(ibs, /cloudSectionExtras = \{ \.\.\.remoteSectionExtras, \.\.\.localSectionExtras \}/);
  assert.match(ibs, /stableCloudJson\(remote\.sections \|\| \{\}\) === stableCloudJson\(nextRow\.sections\)/);
});

test('Kerygma selects Azure SQL from server config and retains Supabase fallback', () => {
  assert.match(kerygma, /this\.storageProvider = 'supabase'/);
  assert.match(kerygma, /this\.storageProvider = config\.storageProvider === 'azure_sql' \? 'azure_sql' : 'supabase'/);
  assert.match(kerygma, /fetch\('\/api\/storage\/sermons'/);
  assert.match(kerygma, /withCloudTimeout\(request, 'Azure SQL Kerygma storage request', 55000\)/);
  assert.match(kerygma, /if \(this\.storageProvider === 'azure_sql'\)[\s\S]*?requestAzureSqlSermonStorage\(null, session\.access_token\)[\s\S]*?else[\s\S]*?\.from\('kerygma_sermons'\)/);
  assert.match(kerygma, /if \(this\.storageProvider === 'azure_sql'\)[\s\S]*?requestAzureSqlSermonStorage\(pendingRows, session\.access_token\)/);
  assert.match(kerygma, /if \(this\.storageProvider === 'azure_sql'\)[\s\S]*?requestAzureSqlSermonStorage\(upsertRows, session\.access_token\)[\s\S]*?else[\s\S]*?\.from\('kerygma_sermons'\)/);
});

test('server protects the Azure SQL storage routes with verified Supabase auth and an explicit flag', () => {
  assert.match(server, /const azureStorageEnabled = IS_PULL_REQUEST_PREVIEW[\s\S]*?process\.env\.IBS_AZURE_SQL_ENABLED === 'true'/);
  assert.match(server, /url\.pathname\.match\(\/\^\\\/api\\\/storage\\\/\(studies\|sermons\)\$\/\)/);
  assert.match(server, /const ownerId = auth\.user\.id/);
  assert.match(server, /await store\.upsertStudies\(ownerId, body\.rows\)/);
  assert.match(server, /await store\.upsertSermons\(ownerId, body\.rows\)/);
  assert.match(server, /storageProvider: process\.env\.IBS_AZURE_SQL_ENABLED === 'true' && process\.env\.IBS_STORAGE_PROVIDER === 'azure_sql'/);
});

test('browser bundles do not contain Azure SQL credentials or SQL connection configuration', () => {
  for (const source of [ibs, kerygma]) {
    assert.doesNotMatch(source, /AZURE_SQL_PASSWORD|AZURE_SQL_USER|AZURE_SQL_SERVER|AZURE_SQL_DATABASE/);
    assert.doesNotMatch(source, /ibs_app_user/);
  }
});

test('IBS soft deletion preserves saved stages and study metadata in the cloud tombstone', () => {
  const deletedBranch = ibs.match(
    /if \(winner\.kind === 'deleted'\) \{([\s\S]*?)\n          \} else if \(winner\.record && winner\.record\.book\)/
  );
  assert.ok(deletedBranch, 'the study cloud merge must retain an explicit deleted-record branch');
  assert.match(deletedBranch[1], /const retained = remote[\s\S]*?cloudRowToRecord\(remote\)/);
  for (const section of ['observe', 'interpret', 'doctrine', 'apply']) {
    assert.match(deletedBranch[1], new RegExp(section + ': String\\(retained\\?\\.sections\\?\\.' + section + ' \\|\\| \'\'\\)'));
  }
  assert.match(deletedBranch[1], /scriptureMarkups = Array\.isArray\(retained\?\.scriptureMarkups\)/);
  assert.match(deletedBranch[1], /cloudSectionExtras = retained\?\.cloudSectionExtras/);
  assert.match(ibs, /if \(activeSection === 'doctrine'\) \{/);
  assert.match(ibs, /deleted_at: winner\.kind === 'deleted' \? \(winner\.time \|\| updatedAt\) : null/);
  assert.doesNotMatch(deletedBranch[1], /sections = \{ observe: '', interpret: '', doctrine: '', apply: '' \}/);
});
