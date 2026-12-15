import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { FB_STATE_COOKIE, FacebookError, loginUrl, redirectUri } from "@/lib/social/facebook";

// Starts Connect Facebook: a one-time state (kept in an HttpOnly cookie) guards the return trip.
export async function GET(req: Request) {
  await requireUser();
  const origin = new URL(req.url).origin;
  const state = randomBytes(24).toString("base64url");
  try {
    const res = NextResponse.redirect(loginUrl(state, redirectUri(origin)));
    res.cookies.set(FB_STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https:") || Boolean(process.env.RENDER),
      path: "/api/social/facebook",
      maxAge: 600,
    });
    return res;
  } catch (e) {
    const msg = e instanceof FacebookError ? e.message : "Couldn't start Connect Facebook.";
    return NextResponse.redirect(new URL(`/social/library?fb=${encodeURIComponent(msg)}#facebook`, req.url));
  }
}
