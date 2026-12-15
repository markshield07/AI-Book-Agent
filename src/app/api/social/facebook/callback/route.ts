import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getOrCreateDesk } from "@/lib/social/desk";
import { FB_STATE_COOKIE, FacebookError, pagesFromLoginCode, redirectUri, sealPages } from "@/lib/social/facebook";

function sameState(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

// Facebook sends the owner back here after login with ?code=…&state=… (or ?error=…).
export async function GET(req: Request) {
  const user = await requireUser();
  const url = new URL(req.url);
  const back = (msg: string) => {
    const res = NextResponse.redirect(new URL(`/social/library?fb=${encodeURIComponent(msg)}#facebook`, req.url));
    res.cookies.delete({ name: FB_STATE_COOKIE, path: "/api/social/facebook" });
    return res;
  };
  const cookie = req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${FB_STATE_COOKIE}=([^;]+)`))?.[1] ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!sameState(cookie, state)) return back("That Facebook sign-in link expired or didn't start here. Press Connect Facebook again.");
  if (url.searchParams.get("error")) return back("Facebook sign-in was cancelled. Nothing was connected.");
  const code = url.searchParams.get("code") ?? "";
  if (!code || code.length > 2000) return back("Facebook didn't send a sign-in code. Press Connect Facebook again.");
  try {
    const pages = await pagesFromLoginCode(code, redirectUri(url.origin));
    if (!pages.length) return back("No Facebook Pages came back. Make sure you manage the book's Page and tick it when Facebook asks which Pages to allow.");
    const desk = await getOrCreateDesk(user.id);
    const keep = pages.find((p) => p.id === desk.fbPageId) ?? (pages.length === 1 ? pages[0] : undefined);
    await db.socialDesk.update({
      where: { id: desk.id },
      data: { fbPages: sealPages(pages), fbPageId: keep?.id ?? "", fbPageName: keep?.name ?? "", fbConnectedAt: new Date() },
    });
    await audit("social.facebook_connected", { userId: user.id, details: { pages: pages.length } });
    return back(keep ? `Connected to ${keep.name}.` : "Connected. Pick the book's Page below.");
  } catch (e) {
    if (!(e instanceof FacebookError)) console.error("[facebook] connect failed", e);
    return back(e instanceof FacebookError ? e.message : "Couldn't finish connecting Facebook.");
  }
}
