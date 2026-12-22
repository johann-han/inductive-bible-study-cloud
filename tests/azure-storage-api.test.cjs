'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAzureStorageApiHandler } = require('../azure-storage-api/storage-handler');

const OWNER = 'c2c3f02d-0b3c-4e50-94b1-8e50ebc1e099';
const OTHER = 'f1c2f7a1-31ab-4d21-9718-b6c97a6a3f01';
const WORKER_TOKEN = 'worker-shared-secret-0123456789-abcdefghijklmnopqrstuvwxyz';
const PREVIEW_ENV = {
  IBS_PREVIEW_API_ENABLED: 'true',
  IBS_PREVIEW_STORAGE_PROVIDER: 'azure_sql',
  IBS_PREVIEW_SUPABASE_URL: 'https://ibs-preview-testing.supabase.co',
  IBS_PREVIEW_SUPABASE_ANON_KEY: 'preview-only-anon-key',
  IBS_PREVIEW_AZURE_SQL_SERVER: 'ibs-eval-jh-2026.database.windows.net',
  IBS_PREVIEW_AZURE_SQL_DATABASE: 'ibs_sql_evaluation',
  IBS_PREVIEW_AZURE_SQL_USER: 'ibs_app_user',
  IBS_PREVIEW_AZURE_SQL_PASSWORD: 'preview-only-sql-password',
  IBS_ADMIN_EMAILS: 'ibs-admin@woordvanlewe.co.za',
  IBS_AZURE_STORAGE_API_TOKEN: WORKER_TOKEN
};

function makeToken(userId, methods = ['password']) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return encode({ alg: 'none', typ: 'JWT' }) + '.' +
    encode({ sub: userId, role: 'authenticated', amr: methods.map(method => ({ method })) }) + '.signature';
}

function createFetcher(user = {}, allowed = true) {
  const calls = [];
  const fetcher = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith('/auth/v1/user')) {
      return Response.json({
        id: user.id || OWNER,
        email: user.email || 'tester@example.com',
        email_confirmed_at: user.email_confirmed_at || '2026-12-01T00:00:00Z'
      });
    }
    if (String(url).endsWith('/rest/v1/rpc/ibs_preview_has_workspace_access')) {
      return Response.json(allowed);
    }
    throw new Error('Unexpected external request: ' + url);
  };
  fetcher.calls = calls;
  return fetcher;
}

function createStoreFactory(overrides = {}) {
  const calls = { listStudies: [], upsertStudies: [], listSermons: [], upsertSermons: [] };
  const store = {
    async listStudies(userId) {
      calls.listStudies.push(userId);
      return overrides.studies || [];
    },
    async upsertStudies(userId, rows) {
      calls.upsertStudies.push({ userId, rows });
      return rows.length;
    },
    async listSermons(userId) {
      calls.listSermons.push(userId);
      return overrides.sermons || [];
    },
    async upsertSermons(userId, rows) {
      calls.upsertSermons.push({ userId, rows });
      return rows.length;
    }
  };
  return { calls, factory: () => store };
}

function request(resource, options = {}) {
  const url = 'https://ibs-storage-api.azurewebsites.net/api/storage/' + resource;
  const headers = {
    'X-IBS-Worker-Token': WORKER_TOKEN,
    ...(options.accessToken ? { Authorization: 'Bearer ' + options.accessToken } : {}),
    ...(options.headers || {})
  };
  return new Request(url, {
    method: options.method || 'GET',
    headers,
    ...(options.body === undefined ? {} : { body: options.body })
  });
}

test('Azure storage API rejects calls without the Cloudflare Worker shared token', async () => {
  const fetcher = createFetcher();
  const handler = createAzureStorageApiHandler({ env: PREVIEW_ENV, fetcher });
  const response = await handler(
    new Request('https://ibs-storage-api.azurewebsites.net/api/storage/studies'),
    {},
    'studies'
  );
  assert.equal(response.status, 401);
  assert.equal(fetcher.calls.length, 0);
});

test('Azure storage API fails closed when preview secrets are absent', async () => {
  const env = { ...PREVIEW_ENV };
  delete env.IBS_AZURE_STORAGE_API_TOKEN;
  const handler = createAzureStorageApiHandler({ env, fetcher: createFetcher() });
  const response = await handler(request('studies'), {}, 'studies');
  assert.equal(response.status, 503);
});

test('study reads use the Supabase-verified owner UUID and approved tester check', async () => {
  const fetcher = createFetcher({ id: OWNER, email: 'tester@example.com' }, true);
  const stores = createStoreFactory({
    studies: [{ book: 'Micah', chapter: 6, sections: { observe: 'Synthetic test' } }]
  });
  const handler = createAzureStorageApiHandler({
    env: PREVIEW_ENV,
    fetcher,
    storeFactory: stores.factory
  });
  const response = await handler(request('studies', { accessToken: makeToken(OWNER) }), {}, 'studies');
  assert.equal(response.status, 200);
  assert.equal(response.jsonBody.rows.length, 1);
  assert.deepEqual(stores.calls.listStudies, [OWNER]);
  assert.equal(fetcher.calls.some(call => call.url.endsWith('/rest/v1/rpc/ibs_preview_has_workspace_access')), true);
});

