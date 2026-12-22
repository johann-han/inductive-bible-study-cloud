'use strict';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIVE_SECTIONS = new Set(['observe', 'interpret', 'apply']);
const MAX_ROWS = 200;
const MAX_BOOK_LENGTH = 80;
const MAX_SERMON_ID_LENGTH = 191;
const MAX_SECTIONS_BYTES = 1024 * 1024;
const MAX_SERMON_BYTES = 6 * 1024 * 1024;

function inputError(message) {
  const error = new TypeError(message);
  error.statusCode = 400;
  return error;
}

function extractBearerToken(value) {
  const header = String(value || '');
  const scheme = header.slice(0, 6);
  const separator = header.charAt(6);
  if (scheme.toLowerCase() !== 'bearer' || (separator !== ' ' && separator !== '\t')) {
    throw Object.assign(new Error('Sign in before using cloud study storage.'), { statusCode: 401 });
  }
  const token = header.slice(7).trim();
  if (!token) throw Object.assign(new Error('Sign in before using cloud study storage.'), { statusCode: 401 });
  return token;
}

function assertOwner(userId) {
  const owner = String(userId || '').trim();
  if (!UUID_PATTERN.test(owner)) throw inputError('A verified Supabase user ID is required.');
  return owner;
}

function normalizeTimestamp(value, field, nullable = false) {
  if ((value === null || value === undefined || value === '') && nullable) return null;
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw inputError(field + ' must be a valid timestamp.');
  return parsed.toISOString();
}

function normalizeJsonObject(value, field, maxBytes) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw inputError(field + ' must be a JSON object.');
  }
  try {
    const json = JSON.stringify(value);
    if (!json || Buffer.byteLength(json, 'utf8') > maxBytes) {
      throw inputError(field + ' exceeds the allowed size.');
    }
    return JSON.parse(json);
  } catch (error) {
    if (error && error.statusCode === 400) throw error;
    throw inputError(field + ' must contain valid JSON.');
  }
}

function normalizeStudyRow(row, ownerId) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw inputError('Each study row must be an object.');
  }
  const book = String(row.book || '').trim();
  const chapter = Number(row.chapter);
  const activeSection = String(row.active_section || 'observe').trim().toLowerCase();
  if (!book || book.length > MAX_BOOK_LENGTH) {
    throw inputError('Study book must contain between 1 and ' + MAX_BOOK_LENGTH + ' characters.');
  }
  if (!Number.isSafeInteger(chapter) || chapter < 1) {
    throw inputError('Study chapter must be a positive integer.');
  }
  if (!ACTIVE_SECTIONS.has(activeSection)) {
    throw inputError('Study active_section must be observe, interpret, or apply.');
  }
  return {
    user_id: ownerId,
    book,
    chapter,
    sections: normalizeJsonObject(row.sections, 'Study sections', MAX_SECTIONS_BYTES),
    active_section: activeSection,
    updated_at: normalizeTimestamp(row.updated_at || new Date(), 'Study updated_at'),
    deleted_at: normalizeTimestamp(row.deleted_at, 'Study deleted_at', true)
  };
}

function normalizeSermonRow(row, ownerId) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    throw inputError('Each Kerygma sermon row must be an object.');
  }
  const sermonId = String(row.sermon_id || '').trim();
  if (!sermonId || sermonId.length > MAX_SERMON_ID_LENGTH) {
    throw inputError('Sermon ID must contain between 1 and ' + MAX_SERMON_ID_LENGTH + ' characters.');
  }
  return {
    user_id: ownerId,
    sermon_id: sermonId,
    sermon_data: normalizeJsonObject(row.sermon_data, 'Sermon data', MAX_SERMON_BYTES),
    updated_at: normalizeTimestamp(row.updated_at || new Date(), 'Sermon updated_at'),
    deleted_at: normalizeTimestamp(row.deleted_at, 'Sermon deleted_at', true)
  };
}

