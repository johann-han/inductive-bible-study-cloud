import { httpServerHandler } from "cloudflare:node";
import ibsServerModule from "../server.js";

const server = ibsServerModule && ibsServerModule.server;
if (!server) {
  throw new Error("The IBS Node HTTP server was not exported for Cloudflare Workers.");
}

// Cloudflare adapts the existing Node request handler to the Workers fetch
// lifecycle. The /next-preview frontend and its assets are served directly by
// the Workers Static Assets binding; API requests are handled by the Node app.
const handleNodeRequest = httpServerHandler(server);

export default {
  fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/") {
      return Response.redirect(new URL("/next-preview/", url), 302);
    }

    return handleNodeRequest(request, env, ctx);
  }
};
