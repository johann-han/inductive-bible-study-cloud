'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const wrangler = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8'));
const workerSource = fs.readFileSync(path.join(root, 'cloudflare', 'worker.mjs'), 'utf8');
const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const stagingScript = fs.readFileSync(path.join(root, 'scripts', 'stage-cloudflare-assets.mjs'), 'utf8');
const inviteFunction = fs.readFileSync(
  path.join(root, 'supabase', 'functions', 'ibs-preview-registration-admin', 'index.ts'),
  'utf8'
);

test('Cloudflare Worker configuration is isolated to the IBS preview and uses the approved Supabase storage provider', () => {
  assert.equal(wrangler.name, 'ibs-preview-cloudflare');
  assert.equal(wrangler.main, 'cloudflare/worker.mjs');
  assert.equal(wrangler.workers_dev, true);
  assert.ok(wrangler.compatibility_flags.includes('nodejs_compat'));
  assert.ok(wrangler.compatibility_flags.includes('nodejs_compat_populate_process_env'));
  assert.equal(wrangler.assets.directory, './cloudflare/public');
  assert.equal(wrangler.assets.base_path, undefined);
  assert.ok(wrangler.assets.run_worker_first.includes('/next-preview'));
  assert.ok(wrangler.assets.run_worker_first.includes('/next-preview/*'));
  assert.ok(wrangler.assets.run_worker_first.includes('/sermon-preview/*'));
  assert.equal(wrangler.vars.IS_PULL_REQUEST, 'true');
  assert.equal(wrangler.vars.IBS_CLOUDFLARE_WORKERS, 'true');
  assert.equal(wrangler.vars.IBS_PREVIEW_API_ENABLED, 'true');
  assert.equal(wrangler.vars.IBS_PREVIEW_STORAGE_PROVIDER, 'supabase');
  assert.equal(wrangler.vars.IBS_PREVIEW_AI_ENABLED, 'false');
  assert.equal(Object.hasOwn(wrangler.vars, 'IBS_PREVIEW_AZURE_SQL_SERVER'), false);
  assert.equal(Object.hasOwn(wrangler.vars, 'IBS_PREVIEW_AZURE_SQL_DATABASE'), false);
  assert.equal(Object.hasOwn(wrangler.vars, 'IBS_PREVIEW_STORAGE_API_ORIGIN'), false);
  assert.equal(Object.hasOwn(wrangler.vars, 'SUPABASE_URL'), false);
  assert.equal(Object.hasOwn(wrangler.vars, 'SUPABASE_SERVICE_ROLE_KEY'), false);
});

