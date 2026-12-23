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
  CLOUDFLARE_API_TOKEN: 'production-cloudflare-token',
  IBS_PREVIEW_SUPABASE_URL: 'https://ibs-preview-testing.supabase.co',
  IBS_PREVIEW_SUPABASE_ANON_KEY: 'preview-only-anon-key',
  IBS_PREVIEW_AZURE_SQL_SERVER: EVALUATION_SQL_SERVER,
  IBS_PREVIEW_AZURE_SQL_DATABASE: EVALUATION_SQL_DATABASE,
  IBS_PREVIEW_AZURE_SQL_USER: EVALUATION_SQL_USER,
  IBS_PREVIEW_AZURE_SQL_PASSWORD: 'preview-only-sql-password'
};

test('preview APIs require the PR flag and a supported isolated storage provider', () => {
  assert.equal(getPreviewApiConfiguration(PREVIEW_ENV).enabled, true);
  assert.equal(getPreviewApiConfiguration({ ...PREVIEW_ENV, IS_PULL_REQUEST: 'false' }).enabled, false);
  assert.equal(getPreviewApiConfiguration({ ...PREVIEW_ENV, IBS_PREVIEW_API_ENABLED: 'false' }).enabled, false);
  assert.equal(getPreviewApiConfiguration({ ...PREVIEW_ENV, IBS_PREVIEW_STORAGE_PROVIDER: 'mysql' }).enabled, false);
});

