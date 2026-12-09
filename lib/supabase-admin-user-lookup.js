'use strict';

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Look up an existing Supabase Auth user by email using the trusted admin API.
 * Auth's filter is a partial match, so always perform a separate exact,
 * case-insensitive comparison before returning a user.
 */
async function findSupabaseAuthUserByEmail({
  supabaseUrl,
  serviceKey,
  email,
  fetchImpl = fetch
}) {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || normalizedEmail.length > 254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalizedEmail)) {
    throw Object.assign(new Error('A valid email address is required for account lookup.'), { statusCode: 400 });
  }
  if (!supabaseUrl || !serviceKey) {
    throw Object.assign(new Error('The Supabase account lookup service is not configured.'), { statusCode: 503 });
  }

  const baseUrl = String(supabaseUrl).replace(/\\/+$/, '');
  const url = new URL(baseUrl + '/auth/v1/admin/users');
  url.searchParams.set('filter', normalizedEmail);
  url.searchParams.set('page', '1');
  url.searchParams.set('per_page', '100');

  let response;
  try {
    response = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: 'Bearer ' + serviceKey,
        Accept: 'application/json'
      },
      signal: AbortSignal.timeout(10000)
    });
  } catch (_) {
    throw Object.assign(new Error('The existing Supabase account could not be checked.'), { statusCode: 503 });
  }

  if (!response || !response.ok) {
    throw Object.assign(new Error('The existing Supabase account could not be checked.'), {
      statusCode: response && response.status === 429 ? 429 : 502
    });
  }

  let payload;
  try {
    payload = await response.json();
  } catch (_) {
    throw Object.assign(new Error('The Supabase account lookup returned an invalid response.'), { statusCode: 502 });
  }

  if (!payload || !Array.isArray(payload.users)) {
    throw Object.assign(new Error('The Supabase account lookup returned an invalid response.'), { statusCode: 502 });
  }

  return payload.users.find(user =>
    user && normalizeEmail(user.email) === normalizedEmail
  ) || null;
}

module.exports = { findSupabaseAuthUserByEmail };
