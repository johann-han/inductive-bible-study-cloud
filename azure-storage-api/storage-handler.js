'use strict';

const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const net = require('node:net');
const {
  getPreviewApiConfiguration
} = require('../../lib/preview-api-policy');
const { hasPasswordAuthMethod } = require('../../lib/supabase-auth-method');
const {
  createAzureSqlStore,
  getLastSqlConnectionTrace
} = require('../../lib/azure-sql-store');

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_ROWS = 200;
const ADMIN_ONLY_RESOURCES = new Set(['sermons']);

function getHeader(request, name) {
  if (request && request.headers && typeof request.headers.get === 'function') {
    return request.headers.get(name) || '';
  }
  const headers = request && request.headers || {};
  return String(headers[name.toLowerCase()] || headers[name] || '');
}

function response(status, payload) {
  return {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    },
    jsonBody: payload
  };
}

function safeTokenMatch(received, expected) {
  const left = Buffer.from(String(received || ''));
  const right = Buffer.from(String(expected || ''));
  return left.length >= 32 && left.length === right.length &&
    crypto.timingSafeEqual(left, right);
}

function isConfiguredAdmin(user, env) {
  const allowed = String(env.IBS_ADMIN_EMAILS || '')
    .split(',')
    .map(value => value.trim().toLowerCase())
    .filter(Boolean);
  const email = String(user && user.email || '').trim().toLowerCase();
  const confirmed = !!(user && (user.email_confirmed_at || user.confirmed_at));
  return confirmed && !!email && allowed.includes(email);
}

function getBearerToken(request) {
  const match = String(getHeader(request, 'authorization')).match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

async function verifySupabaseUser(request, config, fetcher) {
  const accessToken = getBearerToken(request);
  if (!accessToken) {
    throw Object.assign(new Error('Sign in before using IBS cloud storage.'), { statusCode: 401 });
  }

  let authResponse;
  try {
    authResponse = await fetcher(config.supabaseUrl + '/auth/v1/user', {
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: 'Bearer ' + accessToken
      },
      signal: AbortSignal.timeout(10000)
    });
  } catch (_) {
    throw Object.assign(new Error('The IBS sign-in service is temporarily unavailable.'), { statusCode: 503 });
  }

  if (!authResponse.ok) {
    throw Object.assign(new Error('Your IBS sign-in session is invalid or has expired.'), { statusCode: 401 });
  }
  const user = await authResponse.json().catch(() => null);
  if (!user || !user.id || !user.email ||
      !(user.email_confirmed_at || user.confirmed_at)) {
    throw Object.assign(new Error('A verified IBS account is required.'), { statusCode: 401 });
  }
  if (!hasPasswordAuthMethod(accessToken, user.id)) {
    throw Object.assign(new Error('Sign in with your IBS email address and password to access cloud storage.'), { statusCode: 401 });
  }
  return { user, accessToken };
}

async function verifyWorkspaceAccess(user, accessToken, config, env, fetcher) {
  const admin = isConfiguredAdmin(user, env);
  if (admin) return { admin: true };

  let accessResponse;
  try {
    accessResponse = await fetcher(config.supabaseUrl + '/rest/v1/rpc/ibs_preview_has_workspace_access', {
      method: 'POST',
      headers: {
        apikey: config.supabaseAnonKey,
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json'
      },
      body: '{}',
      signal: AbortSignal.timeout(10000)
    });
  } catch (_) {
    throw Object.assign(new Error('IBS tester approval could not be verified. Please try again.'), { statusCode: 503 });
  }
  if (!accessResponse.ok) {
    throw Object.assign(new Error('IBS tester approval could not be verified. Please try again.'), { statusCode: 503 });
  }
  const allowed = await accessResponse.json().catch(() => false);
  if (allowed !== true) {
    throw Object.assign(new Error('Your IBS account is not approved for the preview workspace.'), { statusCode: 403 });
  }
  return { admin: false };
}

function createStoreFactory() {
  return env => createAzureSqlStore({
    sql: require('mssql'),
    env: {
      ...env,
      // Enable bounded TDS lifecycle diagnostics without enabling the
      // Cloudflare-specific socket connector in this Azure-hosted process.
      IS_PULL_REQUEST: 'true'
    }
  });
}

