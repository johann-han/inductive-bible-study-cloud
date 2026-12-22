'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSupabaseWriteProbe } = require('../lib/supabase-write-probe');

const OWNER = '732da16a-b1df-4260-9f1d-e1af43252522';
const OTHER = 'c2f1e009-cd12-4527-8f90-53fd798110cc';
const PROBE = '11111111-2222-4333-8444-555555555555';

function response(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async text() { return payload === null ? '' : JSON.stringify(payload); }
  };
}

test('write probe inserts, updates, reads back, checks isolation, and deletes only its own probe', async () => {
  const calls = [];
  const probe = createSupabaseWriteProbe({
    supabaseUrl: 'https://ibs-preview.supabase.co',
    anonKey: 'public-anon-key',
    makeId: () => PROBE,
    fetcher: async (url, options) => {
      const parsed = new URL(url);
      calls.push({ parsed, options });
      const owner = parsed.searchParams.get('user_id');
      const token = parsed.searchParams.get('probe_token');
      assert.equal(options.headers.Authorization, 'Bearer signed-in-user-token');
      assert.equal(parsed.pathname, '/rest/v1/ibs_write_path_probes');
      if (options.method === 'POST') {
        const row = JSON.parse(options.body)[0];
        return response(201, [{ ...row, id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }]);
      }
      if (options.method === 'PATCH') {
        const body = JSON.parse(options.body);
        return response(200, [{
          user_id: owner.slice(3),
          probe_token: token.slice(3),
          payload: body.payload
        }]);
      }
      if (options.method === 'GET' && owner === 'eq.' + OTHER) return response(200, []);
      if (options.method === 'GET') {
        return response(200, [{
          user_id: OWNER,
          probe_token: PROBE,
          payload: { purpose: 'ibs-preview-write-path', probeToken: PROBE, revision: 2 }
        }]);
      }
      if (options.method === 'DELETE') {
        return response(200, [{ user_id: OWNER, probe_token: PROBE }]);
      }
      throw new Error('Unexpected request');
    }
  });

  const result = await probe.run(OWNER, 'signed-in-user-token', OTHER);
  assert.deepEqual(result, {
    complete: true,
    inserted: true,
    updated: true,
    readBack: true,
    crossAccountIsolated: true,
    cleanup: true,
    recordsChanged: false,
    productionStudyRecordsTouched: false,
    sermonRecordsTouched: false
  });
  assert.deepEqual(calls.map(call => call.options.method), ['POST', 'PATCH', 'GET', 'GET', 'DELETE']);
  assert.equal(calls[0].parsed.searchParams.get('user_id'), 'eq.' + OWNER);
  assert.equal(calls[1].parsed.searchParams.get('user_id'), 'eq.' + OWNER);
  assert.equal(calls[3].parsed.searchParams.get('user_id'), 'eq.' + OTHER);
  assert.equal(calls[4].parsed.searchParams.get('user_id'), 'eq.' + OWNER);
});

test('write probe refuses invalid or identical account IDs before network access', async () => {
  let called = false;
  const probe = createSupabaseWriteProbe({
    supabaseUrl: 'https://ibs-preview.supabase.co',
    anonKey: 'public-anon-key',
    fetcher: async () => { called = true; return response(200, []); }
  });
  await assert.rejects(probe.run('invalid', 'token', OTHER), /Two distinct approved account IDs/);
  await assert.rejects(probe.run(OWNER, 'token', OWNER), /Two distinct approved account IDs/);
  await assert.rejects(probe.run(OWNER, '', OTHER), /Sign in/);
  assert.equal(called, false);
});

test('write probe fails closed when cross-account RLS isolation is not observed and still cleans up', async () => {
  const methods = [];
  const probe = createSupabaseWriteProbe({
    supabaseUrl: 'https://ibs-preview.supabase.co',
    anonKey: 'public-anon-key',
    makeId: () => PROBE,
    fetcher: async (url, options) => {
      methods.push(options.method);
      const owner = new URL(url).searchParams.get('user_id');
      if (options.method === 'POST') {
        const row = JSON.parse(options.body)[0];
        return response(201, [row]);
      }
      if (options.method === 'PATCH') {
        const body = JSON.parse(options.body);
        return response(200, [{ user_id: OWNER, probe_token: PROBE, payload: body.payload }]);
      }
      if (options.method === 'GET' && owner === 'eq.' + OTHER) {
        return response(200, [{ user_id: OTHER, probe_token: PROBE }]);
      }
      if (options.method === 'DELETE') return response(200, [{ user_id: OWNER, probe_token: PROBE }]);
      return response(200, [{ user_id: OWNER, probe_token: PROBE, payload: { revision: 2 } }]);
    }
  });
  await assert.rejects(probe.run(OWNER, 'token', OTHER), /Cross-account write-probe isolation/);
  assert.equal(methods.at(-1), 'DELETE');
});
