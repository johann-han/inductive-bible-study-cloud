'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

test('Render PR previews disable API routes before any production API handler can execute', () => {
  assert.match(server, /const IS_PULL_REQUEST_PREVIEW = process\.env\.IS_PULL_REQUEST === 'true'/);
  const requestHandler = server.indexOf('const server = http.createServer');
  const requestUrl = server.indexOf("url = new URL(req.url, 'http://localhost')", requestHandler);
  const previewGuard = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname.startsWith('/api/'))", requestHandler);
  const firstApiHandler = server.indexOf("if (req.method === 'GET' && url.pathname === '/api/standard-cross-references')", requestHandler);
  assert.ok(requestHandler >= 0 && requestUrl > requestHandler);
  assert.ok(previewGuard > requestUrl && previewGuard < firstApiHandler);
  assert.match(server.slice(previewGuard, firstApiHandler), /return send\(res, 503/);
  assert.match(server.slice(previewGuard, firstApiHandler), /Application APIs are disabled in pull request previews/);
});

test('Production API handlers remain behind the preview-only conditional', () => {
  assert.ok(server.includes("if (IS_PULL_REQUEST_PREVIEW && url.pathname.startsWith('/api/'))"));
  assert.ok(server.includes("url.pathname === '/api/config'"));
  assert.ok(server.includes("url.pathname === '/api/admin/invite'"));
  assert.ok(server.includes("url.pathname === '/api/mentor'"));
});

