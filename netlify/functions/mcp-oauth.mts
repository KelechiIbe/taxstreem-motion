// The connector's sign-in: OAuth metadata, dynamic client registration, the authorize page (a team member
// signs in with their studio email and password and allows access) and the token endpoint.
import type { Config } from "@netlify/functions";
import { HttpError } from "./_lib/http";
import { userClient } from "./_lib/db";
import {
  CORS,
  clientHash,
  issueTokens,
  oauthError,
  oauthJson,
  open,
  origin,
  pkceOk,
  redirectAllowed,
  refreshSession,
  resourceMetadata,
  seal,
  serverMetadata,
  signIn,
  SCOPE,
} from "./_lib/oauth";

type Client = { n: string; u: string[]; m: "none" | "client_secret_post" | "client_secret_basic"; iat: number };

export default async (req: Request) => {
  const url = new URL(req.url);
  const o = origin(req);
  const path = url.pathname.replace(/\/+$/, "");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  try {
    if (path.startsWith("/.well-known/oauth-protected-resource")) return oauthJson(resourceMetadata(o), 200, { "cache-control": "public, max-age=300" });
    if (path.startsWith("/.well-known/oauth-authorization-server")) return oauthJson(serverMetadata(o), 200, { "cache-control": "public, max-age=300" });
    if (path === "/oauth/register" && req.method === "POST") return register(req);
    if (path === "/oauth/authorize") return req.method === "POST" ? authorizePost(req, o) : authorizeGet(url);
    if (path === "/oauth/token" && req.method === "POST") return token(req);
    return oauthError("not_found", "Nothing here.", 404);
  } catch (e) {
    console.error("oauth", e);
    return oauthError("server_error", (e as Error).message || "Something went wrong", e instanceof HttpError ? e.status : 500);
  }
};

