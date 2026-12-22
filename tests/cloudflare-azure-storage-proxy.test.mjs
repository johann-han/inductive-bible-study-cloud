import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAzureStorageApiPath,
  proxyAzureStorageApiRequest
} from '../lib/cloudflare-azure-storage-proxy.mjs';

const ORIGIN = 'https://ibs-storage-api.azurewebsites.net';
const TOKEN = 'worker-shared-secret-0123456789-abcdefghijklmnopqrstuvwxyz';

test('only the read-only diagnostic is enabled on the Azure API route during Gate 1', () => {
  assert.equal(isAzureStorageApiPath('/api/storage/diagnostics'), true);
  assert.equal(isAzureStorageApiPath('/api/storage/studies'), false);
  assert.equal(isAzureStorageApiPath('/api/storage/sermons'), false);
  assert.equal(isAzureStorageApiPath('/api/config'), false);
});

test('Azure API proxy adds the internal Worker token and forwards only safe request headers', async () => {
  let captured;
  const request = new Request('https://ibs-preview-cloudflare.woordvanlewe-assistant.workers.dev/api/storage/diagnostics', {
    headers: {
      Authorization: 'Bearer preview-session-token',
      Accept: 'application/json',
      Cookie: 'must-not-be-forwarded',
      Origin: 'https://untrusted.example'
    }
  });
  const response = await proxyAzureStorageApiRequest(request, {
    IBS_AZURE_STORAGE_API_ORIGIN: ORIGIN,
    IBS_AZURE_STORAGE_API_TOKEN: TOKEN
  }, async upstreamRequest => {
    captured = upstreamRequest;
    return Response.json({ sql: { ok: true }, recordsChanged: false });
  });

  assert.equal(captured.url, ORIGIN + '/api/storage/diagnostics');
  assert.equal(captured.method, 'GET');
  assert.equal(captured.headers.get('authorization'), 'Bearer preview-session-token');
  assert.equal(captured.headers.get('x-ibs-worker-token'), TOKEN);
  assert.equal(captured.headers.get('cookie'), null);
  assert.equal(captured.headers.get('origin'), null);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-ibs-storage-backend'), 'azure-sql-api');
  assert.deepEqual(await response.json(), { sql: { ok: true }, recordsChanged: false });
});

test('Azure API proxy rejects invalid origins and short internal tokens without making requests', async () => {
  let called = false;
  const request = new Request('https://worker.example/api/storage/diagnostics');
  const configurations = [
    { IBS_AZURE_STORAGE_API_ORIGIN: '', IBS_AZURE_STORAGE_API_TOKEN: TOKEN },
    { IBS_AZURE_STORAGE_API_ORIGIN: 'http://ibs-storage-api.azurewebsites.net', IBS_AZURE_STORAGE_API_TOKEN: TOKEN },
    { IBS_AZURE_STORAGE_API_ORIGIN: 'https://evil.example', IBS_AZURE_STORAGE_API_TOKEN: TOKEN },
    { IBS_AZURE_STORAGE_API_ORIGIN: 'https://user@ibs-storage-api.azurewebsites.net', IBS_AZURE_STORAGE_API_TOKEN: TOKEN },
    { IBS_AZURE_STORAGE_API_ORIGIN: ORIGIN, IBS_AZURE_STORAGE_API_TOKEN: 'short' }
  ];
  for (const env of configurations) {
    const response = await proxyAzureStorageApiRequest(request, env, async () => {
      called = true;
      return Response.json({});
    });
    assert.equal(response.status, 503);
  }
  assert.equal(called, false);
});

test('Azure API proxy does not route non-allowlisted paths', async () => {
  let called = false;
  const request = new Request('https://worker.example/api/storage/studies');
  const response = await proxyAzureStorageApiRequest(request, {
    IBS_AZURE_STORAGE_API_ORIGIN: ORIGIN,
    IBS_AZURE_STORAGE_API_TOKEN: TOKEN
  }, async () => {
    called = true;
    return Response.json({});
  });
  assert.equal(response.status, 404);
  assert.equal(called, false);
});

test('Azure API transport errors return a generic no-store response', async () => {
  const response = await proxyAzureStorageApiRequest(
    new Request('https://worker.example/api/storage/diagnostics'),
    { IBS_AZURE_STORAGE_API_ORIGIN: ORIGIN, IBS_AZURE_STORAGE_API_TOKEN: TOKEN },
    async () => { throw new Error('private SQL host, token and password'); }
  );
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.doesNotMatch(JSON.stringify(body), /private SQL host|token|password/);
});
