// Password login for when the app is hosted on the internet (Render). Off unless APP_PASSWORD
// is set: at home on the Wi-Fi the app stays open with no sign-in, as before.
//
// A session is a signed cookie: "<expiry ms>.<HMAC-SHA256(key, 'v1.' + expiry)>". The key is
// derived from APP_PASSWORD and SESSION_SECRET, so changing either signs everyone out.
// Uses Web Crypto only, so it runs in middleware (edge) and in route handlers alike.

export const SESSION_COOKIE = "es_session";
export const SESSION_DAYS = 30;

export const passwordRequired = (env: Record<string, string | undefined> = process.env) => Boolean(env.APP_PASSWORD?.length);

const enc = new TextEncoder();

async function key(env: Record<string, string | undefined>): Promise<CryptoKey> {
  const material = await crypto.subtle.digest("SHA-256", enc.encode(`es-session-v1\u0000${env.APP_PASSWORD ?? ""}\u0000${env.SESSION_SECRET ?? ""}`));
  return crypto.subtle.importKey("raw", material, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

async function sign(payload: string, env: Record<string, string | undefined>): Promise<string> {
  return hex(await crypto.subtle.sign("HMAC", await key(env), enc.encode(payload)));
}

/** Constant-time comparison of two strings (length is not secret here). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSessionToken(env: Record<string, string | undefined> = process.env, now = Date.now()): Promise<string> {
  const exp = now + SESSION_DAYS * 86_400_000;
  return `${exp}.${await sign(`v1.${exp}`, env)}`;
}

export async function verifySessionToken(token: string | undefined, env: Record<string, string | undefined> = process.env, now = Date.now()): Promise<boolean> {
  if (!token || !passwordRequired(env)) return false;
  const m = /^(\d{13})\.([0-9a-f]{64})$/.exec(token);
  if (!m) return false;
  const exp = Number(m[1]);
  if (!(exp > now) || exp > now + (SESSION_DAYS + 1) * 86_400_000) return false;
  return safeEqual(m[2], await sign(`v1.${exp}`, env));
}

/** Compares a typed password with APP_PASSWORD without leaking where they differ. */
export async function passwordMatches(typed: string, env: Record<string, string | undefined> = process.env): Promise<boolean> {
  if (!passwordRequired(env)) return false;
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(typed)),
    crypto.subtle.digest("SHA-256", enc.encode(env.APP_PASSWORD ?? "")),
  ]);
  return safeEqual(hex(a), hex(b));
}

/** Paths reachable without signing in. Everything else needs a session when a password is set. */
export function isPublicPath(pathname: string): boolean {
  return pathname === "/login" || pathname === "/api/login" || pathname.startsWith("/_next/static/") || pathname.startsWith("/_next/image") || pathname === "/favicon.ico";
}

/** Only same-site relative paths, so the login page can't be used to bounce people elsewhere. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || /[\r\n]/.test(next)) return "/dashboard";
  return next;
}

// Simple in-memory brute-force brake: 10 wrong passwords per address, and 50 from everyone
// together, per 15 minutes. The overall cap holds even if an attacker rotates addresses.
const attempts = new Map<string, { n: number; reset: number }>();
const ALL = "\u0000all";
const over = (k: string, limit: number, now: number) => {
  const a = attempts.get(k);
  return Boolean(a && a.reset > now && a.n >= limit);
};
export function loginBlocked(ip: string, now = Date.now()): boolean {
  return over(ip, 10, now) || over(ALL, 50, now);
}
function bump(k: string, now: number) {
  const a = attempts.get(k);
  if (!a || a.reset <= now) attempts.set(k, { n: 1, reset: now + 15 * 60_000 });
  else a.n++;
}
export function recordFailedLogin(ip: string, now = Date.now()) {
  if (attempts.size > 10_000) attempts.clear();
  bump(ip, now);
  bump(ALL, now);
}
export function clearFailedLogins(ip: string) {
  attempts.delete(ip);
}