export const config: Config = {
  path: ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/*", "/.well-known/oauth-authorization-server", "/.well-known/oauth-authorization-server/*", "/oauth/*"],
  rateLimit: { windowSize: 60, windowLimit: 60, aggregateBy: ["ip", "domain"] },
};

// ---------------------------------------------------------------- registration (RFC 7591), stateless

async function register(req: Request) {
  const b: any = await req.json().catch(() => null);
  if (!b || typeof b !== "object") return oauthError("invalid_client_metadata", "Send the client's metadata as JSON.");
  const uris: string[] = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
  if (!uris.length || uris.length > 10) return oauthError("invalid_redirect_uri", "Register one to ten redirect URIs.");
  const bad = uris.find((u) => !redirectAllowed(u));
  if (bad) return oauthError("invalid_redirect_uri", `Redirect URIs must be https (or http on localhost): ${bad}`);
  const asked = String(b.token_endpoint_auth_method || "none");
  const m: Client["m"] = asked === "client_secret_post" || asked === "client_secret_basic" ? asked : "none";
  const name = String(b.client_name || "An assistant").slice(0, 80);
  const iat = Math.floor(Date.now() / 1000);
  const client_id = seal("client", { n: name, u: uris, m, iat });
  const out: Record<string, unknown> = {
    client_id,
    client_id_issued_at: iat,
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: m,
    scope: SCOPE,
  };
  if (m !== "none") {
    out.client_secret = seal("secret", { c: clientHash(client_id) });
    out.client_secret_expires_at = 0;
  }
  return oauthJson(out, 201);
}

// ---------------------------------------------------------------- the authorize page

interface AuthParams {
  client_id: string;
  redirect_uri: string;
  state: string;
  code_challenge: string;
  code_challenge_method: string;
  scope: string;
  resource: string;
}

function readParams(src: URLSearchParams): AuthParams {
  const g = (k: string) => String(src.get(k) ?? "");
  return { client_id: g("client_id"), redirect_uri: g("redirect_uri"), state: g("state"), code_challenge: g("code_challenge"), code_challenge_method: g("code_challenge_method") || "S256", scope: g("scope"), resource: g("resource") };
}

/** Checks the request before anything is shown; errors that can't be sent back to the client are shown on the page. */
function validate(p: AuthParams): { client: Client } | { page: Response } | { redirect: Response } {
  const client = open<Client>("client", p.client_id);
  if (!client) return { page: page({ error: "This connection request didn't come from a registered client. Remove the connector in Claude and add it again." }) };
  if (!p.redirect_uri || !client.u.includes(p.redirect_uri)) return { page: page({ error: "The connector asked to return somewhere it didn't register. Remove the connector in Claude and add it again." }) };
  if (!p.code_challenge || p.code_challenge_method !== "S256") return { redirect: back(p, { error: "invalid_request", error_description: "PKCE with S256 is required." }) };
  return { client };
}

function back(p: AuthParams, q: Record<string, string>): Response {
  const u = new URL(p.redirect_uri);
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  if (p.state) u.searchParams.set("state", p.state);
  return new Response(null, { status: 302, headers: { location: u.toString(), "cache-control": "no-store" } });
}

function authorizeGet(url: URL) {
  const p = readParams(url.searchParams);
  const v = validate(p);
  if ("page" in v) return v.page;
  if ("redirect" in v) return v.redirect;
  return page({ params: p, client: v.client.n });
}

async function authorizePost(req: Request, o: string) {
  const form = new URLSearchParams(await req.text());
  const p = readParams(form);
  const v = validate(p);
  if ("page" in v) return v.page;
  if ("redirect" in v) return v.redirect;
  if (form.get("action") === "deny") return back(p, { error: "access_denied", error_description: "The team member didn't allow access." });
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!email || !password) return page({ params: p, client: v.client.n, email, error: "Enter your studio email and password." });
  let s;
  try {
    s = await signIn(email, password);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    return page({ params: p, client: v.client.n, email, error: status === 401 ? "That email and password don't match a studio login." : `Sign-in isn't working right now: ${(e as Error).message}` });
  }
  // only members of the studio team can connect
  const { data: profile } = await userClient(s.access).from("profiles").select("role, full_name").eq("id", s.userId).maybeSingle();
  if (!profile) return page({ params: p, client: v.client.n, email, error: "This login isn't on the TaxStreem studio team. Ask an admin to add you in The Bridge." });
  console.info("oauth: allowed", { client: v.client.n, user: s.email });
  const code = seal("code", { a: s.access, r: s.refresh, x: s.expiresAt, u: s.userId, e: s.email, c: clientHash(p.client_id), ru: p.redirect_uri, ch: p.code_challenge, exp: Math.floor(Date.now() / 1000) + 300 });
  return back(p, { code, iss: o });
}

// ---------------------------------------------------------------- the token endpoint

