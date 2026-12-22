import { httpServerHandler } from "cloudflare:node";
import { connect as connectCloudflareSocket } from "cloudflare:sockets";
import { isPreviewStorageApiPath, proxyPreviewStorageRequest } from "../lib/cloudflare-storage-proxy.mjs";
import { proxyAzureStorageApiRequest } from "../lib/cloudflare-azure-storage-proxy.mjs";

// Cloudflare Workers provides bindings on each request, not during ESM module
// initialization. Set the runtime flag before loading the CommonJS server so
// its .env loader never evaluates the Node-only __dirname path.
process.env.IBS_CLOUDFLARE_WORKERS = "true";

// Retain the old read-only diagnostic fallback until the Azure storage API
// is provisioned and its protected Worker bindings are configured.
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

    // When the isolated Azure storage API is provisioned, send the read-only
    // SQL diagnostic through it. Its VNet/NAT egress is the address allowlisted
    // by Azure SQL. Until configured, retain the existing diagnostic fallback.
    if (url.pathname === "/api/storage/diagnostics" &&
        env.IBS_AZURE_STORAGE_API_ORIGIN && env.IBS_AZURE_STORAGE_API_TOKEN) {
      return proxyAzureStorageApiRequest(request, env);
    }
    if (url.pathname === "/api/storage/diagnostics") {
      return nodeServerHandler.fetch(request, env, ctx);
    }

    // Until direct SQL connectivity is verified, keep study and sermon reads/writes
    // on the established Render storage proxy. The next migration step can remove
    // this proxy after the Cloudflare diagnostic and read-only study fetch pass.
    if (isPreviewStorageApiPath(url.pathname)) {
      return proxyPreviewStorageRequest(request, env);
    }

    return nodeServerHandler.fetch(request, env, ctx);
  }
};
