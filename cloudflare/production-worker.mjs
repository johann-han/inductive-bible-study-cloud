import { httpServerHandler } from "cloudflare:node";

// Cloudflare Workers provides environment bindings before the Node application
// is loaded. The flag prevents server.js from reading a filesystem .env file
// or opening a process-level HTTP socket.
process.env.IBS_CLOUDFLARE_WORKERS = "true";

const { default: ibsServerModule } = await import("../server.js");
const server = ibsServerModule && ibsServerModule.server;
if (!server) {
  throw new Error("The production IBS Node HTTP server was not exported for Cloudflare Workers.");
}

const nodeServerHandler = httpServerHandler(server);
if (!nodeServerHandler || typeof nodeServerHandler.fetch !== "function") {
  throw new Error("Cloudflare Node HTTP server handler did not expose a fetch handler.");
}

const IBS_PRODUCTION_CONTENT_SECURITY_POLICY = [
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
].join("; ");

const KERYGMA_CONTENT_SECURITY_POLICY = IBS_PRODUCTION_CONTENT_SECURITY_POLICY.replace(
  "script-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net blob:"
);

function applyCloudflareSecurityHeaders(response, request) {
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  headers.set("X-Permitted-Cross-Domain-Policies", "none");

  const url = new URL(request.url);
  const isKerygma = url.pathname === "/sermon-preview" || url.pathname.startsWith("/sermon-preview/");
  headers.set("Content-Security-Policy", isKerygma
    ? KERYGMA_CONTENT_SECURITY_POLICY
    : IBS_PRODUCTION_CONTENT_SECURITY_POLICY);
  if (url.protocol === "https:") headers.set("Strict-Transport-Security", "max-age=31536000");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function isKerygmaPath(pathname) {
  return pathname === "/sermon-preview" || pathname.startsWith("/sermon-preview/");
}

function isPublicKerygmaEntry(pathname) {
  return pathname === "/sermon-preview" ||
    pathname === "/sermon-preview/" ||
    pathname === "/sermon-preview/index.html" ||
    pathname === "/sermon-preview/access-gate.js" ||
    pathname === "/sermon-preview/styles.css";
}

async function handleKerygmaAsset(request, env, ctx) {
  const url = new URL(request.url);
  if (url.pathname === "/sermon-preview" || url.pathname === "/sermon-preview/") {
    url.pathname = "/sermon-preview/index.html";
    request = new Request(url, request);
  }

  // Only the public entry page and the access-gate bootstrap files are public.
  // Every application script, dataset and cloud-sync asset requires an
  // authenticated administrator session, checked by the production API.
  if (!isPublicKerygmaEntry(url.pathname)) {
    const authorization = request.headers.get("Authorization");
    if (!authorization) {
      return new Response(JSON.stringify({ error: "Sign in as the IBS administrator to open Kerygma." }), {
        status: 401,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
      });
    }

    const accessRequest = new Request(new URL("/api/admin/status", request.url), {
      method: "GET",
      headers: { Authorization: authorization }
    });
    const accessResponse = await nodeServerHandler.fetch(accessRequest, env, ctx);
    if (!accessResponse.ok) return accessResponse;

    const access = await accessResponse.json().catch(() => ({}));
    if (access.isAdmin !== true || access.passwordAuthenticated !== true) {
      return new Response(JSON.stringify({ error: "Kerygma is available to the configured IBS administrator only." }), {
        status: 403,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
      });
    }
  }

  const assetResponse = await env.ASSETS.fetch(request);
  if (!isPublicKerygmaEntry(url.pathname)) {
    const headers = new Headers(assetResponse.headers);
    headers.set("Cache-Control", "private, no-store");
    return new Response(assetResponse.body, {
      status: assetResponse.status,
      statusText: assetResponse.statusText,
      headers
    });
  }
  return assetResponse;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    let response;

    if (url.pathname === "/healthz" || url.pathname.startsWith("/api/")) {
      response = await nodeServerHandler.fetch(request, env, ctx);
    } else if (isKerygmaPath(url.pathname)) {
      response = await handleKerygmaAsset(request, env, ctx);
    } else {
      // The production React application and its hashed assets are served from
      // the production build directory. SPA fallback supports client-side routes.
      response = await env.ASSETS.fetch(request);
    }

    return applyCloudflareSecurityHeaders(response, request);
  }
};
