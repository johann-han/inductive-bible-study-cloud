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
  const end = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/delete-unused-info-account-records')", start);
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

test('confirmed info-account source deletion is preview-only, admin-only, typed-confirmation and exact-key bounded', () => {
  const start = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/delete-unused-info-account-records')");
  const end = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/diagnostics')", start);
  assert.ok(start >= 0 && end > start);
  const handler = server.slice(start, end);
  assert.ok(handler.includes("req.method !== 'POST'"));
  assert.ok(handler.includes("previewConfig.storageProvider !== 'azure_sql'"));
  assert.match(handler, /AZURE_SQL_SERVER !== 'ibs-eval-jh-2026\\.database\\.windows\\.net'/);
  assert.ok(handler.includes("ibs_sql_evaluation"));
  assert.ok(handler.includes("verifySupabaseRequestUser(req, {"));
  assert.ok(handler.includes("!auth.passwordAuthenticated || !isConfiguredIbsAdmin(auth.user)"));
  assert.ok(handler.includes("readJson(req, 4096)"));
  const confirmedTarget = server.slice(0, start);
  assert.ok(confirmedTarget.includes("email: 'info@woordvanlewe.co.za'"));
  assert.ok(confirmedTarget.includes("userId: '9288ffb5-f08f-441f-92b4-2730e2d5d8f9'"));
  assert.ok(confirmedTarget.includes("sermonId: 'sermon-1796362920070'"));
  assert.ok(confirmedTarget.includes("sermonId: 'sermon-fd807250-ae81-44d9-8fe9-05012713182e'"));
  assert.ok(handler.includes("store.getMigrationManifest()"));
  assert.ok(handler.includes("store.deleteRecordsForOwner(target.userId"));
  assert.ok(handler.includes("store.getMigrationAudit()"));
  assert.ok(handler.includes("otherRecordsUnchanged"));
  assert.ok(handler.includes("manifest.totals.studies === 5 && manifest.totals.sermons === 0"));
  assert.doesNotMatch(handler, /DROP TABLE|TRUNCATE TABLE|DELETE FROM auth\.|deleteUser|removeUser/i);

  const guardStart = server.indexOf("if (url.pathname !== '/api/storage/studies'");
  const guardEnd = server.indexOf("return send(res, 503", guardStart);
  assert.ok(guardStart >= 0 && guardEnd > guardStart);
  assert.ok(server.slice(guardStart, guardEnd).includes("url.pathname !== '/api/storage/delete-unused-info-account-records'"));
});

test('migration audit is preview-only, password-authenticated, administrator-only and read-only', () => {
  const start = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/migration-audit')");
  const end = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname === '/api/storage/migration-manifest')", start);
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

