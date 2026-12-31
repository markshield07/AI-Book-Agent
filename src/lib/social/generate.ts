// Turns a day into draft posts: plans the slots from the desk's goal mix, asks the writer,
// then validates every draft before it is saved. A draft is thrown away (never "fixed")
// if it quotes words that aren't in the book, touches a spoiler zone or is too long.
import { facebookSalesCopy } from "./campaign";
import { randomUUID } from "node:crypto";
import type { SocialDesk } from "@prisma/client";
import { db, writeTransaction } from "../db";
import { audit } from "../audit";
import { ProviderError } from "../ai/types";
import { loadBook, excerptForDay, spoilerTerms, verifyQuote, findSpoilerTerm, quotedSpans, normalizeText, type BookChapter } from "./book";
import { getSocialWriter, pickLines, RulesSocialWriter, type DraftRequest, type RawDraft, type Slot, type SocialWriter } from "./writer";
import { CAPTION_LIMIT, DEFAULT_SLOTS, GOALS, BOOST_MIN, BOOST_MAX, type Goal, type Platform } from "./constants";
import { addDays, isDateKey, parseDateKey, todayKey } from "./dates";
import { learningSummary } from "./results";
import { describePendingImages } from "./images";

export class DraftError extends Error {}

/** Splits n posts across goals by the desk's mix (largest remainder), deterministic per date. */
export function planGoals(n: number, mix: Record<Goal, number>, seed: number): Goal[] {
  const total = GOALS.reduce((s, g) => s + Math.max(0, mix[g]), 0) || 1;
  const exact = GOALS.map((g) => ({ g, v: (Math.max(0, mix[g]) / total) * n }));
  const counts = new Map(exact.map((e) => [e.g, Math.floor(e.v)]));
  let left = n - [...counts.values()].reduce((a, b) => a + b, 0);
  const order = [...exact].sort((a, b) => b.v - Math.floor(b.v) - (a.v - Math.floor(a.v)) || ((GOALS.indexOf(a.g) + seed) % 3) - ((GOALS.indexOf(b.g) + seed) % 3));
  for (const e of order) {
    if (left <= 0) break;
    counts.set(e.g, (counts.get(e.g) ?? 0) + 1);
    left--;
  }
  const goals: Goal[] = [];
  for (const g of GOALS) for (let i = 0; i < (counts.get(g) ?? 0); i++) goals.push(g);
  // Rotate so the same goal isn't always first in the day.
  const r = goals.length ? seed % goals.length : 0;
  return [...goals.slice(r), ...goals.slice(0, r)];
}

/** Slots for the post ideas still missing on a day (each idea becomes a TikTok and a Facebook post). */
export function planDay(desk: Pick<SocialDesk, "postsPerDay" | "mixReviews" | "mixSales" | "mixFollowers">, date: string, takenTimes: string[], existingIdeas: number): Slot[] {
  const n = Math.max(0, Math.min(8, desk.postsPerDay) - existingIdeas);
  if (!n) return [];
  const seed = Math.floor(+parseDateKey(date) / 86_400_000);
  const goals = planGoals(n, { reviews: desk.mixReviews, sales: desk.mixSales, followers: desk.mixFollowers }, seed);
  const times = DEFAULT_SLOTS.filter((t) => !takenTimes.includes(t)).slice(0, n).sort();
  return goals.map((goal, i) => ({ slot: i + 1, time: times[i] ?? "19:00", goal }));
}

/**
 * With a manuscript linked, one or two ideas a day (two when there are 4+ slots) must be built
 * on a real line from the book. Sales slots go first, then followers, never review asks.
 */
export function markQuoteSlots(slots: Slot[], hasBook: boolean): Slot[] {
  if (!hasBook || !slots.length) return slots;
  const want = slots.length >= 4 ? 2 : 1;
  const order = [...slots].sort((a, b) => rank(a.goal) - rank(b.goal) || a.slot - b.slot).filter((sl) => sl.goal !== "reviews" || slots.length === 1);
  const pick = new Set(order.slice(0, want).map((sl) => sl.slot));
  // Mark (2026-12-15): one or two book excerpts a day sell the book; the other posts are about
  // the author or ask for reviews. So the excerpts carry the sales goal and the rest don't.
  let flip = 0;
  return slots.map((sl): Slot => {
    if (pick.has(sl.slot)) return { ...sl, goal: "sales", quote: true };
    if (sl.goal === "sales") return { ...sl, goal: flip++ % 2 === 0 ? "followers" : "reviews" };
    return sl;
  });
}
const rank = (g: Goal) => (g === "sales" ? 0 : g === "followers" ? 1 : 2);

export type DraftCheck = { ok: true; quoteChapter: number } | { ok: false; reason: string };