test('study writes persist only against the verified owner UUID', async () => {
  const fetcher = createFetcher({ id: OWNER, email: 'tester@example.com' }, true);
  const stores = createStoreFactory();
  const handler = createAzureStorageApiHandler({
    env: PREVIEW_ENV,
    fetcher,
    storeFactory: stores.factory
  });
  const rows = [{
    book: '1 Corinthians',
    chapter: 9,
    sections: { observe: 'Synthetic test row', interpret: '', doctrine: '', apply: '' },
    active_section: 'observe',
    updated_at: '2026-12-22T06:00:00.000Z',
    deleted_at: null
  }];
  const response = await handler(request('studies', {
    method: 'PUT',
    accessToken: makeToken(OWNER),
    body: JSON.stringify({ rows })
  }), {}, 'studies');
  assert.equal(response.status, 200);
  assert.deepEqual(response.jsonBody, { ok: true, saved: 1 });
  assert.deepEqual(stores.calls.upsertStudies, [{ userId: OWNER, rows }]);
  assert.notEqual(stores.calls.upsertStudies[0].userId, OTHER);
});

test('Azure storage API requires password authentication and rejects passwordless sessions', async () => {
  const fetcher = createFetcher({ id: OWNER, email: 'tester@example.com' }, true);
  const stores = createStoreFactory();
  const handler = createAzureStorageApiHandler({
    env: PREVIEW_ENV,
    fetcher,
    storeFactory: stores.factory
  });
  const response = await handler(request('studies', {
    accessToken: makeToken(OWNER, ['magiclink'])
  }), {}, 'studies');
  assert.equal(response.status, 401);
  assert.equal(stores.calls.listStudies.length, 0);
});

test('non-administrator testers cannot read or write Kerygma sermon records', async () => {
  const fetcher = createFetcher({ id: OWNER, email: 'tester@example.com' }, true);
  const stores = createStoreFactory();
  const handler = createAzureStorageApiHandler({
    env: PREVIEW_ENV,
    fetcher,
    storeFactory: stores.factory
  });
  const response = await handler(request('sermons', { accessToken: makeToken(OWNER) }), {}, 'sermons');
  assert.equal(response.status, 403);
  assert.equal(stores.calls.listSermons.length, 0);
});

test('configured administrator can access Kerygma sermons after password authentication', async () => {
  const adminId = OTHER;
  const fetcher = createFetcher({ id: adminId, email: 'ibs-admin@woordvanlewe.co.za' }, false);
  const stores = createStoreFactory({ sermons: [{ sermon_id: 'synthetic-1', sermon_data: {} }] });
  const handler = createAzureStorageApiHandler({
    env: PREVIEW_ENV,
    fetcher,
    storeFactory: stores.factory
  });
  const response = await handler(request('sermons', { accessToken: makeToken(adminId) }), {}, 'sermons');
  assert.equal(response.status, 200);
  assert.equal(response.jsonBody.rows.length, 1);
  assert.deepEqual(stores.calls.listSermons, [adminId]);
  assert.equal(fetcher.calls.some(call => call.url.endsWith('/rest/v1/rpc/ibs_preview_has_workspace_access')), false);
});

test('read-only SQL diagnostic checks connectivity and owner-scoped reads without writes', async () => {
  const fetcher = createFetcher({ id: OWNER, email: 'tester@example.com' }, true);
  const stores = createStoreFactory({
    studies: [
      { book: 'Genesis', chapter: 1, updated_at: '2026-12-22T05:00:00.000Z', deleted_at: null },
      { book: 'Micah', chapter: 6, updated_at: '2026-12-22T05:10:00.000Z', deleted_at: '2026-12-22T05:11:00.000Z' }
    ]
  });
  const handler = createAzureStorageApiHandler({
    env: PREVIEW_ENV,
    fetcher,
    storeFactory: stores.factory,
    lookup: async () => [{ address: '203.0.113.25', family: 4 }],
    tcpProbe: async address => ({ address: address.address, ok: true }),
    getSqlTrace: () => ['TLS secure event (TLSv1.2)', 'TDS packet Received']
  });
  const response = await handler(request('diagnostics', { accessToken: makeToken(OWNER) }), {}, 'diagnostics');
  assert.equal(response.status, 200);
  assert.equal(response.jsonBody.dns.ok, true);
  assert.equal(response.jsonBody.tcp.ok, true);
  assert.equal(response.jsonBody.sql.ok, true);
  assert.equal(response.jsonBody.sql.returnedRows, 2);
  assert.equal(response.jsonBody.recordsChanged, false);
  assert.deepEqual(stores.calls.listStudies, [OWNER]);
  assert.equal(stores.calls.upsertStudies.length, 0);
  assert.equal(stores.calls.upsertSermons.length, 0);
});

test('read-only SQL diagnostic reports DNS failures without attempting TCP or SQL', async () => {
  const handler = createAzureStorageApiHandler({
    env: PREVIEW_ENV,
    fetcher: createFetcher({ id: OWNER, email: 'tester@example.com' }, true),
    storeFactory: createStoreFactory().factory,
    lookup: async () => { throw Object.assign(new Error('DNS failed'), { code: 'ENOTFOUND' }); }
  });
  const response = await handler(request('diagnostics', { accessToken: makeToken(OWNER) }), {}, 'diagnostics');
  assert.equal(response.status, 200);
  assert.equal(response.jsonBody.dns.ok, false);
  assert.equal(response.jsonBody.sql.skipped, true);
  assert.equal(response.jsonBody.recordsChanged, false);
});
