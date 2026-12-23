'use strict';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeError(message, statusCode = 503) {
  return Object.assign(new Error(message), { statusCode });
}

function createSupabaseWriteProbe(options = {}) {
  const supabaseUrl = String(options.supabaseUrl || '').replace(/\/+$/, '');
  const anonKey = String(options.anonKey || '').trim();
  const fetcher = options.fetcher || fetch;
  const makeId = options.makeId || (() => require('node:crypto').randomUUID());
  if (!/^https:\/\//i.test(supabaseUrl) || !anonKey) {
    throw new Error('Supabase write-path verification requires a valid project URL and public anon key.');
  }

  function collectionEndpoint() {
    const url = new URL(supabaseUrl + '/rest/v1/ibs_write_path_probes');
    url.searchParams.set('select', 'id,user_id,probe_token,payload,created_at,updated_at');
    return url;
  }

  function endpoint(ownerId, probeToken) {
    const url = new URL(supabaseUrl + '/rest/v1/ibs_write_path_probes');
    url.searchParams.set('user_id', 'eq.' + ownerId);
    if (probeToken) url.searchParams.set('probe_token', 'eq.' + probeToken);
    url.searchParams.set('select', 'id,user_id,probe_token,payload,created_at,updated_at');
    return url;
  }

  async function request(url, accessToken, init = {}) {
    let response;
    try {
      response = await fetcher(url, {
        ...init,
        headers: {
          apikey: anonKey,
          Authorization: 'Bearer ' + accessToken,
          'Content-Type': 'application/json',
          ...(init.headers || {})
        },
        signal: AbortSignal.timeout(12000)
      });
    } catch (_) {
      throw safeError('Supabase write-path verification is temporarily unavailable.');
    }
    const raw = await response.text().catch(() => '');
    let payload = null;
    try { payload = raw ? JSON.parse(raw) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      throw safeError('Supabase rejected the isolated write-path verification request.', response.status === 401 ? 401 : response.status === 403 ? 403 : 503);
    }
    return payload;
  }

  async function run(ownerId, accessToken, otherOwnerId) {
    const owner = String(ownerId || '').trim();
    const other = String(otherOwnerId || '').trim();
    const token = String(accessToken || '').trim();
    if (!UUID_PATTERN.test(owner) || !UUID_PATTERN.test(other) || owner === other) {
      throw safeError('Two distinct approved account IDs are required for write-path verification.', 400);
    }
    if (!token) throw safeError('Sign in before running write-path verification.', 401);

    const probeToken = makeId();
    if (!UUID_PATTERN.test(probeToken)) throw safeError('A valid write-probe identifier could not be generated.', 500);
    const base = { purpose: 'ibs-preview-write-path', probeToken };
    let inserted = false;
    let updated = false;
    let readBack = false;
    let crossAccountIsolated = false;
    let cleanup = false;

    try {
      const created = await request(collectionEndpoint().toString(), token, {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify([{ user_id: owner, probe_token: probeToken, payload: { ...base, revision: 1 } }])
      });
      inserted = Array.isArray(created) && created.length === 1 &&
        created[0].user_id === owner && created[0].probe_token === probeToken &&
        created[0].payload && created[0].payload.revision === 1;
      if (!inserted) throw safeError('The isolated probe insert could not be verified.');

      const changedAt = new Date().toISOString();
      const changed = await request(endpoint(owner, probeToken).toString(), token, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ payload: { ...base, revision: 2 }, updated_at: changedAt })
      });
      updated = Array.isArray(changed) && changed.length === 1 &&
        changed[0].user_id === owner && changed[0].payload && changed[0].payload.revision === 2;
      if (!updated) throw safeError('The isolated probe update could not be verified.');

      const ownRows = await request(endpoint(owner, probeToken).toString(), token, { method: 'GET' });
      readBack = Array.isArray(ownRows) && ownRows.length === 1 &&
        ownRows[0].user_id === owner && ownRows[0].payload && ownRows[0].payload.revision === 2;
      if (!readBack) throw safeError('The updated isolated probe could not be read back.');

      const otherRows = await request(endpoint(other, probeToken).toString(), token, { method: 'GET' });
      crossAccountIsolated = Array.isArray(otherRows) && otherRows.length === 0;
      if (!crossAccountIsolated) throw safeError('Cross-account write-probe isolation could not be verified.');
    } finally {
      try {
        const removed = await request(endpoint(owner, probeToken).toString(), token, {
          method: 'DELETE',
          headers: { Prefer: 'return=representation' }
        });
        cleanup = Array.isArray(removed) && (
          (removed.length === 1 && removed[0].user_id === owner && removed[0].probe_token === probeToken) ||
          (!inserted && removed.length === 0)
        );
      } catch (_) {
        cleanup = false;
      }
    }

    if (!cleanup) throw safeError('The write-path test ran, but its temporary probe could not be confirmed deleted. Audit the isolated probe table before retrying.');
    return {
      complete: inserted && updated && readBack && crossAccountIsolated && cleanup,
      inserted,
      updated,
      readBack,
      crossAccountIsolated,
      cleanup,
      recordsChanged: false,
      productionStudyRecordsTouched: false,
      sermonRecordsTouched: false
    };
  }

  return Object.freeze({ run });
}

module.exports = { createSupabaseWriteProbe };
