import { z } from "zod";
import { NextResponse } from "next/server";
import { readJson, handleError, json } from "@/lib/api";
import { SESSION_COOKIE, SESSION_DAYS, createSessionToken, passwordMatches, passwordRequired, loginBlocked, recordFailedLogin, clearFailedLogins, safeNext } from "@/lib/security/session";

const Body = z.object({ password: z.string().max(500), next: z.string().max(2000).optional() });

// The last X-Forwarded-For entry is the one added by Render's own proxy; earlier ones can be typed by anyone.
function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",").pop()?.trim() || "local";
}

export async function POST(req: Request) {
  try {
    if (!passwordRequired()) return json({ ok: true, next: "/dashboard" });
    const ip = clientIp(req);
    if (loginBlocked(ip)) return json({ error: "Too many wrong passwords. Wait 15 minutes and try again." }, 429);
    const { password, next } = await readJson(req, Body);
    if (!(await passwordMatches(password))) {
      recordFailedLogin(ip);
      return json({ error: "That password isn't right." }, 401);
    }
    clearFailedLogins(ip);
    const res = NextResponse.json({ ok: true, next: safeNext(next) }, { headers: { "Cache-Control": "no-store" } });
    const https = (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")) === "https";
    res.cookies.set(SESSION_COOKIE, await createSessionToken(), {
      httpOnly: true,
      sameSite: "lax",
      secure: https,
      path: "/",
      maxAge: SESSION_DAYS * 86_400,
    });
    return res;
  } catch (e) {
    return handleError(e);
  }
}
