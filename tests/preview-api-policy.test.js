'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  EVALUATION_SQL_DATABASE,
  EVALUATION_SQL_SERVER,
  EVALUATION_SQL_USER,
  getPreviewApiConfiguration,
  isPreviewApiPathAllowed
} = require('../lib/preview-api-policy');

const PREVIEW_ENV = {
  IS_PULL_REQUEST: 'true',
  IBS_PREVIEW_API_ENABLED: 'true',
  IBS_PREVIEW_STORAGE_PROVIDER: 'azure_sql',
  SUPABASE_URL: 'https://ibs-production.supabase.co',
  SUPABASE_ANON_KEY: 'production-anon-key',
  IBS_PREVIEW_SUPABASE_URL: 'https://ibs-preview-testing.supabase.co',
  IBS_PREVIEW_SUPABASE_ANON_KEY: 'preview-only-anon-key',
  IBS_PREVIEW_AZURE_SQL_SERVER: EVALUATION_SQL_SERVER,
  IBS_PREVIEW_AZURE_SQL_DATABASE: EVALUATION_SQL_DATABASE,
  IBS_PREVIEW_AZURE_SQL_USER: EVALUATION_SQL_USER,
  IBS_PREVIEW_AZURE_SQL_PASSWORD: 'preview-only-sql-password'
};

test('preview APIs require the PR flag and the explicit Azure storage feature flags', () => {
  assert.equal(getPreviewApiConfiguration(PREVIEW_ENV).enabled, true);
  assert.equal(getPreviewApiConfiguration({ ...PREVIEW_ENV, IS_PULL_REQUEST: 'false' }).enabled, false);
  assert.equal(getPreviewApiConfiguration({ ...PREVIEW_ENV, IBS_PREVIEW_API_ENABLED: 'false' }).enabled, false);
  assert.equal(getPreviewApiConfiguration({ ...PREVIEW_ENV, IBS_PREVIEW_STORAGE_PROVIDER: 'supabase' }).enabled, false);
});

test('preview config returns only dedicated preview Auth credentials and forces Azure SQL', () => {
  const config = getPreviewApiConfiguration(PREVIEW_ENV);
  assert.equal(config.enabled, true);
  assert.equal(config.clientConfig.supabaseUrl, PREVIEW_ENV.IBS_PREVIEW_SUPABASE_URL);
  assert.equal(config.clientConfig.supabaseAnonKey, PREVIEW_ENV.IBS_PREVIEW_SUPABASE_ANON_KEY);
  assert.equal(config.clientConfig.storageProvider, 'azure_sql');
  assert.equal(config.clientConfig.aiConfigured, false);
  assert.equal(config.clientConfig.geminiConfigured, false);
  assert.equal(config.clientConfig.cloudflareConfigured, false);
  assert.equal(config.clientConfig.openrouterConfigured, false);
  assert.equal(config.clientConfig.aiProvider, '');
});

test('preview exposes Cloudflare AI only and never returns provider credentials', () => {
  const config = getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    GEMINI_API_KEY: 'production-gemini-key',
    OPENROUTER_API_KEY: 'production-openrouter-key',
    CLOUDFLARE_ACCOUNT_ID: 'preview-cloudflare-account',
    CLOUDFLARE_API_TOKEN: 'preview-cloudflare-token'
  });
  assert.equal(config.enabled, true);
  assert.equal(config.clientConfig.cloudflareConfigured, true);
  assert.equal(config.clientConfig.aiConfigured, true);
  assert.equal(config.clientConfig.aiProvider, 'cloudflare');
  assert.equal(config.clientConfig.geminiConfigured, false);
  assert.equal(config.clientConfig.openrouterConfigured, false);
  const serialized = JSON.stringify(config.clientConfig);
  assert.ok(!serialized.includes('preview-cloudflare-token'));
  assert.ok(!serialized.includes('production-gemini-key'));
  assert.ok(!serialized.includes('production-openrouter-key'));

  const missingCloudflareToken = getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    OPENROUTER_API_KEY: 'must-not-be-used',
    CLOUDFLARE_ACCOUNT_ID: 'preview-cloudflare-account'
  });
  assert.equal(missingCloudflareToken.clientConfig.cloudflareConfigured, false);
  assert.equal(missingCloudflareToken.clientConfig.aiConfigured, false);
  assert.equal(missingCloudflareToken.clientConfig.aiProvider, '');
});

