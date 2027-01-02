'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('production Cloudflare Worker is isolated from the preview Worker', () => {
  const config = JSON.parse(read('wrangler.production.jsonc'));
  assert.equal(config.name, 'ibs-production-cloudflare');
  assert.equal(config.main, 'cloudflare/production-worker.mjs');
  assert.equal(config.assets.directory, './cloudflare-production/public');
  assert.equal(config.assets.binding, 'ASSETS');
  assert.equal(config.assets.not_found_handling, 'single-page-application');
  assert.equal(config.vars.IBS_CLOUDFLARE_WORKERS, 'true');
  assert.equal(config.vars.IBS_NEXT_APP_PRODUCTION, 'true');
  assert.equal(config.vars.IBS_STORAGE_PROVIDER, 'supabase');
  assert.equal(config.vars.IBS_AZURE_SQL_ENABLED, 'false');
  assert.equal(config.vars.IS_PULL_REQUEST, undefined);
  assert.equal(config.vars.IBS_PREVIEW_API_ENABLED, undefined);
  assert.equal(config.routes, undefined);
  const deployWorkflow = read('.github/workflows/cloudflare-production-deploy.yml');
  assert.match(deployWorkflow, /paths:\s*\n\s*-\s*"\.cloudflare-production-deploy"/);
  assert.doesNotMatch(deployWorkflow, /workflow_dispatch/);
});

test('production Worker sends APIs to Node and static content to Workers Assets', () => {
  const worker = read('cloudflare/production-worker.mjs');
  assert.match(worker, /httpServerHandler/);
  assert.match(worker, /nodeServerHandler\.fetch\(request, env, ctx\)/);
  assert.match(worker, /env\.ASSETS\.fetch\(request\)/);
  assert.match(worker, /url\.pathname === "\/healthz" \|\| url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(worker, /passwordAuthenticated !== true/);
  assert.match(worker, /isAdmin !== true/);
});

test('production Node server does not bind a socket inside Cloudflare Workers', () => {
  const server = read('server.js');
  assert.match(server, /if \(process\.env\.IBS_CLOUDFLARE_WORKERS === 'true'\) return;/);
  assert.match(server, /if \(process\.env\.IBS_CLOUDFLARE_WORKERS !== 'true'\) \{\s*server\.listen/);
  assert.match(server, /module\.exports = \{ server \};/);
});

test('production asset staging includes the React build and protected Kerygma scripts', () => {
  const script = read('scripts/stage-cloudflare-production-assets.mjs');
  assert.match(script, /next-app-dist/);
  assert.match(script, /sermon-preview/);
  assert.match(script, /sermon[\\/]cloud-sync\.js/);
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['stage:cloudflare:production'], 'node scripts/stage-cloudflare-production-assets.mjs');
});