test('preview config returns only dedicated preview Auth credentials and forces Azure SQL', () => {
  const config = getPreviewApiConfiguration(PREVIEW_ENV);
  assert.equal(config.enabled, true);
  assert.equal(config.clientConfig.supabaseUrl, PREVIEW_ENV.IBS_PREVIEW_SUPABASE_URL);
  assert.equal(config.clientConfig.supabaseAnonKey, PREVIEW_ENV.IBS_PREVIEW_SUPABASE_ANON_KEY);
  assert.equal(config.clientConfig.storageProvider, 'azure_sql');
  assert.equal(config.clientConfig.aiConfigured, false);
  assert.equal(config.clientConfig.geminiConfigured, false);
  assert.equal(config.clientConfig.openrouterConfigured, false);
  assert.equal(config.clientConfig.testerProgrammeConfigured, true);
  assert.equal(config.clientConfig.previewTesterProgramme, true);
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


test('preview can select its dedicated Supabase Postgres store without Azure SQL credentials', () => {
  const env = { ...PREVIEW_ENV, IBS_PREVIEW_STORAGE_PROVIDER: 'supabase' };
  delete env.IBS_PREVIEW_AZURE_SQL_SERVER;
  delete env.IBS_PREVIEW_AZURE_SQL_DATABASE;
  delete env.IBS_PREVIEW_AZURE_SQL_USER;
  delete env.IBS_PREVIEW_AZURE_SQL_PASSWORD;
  delete env.IBS_PREVIEW_AZURE_SQL_PORT;
  const config = getPreviewApiConfiguration(env);
  assert.equal(config.enabled, true);
  assert.equal(config.storageProvider, 'supabase');
  assert.equal(config.sqlEnv, null);
  assert.equal(config.clientConfig.storageProvider, 'supabase');
  assert.equal(config.clientConfig.supabaseUrl, PREVIEW_ENV.IBS_PREVIEW_SUPABASE_URL);
  assert.equal(config.clientConfig.supabaseAnonKey, PREVIEW_ENV.IBS_PREVIEW_SUPABASE_ANON_KEY);
});

test('preview AI requires a dedicated opt-in Cloudflare token and keeps it server-only', () => {
  const config = getPreviewApiConfiguration({
    ...PREVIEW_ENV,
    IBS_PREVIEW_AI_ENABLED: 'true',
    IBS_PREVIEW_CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
    IBS_PREVIEW_CLOUDFLARE_API_TOKEN: 'preview-cloudflare-token'
  });
  assert.equal(config.enabled, true);
  assert.equal(config.ai.enabled, true);
  assert.equal(config.ai.accountId, '0123456789abcdef0123456789abcdef');
  assert.equal(config.ai.apiToken, 'preview-cloudflare-token');
  assert.equal(config.clientConfig.aiConfigured, true);
  assert.equal(config.clientConfig.aiProvider, 'cloudflare');
  assert.equal(config.clientConfig.previewAiMode, true);
  assert.equal(JSON.stringify(config.clientConfig).includes('preview-cloudflare-token'), false);
  assert.equal(JSON.stringify(config.clientConfig).includes('0123456789abcdef0123456789abcdef'), false);
});

test('preview AI remains disabled unless explicitly enabled with valid dedicated credentials', () => {
  const base = {
    ...PREVIEW_ENV,
    IBS_PREVIEW_CLOUDFLARE_ACCOUNT_ID: '0123456789abcdef0123456789abcdef',
    IBS_PREVIEW_CLOUDFLARE_API_TOKEN: 'preview-cloudflare-token'
  };
  assert.equal(getPreviewApiConfiguration(base).ai.enabled, false);
  assert.equal(getPreviewApiConfiguration({ ...base, IBS_PREVIEW_AI_ENABLED: 'true' }).ai.enabled, true);
  assert.equal(getPreviewApiConfiguration({ ...base, IBS_PREVIEW_AI_ENABLED: 'false' }).ai.enabled, false);
  assert.equal(getPreviewApiConfiguration({
    ...base, IBS_PREVIEW_AI_ENABLED: 'true', IBS_PREVIEW_CLOUDFLARE_API_TOKEN: PREVIEW_ENV.CLOUDFLARE_API_TOKEN
  }).ai.enabled, false);
  assert.equal(getPreviewApiConfiguration({
    ...base, IBS_PREVIEW_AI_ENABLED: 'true', IBS_PREVIEW_CLOUDFLARE_ACCOUNT_ID: 'not-an-account-id'
  }).ai.enabled, false);
  assert.equal(getPreviewApiConfiguration({
    ...base, IBS_PREVIEW_AI_ENABLED: 'true', IBS_PREVIEW_CLOUDFLARE_AI_MODEL: 'not-a-cloudflare-model'
  }).ai.enabled, false);
});

test('preview AI endpoint is allowed only when isolated preview AI is positively configured', () => {
  assert.equal(isPreviewApiPathAllowed('/api/ibs/ai'), false);
  assert.equal(isPreviewApiPathAllowed('/api/ibs/ai', false), false);
  assert.equal(isPreviewApiPathAllowed('/api/ibs/ai', true), true);
  assert.equal(isPreviewApiPathAllowed('/api/kerygma/sermon-ai', false), false);
  assert.equal(isPreviewApiPathAllowed('/api/kerygma/sermon-ai', true), true);
});

test('preview API allows only its explicit config, read-only admin identity and storage endpoints', () => {
  assert.equal(isPreviewApiPathAllowed('/api/config'), true);
  assert.equal(isPreviewApiPathAllowed('/api/admin/status'), true);
  assert.equal(isPreviewApiPathAllowed('/api/kerygma/bible-passage'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/studies'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/sermons'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/diagnostics'), true);
  assert.equal(isPreviewApiPathAllowed('/api/admin/tester-dashboard'), false);
  assert.equal(isPreviewApiPathAllowed('/api/admin/invite'), false);
  assert.equal(isPreviewApiPathAllowed('/api/mentor'), false);
  assert.equal(isPreviewApiPathAllowed('/api/sermon-ai'), false);
  assert.equal(isPreviewApiPathAllowed('/api/kerygma/sermon-ai'), false);
  assert.equal(isPreviewApiPathAllowed('/api/access-requests'), false);
  assert.equal(isPreviewApiPathAllowed('/api/standard-cross-references'), false);
});

test('server selects preview credentials for preview storage and does not use the normal SQL flag', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(source, /const previewConfig = IS_PULL_REQUEST_PREVIEW \? getPreviewApiConfiguration\(\) : null/);
  assert.match(source, /verifySupabaseRequestUser\(req, IS_PULL_REQUEST_PREVIEW \? \{/);
  assert.match(source, /supabaseUrl: previewConfig\.supabaseUrl/);
  assert.match(source, /supabaseAnonKey: previewConfig\.supabaseAnonKey/);
  assert.match(source, /getAzureSqlStore\(IS_PULL_REQUEST_PREVIEW \? getPreviewAzureSqlStoreEnv\(previewConfig\) : process\.env\)/);
  assert.match(source, /IBS_CLOUDFLARE_WORKERS: process\.env\.IBS_CLOUDFLARE_WORKERS/);
  assert.match(source, /const storageProvider = IS_PULL_REQUEST_PREVIEW\s*\?\s*previewConfig\.storageProvider\s*:\s*IS_NEXT_APP_PRODUCTION/);
  assert.match(source, /process\.env\.IBS_AZURE_SQL_ENABLED === 'true' \? 'azure_sql' : 'disabled'/);
});

test('preview connectivity diagnostic is authenticated and probes only the configured evaluation SQL host and port', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  assert.equal(source.includes("url.pathname === '/api/storage/diagnostics'"), true);
  assert.equal(source.includes('verifySupabaseRequestUser(req, {'), true);
  assert.equal(source.includes('const host = previewConfig.sqlEnv.AZURE_SQL_SERVER'), true);
  assert.equal(source.includes('const port = Number(previewConfig.sqlEnv.AZURE_SQL_PORT || 1433)'), true);
  assert.equal(source.includes('dns.lookup(host, { all: true, verbatim: true })'), true);
  assert.equal(source.includes('net.createConnection({ host: address.address, port, family: address.family })'), true);
  assert.equal(source.includes('recordsChanged: false'), true);
  assert.equal(source.includes('store.listStudies(auth.user.id)'), true);
  assert.equal(source.includes("query: 'study_records SELECT'"), true);
  assert.equal(source.includes('studies: rows.map(row => ({'), true);
  assert.equal(source.includes('deleted: Boolean(row.deleted_at)'), true);
  assert.equal(source.includes("console.error('Azure SQL diagnostic query failed:'"), true);
});

test('new IBS resumes automatic cloud sync only when the restored preview session matches the bound workspace', () => {
  const source = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'next-app', 'src', 'CloudSyncPanel.tsx'),
    'utf8'
  );
  assert.equal(source.includes('const workspaceOwnership = existing.data.session'), true);
  assert.equal(source.includes('assertWorkspaceOwner(getWorkspaceStorage(), existing.data.session.user.id)'), true);
  assert.equal(source.includes('existing.data.session && workspaceOwnership && workspaceOwnership.ownerId'), true);
  assert.equal(source.includes('setCloudConnected(true)'), true);
  assert.equal(source.includes('const ownership = assertWorkspaceOwner(getWorkspaceStorage(), nextSession.user.id)'), true);
  assert.equal(source.includes('created.auth.onAuthStateChange'), true);
  assert.equal(source.includes('if (!cloudConnected || !client || !session || working) return;'), true);
});

test('successful cloud merge clears the stale read-only preview and diagnostic state', () => {
  const source = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '..', 'next-app', 'src', 'CloudSyncPanel.tsx'),
    'utf8'
  );
  const saveComplete = source.indexOf("const saved = await saveStudyRowsInBatches");
  const clearPreview = source.indexOf("setPreview(null);", saveComplete);
  const clearDiagnostic = source.indexOf("setDiagnostic(null);", saveComplete);
  const connected = source.indexOf("setCloudConnected(true);", saveComplete);
  const successStatus = source.indexOf("study records saved to cloud storage", saveComplete);
  assert.ok(saveComplete >= 0);
  assert.ok(clearPreview > saveComplete);
  assert.ok(clearDiagnostic > clearPreview);
  assert.ok(connected > clearDiagnostic);
  assert.ok(successStatus > connected);
});


