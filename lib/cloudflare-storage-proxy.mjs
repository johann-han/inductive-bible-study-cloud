const ALLOWED_STORAGE_PATHS = new Set([
  '/api/storage/studies',
  '/api/storage/sermons'
]);

const FORWARDED_REQUEST_HEADERS = ['authorization', 'content-type', 'accept'];
const FORWARDED_RESPONSE_HEADERS = [
  'content-type',
  'retry-after',
  'www-authenticate'
];

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-IBS-Storage-Backend': 'render-preview'
    }
  });
}

export function isPreviewStorageApiPath(pathname) {
  return ALLOWED_STORAGE_PATHS.has(pathname);
}

function getTrustedRenderOrigin(value) {
  let origin;
  try {
    origin = new URL(String(value || ''));
  } catch (_) {
    return null;
  }

  if (
    origin.protocol !== 'https:' ||
    origin.hostname !== 'ibs-preview.onrender.com' ||
    origin.port ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  ) {
    return null;
  }

  return origin;
}

/**
 * Forward only study and sermon storage reads/writes to the existing Render preview during the staged Cloudflare database migration.
 *
 * Render independently validates the user's Supabase bearer token and
 * approved-tester/admin status before it accesses Azure SQL. The Worker
 * never receives or forwards database credentials.
 */
export async function proxyPreviewStorageRequest(request, env, fetchImpl = fetch) {
  const incomingUrl = new URL(request.url);
  if (!isPreviewStorageApiPath(incomingUrl.pathname)) {
    return jsonResponse(404, { error: 'Not found.' });
  }

  const renderOrigin = getTrustedRenderOrigin(env && env.IBS_PREVIEW_STORAGE_API_ORIGIN);
  if (!renderOrigin) {
    return jsonResponse(503, { error: 'The preview storage service is not configured.' });
  }

  const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, renderOrigin);
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const init = {
    method: request.method,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(60000)
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
    // Node-based unit tests require duplex for streamed request bodies.
    // Cloudflare Workers ignores this Node-specific extension.
    init.duplex = 'half';
  }

  try {
    const upstreamRequest = new Request(upstreamUrl, init);
    const upstreamResponse = await fetchImpl(upstreamRequest);
    const responseHeaders = new Headers();
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = upstreamResponse.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    responseHeaders.set('Cache-Control', 'no-store');
    responseHeaders.set('X-Content-Type-Options', 'nosniff');
    responseHeaders.set('X-IBS-Storage-Backend', 'render-preview');

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      headers: responseHeaders
    });
  } catch (error) {
    const errorCode = error && typeof error.code === 'string'
      ? error.code.slice(0, 32)
      : 'STORAGE_PROXY_FAILED';
    console.error('IBS preview storage proxy request failed:', errorCode);
    return jsonResponse(503, {
      error: 'The preview storage service is temporarily unavailable. Your local study data remains available.'
    });
  }
}
