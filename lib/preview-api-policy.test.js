'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getPreviewApiConfiguration, isPreviewApiPathAllowed } = require('./preview-api-policy');

const previewEnv = {
  IS_PULL_REQUEST: 'true',
  IBS_PREVIEW_API_ENABLED: 'true',
  IBS_PREVIEW_STORAGE_PROVIDER: 'azure_sql',
  IBS_PREVIEW_SUPABASE_URL: 'https://preview-project.supabase.co',
  IBS_PREVIEW_SUPABASE_ANON_KEY: 'preview-anon-key',
  IBS_PREVIEW_AZURE_SQL_SERVER: 'ibs-eval-jh-2026.database.windows.net',
  IBS_PREVIEW_AZURE_SQL_DATABASE: 'ibs_sql_evaluation',
  IBS_PREVIEW_AZURE_SQL_USER: 'ibs_app_user',
  IBS_PREVIEW_AZURE_SQL_PASSWORD: 'preview-sql-password',
  IBS_PREVIEW_AZURE_SQL_PORT: '1433'
};

test('isolated preview config enables the tester registration workflow', () => {
  const config = getPreviewApiConfiguration(previewEnv);
  assert.equal(config.enabled, true);
  assert.equal(config.clientConfig.testerProgrammeConfigured, true);
  assert.equal(config.clientConfig.previewTesterProgramme, true);
});

test('preview exposes only the account activation bootstrap route, not production admin APIs', () => {
  assert.equal(isPreviewApiPathAllowed('/api/account/activate'), true);
  assert.equal(isPreviewApiPathAllowed('/api/admin/status'), true);
  assert.equal(isPreviewApiPathAllowed('/api/access-requests'), false);
  assert.equal(isPreviewApiPathAllowed('/api/admin/tester-dashboard'), false);
});

test('preview keeps only active Supabase study storage routes allowlisted', () => {
  assert.equal(isPreviewApiPathAllowed('/api/storage/studies'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/sermons'), true);
  for (const pathname of [
    '/api/storage/diagnostics',
    '/api/storage/test-supabase-study-read-path',
    '/api/storage/test-supabase-study-write-path',
    '/api/storage/migration-audit',
    '/api/storage/migration-manifest',
    '/api/storage/migrate-remaining-ibs-studies',
    '/api/storage/delete-unused-info-account-records'
  ]) assert.equal(isPreviewApiPathAllowed(pathname), false, pathname);
});
