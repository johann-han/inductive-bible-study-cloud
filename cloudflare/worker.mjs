import { httpServerHandler } from "cloudflare:node";
import { connect as connectCloudflareSocket } from "cloudflare:sockets";
import { isPreviewStorageApiPath } from "../lib/cloudflare-storage-routes.mjs";

// Cloudflare Workers provides bindings on each request, not during ESM module
// initialization. Set the runtime flag before loading the CommonJS server so
// its .env loader never evaluates the Node-only __dirname path.
process.env.IBS_CLOUDFLARE_WORKERS = "true";

// Tedious receives this connector through the Azure SQL adapter. It returns
// a native Cloudflare socket with TLS enabled from the beginning, avoiding
// the Node TLS upgrade path that cannot release a pending net.Socket reader.
globalThis.__IBS_CLOUDFLARE_SQL_SOCKET_CONNECT = (address, options) =>
  connectCloudflareSocket(address, options);

const { default: ibsServerModule } = await import("../server.js");

const server = ibsServerModule && ibsServerModule.server;
if (!server) {
  throw new Error("The IBS Node HTTP server was not exported for Cloudflare Workers.");
}

const nodeServerHandler = httpServerHandler(server);
if (!nodeServerHandler || typeof nodeServerHandler.fetch !== "function") {
  throw new Error("Cloudflare Node HTTP server handler did not expose a fetch handler.");
}

const IBS_PREVIEW_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://bible.helloao.org https://bible-api.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "upgrade-insecure-requests"
].join('; ');

const KERYGMA_CONTENT_SECURITY_POLICY = IBS_PREVIEW_CONTENT_SECURITY_POLICY.replace(
  "script-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net blob:"
);

function applyCloudflareSecurityHeaders(response, request) {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  headers.set('X-Permitted-Cross-Domain-Policies', 'none');
  const pathname = new URL(request.url).pathname;
  const isKerygma = pathname === '/sermon-preview' || pathname.startsWith('/sermon-preview/');
  headers.set('Content-Security-Policy', isKerygma
    ? KERYGMA_CONTENT_SECURITY_POLICY
    : IBS_PREVIEW_CONTENT_SECURITY_POLICY);
  if (new URL(request.url).protocol === 'https:') {
    headers.set('Strict-Transport-Security', 'max-age=31536000');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function isPublicKerygmaEntry(pathname) {
  return pathname === "/sermon-preview" ||
    pathname === "/sermon-preview/" ||
    pathname === "/sermon-preview/index.html" ||
    pathname === "/sermon-preview/access-gate.js" ||
    pathname === "/sermon-preview/styles.css";
}

async function handleKerygmaAsset(request, env, ctx) {
  const assetUrl = new URL(request.url);
  if (assetUrl.pathname === "/sermon-preview" || assetUrl.pathname === "/sermon-preview/") {
    assetUrl.pathname = "/sermon-preview/index.html";
    request = new Request(assetUrl, request);
  }
  if (isPublicKerygmaEntry(assetUrl.pathname)) {
    return env.ASSETS.fetch(request);
  }

  // Kerygma's browser access gate fetches private scripts with the signed-in
  // Supabase bearer token. Reuse that token to ask the existing Node server
  // to verify the isolated preview administrator before returning any script.
  const authorization = request.headers.get("Authorization");
  const headers = new Headers();
  if (authorization) headers.set("Authorization", authorization);
  const accessRequest = new Request(
    new URL("/api/cloudflare/kerygma-asset-access", request.url),
    { method: "GET", headers }
  );
  const accessResponse = await nodeServerHandler.fetch(accessRequest, env, ctx);
  if (!accessResponse.ok) return accessResponse;
  return env.ASSETS.fetch(request);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let response;

    if (url.pathname === "/") {
      response = Response.redirect(new URL("/next-preview/", url), 302);
    } else if (url.pathname === "/next-preview") {
      // Keep the canonical SPA entry URL stable and ensure its document response
      // passes through this Worker before Cloudflare serves the static asset.
      response = Response.redirect(new URL("/next-preview/", url), 308);
    } else if (url.pathname === "/next-preview/" || url.pathname.startsWith("/next-preview/")) {
      // run_worker_first routes the IBS static app through this branch so its
      // document and asset responses receive the same edge security headers.
      response = await env.ASSETS.fetch(request);
    } else if (url.pathname === "/sermon-preview" || url.pathname.startsWith("/sermon-preview/")) {
      response = await handleKerygmaAsset(request, env, ctx);
    } else if (isPreviewStorageApiPath(url.pathname)) {
      // Cloudflare preview storage is Supabase-only. Never proxy study data
      // through Render or fall back to the retired Azure SQL migration path.
      const provider = String(env.IBS_PREVIEW_STORAGE_PROVIDER || '').trim().toLowerCase();
      response = provider === 'supabase'
        ? await nodeServerHandler.fetch(request, env, ctx)
        : new Response(JSON.stringify({ error: 'The Cloudflare preview storage provider is not configured.' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
          });
    } else {
      response = await nodeServerHandler.fetch(request, env, ctx);
    }

    return applyCloudflareSecurityHeaders(response, request);
  }
};
