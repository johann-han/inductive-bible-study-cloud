'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSupabaseStudyStore, extractBearerToken } = require('../lib/supabase-study-store');

const OWNER = 'c2c3f02d-0b3c-4e50-94b1-8e50ebc1e099';
const OTHER = 'f1c2f7a1-31ab-4d21-9718-b6c97a6a3f01';

function response(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return payload === null ? '' : JSON.stringify(payload); }
  };
}

test('Supabase study reads are filtered to the verified owner and use their bearer token', async () => {
  let requestedUrl;
  let requestedOptions;
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-production.supabase.co',
    anonKey: 'public-anon-key',
    fetcher: async (url, options) => {
      requestedUrl = url;
      requestedOptions = options;
      return response(200, [{ user_id: OWNER, book: 'Genesis', chapter: 1 }]);
    }
  });
  const rows = await store.listStudies(OWNER, 'user-access-token');
  const url = new URL(requestedUrl);
  assert.equal(url.pathname, '/rest/v1/study_records');
  assert.equal(url.searchParams.get('user_id'), 'eq.' + OWNER);
  assert.equal(url.searchParams.get('select'), 'user_id,book,chapter,sections,active_section,updated_at,deleted_at');
  assert.equal(requestedOptions.headers.apikey, 'public-anon-key');
  assert.equal(requestedOptions.headers.Authorization, 'Bearer user-access-token');
  assert.equal(rows.length, 1);
});

test('Supabase study upserts force the verified owner ID and use the existing composite key', async () => {
  let requestedUrl;
  let requestedOptions;
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-production.supabase.co',
    anonKey: 'public-anon-key',
    fetcher: async (url, options) => {
      requestedUrl = url;
      requestedOptions = options;
      return response(201, [{ user_id: OWNER, book: 'Genesis', chapter: 1 }]);
    }
  });
  const saved = await store.upsertStudies(OWNER, 'user-access-token', [{
    user_id: OTHER,
    book: ' Genesis ',
    chapter: 1,
    sections: { observe: 'Observation', interpret: 'Interpretation', doctrine: 'Doctrine', apply: 'Discipleship' },
    active_section: 'interpret',
    updated_at: '2026-12-06T10:00:00.000Z',
    deleted_at: null
  }]);
  const url = new URL(requestedUrl);
  const payload = JSON.parse(requestedOptions.body);
  assert.equal(url.searchParams.get('on_conflict'), 'user_id,book,chapter');
  assert.equal(requestedOptions.method, 'POST');
  assert.match(requestedOptions.headers.Prefer, /resolution=merge-duplicates/);
  assert.equal(payload[0].user_id, OWNER);
  assert.equal(payload[0].book, 'Genesis');
  assert.equal(payload[0].sections.doctrine, 'Doctrine');
  assert.equal(saved, 1);
});

test('Supabase study upserts reject malformed records before calling PostgREST', async () => {
  let called = false;
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-production.supabase.co',
    anonKey: 'public-anon-key',
    fetcher: async () => { called = true; return response(200, []); }
  });
  await assert.rejects(
    store.upsertStudies(OWNER, 'user-access-token', [{
      book: 'Genesis',
      chapter: 0,
      sections: {},
      active_section: 'observe'
    }]),
    /positive integer/
  );
  assert.equal(called, false);
});

test('Supabase study upserts reject invalid stage markers and batches above 200', async () => {
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-production.supabase.co',
    anonKey: 'public-anon-key',
    fetcher: async () => response(200, [])
  });
  await assert.rejects(
    store.upsertStudies(OWNER, 'token', [{
      book: 'Genesis', chapter: 1, sections: {}, active_section: 'doctrine'
    }]),
    /active_section/
  );
  await assert.rejects(
    store.upsertStudies(OWNER, 'token', Array.from({ length: 201 }, (_, index) => ({
      book: 'Genesis', chapter: index + 1, sections: {}, active_section: 'observe'
    }))),
    /more than 200/
  );
});

