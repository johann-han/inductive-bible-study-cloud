const ALLOWED_PATHS = new Set([
  '/api/storage/diagnostics'
]);

const FORWARDED_REQUEST_HEADERS = ['authorization', 'content-type', 'accept'];
const FORWARDED_RESPONSE_HEADERS = ['content-type', 'retry-after', 'www-authenticate'];

function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-IBS-Storage-Backend': 'azure-sql-api'
    }
  });
}

export function isAzureStorageApiPath(pathname) {
  return ALLOWED_PATHS.has(pathname);
}

function getTrustedAzureOrigin(value) {
  let origin;
  try {
    origin = new URL(String(value || ''));
  } catch (_) {
    return null;
  }

  if (
    origin.protocol !== 'https:' ||
    !origin.hostname.toLowerCase().endsWith('.azurewebsites.net') ||
    origin.hostname.toLowerCase() === 'azurewebsites.net' ||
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
 * Proxy the read-only diagnostic to the isolated Azure storage API. The
 * internal Worker token is added server-side and is never sent to the browser.
 */
export async function proxyAzureStorageApiRequest(request, env, fetchImpl = fetch) {
  const incomingUrl = new URL(request.url);
  if (!isAzureStorageApiPath(incomingUrl.pathname)) {
    return jsonResponse(404, { error: 'Not found.' });
  }

  const origin = getTrustedAzureOrigin(env && env.IBS_AZURE_STORAGE_API_ORIGIN);
  const workerToken = String(env && env.IBS_AZURE_STORAGE_API_TOKEN || '');
  if (!origin || workerToken.length < 32) {
    return jsonResponse(503, { error: 'The Azure storage API is not configured.' });
  }

  const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, origin);
  const headers = new Headers();
  for (const name of FORWARDED_REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('X-IBS-Worker-Token', workerToken);

  const init = {
    method: request.method,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(60000)
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
    init.duplex = 'half';
  }

  try {
    const upstreamResponse = await fetchImpl(new Request(upstreamUrl, init));
    const responseHeaders = new Headers();
    for (const name of FORWARDED_RESPONSE_HEADERS) {
      const value = upstreamResponse.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    responseHeaders.set('Cache-Control', 'no-store');
    responseHeaders.set('X-Content-Type-Options', 'nosniff');
    responseHeaders.set('X-IBS-Storage-Backend', 'azure-sql-api');
    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      headers: responseHeaders
    });
  } catch (error) {
    const errorCode = error && typeof error.code === 'string'
      ? error.code.slice(0, 32)
      : 'AZURE_STORAGE_API_FAILED';
    console.error('IBS Azure storage API proxy failed:', errorCode);
    return jsonResponse(503, {
      error: 'The Azure storage service is temporarily unavailable. Your local study data remains available.'
    });
  }
}