test('production account, feedback and Cloudflare AI routes remain unavailable in PR previews', () => {
  for (const pathname of [
    '/api/access-requests',
    '/api/account/limits',
    '/api/tester/feedback',
    '/api/admin/tester-dashboard',
    '/api/admin/tester-settings',
    '/api/admin/tester-feedback',
    '/api/ibs/ai'
  ]) {
    assert.equal(isPreviewApiPathAllowed(pathname), false, pathname + ' must not be exposed by the isolated PR preview');
  }
});

test('preview exposes only the isolated account activation check, not production account administration', () => {
  assert.equal(isPreviewApiPathAllowed('/api/account/activate'), true);
  assert.equal(isPreviewApiPathAllowed('/api/admin/status'), true);
  assert.equal(isPreviewApiPathAllowed('/api/account/limits'), false);
  assert.equal(isPreviewApiPathAllowed('/api/admin/tester-dashboard'), false);
  assert.equal(isPreviewApiPathAllowed('/api/access-requests'), false);
});

test('the Kerygma asset authorization route is explicitly allowlisted for the Worker only', () => {
  assert.equal(isPreviewApiPathAllowed('/api/cloudflare/kerygma-asset-access'), true);
  assert.equal(isPreviewApiPathAllowed('/api/cloudflare/other'), false);
});

