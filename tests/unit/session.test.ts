// Password login for hosting (APP_PASSWORD): signed session cookies, the brute-force brake,
// safe redirects, and the Render host rule.
import { describe, it, expect } from "vitest";
import {
  createSessionToken, verifySessionToken, passwordMatches, passwordRequired, isPublicPath, safeNext,
  loginBlocked, recordFailedLogin, clearFailedLogins, safeEqual,
} from "@/lib/security/session";
import { allowedHosts, checkRequest } from "@/lib/security/request-guard";

const env = { APP_PASSWORD: "correct horse", SESSION_SECRET: "s1" };
const h = (o: Record<string, string>) => ({ get: (k: string) => o[k.toLowerCase()] ?? null });

describe("session cookies", () => {
  it("is off unless APP_PASSWORD is set", async () => {
    expect(passwordRequired({})).toBe(false);
    expect(passwordRequired(env)).toBe(true);
    expect(await verifySessionToken(await createSessionToken(env), {})).toBe(false);
  });

  it("accepts its own token and rejects forged, tampered, expired and re-keyed ones", async () => {
    const now = Date.now();
    const t = await createSessionToken(env, now);
    expect(await verifySessionToken(t, env, now)).toBe(true);
    const [exp, sig] = t.split(".");
    expect(await verifySessionToken(`${Number(exp) + 1}.${sig}`, env, now)).toBe(false); // longer expiry, same signature
    expect(await verifySessionToken(`${exp}.${"0".repeat(64)}`, env, now)).toBe(false);
    expect(await verifySessionToken("garbage", env, now)).toBe(false);
    expect(await verifySessionToken(undefined, env, now)).toBe(false);
    expect(await verifySessionToken(t, env, now + 31 * 86_400_000)).toBe(false); // expired
    expect(await verifySessionToken(t, { ...env, APP_PASSWORD: "new password" }, now)).toBe(false); // password changed
    expect(await verifySessionToken(t, { ...env, SESSION_SECRET: "s2" }, now)).toBe(false);
  });

  it("checks the password exactly", async () => {
    expect(await passwordMatches("correct horse", env)).toBe(true);
    expect(await passwordMatches("correct horse ", env)).toBe(false);
    expect(await passwordMatches("", env)).toBe(false);
    expect(await passwordMatches("anything", {})).toBe(false);
    expect(safeEqual("abc", "abd")).toBe(false);
  });

  it("only lets the login page and static files through without a session", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/api/login")).toBe(true);
    expect(isPublicPath("/_next/static/chunks/x.js")).toBe(true);
    for (const p of ["/dashboard", "/social", "/api/account/export", "/api/social/images/x", "/login/../dashboard", "/api/logout"]) expect(isPublicPath(p)).toBe(false);
  });

  it("never redirects off-site after signing in", () => {
    expect(safeNext("/social?day=2026-12-14")).toBe("/social?day=2026-12-14");
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "evil", "", null, "/x\r\nSet-Cookie: a=b"]) expect(safeNext(bad)).toBe("/dashboard");
  });

  it("blocks an address after 10 wrong passwords, and everyone after 50", () => {
    const now = Date.now();
    for (let i = 0; i < 9; i++) recordFailedLogin("1.1.1.1", now);
    expect(loginBlocked("1.1.1.1", now)).toBe(false);
    recordFailedLogin("1.1.1.1", now);
    expect(loginBlocked("1.1.1.1", now)).toBe(true);
    expect(loginBlocked("1.1.1.1", now + 16 * 60_000)).toBe(false);
    clearFailedLogins("1.1.1.1");
    for (let i = 0; i < 40; i++) recordFailedLogin(`10.0.0.${i}`, now);
    expect(loginBlocked("8.8.8.8", now)).toBe(true); // rotating addresses doesn't help
    expect(loginBlocked("8.8.8.8", now + 16 * 60_000)).toBe(false);
  });
});

describe("hosted on Render", () => {
  it("allows the app's own onrender.com name only when a password is set", () => {
    const withPw = allowedHosts("", { password: "x", renderHost: "editorial-studio.onrender.com" });
    const noPw = allowedHosts("", { password: "", renderHost: "editorial-studio.onrender.com" });
    expect(checkRequest("GET", h({ host: "editorial-studio.onrender.com" }), withPw).ok).toBe(true);
    expect(checkRequest("GET", h({ host: "editorial-studio.onrender.com" }), noPw).ok).toBe(false);
    expect(checkRequest("GET", h({ host: "evil.onrender.com" }), withPw).ok).toBe(false);
    // Cross-site checks still apply on the hosted name.
    expect(checkRequest("POST", h({ host: "editorial-studio.onrender.com", origin: "https://evil.example" }), withPw).ok).toBe(false);
    expect(checkRequest("POST", h({ host: "editorial-studio.onrender.com", origin: "https://editorial-studio.onrender.com" }), withPw).ok).toBe(true);
  });
});