function checkVersion(headline: string, caption: string, platform: Platform, nq: string, book: BookChapter[]): string | null {
  if (!headline.trim() || !caption.trim()) return `${platform} version is empty`;
  if (caption.length > CAPTION_LIMIT[platform]) return `${platform} caption too long`;
  if (headline.length > 300) return `${platform} headline too long`;
  // Anything in quotation marks must be the verified quote or itself be in the book.
  for (const span of quotedSpans(`${headline}\n${caption}`)) {
    const ns = normalizeText(span);
    if (nq && (nq.includes(ns) || ns.includes(nq))) continue;
    if (!verifyQuote(span, book).ok) return `quoted words not from the book: "${span.slice(0, 40)}"`;
  }
  return null;
}

/** Every rule an idea (both versions) must pass before it is saved. One failure drops the whole idea. */
export function checkDraft(d: RawDraft, book: BookChapter[], terms: string[]): DraftCheck {
  const all = [d.quote, d.tiktok.headline, d.tiktok.caption, ...d.tiktok.beats, d.facebook.headline, d.facebook.caption].join("\n");
  const term = findSpoilerTerm(all, terms);
  if (term) return { ok: false, reason: `mentions a spoiler word (${term})` };
  let quoteChapter = 0;
  if (d.quote.trim()) {
    const q = verifyQuote(d.quote, book);
    if (!q.ok) return { ok: false, reason: q.reason };
    quoteChapter = q.chapter;
  }
  const nq = normalizeText(d.quote).replace(/^["']+|["']+$/g, "");
  const bad = checkVersion(d.tiktok.headline, d.tiktok.caption, "tiktok", nq, book) ?? checkVersion(d.facebook.headline, d.facebook.caption, "facebook", nq, book);
  if (bad) return { ok: false, reason: bad };
  return { ok: true, quoteChapter };
}

export interface DraftResult {
  created: number; // post ideas (each saved as a TikTok and a Facebook post)
  discarded: { slot: number; reason: string }[];
}

export async function generateDrafts(deskId: string, date: string, writer: SocialWriter = getSocialWriter()): Promise<DraftResult> {
  if (!isDateKey(date)) throw new DraftError("That isn't a valid date.");
  const desk = await db.socialDesk.findUniqueOrThrow({ where: { id: deskId }, include: { spoilers: true, user: true, project: true } });
  const existing = await db.socialPost.findMany({ where: { deskId, date, status: { not: "rejected" } }, select: { time: true, ideaId: true, id: true } });
  const ideas = new Set(existing.map((e) => e.ideaId || e.id)).size;
  const planned = planDay(desk, date, [...new Set(existing.map((e) => e.time))], ideas);
  if (!planned.length) return { created: 0, discarded: [] };

  const book = await loadBook(desk, desk.spoilers);
  if (book.length && writer.external && !desk.user.aiConsentAt)
    throw new DraftError("Give permission in Library to send the book to Claude, then press Draft posts again.");
  const dayIndex = Math.floor(+parseDateKey(date) / 86_400_000);
  const excerpt = excerptForDay(book, dayIndex);
  const slots = markQuoteSlots(planned, excerpt.length > 0);
  const terms = spoilerTerms(desk.spoilers);
  const recent = await db.socialPost.findMany({
    where: { deskId, date: { gte: addDays(date, -14), lte: addDays(date, 7) } },
    select: { headline: true },
    orderBy: { date: "desc" },
    take: 40,
  });

  // Let Claude look at any new style images first, so each idea can be matched to one.
  try {
    await describePendingImages(deskId, writer);
  } catch (e) {
    console.error("[social] describing style images failed; drafting without descriptions", e instanceof Error ? e.message : e);
  }
  const images = await db.socialImage.findMany({ where: { deskId }, orderBy: { createdAt: "asc" }, select: { id: true, filename: true, description: true } });

  const request: DraftRequest = {
    date,
    brief: {
      bookTitle: desk.bookTitle || desk.project?.title || "",
      authorName: desk.authorName || desk.project?.authorName || "",
      amazonUrl: desk.amazonUrl,
      pitch: desk.pitch,
      audience: desk.audience,
      voice: desk.voice,
      lookNotes: desk.lookNotes,
      genre: desk.project?.genre ?? "",
    },
    slots,
    excerpt,
    spoilerLabels: desk.spoilers.map((s) => s.label),
    spoilerTerms: terms,
    recentHeadlines: recent.map((r) => r.headline),
    learning: await learningSummary(deskId),
    styleImages: images.map((im, i) => ({ n: i + 1, filename: im.filename, description: im.description })),
  };
  const { posts } = await writer.draftDay(request);

  const discarded: DraftResult["discarded"] = [];
  const rows: Parameters<typeof db.socialPost.create>[0]["data"][] = [];
  const used = new Set<number>();
  const accepted: { d: RawDraft; slot: Slot; quoteChapter: number }[] = [];
  const consider = (list: RawDraft[], pool: Slot[]) => {
    for (const d of list) {
      const slot = pool.find((s) => s.slot === d.slot);
      if (!slot || used.has(d.slot)) continue;
      const draft = slot.goal === "sales"
        ? { ...d, facebook: { ...d.facebook, caption: facebookSalesCopy(d.facebook.caption, desk.amazonUrl) } }
        : d;
      const c = checkDraft(draft, book, terms);
      // A slot that must quote the book only counts if it really carries a verified quote.
      const ok = c.ok && (!slot.quote || c.quoteChapter > 0);
      if (!ok) {
        discarded.push({ slot: d.slot, reason: c.ok ? "no quote from the book" : c.reason });
        continue;
      }
      used.add(d.slot);
      accepted.push({ d: draft, slot, quoteChapter: c.ok ? c.quoteChapter : 0 });
    }
  };
  consider(posts, slots);

  // Book excerpts are the point of the day: give Claude one more go at quote slots that failed
  // the word-for-word check, telling it why.
  const missingQuotes = () => slots.filter((sl) => sl.quote && !used.has(sl.slot));
  if (missingQuotes().length && writer.name !== "rules") {
    const retry = missingQuotes();
    const why = discarded.filter((x) => retry.some((sl) => sl.slot === x.slot)).map((x) => `slot ${x.slot}: ${x.reason}`);
    try {
      const again = await writer.draftDay({ ...request, slots: retry, retryNotes: why });
      consider(again.posts, retry);
    } catch (e) {
      console.error("[social] quote retry failed", e instanceof Error ? e.message : e);
    }
  }
  // Still no excerpt: lift a line straight from the book (it can't fail the check) so the day
  // always has at least one real quote post when a manuscript is linked.
  if (excerpt.length && !accepted.some((a) => a.slot.quote) && missingQuotes().length) {
    const slot = missingQuotes()[0];
    const recentQuotes = new Set((await db.socialPost.findMany({ where: { deskId, quote: { not: "" } }, select: { quote: true }, take: 200, orderBy: { createdAt: "desc" } })).map((p) => normalizeText(p.quote)));
    const lines = pickLines(excerpt).filter((l) => !findSpoilerTerm(l.text, terms) && !recentQuotes.has(normalizeText(l.text)));
    if (lines.length) {
      const line = lines[dayIndex % lines.length];
      const { posts: lifted } = await new RulesSocialWriter().draftDay({ ...request, excerpt: [{ number: line.chapter, title: "", text: line.text, words: 0, spoiler: false }], slots: [slot] });
      consider(lifted, [slot]);
    }
  }

  // Only report slots that ended up empty (a retried slot that worked isn't a loss).
  const lost = discarded.filter((x, i) => !used.has(x.slot) && discarded.findIndex((y) => y.slot === x.slot) === i);
  discarded.length = 0;
  discarded.push(...lost);

  for (const { d, slot, quoteChapter } of accepted.sort((a, b) => a.slot.slot - b.slot.slot)) {
    const c = { quoteChapter };
    const shared = {
      deskId,
      ideaId: randomUUID(),
      date,
      time: slot.time,
      goal: slot.goal,
      kind: d.kind.slice(0, 60) || "Post",
      quote: d.quote.trim(),
      quoteChapter: c.quoteChapter ? String(c.quoteChapter) : "",
      // Every idea gets one of the author's images; if Claude skipped it, rotate through the board.
      imageId: images.length ? (images[d.image - 1] ?? images[(slot.slot - 1 + dayIndex) % images.length]).id : "",
      source: writer.name === "rules" ? "rules" : "claude",
    };
    rows.push({
      ...shared,
      platform: "tiktok",
      headline: d.tiktok.headline.trim().slice(0, 300),
      caption: d.tiktok.caption.trim(),
      beats: JSON.stringify(d.tiktok.beats.map((b) => b.slice(0, 200)).slice(0, 8)),
    });
    rows.push({
      ...shared,
      platform: "facebook",
      headline: d.facebook.headline.trim().slice(0, 300),
      caption: d.facebook.caption.trim(),
      beats: "[]",
      boostIdea: d.facebook.boost_idea >= BOOST_MIN ? Math.min(BOOST_MAX, d.facebook.boost_idea) : 0,
    });
  }
  await writeTransaction(async (tx) => {
    for (const data of rows) await tx.socialPost.create({ data });
  });
  await audit("social.drafts_created", { userId: desk.userId, details: { date, ideas: used.size, discarded } });
  return { created: used.size, discarded };
}

/**
 * "Start fresh": removes every draft still waiting for review (including the starter week's
 * sample posts) and asks for new drafts for today and the next two days. Approved, queued and
 * posted posts are never touched; rejected Claude drafts stay for the learning loop.
 */
export async function clearDraftsAndRedraft(deskId: string, now = new Date()): Promise<{ removed: number; days: string[] }> {
  const desk = await db.socialDesk.findUniqueOrThrow({ where: { id: deskId } });
  if (desk.genStatus === "running" || desk.genRequested) throw new DraftError("Claude is writing drafts right now. Try again when it finishes.");
  const removed = await writeTransaction(async (tx) => {
    const r = await tx.socialPost.deleteMany({
      where: { deskId, OR: [{ status: "draft" }, { source: "starter", status: "rejected" }], bufferPostId: "", fbPostId: "" },
    });
    return r.count;
  });
  const today = todayKey(now);
  const days = [today, addDays(today, 1), addDays(today, 2)];
  await requestDrafts(deskId, days);
  await audit("social.drafts_cleared", { userId: desk.userId, details: { removed, days } });
  return { removed, days };
}

// ---------- Background queue (run by the worker) ----------

export async function requestDrafts(deskId: string, dates: string[]) {
  const valid = dates.filter(isDateKey);
  if (!valid.length) return;
  await writeTransaction(async (tx) => {
    const d = await tx.socialDesk.findUniqueOrThrow({ where: { id: deskId } });
    const set = new Set(d.genRequested.split(",").filter(Boolean));
    valid.forEach((v) => set.add(v));
    await tx.socialDesk.update({
      where: { id: deskId },
      data: { genRequested: [...set].sort().slice(0, 14).join(","), ...(d.genStatus === "failed" ? { genStatus: "idle", genError: "" } : {}) },
    });
  });
}

const STALE_MS = 30 * 60_000;

/** Claims one desk with requested drafts (compare-and-set on genLockedAt). */
export async function claimDraftRun(now = new Date()): Promise<string | null> {
  const candidates = await db.socialDesk.findMany({
    where: { genRequested: { not: "" }, OR: [{ genLockedAt: null }, { genLockedAt: { lt: new Date(+now - STALE_MS) } }] },
    select: { id: true, genLockedAt: true },
    take: 5,
  });
  for (const c of candidates) {
    const r = await db.socialDesk.updateMany({
      where: { id: c.id, genLockedAt: c.genLockedAt },
      data: { genLockedAt: now, genStatus: "running", genError: "" },
    });
    if (r.count === 1) return c.id;
  }
  return null;
}

export async function runDraftRun(deskId: string, writer?: SocialWriter) {
  for (;;) {
    const desk = await db.socialDesk.findUniqueOrThrow({ where: { id: deskId } });
    const [date, ...rest] = desk.genRequested.split(",").filter(Boolean);
    if (!date) break;
    try {
      await generateDrafts(deskId, date, writer);
      await db.socialDesk.update({ where: { id: deskId }, data: { genRequested: rest.join(",") } });
    } catch (e) {
      const msg =
        e instanceof DraftError || e instanceof ProviderError ? e.message : "Something went wrong while drafting posts. Press Draft posts to try again.";
      if (!(e instanceof DraftError || e instanceof ProviderError)) console.error("[social] draft run failed", e);
      await db.socialDesk.update({
        where: { id: deskId },
        data: { genStatus: "failed", genError: msg, genRequested: "", genLockedAt: null, genFinishedAt: new Date() },
      });
      return;
    }
  }
  await db.socialDesk.update({ where: { id: deskId }, data: { genStatus: "idle", genLockedAt: null, genFinishedAt: new Date() } });
}

/**
 * Daily output: keeps today and the next two days stocked with drafts for desks that are set up
 * and have daily drafting on. After a failure it waits 6 hours before trying on its own again.
 */
export async function queueDailyDrafts(now = new Date()) {
  const desks = await db.socialDesk.findMany({ where: { autoDaily: true, bookTitle: { not: "" } } });
  const today = todayKey(now);
  const days = [today, addDays(today, 1), addDays(today, 2)];
  for (const d of desks) {
    if (d.genRequested || d.genStatus === "running") continue;
    if (d.genStatus === "failed" && d.genFinishedAt && +now - +d.genFinishedAt < 6 * 3_600_000) continue;
    const have = await db.socialPost.groupBy({ by: ["date"], where: { deskId: d.id, date: { in: days } }, _count: true });
    const missing = days.filter((day) => !have.some((h) => h.date === day));
    if (missing.length) await requestDrafts(d.id, missing);
  }
}
