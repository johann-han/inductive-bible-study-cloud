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
  const requestUrl = server.indexOf('const url = new URL(req.url', requestHandler);
  const previewGuard = server.indexOf("if (IS_PULL_REQUEST_PREVIEW && url.pathname.startsWith('/api/'))", requestHandler);
  const firstApiHandler = server.indexOf("if (req.method === 'GET' && url.pathname === '/api/standard-cross-references')", requestHandler);
  assert.ok(requestHandler >= 0 && requestUrl > requestHandler);
  assert.ok(previewGuard > requestUrl && previewGuard < firstApiHandler);
  assert.match(server.slice(previewGuard, firstApiHandler), /return send\(res, 503/);
  assert.match(server.slice(previewGuard, firstApiHandler), /Application APIs are disabled in pull request previews/);
});

test('PR previews allow only authenticated Cloudflare sermon AI with preview Auth credentials', () => {
  assert.ok(server.includes("url.pathname !== '/api/sermon-ai'"));
  assert.ok(server.includes("const hasGemini = !IS_PULL_REQUEST_PREVIEW && Boolean(process.env.GEMINI_API_KEY)"));
  assert.ok(server.includes("const hasOpenRouter = !IS_PULL_REQUEST_PREVIEW && Boolean(process.env.OPENROUTER_API_KEY)"));
  assert.ok(server.includes("const aiAuthConfig = IS_PULL_REQUEST_PREVIEW ? {"));
  assert.ok(server.includes("supabaseUrl: previewConfig.supabaseUrl"));
  assert.ok(server.includes("supabaseAnonKey: previewConfig.supabaseAnonKey"));
  assert.ok(server.includes("authorizeAIMentor(req, aiAuthConfig)"));
  assert.ok(server.includes("req.method !== 'POST'"));
  assert.ok(server.includes("Use POST to submit a sermon AI request."));
});

test('Production API handlers remain behind the preview-only conditional', () => {
  assert.ok(server.includes("if (IS_PULL_REQUEST_PREVIEW && url.pathname.startsWith('/api/'))"));
  assert.ok(server.includes("url.pathname === '/api/config'"));
  assert.ok(server.includes("url.pathname === '/api/admin/invite'"));
  assert.ok(server.includes("url.pathname === '/api/mentor'"));
});
