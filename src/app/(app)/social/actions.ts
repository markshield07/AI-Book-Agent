"use server";
// Server actions for the Social Media workspace. Every action re-checks ownership through
// the owner's desk; nothing here publishes or spends money on its own.
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { audit } from "@/lib/audit";
import type { ActionState } from "../actions";
import { getOrCreateDesk, getOwnedPost } from "@/lib/social/desk";
import { requestDrafts, clearDraftsAndRedraft, DraftError } from "@/lib/social/generate";
import { loadStarterWeek } from "@/lib/social/starter";
import { decideBoost, BoostError, normalizeMix } from "@/lib/social/results";
import { removeStyleImage } from "@/lib/social/images";
import { queueApprovedPost, unqueuePost, parseGraphic } from "@/lib/social/queue";
import { openPages } from "@/lib/social/facebook";
import { bufferConfigured, createBufferDraft, BufferError } from "@/lib/social/buffer";
import { findSpoilerTerm, spoilerTerms } from "@/lib/social/book";
import { CAPTION_LIMIT, PLACEHOLDER_RE, formatTime, type Platform } from "@/lib/social/constants";
import { weekDays, dayLabel, isDateKey, todayKey, weekStart } from "@/lib/social/dates";
import { providerInfo } from "@/lib/ai";

const s = (f: FormData, k: string, max = 2000) => String(f.get(k) ?? "").trim().slice(0, max);
const int = (f: FormData, k: string, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(f.get(k)));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
};
const optInt = (f: FormData, k: string): number | null => {
  const raw = String(f.get(k) ?? "").replace(/[,$\s]/g, "");
  if (!raw) return null;
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? n : null;
};

function refresh() {
  revalidatePath("/social", "layout");
}

export async function saveDeskAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const projectId = s(form, "projectId", 40);
  if (projectId && !(await db.project.findFirst({ where: { id: projectId, userId: user.id } }))) return { error: "That book wasn't found." };
  const amazonUrl = s(form, "amazonUrl", 500);
  if (amazonUrl && !/^https:\/\/(www\.)?(amazon\.[a-z.]{2,10}|amzn\.to|a\.co)\//i.test(amazonUrl))
    return { error: "The book link should be an Amazon link starting with https://www.amazon.com/ (or amzn.to)." };
  const mix = normalizeMix({ reviews: int(form, "mixReviews", 0, 100, 30), sales: int(form, "mixSales", 0, 100, 40), followers: int(form, "mixFollowers", 0, 100, 30) });
  await db.socialDesk.update({
    where: { id: desk.id },
    data: {
      projectId: projectId || null,
      bookTitle: s(form, "bookTitle", 300),
      authorName: s(form, "authorName", 200),
      amazonUrl,
      pitch: s(form, "pitch", 2000),
      audience: s(form, "audience", 1000),
      voice: s(form, "voice", 4000),
      lookNotes: s(form, "lookNotes", 1000),
      postsPerDay: int(form, "postsPerDay", 1, 8, 5),
      mixReviews: mix.reviews,
      mixSales: mix.sales,
      mixFollowers: mix.followers,
      weeklyAdCap: int(form, "weeklyAdCap", 0, 20, 20),
      autoDaily: form.get("autoDaily") === "on",
      bufferFacebookChannel: s(form, "bufferFacebookChannel", 64),
      bufferTiktokChannel: s(form, "bufferTiktokChannel", 64),
    },
  });
  if (form.get("consent") === "on" && !user.aiConsentAt && providerInfo().external)
    await db.user.update({ where: { id: user.id }, data: { aiConsentAt: new Date() } });
  refresh();
  return { message: "Saved." };
}

export async function addSpoilerAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const label = s(form, "label", 300);
  const from = optInt(form, "fromChapter");
  const to = optInt(form, "toChapter");
  const terms = s(form, "terms", 1000);
  if (!label) return { error: "Describe the spoiler zone, e.g. \"Chapters 22–25, the reveal\"." };
  if (from != null && to != null && to < from) return { error: "The last chapter must come after the first." };
  await db.socialSpoiler.create({ data: { deskId: desk.id, label, fromChapter: from || (to ? 1 : null), toChapter: to || null, terms } });
  refresh();
  return { message: "Spoiler zone added." };
}

