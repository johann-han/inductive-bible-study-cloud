import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPreviewStorageApiPath,
  proxyPreviewStorageRequest
} from '../lib/cloudflare-storage-proxy.mjs';

const ORIGIN = 'https://ibs-preview.onrender.com';

test('only study and sermon data endpoints remain routed to Render during the SQL migration', () => {
  assert.equal(isPreviewStorageApiPath('/api/storage/studies'), true);
  assert.equal(isPreviewStorageApiPath('/api/storage/sermons'), true);
  assert.equal(isPreviewStorageApiPath('/api/storage/diagnostics'), false);
  assert.equal(isPreviewStorageApiPath('/api/config'), false);
  assert.equal(isPreviewStorageApiPath('/api/account/activate'), false);
  assert.equal(isPreviewStorageApiPath('/api/storage/other'), false);
  assert.equal(isPreviewStorageApiPath('/api/storage/studies/'), false);
});

test('diagnostics proxy preserves path, query and bearer token while forwarding only allowlisted headers', async () => {
  let capturedRequest;
  const request = new Request(
    'https://ibs-preview-cloudflare.woordvanlewe-assistant.workers.dev/api/storage/studies?source=cloudflare',
    {
      headers: {
        Authorization: 'Bearer test-session-token',
        Accept: 'application/json',
        Cookie: 'must-not-be-forwarded',
        Origin: 'https://untrusted.example'
      }
    }
  );

  const response = await proxyPreviewStorageRequest(
    request,
    { IBS_PREVIEW_STORAGE_API_ORIGIN: ORIGIN },
    async upstreamRequest => {
      capturedRequest = upstreamRequest;
      return Response.json({ sql: { ok: true }, recordsChanged: false });
    }
  );

  assert.equal(capturedRequest.url, ORIGIN + '/api/storage/studies?source=cloudflare');
  assert.equal(capturedRequest.method, 'GET');
  assert.equal(capturedRequest.headers.get('authorization'), 'Bearer test-session-token');
  assert.equal(capturedRequest.headers.get('accept'), 'application/json');
  assert.equal(capturedRequest.headers.get('cookie'), null);
  assert.equal(capturedRequest.headers.get('origin'), null);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-ibs-storage-backend'), 'render-preview');
  assert.deepEqual(await response.json(), { sql: { ok: true }, recordsChanged: false });
});

test('study writes stream their body to Render and retain content type and bearer token', async () => {
  let capturedRequest;
  const payload = JSON.stringify({ rows: [{ book: '1 Corinthians', chapter: 9 }] });
  const request = new Request(
    'https://ibs-preview-cloudflare.woordvanlewe-assistant.workers.dev/api/storage/studies',
    {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer study-session-token',
        'Content-Type': 'application/json'
      },
      body: payload
    }
  );

  const response = await proxyPreviewStorageRequest(
    request,
    { IBS_PREVIEW_STORAGE_API_ORIGIN: ORIGIN },
    async upstreamRequest => {
      capturedRequest = upstreamRequest;
      assert.equal(await upstreamRequest.text(), payload);
      return Response.json({ ok: true, saved: 1 });
    }
  );

  assert.equal(capturedRequest.url, ORIGIN + '/api/storage/studies');
  assert.equal(capturedRequest.method, 'PUT');
  assert.equal(capturedRequest.headers.get('authorization'), 'Bearer study-session-token');
  assert.equal(capturedRequest.headers.get('content-type'), 'application/json');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, saved: 1 });
});

test('invalid or missing Render origin fails closed without making an upstream request', async () => {
  let called = false;
  const request = new Request(
    'https://ibs-preview-cloudflare.woordvanlewe-assistant.workers.dev/api/storage/studies'
  );

  for (const origin of ['', 'http://ibs-preview.onrender.com', 'https://evil.example', 'https://user@ibs-preview.onrender.com']) {
    const response = await proxyPreviewStorageRequest(
      request,
      { IBS_PREVIEW_STORAGE_API_ORIGIN: origin },
      async () => {
        called = true;
        return Response.json({});
      }
    );
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /not configured/);
  }

  assert.equal(called, false);
});

test('upstream transport failures return a generic no-store response without leaking details', async () => {
  const request = new Request(
    'https://ibs-preview-cloudflare.woordvanlewe-assistant.workers.dev/api/storage/studies'
  );

  const response = await proxyPreviewStorageRequest(
    request,
    { IBS_PREVIEW_STORAGE_API_ORIGIN: ORIGIN },
    async () => {
      throw new Error('private SQL hostname, password and token must not leak');
    }
  );

  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.match(body.error, /temporarily unavailable/);
  assert.doesNotMatch(JSON.stringify(body), /private SQL hostname|password|token/);
});

test('unrelated paths are not proxied even if the helper is called directly', async () => {
  let called = false;
  const request = new Request('https://worker.example/api/config');
  const response = await proxyPreviewStorageRequest(
    request,
    { IBS_PREVIEW_STORAGE_API_ORIGIN: ORIGIN },
    async () => {
      called = true;
      return Response.json({});
    }
  );
  assert.equal(response.status, 404);
  assert.equal(called, false);
});
