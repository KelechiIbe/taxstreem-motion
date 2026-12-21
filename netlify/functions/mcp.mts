// The TaxStreem Motion connector: a remote MCP server for the team's Claude (Claude Duet, claude.ai, Claude Code).
// Stateless Streamable HTTP; each call is authorised by an OAuth access token from /oauth/token and acts as
// the team member who connected.
import type { Config } from "@netlify/functions";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { requireUser } from "./_lib/db";
import { HttpError } from "./_lib/http";
import { CORS, accessFromBearer, origin } from "./_lib/oauth";
import { INSTRUCTIONS, registerTools } from "./_lib/mcptools";

function unauthorized(o: string, description: string) {
  return new Response(JSON.stringify({ error: "invalid_token", error_description: description }), {
    status: 401,
    headers: {
      "content-type": "application/json",
      "www-authenticate": `Bearer realm="TaxStreem Motion", error="invalid_token", error_description="${description.replace(/"/g, "'")}", resource_metadata="${o}/.well-known/oauth-protected-resource/mcp"`,
      ...CORS,
    },
  });
}

export default async (req: Request) => {
  const o = origin(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const sbToken = accessFromBearer(req);
  if (!sbToken) return unauthorized(o, "Connect TaxStreem Motion again: the access token is missing or has expired.");
  // a stateless JSON server: no SSE stream for GET, no sessions to delete
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST, OPTIONS", ...CORS } });
  let me;
  try {
    me = await requireUser(req, undefined, sbToken);
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) return unauthorized(o, "The studio session has expired.");
    const msg = (e as Error).message;
    return new Response(JSON.stringify({ error: "forbidden", error_description: msg }), { status: e instanceof HttpError ? e.status : 500, headers: { "content-type": "application/json", ...CORS } });
  }
  const server = new McpServer({ name: "taxstreem-motion", title: "TaxStreem Motion", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  registerTools(server, { me, origin: o });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  const res = await transport.handleRequest(req);
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
};

export const config: Config = {
  path: "/mcp",
  rateLimit: { windowSize: 60, windowLimit: 120, aggregateBy: ["ip", "domain"] },
};