export async function removeSpoilerAction(form: FormData) {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  await db.socialSpoiler.deleteMany({ where: { id: s(form, "id", 40), deskId: desk.id } });
  refresh();
}

export async function removeImageAction(form: FormData) {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  await removeStyleImage(s(form, "id", 40), desk.id);
  refresh();
}

export async function requestDraftsAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const date = s(form, "date", 10);
  if (!isDateKey(date)) return { error: "Pick a day." };
  if (date < todayKey()) return { error: "That day has passed." };
  if (!desk.bookTitle && !desk.projectId) return { error: "Set up the book in Library first." };
  await requestDrafts(desk.id, [date]);
  refresh();
  return { message: "Claude is writing drafts. They'll appear here in a minute or two." };
}

export async function draftWeekAction(_: ActionState, _form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  if (!desk.bookTitle && !desk.projectId) return { error: "Set up the book in Library first." };
  if (desk.genRequested || desk.genStatus === "running") return { error: "Wait for the current drafts to finish." };
  const days = weekDays(todayKey());
  const existing = await db.socialPost.findMany({
    where: { deskId: desk.id, date: { in: days }, status: { not: "rejected" } }, select: { date: true },
  });
  const missing = days.filter(day => !existing.some(p => p.date === day));
  if (!missing.length) return { message: "Every day has content. Open a day to request more options." };
  await requestDrafts(desk.id, missing);
  refresh();
  return { message: "Queued " + missing.length + " days for drafting. Nothing has been approved." };
}

export async function startFreshAction(_: ActionState, _form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  if (!desk.bookTitle && !desk.projectId) return { error: "Set up the book in Library first." };
  try {
    const { removed } = await clearDraftsAndRedraft(desk.id);
    refresh();
    return { message: `Removed ${removed} draft${removed === 1 ? "" : "s"}. Claude is writing new ones for today and the next two days from the manuscript and your images.` };
  } catch (e) {
    if (e instanceof DraftError) return { error: e.message };
    throw e;
  }
}

export async function loadStarterAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const date = s(form, "date", 10);
  const monday = weekStart(isDateKey(date) ? date : todayKey());
  const n = await loadStarterWeek(desk.id, monday);
  if (!desk.bookTitle) await db.socialDesk.update({ where: { id: desk.id }, data: { bookTitle: "Collateral Hearts" } });
  refresh();
  return n ? { message: `Added ${n} starter posts for this week.` } : { error: "Every day this week already has posts." };
}

/** Reasons a post can't be approved yet (empty when it can). */
async function approvalProblems(post: { platform: string; headline: string; caption: string; beats: string; deskId: string }): Promise<string | null> {
  if (PLACEHOLDER_RE.test(`${post.headline}\n${post.caption}\n${post.beats}`)) return "Fill in the highlighted blanks first (tap Edit).";
  if (post.caption.length > CAPTION_LIMIT[post.platform as Platform]) return "The caption is too long for this platform.";
  const spoilers = await db.socialSpoiler.findMany({ where: { deskId: post.deskId } });
  const term = findSpoilerTerm(`${post.headline}\n${post.caption}\n${post.beats}`, spoilerTerms(spoilers));
  if (term) return `This mentions "${term}", which is in a spoiler zone.`;
  return null;
}