test('Cloudflare Worker delegates API requests to the existing Node server and redirects its root to the preview app', () => {
  assert.match(workerSource, /httpServerHandler\(server\)/);
  assert.match(workerSource, /url\.pathname === "\/"/);
  assert.match(workerSource, /\/next-preview\//);
  assert.match(workerSource, /handleKerygmaAsset/);
  assert.match(workerSource, /\/api\/cloudflare\/kerygma-asset-access/);
  assert.match(workerSource, /env\.ASSETS\.fetch\(request\)/);
  assert.match(serverSource, /\/api\/cloudflare\/kerygma-asset-access/);
  assert.match(serverSource, /process\.env\.IBS_CLOUDFLARE_WORKERS !== 'true'/);
  assert.match(serverSource, /module\.exports = \{ server \}/);
});

test('Cloudflare Worker routes IBS static assets through ASSETS before applying edge headers', () => {
  assert.match(workerSource, /url\.pathname === "\/next-preview"/);
  assert.match(workerSource, /url\.pathname === "\/next-preview\/" \|\| url\.pathname\.startsWith\("\/next-preview\/"\)/);
  assert.match(workerSource, /response = await env\.ASSETS\.fetch\(request\)/);
  assert.ok(wrangler.assets.run_worker_first.includes('/next-preview'));
  assert.ok(wrangler.assets.run_worker_first.includes('/next-preview/*'));
});

test('Cloudflare Worker sets its runtime flag before importing the Node server', () => {
  const runtimeFlag = workerSource.indexOf('process.env.IBS_CLOUDFLARE_WORKERS = "true"');
  const serverImport = workerSource.indexOf('await import("../server.js")');
  assert.ok(runtimeFlag >= 0, 'Worker runtime flag must be set');
  assert.ok(serverImport > runtimeFlag, 'Node server must be dynamically imported after the runtime flag');
  assert.doesNotMatch(workerSource, /import\s+ibsServerModule\s+from\s+["']\.\.\/server\.js["']/,
    'Static server import would evaluate before the runtime flag is set');
});

test('Cloudflare Workers skip Node filesystem-only environment and static-file paths', () => {
  const loadEnvStart = serverSource.indexOf('function loadEnv() {');
  const loadEnvDirname = serverSource.indexOf("path.join(__dirname, '.env')", loadEnvStart);
  const loadEnvWorkerGuard = serverSource.indexOf(
    "if (process.env.IBS_CLOUDFLARE_WORKERS === 'true') return;",
    loadEnvStart
  );
  assert.ok(loadEnvStart >= 0, 'loadEnv must exist');
  assert.ok(loadEnvWorkerGuard > loadEnvStart && loadEnvWorkerGuard < loadEnvDirname,
    'Workers must return before the Node-only __dirname .env lookup');

  const methodGuard = serverSource.indexOf("if (req.method !== 'GET' && req.method !== 'HEAD')");
  const workerStaticGuard = serverSource.indexOf(
    "if (process.env.IBS_CLOUDFLARE_WORKERS === 'true') {",
    methodGuard
  );
  const staticRoot = serverSource.indexOf("const staticRoot =", methodGuard);
  assert.ok(methodGuard >= 0 && workerStaticGuard > methodGuard && workerStaticGuard < staticRoot,
    'Workers must return before the Node filesystem static-file fallback');
  assert.match(serverSource, /Cloudflare serves preview files through its Static Assets binding/);
});

test('Cloudflare staging includes the complete IBS preview and the protected Kerygma files', () => {
  assert.match(stagingScript, /next-preview/);
  assert.match(stagingScript, /sermon-preview/);
  assert.match(stagingScript, /cloud-sync\.js/);
});

test('preview invitation Edge Function allows only known HTTPS preview callback hosts', () => {
  assert.match(inviteFunction, /IBS_PREVIEW_AUTH_REDIRECT_ORIGIN/);
  assert.match(inviteFunction, /startsWith\("ibs-preview-cloudflare\."/);
  assert.match(inviteFunction, /parsed\.hostname\.endsWith\("\.workers\.dev"\)/);
  assert.match(inviteFunction, /parsed\.protocol !== "https:"/);
  assert.match(inviteFunction, /DEFAULT_INVITE_REDIRECT_ORIGIN/);
});

test('Cloudflare routes preview storage directly to the Worker API when Supabase Postgres is selected', () => {
  assert.doesNotMatch(workerSource, /cloudflare:sockets|connectCloudflareSocket|__IBS_CLOUDFLARE_SQL_SOCKET_CONNECT/);
  assert.match(workerSource, /provider === ['"]supabase['"]/);
  assert.match(workerSource, /response = provider === ['"]supabase['"]/);
  assert.match(workerSource, /await nodeServerHandler\.fetch\(request, env, ctx\)/);
  assert.doesNotMatch(workerSource, /proxyPreviewStorageRequest/);
});

test('Cloudflare Worker applies browser security headers to every response', () => {
  assert.match(workerSource, /function applyCloudflareSecurityHeaders\(response, request\)/);
  for (const header of [
    'X-Content-Type-Options',
    'X-Frame-Options',
    'Referrer-Policy',
    'Permissions-Policy',
    'X-Permitted-Cross-Domain-Policies',
    'Content-Security-Policy',
    'Strict-Transport-Security'
  ]) assert.ok(workerSource.includes(header), header + ' must be applied at the Worker edge');
  assert.match(workerSource, /script-src 'self' https:\/\/cdn\.jsdelivr\.net blob:/);
  assert.match(workerSource, /response = await nodeServerHandler\.fetch\(request, env, ctx\)/);
  assert.match(workerSource, /return applyCloudflareSecurityHeaders\(response, request\)/);
});

test('Cloudflare preview does not retain Azure SQL diagnostics or migration API routes', () => {
  assert.doesNotMatch(workerSource, /api\/storage\/diagnostics/);
  assert.doesNotMatch(workerSource, /proxyPreviewStorageRequest\(request, env\)/);
  for (const route of [
    '/api/storage/diagnostics',
    '/api/storage/migration-audit',
    '/api/storage/migration-manifest',
    '/api/storage/delete-unused-info-account-records',
    '/api/storage/migrate-remaining-ibs-studies',
    '/api/storage/test-supabase-study-read-path',
    '/api/storage/test-supabase-study-write-path'
  ]) assert.ok(!workerSource.includes(route), route + ' must not be exposed by the Cloudflare Worker');
});