test('preview AI is an explicit, administrator-only exception and never uses production Cloudflare credentials', () => {
  assert.match(server, /isPreviewApiPathAllowed\(url\.pathname, previewConfig\.ai\?\.enabled === true\)/);
  const start = server.indexOf("if (req.method === 'POST' && url.pathname === '/api/ibs/ai')", server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname.startsWith('/api/'))"));
  const end = server.indexOf("if (url.pathname !== '/api/storage/studies'", start);
  assert.ok(start >= 0 && end > start);
  const handler = server.slice(start, end);
  assert.match(handler, /previewConfig\.ai\?\.enabled/);
  assert.match(handler, /verifySupabaseRequestUser\(req, \{/);
  assert.match(handler, /supabaseUrl: previewConfig\.supabaseUrl/);
  assert.match(handler, /supabaseAnonKey: previewConfig\.supabaseAnonKey/);
  assert.match(handler, /!auth\.passwordAuthenticated \|\| !isConfiguredIbsAdmin\(auth\.user\)/);
  assert.match(handler, /previewConfig\.ai\.accountId/);
  assert.match(handler, /previewConfig\.ai\.apiToken/);
  assert.match(handler, /previewConfig\.ai\.model/);
  assert.doesNotMatch(handler, /process\.env\.CLOUDFLARE_API_TOKEN|process\.env\.CLOUDFLARE_ACCOUNT_ID|reserveTesterAiQuota|getTesterQuota/);
});

test('preview configuration exposes only the AI enabled state and never provider secrets', () => {
  const policy = fs.readFileSync(path.join(root, 'lib', 'preview-api-policy.js'), 'utf8');
  assert.match(policy, /IBS_PREVIEW_CLOUDFLARE_ACCOUNT_ID/);
  assert.match(policy, /IBS_PREVIEW_CLOUDFLARE_API_TOKEN/);
  assert.match(policy, /previewAiMode: previewAiEnabled/);
  assert.match(policy, /aiProvider: previewAiEnabled \? 'cloudflare' : ''/);
  const clientBlock = policy.match(/clientConfig: \{([\s\S]*?)\n    \}/);
  assert.ok(clientBlock);
  assert.doesNotMatch(clientBlock[1], /apiToken|previewCloudflareAccountId|previewCloudflareApiToken/);
});
test('migration manifest is preview-only, password-authenticated, administrator-only and metadata-only', () => {
  const start = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/migration-manifest')");
  const end = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/diagnostics')", start);
  assert.ok(start >= 0 && end > start);
  const handler = server.slice(start, end);
  assert.ok(handler.includes("req.method !== 'GET'"));
  assert.ok(handler.includes("previewConfig.storageProvider !== 'azure_sql'"));
  assert.ok(handler.includes("verifySupabaseRequestUser(req, {"));
  assert.ok(handler.includes("supabaseUrl: previewConfig.supabaseUrl"));
  assert.ok(handler.includes("supabaseAnonKey: previewConfig.supabaseAnonKey"));
  assert.ok(handler.includes("!auth.passwordAuthenticated || !isConfiguredIbsAdmin(auth.user)"));
  assert.ok(handler.includes("store.getMigrationManifest()"));
  assert.ok(handler.includes("recordsChanged: false"));
  assert.ok(handler.includes("recordContentsReturned: false"));
  assert.doesNotMatch(handler, /upsertStudies|upsertSermons|INSERT INTO|UPDATE dbo|DELETE FROM|readJson\(/i);

  const previewRouteGuard = server.indexOf("if (url.pathname !== '/api/storage/studies'");
  const previewRouteGuardEnd = server.indexOf("return send(res, 503", previewRouteGuard);
  assert.ok(previewRouteGuard >= 0 && previewRouteGuardEnd > previewRouteGuard);
  assert.ok(server.slice(previewRouteGuard, previewRouteGuardEnd).includes("url.pathname !== '/api/storage/migration-manifest'"));
});

test('five-study migration is preview-only, administrator-authenticated and fixed-source/fixed-destination scoped', () => {
  const start = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/migrate-remaining-ibs-studies')");
  const end = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/delete-unused-info-account-records')", start);
  assert.ok(start >= 0 && end > start);
  const handler = server.slice(start, end);
  assert.ok(handler.includes("req.method !== 'POST'"));
  assert.ok(handler.includes("previewConfig.storageProvider !== 'azure_sql'"));
  assert.match(handler, /previewConfig\.sqlEnv\.AZURE_SQL_SERVER !== expectedSql\.server/);
  assert.ok(handler.includes("ibs_sql_evaluation"));
  assert.ok(handler.includes("ibs_app_user"));
  assert.match(handler, /configuredSupabaseOrigin !== expectedSupabaseOrigin/);
  assert.ok(handler.includes("verifySupabaseRequestUser(req, {"));
  assert.ok(handler.includes("!auth.passwordAuthenticated || !isConfiguredIbsAdmin(auth.user)"));
  assert.ok(handler.includes("732da16a-b1df-4260-9f1d-e1af43252522"));
  assert.ok(handler.includes("c2f1e009-cd12-4527-8f90-53fd798110cc"));
  assert.ok(handler.includes("store.getMigrationManifest()"));
  assert.ok(handler.includes("store.listStudies(ownerId)"));
  assert.ok(handler.includes("/rest/v1/rpc/ibs_preview_migrate_azure_studies"));
  assert.ok(handler.includes("recordContentsReturned: false"));
  assert.ok(handler.includes("sourceRecordsChanged: false"));
  assert.doesNotMatch(handler, /upsertSermons|deleteUnusedInfoAccountRecords|DELETE FROM|UPDATE dbo|sermon_data/i);

  const guardStart = server.indexOf("if (url.pathname !== '/api/storage/studies'");
  const guardEnd = server.indexOf("return send(res, 503", guardStart);
  assert.ok(guardStart >= 0 && guardEnd > guardStart);
  assert.ok(server.slice(guardStart, guardEnd).includes("url.pathname !== '/api/storage/migrate-remaining-ibs-studies'"));
});

test('unused info account source cleanup is preview-only, POST-only, password-authenticated and fixed-owner scoped', () => {
  const start = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/delete-unused-info-account-records')");
  const end = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/diagnostics')", start);
  assert.ok(start >= 0 && end > start);
  const handler = server.slice(start, end);
  assert.ok(handler.includes("req.method !== 'POST'"));
  assert.ok(handler.includes("previewConfig.storageProvider !== 'azure_sql'"));
  assert.ok(handler.includes("verifySupabaseRequestUser(req, {"));
  assert.ok(handler.includes("supabaseUrl: previewConfig.supabaseUrl"));
  assert.ok(handler.includes("supabaseAnonKey: previewConfig.supabaseAnonKey"));
  assert.ok(handler.includes("!auth.passwordAuthenticated || !isConfiguredIbsAdmin(auth.user)"));
  assert.ok(handler.includes("store.deleteUnusedInfoAccountRecords()"));
  assert.ok(handler.includes("recordsChanged: true"));
  assert.ok(handler.includes("IBS_INFO_RECORD_DELETE_PRECONDITION"));
  assert.doesNotMatch(handler, /readJson\(|req\.body|userId\s*:/i);

  const previewRouteGuard = server.indexOf("if (url.pathname !== '/api/storage/studies'");
  const previewRouteGuardEnd = server.indexOf("return send(res, 503", previewRouteGuard);
  assert.ok(previewRouteGuard >= 0 && previewRouteGuardEnd > previewRouteGuard);
  assert.ok(server.slice(previewRouteGuard, previewRouteGuardEnd).includes("url.pathname !== '/api/storage/delete-unused-info-account-records'"));
});

test('migration audit is preview-only, password-authenticated, administrator-only and read-only', () => {
  const start = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/migration-audit')");
  const end = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/diagnostics')", start);
  assert.ok(start >= 0 && end > start);
  const handler = server.slice(start, end);
  assert.match(handler, /req\.method !== 'GET'/);
  assert.match(handler, /previewConfig\.storageProvider !== 'azure_sql'/);
  assert.match(handler, /verifySupabaseRequestUser\(req, \{/);
  assert.match(handler, /supabaseUrl: previewConfig\.supabaseUrl/);
  assert.match(handler, /supabaseAnonKey: previewConfig\.supabaseAnonKey/);
  assert.match(handler, /!auth\.passwordAuthenticated \|\| !isConfiguredIbsAdmin\(auth\.user\)/);
  assert.match(handler, /store\.getMigrationAudit\(\)/);
  assert.match(handler, /recordsChanged: false/);
  assert.match(handler, /recordContentsReturned: false/);
  assert.doesNotMatch(handler, /upsertStudies|upsertSermons|INSERT INTO|UPDATE dbo|DELETE FROM|readJson\(/i);

  const previewRouteGuard = server.indexOf("if (url.pathname !== '/api/storage/studies'");
  const previewRouteGuardEnd = server.indexOf("return send(res, 503", previewRouteGuard);
  assert.ok(previewRouteGuard >= 0 && previewRouteGuardEnd > previewRouteGuard);
  assert.match(server.slice(previewRouteGuard, previewRouteGuardEnd), /url\.pathname !== '\/api\/storage\/migration-audit'/);
});


test('Supabase study read-path check is preview-only, password-authenticated, owner-scoped and RLS-enforced', () => {
  const start = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/test-supabase-study-read-path')");
  const end = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/migrate-remaining-ibs-studies')", start);
  assert.ok(start >= 0 && end > start);
  const handler = server.slice(start, end);
  assert.match(handler, /req\.method !== 'GET'/);
  assert.match(handler, /previewConfig\.storageProvider !== 'azure_sql'/);
  assert.match(handler, /configuredSupabaseOrigin !== expectedSupabaseOrigin/);
  assert.match(handler, /verifySupabaseRequestUser\(req, \{/);
  assert.match(handler, /!auth\.passwordAuthenticated/);
  assert.match(handler, /ensurePreviewActiveTester\(auth\.user/);
  assert.match(handler, /\/rest\/v1\/study_records/);
  assert.match(handler, /Authorization: 'Bearer ' \+ accessToken/);
  assert.match(handler, /crossAccountVisibleCount !== 0/);
  assert.match(handler, /recordContentsReturned: false/);
  assert.match(handler, /activeStorageProvider: 'azure_sql'/);
  assert.match(handler, /storageProviderUnchanged: true/);
  assert.doesNotMatch(handler, /serviceKey|SUPABASE_SERVICE_ROLE_KEY|sections|sermon_data|INSERT INTO|UPDATE dbo|DELETE FROM/i);

  const guardStart = server.indexOf("if (url.pathname !== '/api/storage/studies'");
  const guardEnd = server.indexOf('return send(res, 503', guardStart);
  assert.ok(guardStart >= 0 && guardEnd > guardStart);
  assert.match(server.slice(guardStart, guardEnd), /url\.pathname !== '\/api\/storage\/test-supabase-study-read-path'/);
});