export async function decidePostAction(postId: string, decision: "approve" | "reject" | "undo" | "posted", graphic?: string, photo?: { aiGenerated: boolean; caption: string; headline: string; date: string; time: string }): Promise<ActionState> {
  const user = await requireUser();
  if (!["approve", "reject", "undo", "posted"].includes(decision)) return { error: "Unknown action." };
  const post = await getOwnedPost(String(postId), user.id);
  const image = parseGraphic(graphic);
  if (photo && (decision !== "approve" || post.platform !== "tiktok" || !image || typeof photo.aiGenerated !== "boolean" ||
      !bufferConfigured() || !post.desk.bufferTiktokChannel || post.bufferPostId || post.fbPostId ||
      photo.caption !== post.caption || photo.headline !== post.headline || photo.date !== post.date || photo.time !== post.time)) {
    return { error: "Refresh the draft, check the TikTok connection and preview the photo again." };
  }
  if (decision === "approve") {
    const problem = await approvalProblems(post);
    if (problem) return { error: problem };
  }
  const status = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : decision === "posted" ? "posted" : "draft";
  if (decision === "posted" && post.status !== "approved" && post.status !== "posted") return { error: "Approve the post before marking it posted." };
  const changed = await db.socialPost.updateMany({
    where: { id: post.id, ...(decision === "approve" ? { status: "draft", updatedAt: post.updatedAt } : {}) },
    data: {
      status,
      reviewedAt: decision === "undo" ? null : new Date(),
      ...(decision === "posted" ? { postedAt: post.postedAt ?? new Date() } : {}),
      ...(decision === "undo" ? { postedAt: null } : {}),
    },
  });
  if (!changed.count) return { error: "This draft changed or was already approved. Refresh before continuing." };
  await audit(`social.post_${decision}`, { userId: user.id, details: { postId: post.id } });
  if (decision === "approve") {
    const q = await queueApprovedPost(post, user.id, new Date(), image, photo ? { aiGenerated: photo.aiGenerated } : undefined);
    refresh();
    const when = `${dayLabel(q.date).long} at ${formatTime(post.time)}`;
    const buf =
      q.buffer === "facebook" ? " Scheduled on your Facebook Page: it publishes by itself then."
      : q.buffer === "scheduled" ? " Scheduled in Buffer: it publishes by itself then."
      : q.buffer === "reminder" ? " Buffer will remind your phone then to film and post it."
      : q.buffer === "draft" ? ` ${q.note}`
      : "";
    return {
      message: `${q.moved ? `Its time had passed, so it's queued for tomorrow, ${when}` : `Queued for ${when}`}.${buf}`,
      ...(q.buffer === "failed" ? { error: `Approved and queued, but it couldn't be scheduled: ${q.note}` } : {}),
    };
  }
  if ((decision === "undo" || decision === "reject") && (post.bufferPostId || post.fbPostId) && post.status === "approved") {
    const problem = await unqueuePost(post);
    if (problem) {
      refresh();
      return { error: problem };
    }
  }
  refresh();
  return { message: "Saved." };
}

export async function editPostAction(postId: string, raw: { headline: string; caption: string; beats: string[]; time: string }): Promise<ActionState> {
  const input = raw && typeof raw === "object" ? raw : { headline: "", caption: "", beats: [], time: "" };
  const user = await requireUser();
  const post = await getOwnedPost(String(postId), user.id);
  if (post.status === "posted") return { error: "This post is already live. Undo 'posted' first if you need to change it." };
  const headline = String(input.headline ?? "").trim().slice(0, 300);
  const caption = String(input.caption ?? "").trim().slice(0, 6000);
  const beats = (Array.isArray(input.beats) ? input.beats : []).map((b) => String(b).trim().slice(0, 200)).filter(Boolean).slice(0, 10);
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.time)) ? String(input.time) : post.time;
  if (!headline || !caption) return { error: "The post needs a hook and a caption." };
  // A post already handed to Buffer goes back to drafts, so the edited version is approved (and scheduled) again.
  const backToDraft = post.status === "approved" && Boolean(post.bufferPostId || post.fbPostId);
  const problem = backToDraft ? await unqueuePost(post) : "";
  await db.socialPost.update({
    where: { id: post.id },
    data: { headline, caption, beats: JSON.stringify(post.platform === "tiktok" ? beats : []), time, edited: true, status: post.status === "rejected" || backToDraft ? "draft" : post.status },
  });
  refresh();
  if (problem) return { error: problem };
  return { message: backToDraft ? "Saved and unscheduled. Approve it again to schedule the new version." : "Saved." };
}

