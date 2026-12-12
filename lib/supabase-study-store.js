'use strict';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ACTIVE_SECTIONS = new Set(['observe', 'interpret', 'apply']);
const MAX_ROWS = 200;
const MAX_BOOK_LENGTH = 80;
const MAX_SECTIONS_BYTES = 1024 * 1024;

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
  if (!row.sections || typeof row.sections !== 'object' || Array.isArray(row.sections)) {
    throw inputError('Study sections must be a JSON object.');
  }
  let sections;
  try {
    const json = JSON.stringify(row.sections);
    if (!json || Buffer.byteLength(json, 'utf8') > MAX_SECTIONS_BYTES) {
      throw inputError('Study sections exceed the allowed size.');
    }
    sections = JSON.parse(json);
  } catch (error) {
    if (error && error.statusCode === 400) throw error;
    throw inputError('Study sections must contain valid JSON.');
  }
  return {
    user_id: ownerId,
    book,
    chapter,
    sections,
    active_section: activeSection,
    updated_at: normalizeTimestamp(row.updated_at || new Date(), 'Study updated_at'),
    deleted_at: normalizeTimestamp(row.deleted_at, 'Study deleted_at', true)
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
        ? 'Your account is not authorised to access these study records.'
        : statusCode === 400 ? 'The study record was rejected. Check its content and try again.'
          : 'Supabase study storage is temporarily unavailable. Your browser copy remains available.';
      throw Object.assign(new Error(message), { statusCode });
    }
    return payload;
  }

  return {
    async listStudies(userId, accessToken) {
      const owner = assertOwner(userId);
      const url = new URL(supabaseUrl + '/rest/v1/study_records');
      url.searchParams.set('select', 'user_id,book,chapter,sections,active_section,updated_at,deleted_at');
      url.searchParams.set('user_id', 'eq.' + owner);
      url.searchParams.set('order', 'updated_at.asc');
      const rows = await request(url.toString(), accessToken);
      if (!Array.isArray(rows)) throw Object.assign(new Error('Supabase returned an invalid study-record response.'), { statusCode: 503 });
      return rows;
    },

    async upsertStudies(userId, accessToken, rows) {
      const owner = assertOwner(userId);
      if (!Array.isArray(rows)) throw inputError('Study rows must be an array.');
      if (rows.length > MAX_ROWS) throw inputError('Study batches cannot contain more than ' + MAX_ROWS + ' rows.');
      if (!rows.length) return 0;
      const normalized = rows.map(row => normalizeStudyRow(row, owner));
      const url = new URL(supabaseUrl + '/rest/v1/study_records');
      url.searchParams.set('on_conflict', 'user_id,book,chapter');
      const saved = await request(url.toString(), accessToken, {
        method: 'POST',
        headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(normalized)
      });
      return Array.isArray(saved) ? saved.length : normalized.length;
    }
  };
}

module.exports = {
  createSupabaseStudyStore,
  normalizeStudyRow,
  assertOwner,
  extractBearerToken
};
