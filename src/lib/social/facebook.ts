// Connect Facebook: the owner logs in with Facebook once and picks the book's Page; approved
// Facebook posts are then scheduled straight onto that Page (Graph API), with their graphic.
//
// Uses the owner's own Meta developer app (FACEBOOK_APP_ID / FACEBOOK_APP_SECRET in the
// environment). An app in Development mode can publish to Pages its own admins manage, so no
// Meta app review is needed for this single-owner use. Page tokens are stored encrypted with a
// key derived from the app secret, and never leave the server.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export const GRAPH_VERSION = "v26.0";
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;
export const FB_SCOPES = ["pages_show_list", "pages_read_engagement", "pages_manage_posts"];
/** Facebook accepts scheduled times from 10 minutes to 30 days ahead. */
export const FB_MIN_LEAD_MS = 10 * 60_000;
export const FB_MAX_LEAD_MS = 30 * 24 * 3_600_000;

export class FacebookError extends Error {}

/** HttpOnly cookie holding the one-time state for the Facebook login round trip. */
export const FB_STATE_COOKIE = "es_fb_state";

export const facebookConfigured = () => Boolean(process.env.FACEBOOK_APP_ID?.trim() && process.env.FACEBOOK_APP_SECRET?.trim());

function appCreds() {
  const id = process.env.FACEBOOK_APP_ID?.trim();
  const secret = process.env.FACEBOOK_APP_SECRET?.trim();
  if (!id || !secret) throw new FacebookError("Add FACEBOOK_APP_ID and FACEBOOK_APP_SECRET (from your Meta developer app) to the environment, then restart the app.");
  if (!/^\d{5,20}$/.test(id)) throw new FacebookError("FACEBOOK_APP_ID should be the numeric App ID from your Meta developer app.");
  return { id, secret };
}

/**
 * The address Facebook sends the owner back to after login. It must be listed, exactly, under
 * "Valid OAuth Redirect URIs" in the Meta app. On Render it is the service's own https address.
 */
export function redirectUri(requestOrigin: string): string {
  const fixed = process.env.PUBLIC_URL?.trim().replace(/\/+$/, "");
  const render = process.env.RENDER_EXTERNAL_HOSTNAME?.trim();
  const origin = fixed || (render ? `https://${render}` : requestOrigin);
  return `${origin}/api/social/facebook/callback`;
}

export function loginUrl(state: string, redirect: string): string {
  const { id } = appCreds();
  const q = new URLSearchParams({ client_id: id, redirect_uri: redirect, state, response_type: "code", scope: FB_SCOPES.join(",") });
  return `https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth?${q}`;
}

async function graph<T>(path: string, init?: RequestInit & { params?: Record<string, string> }): Promise<T> {
  const url = new URL(`${GRAPH}${path}`);
  for (const [k, v] of Object.entries(init?.params ?? {})) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) });
  } catch (e) {
    throw new FacebookError(`Couldn't reach Facebook: ${(e as Error).message}`);
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: { message?: string; code?: number; error_subcode?: number } }) | null;
  if (!res.ok || !body || body.error) {
    const err = body?.error;
    if (err?.code === 190) throw new FacebookError("Facebook signed the app out (the login expired or the password changed). Press Connect Facebook again in Library.");
    if (err?.code === 10 || err?.code === 200 || (err?.code === 100 && /permission/i.test(err.message ?? "")))
      throw new FacebookError(`Facebook refused: ${err?.message ?? "missing permission"}. Press Connect Facebook again and allow every permission it asks for.`);
    throw new FacebookError(`Facebook error: ${err?.message || `HTTP ${res.status}`}`.slice(0, 300));
  }
  return body;
}

export interface FbPage {
  id: string;
  name: string;
  token: string;
}

/** Turns the login code into the owner's Pages (each with a Page token that doesn't expire). */
export async function pagesFromLoginCode(code: string, redirect: string): Promise<FbPage[]> {
  const { id, secret } = appCreds();
  const short = await graph<{ access_token: string }>("/oauth/access_token", { params: { client_id: id, client_secret: secret, redirect_uri: redirect, code } });
  // A long-lived user token makes the Page tokens long-lived too.
  const long = await graph<{ access_token: string }>("/oauth/access_token", {
    params: { grant_type: "fb_exchange_token", client_id: id, client_secret: secret, fb_exchange_token: short.access_token },
  });
  const r = await graph<{ data: { id: string; name: string; access_token?: string; tasks?: string[] }[] }>("/me/accounts", {
    params: { fields: "id,name,access_token,tasks", limit: "100", access_token: long.access_token },
  });
  return r.data
    .filter((p) => p.access_token && (!p.tasks || p.tasks.includes("CREATE_CONTENT")))
    .map((p) => ({ id: String(p.id), name: String(p.name).slice(0, 200), token: p.access_token! }));
}

/** Schedules a photo post (the graphic) or, without an image, a text post on the Page. */
export async function schedulePagePost(
  page: FbPage,
  p: { caption: string; at: Date; image?: Buffer },
  now = new Date()
): Promise<string> {
  const lead = +p.at - +now;
  if (lead < FB_MIN_LEAD_MS) throw new FacebookError("Facebook needs at least 10 minutes' notice to schedule a post.");
  if (lead > FB_MAX_LEAD_MS) throw new FacebookError("Facebook only schedules posts up to 30 days ahead.");
  const when = String(Math.floor(+p.at / 1000));
  if (p.image) {
    const form = new FormData();
    form.set("caption", p.caption);
    form.set("published", "false");
    form.set("scheduled_publish_time", when);
    form.set("access_token", page.token);
    form.set("source", new Blob([new Uint8Array(p.image)], { type: "image/jpeg" }), "graphic.jpg");
    const r = await graph<{ id: string; post_id?: string }>(`/${encodeURIComponent(page.id)}/photos`, { method: "POST", body: form });
    return r.post_id || r.id;
  }
  const r = await graph<{ id: string }>(`/${encodeURIComponent(page.id)}/feed`, {
    method: "POST",
    body: new URLSearchParams({ message: p.caption, published: "false", scheduled_publish_time: when, access_token: page.token }),
  });
  return r.id;
}

export async function deletePagePost(page: FbPage, postId: string): Promise<void> {
  if (!/^[\d_]{3,60}$/.test(postId)) return;
  await graph(`/${postId}`, { method: "DELETE", params: { access_token: page.token } });
}

// ---------- Token storage (AES-256-GCM, key from the app secret) ----------

function key(): Buffer {
  return createHash("sha256").update(`es-fb-tokens-v1\0${appCreds().secret}`).digest();
}

export function sealPages(pages: FbPage[]): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(pages), "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${data.toString("base64url")}`;
}

/** The stored Pages, or [] if nothing is stored or the app secret changed. */
export function openPages(sealed: string): FbPage[] {
  if (!sealed) return [];
  try {
    const [v, iv, tag, data] = sealed.split(".");
    if (v !== "v1") return [];
    const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    const json = Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
    const pages = JSON.parse(json) as FbPage[];
    return Array.isArray(pages) ? pages.filter((p) => p && typeof p.id === "string" && typeof p.token === "string") : [];
  } catch {
    return [];
  }
}

/** The Page posts go to, if Facebook is connected. */
export function connectedPage(desk: { fbPageId: string; fbPages: string }): FbPage | undefined {
  if (!desk.fbPageId || !facebookConfigured()) return undefined;
  return openPages(desk.fbPages).find((p) => p.id === desk.fbPageId);
}