function createSupabaseStudyStore(options = {}) {
  const supabaseUrl = String(options.supabaseUrl || '').replace(/\/+$/, '');
  const anonKey = String(options.anonKey || '').trim();
  const fetcher = options.fetcher || fetch;
  if (!/^https:\/\//i.test(supabaseUrl) || !anonKey) {
    throw new Error('Supabase study storage requires a valid project URL and public anon key.');
  }

  function headers(accessToken, extra = {}) {
    const token = String(accessToken || '').trim();
    if (!token) throw Object.assign(new Error('Sign in before using cloud study storage.'), { statusCode: 401 });
    return {
      apikey: anonKey,
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      ...extra
    };
  }

  async function request(url, accessToken, init = {}) {
    const requestHeaders = headers(accessToken, init.headers || {});
    let response;
    try {
      response = await fetcher(url, {
        ...init,
        headers: requestHeaders,
        signal: AbortSignal.timeout(15000)
      });
    } catch (_) {
      throw Object.assign(new Error('Supabase study storage is temporarily unavailable. Your browser copy remains available.'), { statusCode: 503 });
    }
    const raw = await response.text().catch(() => '');
    let payload = null;
    try { payload = raw ? JSON.parse(raw) : null; } catch (_) { payload = null; }
    if (!response.ok) {
      const statusCode = response.status === 401 || response.status === 403 ? response.status
        : response.status === 400 || response.status === 413 ? 400 : 503;
      const message = statusCode === 401 || statusCode === 403
        ? 'Your account is not authorised to access these cloud records.'
        : statusCode === 400 ? 'The cloud record was rejected. Check its content and try again.'
          : 'Supabase study storage is temporarily unavailable. Your browser copy remains available.';
      throw Object.assign(new Error(message), { statusCode });
    }
    return payload;
  }

  function makeListUrl(table, select, owner) {
    const url = new URL(supabaseUrl + '/rest/v1/' + table);
    url.searchParams.set('select', select);
    url.searchParams.set('user_id', 'eq.' + owner);
    url.searchParams.set('order', 'updated_at.asc');
    return url;
  }

  async function listRows(table, select, userId, accessToken, label) {
    const owner = assertOwner(userId);
    const rows = await request(makeListUrl(table, select, owner).toString(), accessToken);
    if (!Array.isArray(rows)) {
      throw Object.assign(new Error('Supabase returned an invalid ' + label + ' response.'), { statusCode: 503 });
    }
    return rows;
  }

  async function upsertRows(table, conflictKey, userId, accessToken, rows, normalizer, label) {
    const owner = assertOwner(userId);
    if (!Array.isArray(rows)) throw inputError(label + ' rows must be an array.');
    if (rows.length > MAX_ROWS) throw inputError(label + ' batches cannot contain more than ' + MAX_ROWS + ' rows.');
    if (!rows.length) return 0;
    const normalized = rows.map(row => normalizer(row, owner));
    const url = new URL(supabaseUrl + '/rest/v1/' + table);
    url.searchParams.set('on_conflict', conflictKey);
    const saved = await request(url.toString(), accessToken, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
      body: JSON.stringify(normalized)
    });
    return Array.isArray(saved) ? saved.length : normalized.length;
  }

  return Object.freeze({
    listStudies(userId, accessToken) {
      return listRows(
        'study_records',
        'user_id,book,chapter,sections,active_section,updated_at,deleted_at',
        userId, accessToken, 'study-record'
      );
    },
    upsertStudies(userId, accessToken, rows) {
      return upsertRows(
        'study_records', 'user_id,book,chapter',
        userId, accessToken, rows, normalizeStudyRow, 'Study'
      );
    },
    listSermons(userId, accessToken) {
      return listRows(
        'kerygma_sermons',
        'user_id,sermon_id,sermon_data,updated_at,deleted_at',
        userId, accessToken, 'sermon-record'
      );
    },
    upsertSermons(userId, accessToken, rows) {
      return upsertRows(
        'kerygma_sermons', 'user_id,sermon_id',
        userId, accessToken, rows, normalizeSermonRow, 'Sermon'
      );
    }
  });
}

module.exports = {
  createSupabaseStudyStore,
  normalizeStudyRow,
  normalizeSermonRow,
  assertOwner,
  extractBearerToken
};