async function token(req: Request) {
  const raw = await req.text();
  let f: URLSearchParams;
  if ((req.headers.get("content-type") || "").includes("application/json")) {
    try {
      f = new URLSearchParams(Object.entries(JSON.parse(raw || "{}") as Record<string, unknown>).map(([k, v]) => [k, String(v)] as [string, string]));
    } catch {
      return oauthError("invalid_request", "Unreadable body.");
    }
  } else f = new URLSearchParams(raw);
  // client authentication: none for public clients, or the secret issued at registration
  let clientId = f.get("client_id") ?? "";
  let secret = f.get("client_secret") ?? "";
  const basic = (req.headers.get("authorization") || "").match(/^Basic\s+(.+)$/i);
  if (basic) {
    const [id, sec] = Buffer.from(basic[1], "base64").toString("utf8").split(":");
    clientId = decodeURIComponent(id ?? "");
    secret = decodeURIComponent(sec ?? "");
  }
  const client = open<Client>("client", clientId);
  if (!client) return oauthError("invalid_client", "Unknown client.", 401);
  if (client.m !== "none") {
    const s = open<{ c: string }>("secret", secret);
    if (!s || s.c !== clientHash(clientId)) return oauthError("invalid_client", "The client secret doesn't match.", 401);
  }
  const grantType = f.get("grant_type");
  if (grantType === "authorization_code") {
    const code = open<{ a: string; r: string; x: number; u: string; e: string; c: string; ru: string; ch: string; exp: number }>("code", f.get("code"));
    if (!code || code.exp < Date.now() / 1000) return oauthError("invalid_grant", "The code is invalid or has expired.");
    if (code.c !== clientHash(clientId)) return oauthError("invalid_grant", "The code was issued to another client.");
    if ((f.get("redirect_uri") ?? code.ru) !== code.ru) return oauthError("invalid_grant", "redirect_uri doesn't match.");
    if (!pkceOk(f.get("code_verifier") ?? "", code.ch)) return oauthError("invalid_grant", "PKCE verification failed.");
    return oauthJson(issueTokens({ access: code.a, refresh: code.r, expiresAt: code.x, userId: code.u, email: code.e }, clientId));
  }
  if (grantType === "refresh_token") {
    const r = open<{ r: string; c: string }>("refresh", f.get("refresh_token"));
    if (!r || r.c !== clientHash(clientId)) return oauthError("invalid_grant", "The refresh token is invalid.");
    try {
      const s = await refreshSession(r.r);
      return oauthJson(issueTokens(s, clientId));
    } catch (e) {
      return oauthError("invalid_grant", `The studio session has ended (${(e as Error).message}). Connect again.`);
    }
  }
  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

// ---------------------------------------------------------------- page

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function page(o: { params?: AuthParams; client?: string; email?: string; error?: string }): Response {
  const hidden = o.params ? Object.entries(o.params).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join("") : "";
  const who = esc(o.client || "Claude");
  const body = o.params
    ? `<h1>Connect ${who} to TaxStreem Motion</h1>
      <p class="lead">${who} will be able to plan videos, approve plans you've agreed to, start production and add licensed media, as you. It can't delete videos or change Settings.</p>
      ${o.error ? `<p class="err">${esc(o.error)}</p>` : ""}
      <form method="post" autocomplete="on">
        ${hidden}
        <label>Studio email<input type="email" name="email" value="${esc(o.email ?? "")}" required autofocus autocomplete="username"></label>
        <label>Password<input type="password" name="password" required autocomplete="current-password"></label>
        <div class="row"><button type="submit" name="action" value="allow" class="primary">Sign in and allow</button><button type="submit" name="action" value="deny" formnovalidate class="ghost">Cancel</button></div>
      </form>
      <p class="small">Use the login you use for the studio. You can disconnect any time from Claude's connector settings.</p>`
    : `<h1>Can't connect</h1><p class="err">${esc(o.error ?? "Something went wrong.")}</p>`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect to TaxStreem Motion</title>
<link rel="icon" href="/brand/icon-brand.svg">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#F6F8FB;font:15px/1.5 system-ui,-apple-system,"Segoe UI",Inter,sans-serif;color:#0B1220;padding:24px}
.card{background:#fff;border:1px solid #E6EAF0;border-radius:16px;padding:32px;max-width:440px;width:100%;box-shadow:0 1px 2px rgba(11,18,32,.04),0 8px 24px rgba(11,18,32,.06)}
.logo{height:26px;margin-bottom:20px}h1{font-size:20px;line-height:1.3;margin:0 0 8px}.lead{color:#4A5568;margin:0 0 20px}
label{display:block;font-size:13px;font-weight:600;color:#2D3748;margin:0 0 14px}input[type=email],input[type=password]{display:block;width:100%;margin-top:6px;padding:10px 12px;border:1px solid #D5DBE5;border-radius:10px;font:inherit}
input:focus{outline:2px solid #0072F5;outline-offset:1px;border-color:#0072F5}.row{display:flex;gap:10px;margin-top:6px}
button{font:inherit;font-weight:600;border-radius:10px;padding:10px 16px;cursor:pointer;border:1px solid transparent}.primary{background:#0072F5;color:#fff;flex:1}.ghost{background:#fff;border-color:#D5DBE5;color:#2D3748}
.err{background:#FFF1F0;color:#B42318;border-radius:10px;padding:10px 12px;margin:0 0 16px}.small{font-size:13px;color:#718096;margin:18px 0 0}
</style></head><body><main class="card"><img class="logo" src="/brand/logo-brand.svg" alt="TaxStreem">${body}</main></body></html>`;
  return new Response(html, { status: o.params ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "content-security-policy": "frame-ancestors 'none'", "referrer-policy": "no-referrer" } });
}