function tcpProbe(address, port, timeoutMs = 4000) {
  return new Promise(resolve => {
    let finished = false;
    const socket = net.createConnection({
      host: address.address,
      port,
      family: address.family
    });
    const finish = result => {
      if (finished) return;
      finished = true;
      socket.destroy();
      resolve({ address: address.address, ...result });
    };
    socket.setTimeout(timeoutMs, () => finish({ ok: false, errorCode: 'ETIMEDOUT' }));
    socket.once('connect', () => finish({ ok: true }));
    socket.once('error', error => finish({
      ok: false,
      errorCode: error && error.code ? String(error.code) : 'TCP_CONNECT_FAILED'
    }));
  });
}

function getSqlErrorNumber(error) {
  const candidates = [
    error && error.number,
    error && error.originalError && error.originalError.number,
    error && error.originalError && error.originalError.info && error.originalError.info.number,
    error && error.precedingErrors && error.precedingErrors[0] && error.precedingErrors[0].number
  ];
  const found = candidates.find(value => Number.isInteger(value));
  return found === undefined ? null : found;
}

function createAzureStorageApiHandler(dependencies = {}) {
  const env = dependencies.env || process.env;
  const fetcher = dependencies.fetcher || fetch;
  const lookup = dependencies.lookup || ((host) => dns.lookup(host, { all: true, verbatim: true }));
  const runTcpProbe = dependencies.tcpProbe || tcpProbe;
  const storeFactory = dependencies.storeFactory || createStoreFactory();
  const getSqlTrace = dependencies.getSqlTrace || getLastSqlConnectionTrace;
  let cachedStore = null;
  let cachedStoreConfig = '';

  function getStore(config) {
    const key = JSON.stringify(config.sqlEnv);
    if (!cachedStore || cachedStoreConfig !== key) {
      cachedStore = storeFactory(config.sqlEnv);
      cachedStoreConfig = key;
    }
    return cachedStore;
  }

  async function readJsonBody(request) {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
      throw Object.assign(new Error('The study batch exceeds the allowed request size.'), { statusCode: 413 });
    }
    let body;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch (_) {
      throw Object.assign(new Error('The request body must contain valid JSON.'), { statusCode: 400 });
    }
    if (!body || typeof body !== 'object' || Array.isArray(body) || !Array.isArray(body.rows)) {
      throw Object.assign(new Error('The request body must contain a rows array.'), { statusCode: 400 });
    }
    if (body.rows.length > MAX_ROWS) {
      throw Object.assign(new Error('Study batches cannot contain more than ' + MAX_ROWS + ' rows.'), { statusCode: 400 });
    }
    return body;
  }

  async function runDiagnostic(user, config) {
    const host = config.sqlEnv.AZURE_SQL_SERVER;
    const port = Number(config.sqlEnv.AZURE_SQL_PORT || 1433);
    const startedAt = Date.now();
    let addresses = [];
    try {
      addresses = await lookup(host);
    } catch (error) {
      return {
        host,
        port,
        dns: { ok: false, errorCode: error && error.code ? String(error.code) : 'DNS_LOOKUP_FAILED' },
        tcp: { ok: false, skipped: true },
        sql: { ok: false, skipped: true },
        elapsedMs: Date.now() - startedAt,
        recordsChanged: false
      };
    }

    if (!Array.isArray(addresses) || !addresses.length) {
      return {
        host,
        port,
        dns: { ok: false, errorCode: 'DNS_NO_ADDRESSES' },
        tcp: { ok: false, skipped: true },
        sql: { ok: false, skipped: true },
        elapsedMs: Date.now() - startedAt,
        recordsChanged: false
      };
    }

    const tcpResults = [];
    for (const address of addresses.slice(0, 8)) {
      tcpResults.push(await runTcpProbe(address, port));
    }
    const tcpOk = tcpResults.some(item => item.ok === true);
    if (!tcpOk) {
      return {
        host,
        port,
        dns: { ok: true, addresses },
        tcp: { ok: false, results: tcpResults },
        sql: { ok: false, skipped: true },
        elapsedMs: Date.now() - startedAt,
        recordsChanged: false
      };
    }

    try {
      const studies = await getStore(config).listStudies(user.id);
      return {
        host,
        port,
        dns: { ok: true, addresses },
        tcp: { ok: true, results: tcpResults },
        sql: {
          ok: true,
          query: 'owner-scoped study_records SELECT',
          returnedRows: studies.length,
          studies: studies.slice(0, 20).map(row => ({
            book: row.book,
            chapter: row.chapter,
            updatedAt: row.updated_at || row.updatedAt || null,
            deleted: !!row.deleted_at
          }))
        },
        elapsedMs: Date.now() - startedAt,
        recordsChanged: false
      };
    } catch (error) {
      const code = error && typeof error.code === 'string' && /^[A-Z0-9_-]{1,32}$/i.test(error.code)
        ? error.code
        : 'SQL_QUERY_FAILED';
      const trace = (getSqlTrace() || []).slice(-18);
      return {
        host,
        port,
        dns: { ok: true, addresses },
        tcp: { ok: true, results: tcpResults },
        sql: {
          ok: false,
          errorCode: code,
          errorName: error && error.name ? String(error.name).slice(0, 48) : 'Error',
          errorDetails: trace,
          ...(getSqlErrorNumber(error) === null ? {} : { errorNumber: getSqlErrorNumber(error) })
        },
        elapsedMs: Date.now() - startedAt,
        recordsChanged: false
      };
    }
  }

  return async function handleStorageRequest(request, context, resource) {
    const pathAllowed = ['studies', 'sermons', 'diagnostics'].includes(resource);
    if (!pathAllowed) return response(404, { error: 'Not found.' });

    const method = String(request.method || 'GET').toUpperCase();
    if (resource === 'diagnostics' && method !== 'GET') {
      return response(405, { error: 'Use GET to run the read-only connectivity diagnostic.' });
    }
    if (resource !== 'diagnostics' && method !== 'GET' && method !== 'PUT') {
      return response(405, { error: 'Use GET to read records or PUT to save a batch.' });
    }

    const expectedToken = String(env.IBS_AZURE_STORAGE_API_TOKEN || '');
    if (expectedToken.length < 32) {
      return response(503, { error: 'The Azure storage API is not configured.' });
    }
    if (!safeTokenMatch(getHeader(request, 'x-ibs-worker-token'), expectedToken)) {
      return response(401, { error: 'The request did not originate from the authorised IBS Worker.' });
    }

    const previewConfig = getPreviewApiConfiguration({
      ...env,
      IS_PULL_REQUEST: 'true'
    });
    if (!previewConfig.enabled) {
      return response(503, { error: 'The isolated Azure storage configuration is incomplete or invalid.' });
    }

    try {
      const auth = await verifySupabaseUser(request, previewConfig, fetcher);
      const access = await verifyWorkspaceAccess(
        auth.user, auth.accessToken, previewConfig, env, fetcher
      );
      if (ADMIN_ONLY_RESOURCES.has(resource) && !access.admin) {
        return response(403, { error: 'Kerygma storage is available to the IBS administrator only.' });
      }

      if (resource === 'diagnostics') {
        return response(200, await runDiagnostic(auth.user, previewConfig));
      }

      const store = getStore(previewConfig);
      if (method === 'GET') {
        const rows = resource === 'studies'
          ? await store.listStudies(auth.user.id)
          : await store.listSermons(auth.user.id);
        return response(200, { rows });
      }

      const body = await readJsonBody(request);
      const saved = resource === 'studies'
        ? await store.upsertStudies(auth.user.id, body.rows)
        : await store.upsertSermons(auth.user.id, body.rows);
      return response(200, { ok: true, saved });
    } catch (error) {
      const status = Number.isInteger(error && error.statusCode) &&
        [400, 401, 403, 413, 503].includes(error.statusCode)
        ? error.statusCode
        : 503;
      return response(status, {
        error: status === 503
          ? 'The Azure storage service is temporarily unavailable. Your local study data remains available.'
          : error.message
      });
    }
  };
}

module.exports = {
  createAzureStorageApiHandler,
  safeTokenMatch,
  tcpProbe
};
