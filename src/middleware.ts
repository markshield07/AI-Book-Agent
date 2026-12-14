import { NextResponse, type NextRequest } from "next/server";
import { checkRequest } from "@/lib/security/request-guard";
import { SESSION_COOKIE, isPublicPath, passwordRequired, verifySessionToken } from "@/lib/security/session";

export async function middleware(req: NextRequest) {
  const noStore = { "Cache-Control": "no-store" };
  const r = checkRequest(req.method, req.headers);
  if (!r.ok) return NextResponse.json({ error: r.reason }, { status: r.status, headers: noStore });

  // Hosted on the internet with no password: refuse everything rather than expose the books.
  if (process.env.RENDER && !passwordRequired())
    return NextResponse.json({ error: "This app is on the internet without a password. Set APP_PASSWORD in Render's Environment settings." }, { status: 503, headers: noStore });

  if (passwordRequired() && !isPublicPath(req.nextUrl.pathname)) {
    if (!(await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value))) {
      if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in." }, { status: 401, headers: noStore });
      const url = req.nextUrl.clone();
      url.pathname = "/login";
      url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
      return NextResponse.redirect(url, { headers: noStore });
    }
  }
  return NextResponse.next();
}

export const config = { matcher: "/:path*" };