test('preview SQL settings are isolated from ordinary production SQL environment variables', () => {
  const config = getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    AZURE_SQL_SERVER: 'production.database.windows.net',
    AZURE_SQL_DATABASE: 'production_database',
    AZURE_SQL_USER: 'production_user',
    AZURE_SQL_PASSWORD: 'production-password'
  });
  assert.equal(config.enabled, true);
  assert.deepEqual(config.sqlEnv, {
    AZURE_SQL_SERVER: EVALUATION_SQL_SERVER,
    AZURE_SQL_DATABASE: EVALUATION_SQL_DATABASE,
    AZURE_SQL_USER: EVALUATION_SQL_USER,
    AZURE_SQL_PASSWORD: PREVIEW_ENV.IBS_PREVIEW_AZURE_SQL_PASSWORD,
    AZURE_SQL_PORT: '1433'
  });
  assert.equal(config.sqlEnv.AZURE_SQL_PASSWORD, PREVIEW_ENV.IBS_PREVIEW_AZURE_SQL_PASSWORD);
  assert.notEqual(config.sqlEnv.AZURE_SQL_PASSWORD, 'production-password');
});

test('preview Auth must be HTTPS and must not reuse production project credentials', () => {
  assert.equal(getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    IBS_PREVIEW_SUPABASE_URL: 'http://ibs-preview-testing.supabase.co'
  }).enabled, false);
  assert.equal(getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    IBS_PREVIEW_SUPABASE_URL: PREVIEW_ENV.SUPABASE_URL
  }).enabled, false);
  assert.equal(getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    IBS_PREVIEW_SUPABASE_URL: 'https://IBS-PRODUCTION.supabase.co/'
  }).enabled, false);
  assert.equal(getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    IBS_PREVIEW_SUPABASE_URL: 'https://ibs-preview-testing.supabase.co/custom-path'
  }).enabled, false);
  assert.equal(getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    IBS_PREVIEW_SUPABASE_ANON_KEY: PREVIEW_ENV.SUPABASE_ANON_KEY
  }).enabled, false);
});

test('preview API rejects missing dedicated credentials instead of falling back to production', () => {
  const withoutPreviewAuth = { ...PREVIEW_ENV };
  delete withoutPreviewAuth.IBS_PREVIEW_SUPABASE_URL;
  delete withoutPreviewAuth.IBS_PREVIEW_SUPABASE_ANON_KEY;
  assert.equal(getPreviewApiConfiguration(withoutPreviewAuth).enabled, false);

  const withoutPreviewSql = { ...PREVIEW_ENV };
  delete withoutPreviewSql.IBS_PREVIEW_AZURE_SQL_PASSWORD;
  assert.equal(getPreviewApiConfiguration(withoutPreviewSql).enabled, false);
});

test('preview API is restricted to config, storage, and authenticated sermon AI', () => {
  assert.equal(isPreviewApiPathAllowed('/api/config'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/studies'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/sermons'), true);
  assert.equal(isPreviewApiPathAllowed('/api/sermon-ai'), true);
  assert.equal(isPreviewApiPathAllowed('/api/admin/status'), false);
  assert.equal(isPreviewApiPathAllowed('/api/admin/invite'), false);
  assert.equal(isPreviewApiPathAllowed('/api/mentor'), false);
  assert.equal(isPreviewApiPathAllowed('/api/access-requests'), false);
  assert.equal(isPreviewApiPathAllowed('/api/standard-cross-references'), false);
});

test('server selects preview credentials for preview storage and does not use the normal SQL flag', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /const previewConfig = IS_PULL_REQUEST_PREVIEW \? getPreviewApiConfiguration\(\) : null/);
  assert.match(source, /verifySupabaseRequestUser\(req, IS_PULL_REQUEST_PREVIEW \? \{/);
  assert.match(source, /supabaseUrl: previewConfig\.supabaseUrl/);
  assert.match(source, /supabaseAnonKey: previewConfig\.supabaseAnonKey/);
  assert.match(source, /getAzureSqlStore\(IS_PULL_REQUEST_PREVIEW \? previewConfig\.sqlEnv : process\.env\)/);
  assert.match(source, /IS_PULL_REQUEST_PREVIEW\s*\?\s*!!\(previewConfig && previewConfig\.enabled\)\s*:\s*process\.env\.IBS_AZURE_SQL_ENABLED === 'true'/);
});
