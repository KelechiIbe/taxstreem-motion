// OAuth 2.1 for the Claude connector, without a table of its own: client registrations, codes and tokens
// are sealed (AES-256-GCM, keyed from APP_SECRET) and carry what the server needs. Behind them is an
// ordinary Supabase session for the team member who signed in, so every connector call goes through the
// same row-level security as the studio.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { env, HttpError } from "./http";

export const SCOPE = "motion";

function key(): Buffer {
  const secret = env("APP_SECRET");
  if (!secret || secret.length < 24) throw new HttpError(500, "APP_SECRET must be set on the server (24+ random characters).");
  return createHash("sha256").update(`motion-oauth:${secret}`).digest();
}

const b64u = (b: Buffer) => b.toString("base64url");

/** Seals a small JSON payload into an opaque, tamper-proof string. */
export function seal(kind: string, payload: Record<string, unknown>): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify({ k: kind, ...payload }), "utf8"), c.final()]);
  return `tsm_${b64u(Buffer.concat([iv, enc, c.getAuthTag()]))}`;
}

/** Opens a sealed string of the given kind, or returns null if it is forged, of another kind or unreadable. */
export function open<T = Record<string, any>>(kind: string, token: string | null | undefined): (T & { k: string }) | null {
  if (!token || !token.startsWith("tsm_")) return null;
  try {
    const buf = Buffer.from(token.slice(4), "base64url");
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(buf.length - 16);
    const d = createDecipheriv("aes-256-gcm", key(), iv);
    d.setAuthTag(tag);
    const out = JSON.parse(Buffer.concat([d.update(buf.subarray(12, buf.length - 16)), d.final()]).toString("utf8"));
    return out?.k === kind ? out : null;
  } catch {
    return null;
  }
}

/** PKCE S256: base64url(sha256(verifier)) must equal the challenge sent to /oauth/authorize. */
export function pkceOk(verifier: string, challenge: string): boolean {
  if (!verifier || !challenge) return false;
  const a = Buffer.from(b64u(createHash("sha256").update(verifier).digest()));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Redirect URIs a client may register: https anywhere, http only on this machine (local tools). */
export function redirectAllowed(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    return u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  } catch {
    return false;
  }
}

export interface Session {
  access: string;
  refresh: string;
  /** Unix seconds when the Supabase access token expires. */
  expiresAt: number;
  userId: string;
  email: string;
}

function supabase() {
  const url = env("SUPABASE_URL") || env("VITE_SUPABASE_URL");
  const apikey = env("SUPABASE_PUBLISHABLE_KEY") || env("VITE_SUPABASE_PUBLISHABLE_KEY");
  if (!url || !apikey) throw new HttpError(500, "Supabase is not configured on the server.");
  return { url, apikey };
}

async function grant(kind: "password" | "refresh_token", body: Record<string, string>): Promise<Session> {
  const { url, apikey } = supabase();
  const res = await fetch(`${url}/auth/v1/token?grant_type=${kind}`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey },
    body: JSON.stringify(body),
  });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok || !out.access_token) {
    const why = String(out.error_description || out.msg || out.error || `status ${res.status}`);
    throw new HttpError(res.status === 400 || res.status === 401 ? 401 : 502, why);
  }
  return {
    access: out.access_token,
    refresh: out.refresh_token,
    expiresAt: Number(out.expires_at) || Math.floor(Date.now() / 1000) + Number(out.expires_in || 3600),
    userId: out.user?.id ?? "",
    email: out.user?.email ?? "",
  };
}

/** Signs a team member in with their studio email and password: a session of its own, separate from the browser's. */
export const signIn = (email: string, password: string) => grant("password", { email, password });

/** Swaps a Supabase refresh token for a fresh session (Supabase rotates the refresh token each time). */
export const refreshSession = (refresh: string) => grant("refresh_token", { refresh_token: refresh });

/** The connector's own tokens for a session: an access token that wraps the Supabase access token, and a refresh token. */
export function issueTokens(s: Session, clientId: string) {
  const now = Math.floor(Date.now() / 1000);
  // our token lapses a minute before Supabase's so the client refreshes before a call can fail mid-way
  const exp = Math.max(now + 60, s.expiresAt - 60);
  return {
    access_token: seal("access", { a: s.access, exp, c: clientHash(clientId) }),
    token_type: "Bearer",
    expires_in: exp - now,
    refresh_token: seal("refresh", { r: s.refresh, c: clientHash(clientId) }),
    scope: SCOPE,
  };
}

/** Client ids are long sealed strings; tokens carry a short hash of them instead. */
export const clientHash = (clientId: string) => createHash("sha256").update(clientId).digest("base64url").slice(0, 16);

/** The Supabase access token behind a connector access token, if it is ours and still valid. */
export function accessFromBearer(req: Request): string | null {
  const m = (req.headers.get("authorization") || "").match(/^Bearer\s+(\S+)$/i);
  const t = open<{ a: string; exp: number }>("access", m?.[1]);
  if (!t || !t.a || t.exp < Date.now() / 1000) return null;
  return t.a;
}

export const origin = (req: Request) => {
  const u = new URL(req.url);
  // Netlify passes the public host; keep https for anything that isn't local
  const local = ["localhost", "127.0.0.1"].includes(u.hostname);
  return `${local ? u.protocol : "https:"}//${u.host}`;
};

export const CORS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id",
};

export function oauthJson(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json", "cache-control": "no-store", pragma: "no-cache", ...CORS, ...extra } });
}

export const oauthError = (error: string, description: string, status = 400) => oauthJson({ error, error_description: description }, status);

/** What the protected resource (the /mcp endpoint) and the authorization server (this site) publish. */
export function resourceMetadata(o: string) {
  return { resource: `${o}/mcp`, authorization_servers: [o], scopes_supported: [SCOPE], bearer_methods_supported: ["header"], resource_name: "TaxStreem Motion" };
}

export function serverMetadata(o: string) {
  return {
    issuer: o,
    authorization_endpoint: `${o}/oauth/authorize`,
    token_endpoint: `${o}/oauth/token`,
    registration_endpoint: `${o}/oauth/register`,
    scopes_supported: [SCOPE],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    code_challenge_methods_supported: ["S256"],
    service_documentation: `${o}/#/settings`,
  };
}