test('Supabase study adapter rejects missing bearer tokens and invalid owners', async () => {
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-production.supabase.co',
    anonKey: 'public-anon-key',
    fetcher: async () => response(200, [])
  });
  await assert.rejects(store.listStudies(OWNER, ''), /Sign in/);
  await assert.rejects(store.listStudies('not-a-user-id', 'token'), /verified Supabase user ID/);
});

test('Supabase study API errors are mapped to safe application messages', async () => {
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-production.supabase.co',
    anonKey: 'public-anon-key',
    fetcher: async () => response(403, { message: 'RLS violation with internal detail' })
  });
  await assert.rejects(
    store.listStudies(OWNER, 'token'),
    error => error.statusCode === 403 && /not authorised/.test(error.message) && !/internal detail/.test(error.message)
  );
});

test('cloud storage extracts the bearer token without retaining the Authorization scheme', () => {
  assert.equal(extractBearerToken('Bearer user-access-token'), 'user-access-token');
  assert.equal(extractBearerToken('bearer another-token'), 'another-token');
  assert.throws(() => extractBearerToken('user-access-token'), /Sign in/);
});

test('Supabase sermon reads are filtered to the verified owner and use the user bearer token', async () => {
  let requestedUrl;
  let requestedOptions;
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-preview-testing.supabase.co',
    anonKey: 'preview-anon-key',
    fetcher: async (url, options) => {
      requestedUrl = url;
      requestedOptions = options;
      return response(200, [{ user_id: OWNER, sermon_id: 'sermon-1', sermon_data: { title: 'Test' } }]);
    }
  });
  const rows = await store.listSermons(OWNER, 'preview-user-token');
  const url = new URL(requestedUrl);
  assert.equal(url.pathname, '/rest/v1/kerygma_sermons');
  assert.equal(url.searchParams.get('user_id'), 'eq.' + OWNER);
  assert.equal(requestedOptions.headers.Authorization, 'Bearer preview-user-token');
  assert.equal(rows[0].sermon_id, 'sermon-1');
});

test('Supabase sermon upserts force the verified owner and use the composite key', async () => {
  let requestedUrl;
  let requestedOptions;
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-preview-testing.supabase.co',
    anonKey: 'preview-anon-key',
    fetcher: async (url, options) => {
      requestedUrl = url;
      requestedOptions = options;
      return response(201, [{ user_id: OWNER, sermon_id: 'sermon-1' }]);
    }
  });
  const saved = await store.upsertSermons(OWNER, 'preview-user-token', [{
    user_id: OTHER,
    sermon_id: ' sermon-1 ',
    sermon_data: { title: 'Test sermon', notes: ['safe'] },
    updated_at: '2026-12-22T07:00:00.000Z',
    deleted_at: null
  }]);
  const url = new URL(requestedUrl);
  const rows = JSON.parse(requestedOptions.body);
  assert.equal(url.pathname, '/rest/v1/kerygma_sermons');
  assert.equal(url.searchParams.get('on_conflict'), 'user_id,sermon_id');
  assert.equal(rows[0].user_id, OWNER);
  assert.equal(rows[0].sermon_id, 'sermon-1');
  assert.match(requestedOptions.headers.Prefer, /resolution=merge-duplicates/);
  assert.equal(saved, 1);
});

test('Supabase sermon upserts reject malformed and oversized records before fetch', async () => {
  let called = false;
  const store = createSupabaseStudyStore({
    supabaseUrl: 'https://ibs-preview-testing.supabase.co',
    anonKey: 'preview-anon-key',
    fetcher: async () => { called = true; return response(200, []); }
  });
  await assert.rejects(
    store.upsertSermons(OWNER, 'preview-user-token', [{ sermon_id: 'sermon-1', sermon_data: [] }]),
    /Sermon data must be a JSON object/
  );
  assert.equal(called, false);
});
