'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const ibsApp = read('next-app/src/App.tsx');
const ibsAuth = read('next-app/src/lib/ibs-auth.ts');
const kerygmaApp = read('sermon-preview/app.js');

test('IBS exposes Kerygma navigation only after the signed-in account is verified as the administrator', () => {
  assert.match(ibsApp, /\{kerygmaAdminAccess && <>/);
  assert.ok(ibsApp.includes('{kerygmaAdminAccess && <button className="soft-button"'));
  assert.ok(ibsApp.includes("window.location.assign('/sermon-preview/index.html')"));
  assert.match(ibsApp, /fetch\('\/api\/admin\/status'/);
  assert.match(ibsApp, /status\.isAdmin === true && status\.passwordAuthenticated === true/);
});

test('Kerygma provides a direct return link to the IBS workspace', () => {
  assert.match(kerygmaApp, /makeButton\('IBS Workspace ↗'[\s\S]*?window\.location\.assign\('\/'\)/);
});

test('IBS and Kerygma explicitly use the same Supabase auth storage key', () => {
  const storageKeyExpression = /storageKey:\s*'sb-'\s*\+\s*projectRef\s*\+\s*'-auth-token'/;
  assert.match(ibsAuth, storageKeyExpression);
  assert.match(kerygmaApp, storageKeyExpression);
  assert.match(ibsAuth, /new URL\(url\)\.hostname\.split\('\.'\)\[0\]/);
  assert.match(kerygmaApp, /new URL\(config\.supabaseUrl\)\.hostname\.split\('\.'\)\[0\]/);
});

test('Kerygma reads the shared IBS session on startup but does not sync cloud sermons automatically', () => {
  const startupStart = kerygmaApp.indexOf('// Kerygma and IBS are served from the same origin.');
  const startupEnd = kerygmaApp.indexOf('window.KerygmaRebuild =', startupStart);
  assert.ok(startupStart >= 0 && startupEnd > startupStart);
  const startup = kerygmaApp.slice(startupStart, startupEnd);
  assert.match(startup, /auth\.getSession\(\)/);
  assert.doesNotMatch(startup, /previewCloudSermons|syncCloudSermons|confirmSync/);
  assert.match(kerygmaApp, /Confirm and sync sermons/);
});


test('the Kerygma direct URL loads application code only after the shared IBS administrator check succeeds', () => {
  const html = read('sermon-preview/index.html');
  const gate = read('sermon-preview/access-gate.js');
  const server = read('server.js');
  assert.match(html, /src="\/sermon-preview\/access-gate\.js/);
  assert.doesNotMatch(html, /src="\/sermon-preview\/(?:data|archive|claim-review|cloud-adapter|app)\.js/);
  assert.match(gate, /fetch\('\/api\/admin\/status'/);
  assert.match(gate, /adminStatus\.isAdmin !== true/);
  assert.match(gate, /adminStatus\.passwordAuthenticated !== true/);
  assert.match(gate, /for \(const src of APP_SCRIPTS\) await loadScript\(src, session\.access_token\)/);
  assert.ok(gate.includes('response = await fetch(src, {'));
  assert.ok(gate.includes("headers: { Authorization: 'Bearer ' + accessToken }"));
  assert.match(gate, /URL\.createObjectURL/);
  assert.match(gate, /\/sermon-preview\/cloud-sync\.js/);
  assert.match(kerygmaApp, /fetch\('\/api\/config'/);
  assert.match(kerygmaApp, /fetch\('\/api\/kerygma\/sermon-ai'/);
  assert.match(server, /url\.pathname === '\/api\/kerygma\/sermon-ai' && !isConfiguredIbsAdmin\(auth\.user\)/);
  assert.match(server, /url\.pathname === '\/api\/kerygma\/sermon-ai'/);
  assert.match(server, /resolveStaticFilePath\(\{ rootDir: __dirname, staticRoot, pathname \}\)/);
  const staticRoutePosition = server.indexOf('const staticRoute = resolveStaticFilePath');
  const protectedAssetCheck = server.indexOf('if (staticRoute.requiresKerygmaAdmin && (IS_NEXT_APP_PRODUCTION || IS_PULL_REQUEST_PREVIEW))', staticRoutePosition);
  const staticFileRead = server.indexOf('fs.readFile(filePath', staticRoutePosition);
  assert.ok(staticRoutePosition >= 0 && protectedAssetCheck > staticRoutePosition && staticFileRead > protectedAssetCheck);
  assert.match(server, /if \(!auth\.passwordAuthenticated \|\| !isConfiguredIbsAdmin\(auth\.user\)\)/);
});

test('Kerygma sign-out explains that the shared session applies to both applications', () => {
  assert.match(kerygmaApp, /Sign out of both apps/);
  assert.match(kerygmaApp, /Sign out of both IBS and Kerygma on this browser/);
});


test('Kerygma asset loader retries transient gateway failures and identifies the failing component', () => {
  const gate = fs.readFileSync(path.join(__dirname, '..', 'sermon-preview', 'access-gate.js'), 'utf8');
  assert.match(gate, /\[502, 503, 504\]\.includes\(response\.status\)/);
  assert.match(gate, /Kerygma component ' \+ src \+ ' could not be loaded \(HTTP '/);
  assert.match(gate, /Could not reach Kerygma component ' \+ src/);
});


test('PR preview frontend is built during deployment rather than at server startup', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const startup = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'start.js'), 'utf8');
  const buildScript = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'build-pr-preview.js'), 'utf8');
  assert.equal(packageJson.scripts.postinstall, 'node scripts/build-pr-preview.js');
  assert.match(startup, /Never run Vite while the web service is starting/);
  assert.doesNotMatch(startup, /require\('vite'\)/);
  assert.match(buildScript, /process\.env\.IS_PULL_REQUEST !== 'true'/);
  assert.match(buildScript, /await build\(\{ configFile: viteConfig \}\)/);
});
