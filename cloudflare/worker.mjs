import { httpServerHandler } from "cloudflare:node";
import { connect as connectCloudflareSocket } from "cloudflare:sockets";
import { isPreviewStorageApiPath, proxyPreviewStorageRequest } from "../lib/cloudflare-storage-proxy.mjs";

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

    if (url.pathname === "/") {
      return Response.redirect(new URL("/next-preview/", url), 302);
    }

    if (url.pathname === "/sermon-preview" || url.pathname.startsWith("/sermon-preview/")) {
      return handleKerygmaAsset(request, env, ctx);
    }

    // Run the read-only SQL connectivity diagnostic inside this Worker first.
    // The Node server selects the Cloudflare-native TLS socket connector, so this
    // checks the Worker-to-Azure-SQL path without changing any study records.
    if (url.pathname === "/api/storage/diagnostics") {
      return nodeServerHandler.fetch(request, env, ctx);
    }

    // When the isolated preview selects Supabase Postgres, the existing Node
    // API handles storage over HTTPS using the user's bearer token and RLS.
    // Keep the Render proxy only while the preview is still on Azure SQL.
    if (isPreviewStorageApiPath(url.pathname)) {
      const provider = String(env.IBS_PREVIEW_STORAGE_PROVIDER || '').trim().toLowerCase();
      if (provider === 'supabase') {
        return nodeServerHandler.fetch(request, env, ctx);
      }
      return proxyPreviewStorageRequest(request, env);
    }

    return nodeServerHandler.fetch(request, env, ctx);
  }
};