export async function saveMetricsAction(postId: string, input: Record<"views" | "likes" | "comments" | "shares" | "clicks", string>, postUrl: string): Promise<ActionState> {
  const m = input && typeof input === "object" ? input : ({} as typeof input);
  const user = await requireUser();
  const post = await getOwnedPost(String(postId), user.id);
  const n = (v: string) => {
    const raw = String(v ?? "").replace(/[,\s]/g, "");
    if (!raw) return null;
    const x = Math.round(Number(raw));
    return Number.isFinite(x) && x >= 0 && x < 1e10 ? x : null;
  };
  const url = String(postUrl ?? "").trim().slice(0, 500);
  if (url && !/^https:\/\//.test(url)) return { error: "The post link should start with https://" };
  await db.socialPost.update({
    where: { id: post.id },
    data: { views: n(m.views), likes: n(m.likes), comments: n(m.comments), shares: n(m.shares), clicks: n(m.clicks), postUrl: url, status: "posted", postedAt: post.postedAt ?? new Date() },
  });
  refresh();
  return { message: "Numbers saved." };
}

export async function sendToBufferAction(postId: string): Promise<ActionState> {
  const user = await requireUser();
  const post = await getOwnedPost(String(postId), user.id);
  if (post.status !== "approved") return { error: "Approve the post first." };
  if (post.bufferPostId) return { message: "Already sent to Buffer." };
  const channelId = post.platform === "tiktok" ? post.desk.bufferTiktokChannel : post.desk.bufferFacebookChannel;
  try {
    const id = await createBufferDraft({ channelId, text: post.caption, date: post.date, time: post.time });
    await db.socialPost.update({ where: { id: post.id }, data: { bufferPostId: id, bufferError: "" } });
    await audit("social.sent_to_buffer", { userId: user.id, details: { postId: post.id } });
  } catch (e) {
    const msg = e instanceof BufferError ? e.message : "Couldn't send to Buffer.";
    if (!(e instanceof BufferError)) console.error(e);
    await db.socialPost.update({ where: { id: post.id }, data: { bufferError: msg } });
    refresh();
    return { error: msg };
  }
  refresh();
  return { message: "Sent to Buffer as a draft. Attach the graphic or video there and schedule it." };
}

export async function boostAction(postId: string, decision: "approve" | "decline" | "undo", amount: number): Promise<ActionState> {
  const user = await requireUser();
  if (!["approve", "decline", "undo"].includes(decision)) return { error: "Unknown action." };
  try {
    await decideBoost(user.id, String(postId), decision, Number(amount));
  } catch (e) {
    if (e instanceof BoostError) return { error: e.message };
    throw e;
  }
  refresh();
  return { message: decision === "approve" ? "Boost approved. Run it from the post in Meta (Boost post) for the approved amount." : "Saved." };
}

export async function saveSnapshotAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const date = s(form, "date", 10) || todayKey();
  if (!isDateKey(date)) return { error: "Pick a date." };
  const royalties = String(form.get("royaltiesPerDay") ?? "").replace(/[$,\s]/g, "");
  await db.socialSnapshot.create({
    data: {
      deskId: desk.id,
      date,
      kuPagesPerDay: optInt(form, "kuPagesPerDay"),
      royaltiesPerDay: royalties && Number.isFinite(Number(royalties)) ? Math.max(0, Math.min(1e6, Number(royalties))) : null,
      sales: optInt(form, "sales"),
      reviews: optInt(form, "reviews"),
      followersTiktok: optInt(form, "followersTiktok"),
      followersFacebook: optInt(form, "followersFacebook"),
      notes: s(form, "notes", 1000),
    },
  });
  refresh();
  return { message: "Numbers saved." };
}

export async function applyMixAction(form: FormData) {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const mix = normalizeMix({ reviews: int(form, "reviews", 0, 100, 30), sales: int(form, "sales", 0, 100, 40), followers: int(form, "followers", 0, 100, 30) });
  await db.socialDesk.update({ where: { id: desk.id }, data: { mixReviews: mix.reviews, mixSales: mix.sales, mixFollowers: mix.followers } });
  await audit("social.mix_changed", { userId: user.id, details: mix });
  refresh();
}

export async function pickFacebookPageAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const id = String(form.get("pageId") ?? "");
  const page = openPages(desk.fbPages).find((p) => p.id === id);
  if (!page) return { error: "Pick one of the Pages you connected." };
  await db.socialDesk.update({ where: { id: desk.id }, data: { fbPageId: page.id, fbPageName: page.name } });
  refresh();
  return { message: `Posts will go to ${page.name}.` };
}

export async function disconnectFacebookAction(_: ActionState, _form: FormData): Promise<ActionState> {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  await db.socialDesk.update({ where: { id: desk.id }, data: { fbPageId: "", fbPageName: "", fbPages: "", fbConnectedAt: null } });
  await audit("social.facebook_disconnected", { userId: user.id });
  refresh();
  return { message: "Facebook disconnected. Posts already scheduled on the Page stay scheduled there." };
}