test('the isolated PR preview only exposes its explicit Azure study storage routes', () => {
  assert.equal(isPreviewApiPathAllowed('/api/config'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/studies'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/diagnostics'), true);
  assert.equal(isPreviewApiPathAllowed('/api/admin/invite'), false);
});

test('PR preview admin status verifies the bearer token against isolated preview Auth and returns only identity status', () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
  const previewBranch = source.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname.startsWith('/api/'))");
  const adminStatus = source.indexOf("if (req.method === 'GET' && url.pathname === '/api/admin/status')", previewBranch);
  const blockedRoutes = source.indexOf("if (url.pathname !== '/api/storage/studies'", adminStatus);
  assert.ok(previewBranch >= 0);
  assert.ok(adminStatus > previewBranch);
  assert.ok(blockedRoutes > adminStatus);
  const handler = source.slice(adminStatus, blockedRoutes);
  assert.match(handler, /verifySupabaseRequestUser\(req, \{/);
  assert.match(handler, /supabaseUrl: previewConfig\.supabaseUrl/);
  assert.match(handler, /supabaseAnonKey: previewConfig\.supabaseAnonKey/);
  assert.match(handler, /isAdmin: isConfiguredIbsAdmin\(auth\.user\)/);
  assert.match(handler, /passwordAuthenticated: auth\.passwordAuthenticated/);
  assert.doesNotMatch(handler, /tester-dashboard|access-requests|tester-feedback|invite/);
});

test('Supabase synthetic write-path probe route is explicitly allowlisted in isolated PR previews', () => {
  assert.equal(isPreviewApiPathAllowed('/api/storage/test-supabase-study-write-path'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/test-supabase-study-write-path-extra'), false);
});

test('read-only migration audit route is explicitly allowlisted for isolated PR previews', () => {
  assert.equal(isPreviewApiPathAllowed('/api/storage/migration-audit'), true);
});

test('read-only migration manifest route is explicitly allowlisted for isolated PR previews', () => {
  assert.equal(isPreviewApiPathAllowed('/api/storage/migration-manifest'), true);
});

test('five-study migration route is explicitly allowlisted only for preview APIs', () => {
  assert.equal(isPreviewApiPathAllowed('/api/storage/migrate-remaining-ibs-studies'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/migrate-arbitrary-studies'), false);
});

test('the fixed-owner source cleanup route is explicitly allowlisted only in PR previews', () => {
  assert.equal(isPreviewApiPathAllowed('/api/storage/delete-unused-info-account-records'), true);
  assert.equal(isPreviewApiPathAllowed('/api/storage/delete-arbitrary-account-records'), false);
});

