// Social Media workspace: planning, the quote and spoiler guards, the draft queue, boosts
// under the weekly cap, the learning loop, style images and the Buffer hand-off.
import { describe, it, expect, beforeAll, vi, afterEach } from "vitest";
import { db } from "@/lib/db";
import { ingest } from "@/lib/editor/ingest";
import { getOrCreateDesk } from "@/lib/social/desk";
import { loadBook, verifyQuote, findSpoilerTerm, excerptForDay, normalizeText, quotedSpans, inSpoilerZone } from "@/lib/social/book";
import { planGoals, planDay, markQuoteSlots, clearDraftsAndRedraft, generateDrafts, requestDrafts, claimDraftRun, runDraftRun, queueDailyDrafts, checkDraft, DraftError } from "@/lib/social/generate";
import { RulesSocialWriter, draftUserPrompt, type SocialWriter, type DraftRequest, type RawDraft } from "@/lib/social/writer";
import { decideBoost, BoostError, recommendMix, normalizeMix, boostCandidates, performanceReport, weekSpend } from "@/lib/social/results";
import { loadStarterWeek, to24h, STARTER_COUNT } from "@/lib/social/starter";
import { sniffImage, addStyleImages, ImageError } from "@/lib/social/images";
import { createBufferDraft, scheduleBufferPost, BufferError } from "@/lib/social/buffer";
import { addDays, todayKey, weekStart, isDateKey } from "@/lib/social/dates";
import { imageForPost } from "@/components/social/pickImage";
import { uploadDeskManuscript } from "@/lib/social/manuscript";
import { queueDate, queueApprovedPost, unqueuePost, parseGraphic } from "@/lib/social/queue";
import { redirectUri, loginUrl, sealPages, openPages, pagesFromLoginCode, schedulePagePost } from "@/lib/social/facebook";
import { scenesFromBeats, sceneAt } from "@/components/social/timeline";
import { imageMessage, parseCliOutput } from "@/lib/ai/claude-code";
import sharp from "sharp";

const BOOK = `Chapter One

“You don't get to page me at two in the morning and act like nothing happened,” Nia said.

Tate leaned on the hood of the Cutlass and grinned like the city owed him something.

Chapter Two

The block was quiet on Sundays, burned CDs spinning in every other car.

Chapter Three

Nia finally learned the truth about the money Tate had hidden in the garage.`;

async function makeUser(tag: string) {
  return db.user.create({ data: { email: `${tag}-${Date.now()}-${Math.random()}@test.local`, name: tag, passwordHash: "", aiConsentAt: new Date() } });
}

async function setup(tag: string) {
  const u = await makeUser(tag);
  const p = await db.project.create({ data: { userId: u.id, title: "Collateral Hearts", authorName: "A. Author", targetFormats: ["kindle"], styleSheet: {} } });
  await ingest(u.id, p.id, { name: "ch.txt", type: "text/plain", data: Buffer.from(BOOK) });
  const desk = await getOrCreateDesk(u.id);
  await db.socialSpoiler.create({ data: { deskId: desk.id, label: "Chapter 3, the money reveal", fromChapter: 3, toChapter: null, terms: "garage, hidden money" } });
  return { user: u, project: p, desk: await db.socialDesk.findUniqueOrThrow({ where: { id: desk.id } }) };
}

const idea = (slot: number): RawDraft => ({
  slot, kind: "Test", quote: "", quote_chapter: 0, image: 0,
  tiktok: { headline: "Hook", caption: "Caption #BlackBookTok", beats: ["Shot one"] },
  facebook: { headline: "Hook", caption: "Caption", boost_idea: 0 },
});

/** A writer that returns whatever the test gives it, for each slot. */
function fakeWriter(make: (slot: number) => Partial<RawDraft>, external = false): SocialWriter & { last?: DraftRequest } {
  const w: SocialWriter & { last?: DraftRequest } = {
    name: "fake",
    external,
    async draftDay(req) {
      w.last = req;
      return {
        posts: req.slots.map((s) => ({ ...idea(s.slot), ...make(s.slot) })),
        usage: { inputTokens: 0, outputTokens: 0 },
      };
    },
  };
  return w;
}

describe("planning a day", () => {
  it("splits post ideas across goals by the mix", () => {
    const g = planGoals(5, { reviews: 30, sales: 40, followers: 30 }, 7);
    expect(g).toHaveLength(5);
    expect(g.filter((x) => x === "sales")).toHaveLength(2);
    expect(planGoals(4, { reviews: 0, sales: 100, followers: 0 }, 1).every((x) => x === "sales")).toBe(true);
  });

  it("only plans what is missing and never reuses a taken time", () => {
    const desk = { postsPerDay: 5, mixReviews: 30, mixSales: 40, mixFollowers: 30 };
    expect(planDay(desk, "2026-12-14", [], 0)).toHaveLength(5);
    const slots = planDay(desk, "2026-12-14", ["09:00", "12:00"], 2);
    expect(slots).toHaveLength(3);
    expect(slots.some((s) => ["09:00", "12:00"].includes(s.time))).toBe(false);
    expect(planDay(desk, "2026-12-14", [], 5)).toHaveLength(0);
  });

  it("handles dates and weeks in local time", () => {
    expect(weekStart("2026-12-17")).toBe("2026-12-14");
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(isDateKey("2026-02-30")).toBe(false);
    expect(to24h("9:00 AM")).toBe("09:00");
    expect(to24h("12:00 PM")).toBe("12:00");
    expect(to24h("8:00 PM")).toBe("20:00");
  });
});

describe("the quote and spoiler guards", () => {
  let book: Awaited<ReturnType<typeof loadBook>>;
  beforeAll(async () => {
    const { desk } = await setup("guards");
    book = await loadBook(desk, await db.socialSpoiler.findMany({ where: { deskId: desk.id } }));
  });

  it("numbers chapters and marks the spoiler zone", () => {
    expect(book.map((c) => [c.number, c.spoiler])).toEqual([[1, false], [2, false], [3, true]]);
    expect(inSpoilerZone(5, [{ fromChapter: 3, toChapter: null }])).toBe(true);
    expect(inSpoilerZone(2, [{ fromChapter: null, toChapter: null }])).toBe(false);
  });

  it("accepts a real quote however its quotation marks were typed", () => {
    const r = verifyQuote(`"You don't get to page me at two in the morning and act like nothing happened,"`, book);
    expect(r).toEqual({ ok: true, chapter: 1 });
    expect(verifyQuote("Tate leaned on the hood of the Cutlass", book).ok).toBe(true);
  });

  it("rejects invented quotes, near-misses and quotes from a spoiler chapter", () => {
    expect(verifyQuote("You don't get to call me at two in the morning", book).ok).toBe(false);
    expect(verifyQuote("Some love comes with collateral damage, baby.", book).ok).toBe(false);
    const sp = verifyQuote("Nia finally learned the truth about the money", book);
    expect(sp).toEqual({ ok: false, reason: "quote comes from a spoiler zone" });
    expect(verifyQuote("Nia said", book).ok).toBe(false); // too short to count as a quote
  });

  it("finds forbidden words as whole words only, ignoring case", () => {
    expect(findSpoilerTerm("Meet me in the GARAGE tonight", ["garage"])).toBe("garage");
    expect(findSpoilerTerm("A garages sale", ["garage"])).toBeNull();
    expect(findSpoilerTerm("the hidden  money", ["hidden money"])).toBe("hidden money");
  });

  it("never sends spoiler chapters to the writer", () => {
    for (let d = 0; d < 6; d++) expect(excerptForDay(book, d).some((c) => c.spoiler)).toBe(false);
    expect(excerptForDay(book, 0, 5).length).toBeGreaterThan(0);
  });

  it("spots text passed off as a quote", () => {
    expect(quotedSpans(`She said “this is a line from the book for sure” to him`)).toHaveLength(1);
    expect(quotedSpans(`Comment "done" below`)).toHaveLength(0);
    expect(normalizeText("It’s — “fine”…")).toBe(`it's - "fine"...`);
  });

  it("checkDraft throws out an idea with an invented quote, a spoiler or an overlong caption in either version", () => {
    const base = idea(1);
    expect(checkDraft(base, book, ["garage"]).ok).toBe(true);
    expect(checkDraft({ ...base, quote: "A quote nobody ever wrote down" }, book, []).ok).toBe(false);
    expect(checkDraft({ ...base, facebook: { ...base.facebook, caption: "Something about the garage." } }, book, ["garage"]).ok).toBe(false);
    expect(checkDraft({ ...base, tiktok: { ...base.tiktok, beats: ["Show the garage door"] } }, book, ["garage"]).ok).toBe(false);
    expect(checkDraft({ ...base, tiktok: { ...base.tiktok, headline: `“A sentence that is not in the novel at all”` } }, book, []).ok).toBe(false);
    expect(checkDraft({ ...base, facebook: { ...base.facebook, caption: "x".repeat(5001) } }, book, []).ok).toBe(false);
    const real = `You don't get to page me at two in the morning`;
    expect(checkDraft({ ...base, quote: real, quote_chapter: 1, facebook: { ...base.facebook, headline: `“${real}”` } }, book, [])).toEqual({ ok: true, quoteChapter: 1 });
  });
});

describe("drafting posts", () => {
  it("writes a day of ideas offline, each as a TikTok and a Facebook post, with nothing from the spoiler zone", async () => {
    const { desk } = await setup("rules");
    const date = addDays(todayKey(), 1);
    const r = await generateDrafts(desk.id, date, new RulesSocialWriter());
    expect(r.created).toBe(5);
    const posts = await db.socialPost.findMany({ where: { deskId: desk.id, date } });
    expect(posts).toHaveLength(10);
    expect(new Set(posts.map((p) => p.time)).size).toBe(5);
    const byIdea = new Map<string, string[]>();
    for (const p of posts) byIdea.set(p.ideaId, [...(byIdea.get(p.ideaId) ?? []), p.platform]);
    expect([...byIdea.values()].every((v) => v.sort().join() === "facebook,tiktok")).toBe(true);
    expect(posts.filter((p) => p.platform === "tiktok").every((p) => JSON.parse(p.beats).length > 0)).toBe(true);
    for (const p of posts) {
      expect(p.status).toBe("draft");
      expect(p.caption).not.toMatch(/garage/i);
      if (p.quote) expect(p.quoteChapter).not.toBe("3");
    }
    // Running again doesn't duplicate a full day.
    expect((await generateDrafts(desk.id, date, new RulesSocialWriter())).created).toBe(0);
  });

  it("discards an AI draft that invents a quote or mentions a spoiler, and keeps the rest", async () => {
    const { desk } = await setup("discard");
    const w = fakeWriter((slot) =>
      slot === 1 ? { quote: "Love is a battlefield and Tate was a soldier." } : slot === 2 ? { facebook: { headline: "H", caption: "What was in the garage?", boost_idea: 9 } } : { kind: "Poll" }
    );
    // Isolate the discard checks from the separate quote-recovery pass.
    // The worker can fill a failed mandatory slot with a verified line on some days.
    const date = Array.from({ length: 15 }, (_, i) => addDays("2026-12-14", i)).find(day =>
      markQuoteSlots(planDay(desk, day, [], 0), true).slice(0, 2).every(slot => !slot.quote)
    )!;
    expect(date).toBeDefined();
    const r = await generateDrafts(desk.id, date, w);
    expect(r.discarded.map((d) => d.slot)).toEqual(expect.arrayContaining([1, 2]));
    expect(r.created).toBe(5 - r.discarded.length);
    expect(await db.socialPost.count({ where: { deskId: desk.id, date } })).toBe(2 * r.created);
    expect(await db.socialPost.count({ where: { deskId: desk.id, date, quote: { contains: "battlefield" } } })).toBe(0);
    // The prompt never contained the spoiler chapter's text.
    expect(draftUserPrompt(w.last!)).not.toMatch(/hidden in the garage/);
    expect(draftUserPrompt(w.last!)).toMatch(/Spoiler zones \(never quote or hint at\): Chapter 3, the money reveal/);
    // The brand voice is always in the brief: the desk starts with the pro-Black default.
    expect(draftUserPrompt(w.last!)).toMatch(/Brand voice \(most important\): Proudly pro-Black/);
  });

  it("asks for permission before sending book text to an outside AI", async () => {
    const { desk, user } = await setup("consent");
    await db.user.update({ where: { id: user.id }, data: { aiConsentAt: null } });
    await expect(generateDrafts(desk.id, todayKey(), fakeWriter(() => ({}), true))).rejects.toBeInstanceOf(DraftError);
  });

  it("queues, claims once and runs requested days in the background", async () => {
    await db.socialDesk.updateMany({ data: { genRequested: "", genLockedAt: null } });
    const { desk } = await setup("queue");
    const d1 = addDays(todayKey(), 3);
    const d2 = addDays(todayKey(), 4);
    await requestDrafts(desk.id, [d2, d1, "not-a-date"]);
    expect((await db.socialDesk.findUniqueOrThrow({ where: { id: desk.id } })).genRequested).toBe(`${d1},${d2}`);
    const id = await claimDraftRun();
    expect(id).toBe(desk.id);
    expect(await claimDraftRun()).toBeNull(); // locked
    await runDraftRun(desk.id, new RulesSocialWriter());
    const after = await db.socialDesk.findUniqueOrThrow({ where: { id: desk.id } });
    expect(after.genRequested).toBe("");
    expect(after.genStatus).toBe("idle");
    expect(await db.socialPost.count({ where: { deskId: desk.id, date: { in: [d1, d2] } } })).toBe(20);
  });

  it("records a failure with a plain message and stops", async () => {
    await db.socialDesk.updateMany({ data: { genRequested: "", genLockedAt: null } });
    const { desk } = await setup("fail");
    await requestDrafts(desk.id, [todayKey()]);
    const broken: SocialWriter = { name: "x", external: false, draftDay: async () => { throw new DraftError("Claude Code isn't signed in."); } };
    await runDraftRun(desk.id, broken);
    const d = await db.socialDesk.findUniqueOrThrow({ where: { id: desk.id } });
    expect(d.genStatus).toBe("failed");
    expect(d.genError).toBe("Claude Code isn't signed in.");
    expect(d.genRequested).toBe("");
  });

  it("keeps today and the next two days stocked for set-up desks", async () => {
    await db.socialDesk.updateMany({ data: { autoDaily: false } });
    const { desk } = await setup("daily");
    await db.socialDesk.update({ where: { id: desk.id }, data: { autoDaily: true, bookTitle: "Collateral Hearts", genStatus: "idle", genRequested: "" } });
    await queueDailyDrafts();
    const d = await db.socialDesk.findUniqueOrThrow({ where: { id: desk.id } });
    expect(d.genRequested.split(",")).toEqual([todayKey(), addDays(todayKey(), 1), addDays(todayKey(), 2)]);
  });
});

describe("book quotes and starting fresh", () => {
  it("marks one or two slots a day to quote the book, sales first, never without a manuscript", () => {
    const five = [
      { slot: 1, time: "09:00", goal: "reviews" as const },
      { slot: 2, time: "12:00", goal: "followers" as const },
      { slot: 3, time: "15:00", goal: "sales" as const },
      { slot: 4, time: "18:00", goal: "followers" as const },
      { slot: 5, time: "20:00", goal: "reviews" as const },
    ];
    expect(markQuoteSlots(five, true).filter((x) => x.quote).map((x) => x.slot)).toEqual([2, 3]);
    expect(markQuoteSlots(five.slice(0, 3), true).filter((x) => x.quote).map((x) => x.slot)).toEqual([3]);
    expect(markQuoteSlots(five, false).some((x) => x.quote)).toBe(false);
  });

  it("tells Claude which ideas must quote the manuscript", async () => {
    const { desk } = await setup("mustquote");
    const w = fakeWriter(() => ({}));
    await generateDrafts(desk.id, addDays(todayKey(), 5), w);
    const prompt = draftUserPrompt(w.last!);
    expect(w.last!.slots.filter((x) => x.quote)).toHaveLength(2);
    expect(prompt.match(/MUST quote the book/g)?.length).toBe(2);
    expect(prompt).toMatch(/page me at two in the morning/);
  });

  it("gives Claude a second try at a failed quote, telling it why", async () => {
    const { desk } = await setup("retryquote");
    const calls: DraftRequest[] = [];
    const real = "Tate leaned on the hood of the Cutlass and grinned like the city owed him something.";
    const w: SocialWriter = {
      name: "fake", external: false,
      async draftDay(req) {
        calls.push(req);
        const first = calls.length === 1;
        return { posts: req.slots.map((sl) => ({ ...idea(sl.slot), quote: sl.quote ? (first ? "Tate leaned on the car and smiled at the city." : real) : "" })), usage: { inputTokens: 0, outputTokens: 0 } };
      },
    };
    const date = addDays(todayKey(), 6);
    const r = await generateDrafts(desk.id, date, w);
    expect(calls).toHaveLength(2);
    expect(calls[1].slots.every((sl) => sl.quote)).toBe(true);
    expect(draftUserPrompt(calls[1])).toMatch(/thrown out by the word-for-word check \(slot \d+: quote is not in the book word for word/);
    expect(r.discarded).toEqual([]);
    const quoted = await db.socialPost.findMany({ where: { deskId: desk.id, date, quote: real } });
    expect(quoted).toHaveLength(4); // two ideas, each on TikTok and Facebook
    expect(quoted.every((p) => p.goal === "sales" && p.quoteChapter === "1")).toBe(true);
    // The other ideas are about the author or reviews, not more sales pitches.
    const others = await db.socialPost.findMany({ where: { deskId: desk.id, date, quote: "" } });
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((p) => p.goal !== "sales")).toBe(true);
  });

  it("lifts a real line from the book when Claude never manages a quote", async () => {
    const { desk } = await setup("liftquote");
    const date = addDays(todayKey(), 7);
    const r = await generateDrafts(desk.id, date, fakeWriter(() => ({})));
    const quoted = await db.socialPost.findMany({ where: { deskId: desk.id, date, quote: { not: "" } } });
    expect(quoted).toHaveLength(2); // one idea, both platforms
    expect(verifyQuote(quoted[0].quote, await loadBook(desk, await db.socialSpoiler.findMany({ where: { deskId: desk.id } }))).ok).toBe(true);
    expect(quoted[0].quote).not.toMatch(/garage/);
    expect(r.created).toBe(4);
  });

  it("clears drafts and sample posts but keeps approved ones, then asks for three fresh days", async () => {
    const { desk } = await setup("fresh");
    await loadStarterWeek(desk.id, weekStart(todayKey()));
    const date = addDays(weekStart(todayKey()), 8); // next week, so the starter posts don't fill it
    await generateDrafts(desk.id, date, new RulesSocialWriter());
    const keep = await db.socialPost.findFirstOrThrow({ where: { deskId: desk.id, source: "rules" } });
    await db.socialPost.update({ where: { id: keep.id }, data: { status: "approved" } });
    const rejected = await db.socialPost.findFirstOrThrow({ where: { deskId: desk.id, source: "rules", status: "draft" } });
    await db.socialPost.update({ where: { id: rejected.id }, data: { status: "rejected" } });
    const starterRejected = await db.socialPost.findFirstOrThrow({ where: { deskId: desk.id, source: "starter" } });
    await db.socialPost.update({ where: { id: starterRejected.id }, data: { status: "rejected" } });
    await db.socialDesk.update({ where: { id: desk.id }, data: { genStatus: "idle", genRequested: "" } });

    const r = await clearDraftsAndRedraft(desk.id);
    expect(r.removed).toBe(STARTER_COUNT + 10 - 2);
    const left = await db.socialPost.findMany({ where: { deskId: desk.id } });
    expect(left.map((p) => p.id).sort()).toEqual([keep.id, rejected.id].sort());
    expect((await db.socialDesk.findUniqueOrThrow({ where: { id: desk.id } })).genRequested).toBe(r.days.join(","));
    expect(r.days).toEqual([todayKey(), addDays(todayKey(), 1), addDays(todayKey(), 2)]);
    // Not while Claude is in the middle of writing.
    await expect(clearDraftsAndRedraft(desk.id)).rejects.toBeInstanceOf(DraftError);
    await db.socialDesk.update({ where: { id: desk.id }, data: { genRequested: "" } });
  });
});

describe("starter week", () => {
  it("loads the 30 prototype posts once, Monday to Sunday", async () => {
    const { desk } = await setup("starter");
    const monday = weekStart(todayKey());
    expect(await loadStarterWeek(desk.id, monday)).toBe(STARTER_COUNT);
    expect(STARTER_COUNT).toBe(30);
    expect(await loadStarterWeek(desk.id, monday)).toBe(0);
    const posts = await db.socialPost.findMany({ where: { deskId: desk.id } });
    expect(new Set(posts.map((p) => p.date)).size).toBe(7);
    expect(posts.filter((p) => /\{\{/.test(p.headline + p.caption)).length).toBeGreaterThan(5);
  });
});

describe("boosts and the weekly cap", () => {
  async function livePost(deskId: string, extra: Record<string, unknown> = {}) {
    return db.socialPost.create({
      data: { deskId, date: todayKey(), time: "09:00", platform: "facebook", goal: "sales", kind: "Hook", headline: "H", caption: "C", status: "posted", views: 200, likes: 20, comments: 4, ...extra },
    });
  }

  it("only boosts live Facebook posts with numbers, $3-7 each, never over the cap", async () => {
    const { desk, user } = await setup("boost");
    const draft = await livePost(desk.id, { status: "draft" });
    await expect(decideBoost(user.id, draft.id, "approve", 5)).rejects.toBeInstanceOf(BoostError);
    const tt = await livePost(desk.id, { platform: "tiktok" });
    await expect(decideBoost(user.id, tt.id, "approve", 5)).rejects.toThrow(/Facebook only/);
    const noNumbers = await livePost(desk.id, { views: null, likes: null, comments: null });
    await expect(decideBoost(user.id, noNumbers.id, "approve", 5)).rejects.toThrow(/numbers entered/);
    const a = await livePost(desk.id);
    await expect(decideBoost(user.id, a.id, "approve", 8)).rejects.toThrow(/\$3 to \$7/);
    await expect(decideBoost(user.id, a.id, "approve", 2)).rejects.toThrow(/\$3 to \$7/);
    const posts = await Promise.all([1, 2, 3].map(() => livePost(desk.id)));
    await decideBoost(user.id, a.id, "approve", 7);
    await decideBoost(user.id, posts[0].id, "approve", 7);
    await decideBoost(user.id, posts[1].id, "approve", 6);
    expect(await weekSpend(desk.id, weekStart(todayKey()))).toBe(20);
    await expect(decideBoost(user.id, posts[2].id, "approve", 3)).rejects.toThrow(/weekly cap/);
    // Undo frees the money.
    await decideBoost(user.id, posts[1].id, "undo", 0);
    await decideBoost(user.id, posts[2].id, "approve", 3);
    expect(await weekSpend(desk.id, weekStart(todayKey()))).toBe(17);
  });

  it("two approvals at the same moment can't break the cap", async () => {
    const { desk, user } = await setup("boostrace");
    await db.socialDesk.update({ where: { id: desk.id }, data: { weeklyAdCap: 10 } });
    const ps = await Promise.all([1, 2, 3].map(() => livePost(desk.id)));
    const results = await Promise.allSettled(ps.map((p) => decideBoost(user.id, p.id, "approve", 5)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect(await weekSpend(desk.id, weekStart(todayKey()))).toBe(10);
  });

  it("can't touch another owner's post", async () => {
    const { desk } = await setup("owner-a");
    const other = await makeUser("owner-b");
    const p = await livePost(desk.id);
    await expect(decideBoost(other.id, p.id, "approve", 5)).rejects.toThrow(/not found/);
  });

  it("suggests only posts doing at least as well as the median", async () => {
    const { desk } = await setup("cands");
    await livePost(desk.id, { views: 100, likes: 1, comments: 0 });
    const good = await livePost(desk.id, { views: 100, likes: 30, comments: 10 });
    await livePost(desk.id, { views: 100, likes: 2, comments: 0 });
    const c = await boostCandidates(desk.id);
    expect(c[0].post.id).toBe(good.id);
    expect(c.every((x) => x.suggested >= 3 && x.suggested <= 7)).toBe(true);
  });
});

describe("the learning loop", () => {
  it("normalizes a mix to 100 and shifts toward the best goal without dropping any below 15%", () => {
    expect(normalizeMix({ reviews: 1, sales: 1, followers: 1 })).toEqual({ reviews: 34, sales: 33, followers: 33 });
    const m = recommendMix({ reviews: 30, sales: 40, followers: 30 }, [
      { key: "followers", posts: 4, avgViews: 100, avgEngagement: 30, avgRate: 30 },
      { key: "sales", posts: 4, avgViews: 100, avgEngagement: 10, avgRate: 10 },
      { key: "reviews", posts: 4, avgViews: 100, avgEngagement: 1, avgRate: 1 },
    ]);
    expect(m.reviews + m.sales + m.followers).toBe(100);
    expect(m.followers).toBeGreaterThan(30);
    expect(m.reviews).toBeGreaterThanOrEqual(15);
  });

  it("waits for two weeks of measured posts before recommending", async () => {
    const { desk } = await setup("report");
    const mk = (date: string, goal: string, likes: number) =>
      db.socialPost.create({ data: { deskId: desk.id, date, time: "09:00", platform: "facebook", goal, kind: "K", headline: "H", caption: "C", status: "posted", views: 100, likes } });
    await mk(todayKey(), "sales", 5);
    expect((await performanceReport(desk.id)).ready).toBe(false);
    for (let i = 0; i < 8; i++) await mk(addDays(todayKey(), -15 + i), i % 2 ? "followers" : "reviews", i % 2 ? 40 : 2);
    const r = await performanceReport(desk.id);
    expect(r.ready).toBe(true);
    expect(r.byGoal[0].key).toBe("followers");
    expect(r.recommendedMix).not.toBeNull();
  });
});

describe("style images", () => {
  const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  it("decides the type from the bytes and refuses SVG, HTML and empty files", async () => {
    expect(sniffImage(PNG)).toBe("image/png");
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
    const { desk } = await setup("images");
    await expect(addStyleImages(desk.id, [{ name: "x.png", data: Buffer.from("<html><script>alert(1)</script>") }])).rejects.toBeInstanceOf(ImageError);
    await expect(addStyleImages(desk.id, [{ name: "e.png", data: Buffer.alloc(0) }])).rejects.toBeInstanceOf(ImageError);
  });
  it("keeps at most 20", async () => {
    const { desk } = await setup("images20");
    await addStyleImages(desk.id, Array.from({ length: 20 }, (_, i) => ({ name: `${i}.png`, data: PNG })));
    await expect(addStyleImages(desk.id, [{ name: "21.png", data: PNG }])).rejects.toThrow(/up to 20/);
  });

  // Regression (Mark, 2026-12-14): drafts ignored the uploaded style images.
  it("lets the writer see new images once, then has each idea pick one", async () => {
    const { desk } = await setup("vision");
    const real = (r: number, g: number, b: number) => sharp({ create: { width: 1600, height: 900, channels: 3, background: { r, g, b } } }).png().toBuffer();
    const [a, b] = await addStyleImages(desk.id, [{ name: "sunset.png", data: await real(200, 120, 40) }, { name: "couple.png", data: await real(30, 30, 60) }]);
    const seen: { n: number; filename: string; mime: string; width: number }[] = [];
    // Required quote slots rotate with the date. Keep every mock idea valid so
    // a fallback writer never replaces the image selection under test.
    const w = fakeWriter((slot) => ({
      quote: "The block was quiet on Sundays, burned CDs spinning in every other car.",
      quote_chapter: 2,
      image: slot === 1 ? 2 : slot === 2 ? 99 : 1,
    }));
    w.describeImages = async (imgs) => {
      for (const im of imgs) seen.push({ n: im.n, filename: im.filename, mime: im.mime, width: (await sharp(Buffer.from(im.data, "base64")).metadata()).width ?? 0 });
      return imgs.map((im) => ({ n: im.n, description: im.n === 1 ? "Golden hour over an LA street." : "A Black couple laughing in a 2000s car." }));
    };
    const date = addDays(todayKey(), 3);
    await generateDrafts(desk.id, date, w);
    // Claude saw both images, shrunk to 1024 px JPEGs.
    expect(seen).toEqual([
      { n: 1, filename: "sunset.png", mime: "image/jpeg", width: 1024 },
      { n: 2, filename: "couple.png", mime: "image/jpeg", width: 1024 },
    ]);
    expect((await db.socialImage.findUniqueOrThrow({ where: { id: b } })).description).toBe("A Black couple laughing in a 2000s car.");
    // The descriptions go into the brief, numbered.
    expect(draftUserPrompt(w.last!)).toMatch(/1\. Golden hour over an LA street\.\n2\. A Black couple laughing/);
    // Each idea keeps the image it picked, on both versions; a bad number still gets one of the board's images.
    const posts = await db.socialPost.findMany({ where: { deskId: desk.id, date }, orderBy: { time: "asc" } });
    const byTime = (t: string) => posts.filter((p) => p.time === t).map((p) => p.imageId);
    const times = [...new Set(posts.map((p) => p.time))];
    expect(byTime(times[0])).toEqual([b, b]);
    const fallback = byTime(times[1]);
    expect([a, b]).toContain(fallback[0]);
    expect(fallback[1]).toBe(fallback[0]);
    expect(byTime(times[2])).toEqual([a, a]);
    // Already described images aren't sent again.
    seen.length = 0;
    await generateDrafts(desk.id, addDays(todayKey(), 4), w);
    expect(seen).toHaveLength(0);
  });

  it("still drafts when the images can't be described", async () => {
    const { desk } = await setup("vision-fail");
    await addStyleImages(desk.id, [{ name: "a.png", data: await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).png().toBuffer() }]);
    const w = fakeWriter(() => ({ image: 1 }));
    w.describeImages = async () => {
      throw new Error("limit");
    };
    const r = await generateDrafts(desk.id, addDays(todayKey(), 5), w);
    expect(r.created).toBeGreaterThan(0);
    expect(draftUserPrompt(w.last!)).toMatch(/1\. \(not described yet\) file "a\.png"/);
  });

  it("offline drafts and older drafts still show a style image, the same one for both versions of an idea", async () => {
    const imgs = [{ id: "i1" }, { id: "i2" }, { id: "i3" }];
    expect(imageForPost({ id: "p1", ideaId: "x", imageId: "i3" }, imgs)?.id).toBe("i3");
    const tt = imageForPost({ id: "p1", ideaId: "idea-7", imageId: "" }, imgs);
    expect(imageForPost({ id: "p2", ideaId: "idea-7", imageId: "" }, imgs)).toBe(tt);
    expect(imageForPost({ id: "p2", ideaId: "idea-7", imageId: "gone" }, imgs)).toBe(tt);
    expect(imageForPost({ id: "p1", ideaId: "", imageId: "" }, [])).toBeUndefined();
  });
});

describe("Connect Facebook", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.FACEBOOK_APP_ID;
    delete process.env.FACEBOOK_APP_SECRET;
    delete process.env.RENDER_EXTERNAL_HOSTNAME;
  });
  const configure = () => {
    process.env.FACEBOOK_APP_ID = "1234567890";
    process.env.FACEBOOK_APP_SECRET = "s3cret";
  };

  it("builds the login link and the return address, and keeps Page tokens encrypted", () => {
    configure();
    process.env.RENDER_EXTERNAL_HOSTNAME = "studio.onrender.com";
    const redirect = redirectUri("http://10.0.0.5:10000");
    expect(redirect).toBe("https://studio.onrender.com/api/social/facebook/callback");
    const u = new URL(loginUrl("st4te", redirect));
    expect(u.origin).toBe("https://www.facebook.com");
    expect(u.searchParams.get("client_id")).toBe("1234567890");
    expect(u.searchParams.get("state")).toBe("st4te");
    expect(u.searchParams.get("scope")).toBe("pages_show_list,pages_read_engagement,pages_manage_posts");
    const sealed = sealPages([{ id: "111", name: "Collateral Hearts", token: "PAGE_TOKEN_abc" }]);
    expect(sealed).not.toContain("PAGE_TOKEN");
    expect(openPages(sealed)[0].token).toBe("PAGE_TOKEN_abc");
    expect(openPages(sealed.slice(0, -4) + "AAAA")).toEqual([]); // tampered
    process.env.FACEBOOK_APP_SECRET = "other";
    expect(openPages(sealed)).toEqual([]); // new secret: must reconnect
  });

  it("turns the login code into the Pages she can post to", async () => {
    configure();
    const urls: URL[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      urls.push(url);
      if (url.pathname.endsWith("/oauth/access_token")) return Response.json({ access_token: url.searchParams.get("code") ? "short" : "long" });
      return Response.json({ data: [
        { id: "111", name: "Collateral Hearts", access_token: "p1", tasks: ["CREATE_CONTENT", "MANAGE"] },
        { id: "222", name: "Read only page", access_token: "p2", tasks: ["ANALYZE"] },
      ] });
    }));
    const pages = await pagesFromLoginCode("CODE", "https://x.test/cb");
    expect(pages).toEqual([{ id: "111", name: "Collateral Hearts", token: "p1" }]);
    expect(urls[1].searchParams.get("grant_type")).toBe("fb_exchange_token");
    expect(urls[2].searchParams.get("access_token")).toBe("long");
  });

  it("schedules the graphic on the Page at the queued time, and Undo deletes it", async () => {
    configure();
    const { desk, user } = await setup("fb-direct");
    await db.socialDesk.update({ where: { id: desk.id }, data: { fbPageId: "111", fbPageName: "Collateral Hearts", fbPages: sealPages([{ id: "111", name: "Collateral Hearts", token: "p1" }]) } });
    const seen: { url: URL; method: string; form?: FormData }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: URL, init: RequestInit) => {
      seen.push({ url, method: init.method ?? "GET", form: init.body instanceof FormData ? init.body : undefined });
      if (init.method === "DELETE") return Response.json({ success: true });
      return Response.json({ id: "photo_9", post_id: "111_555" });
    }));
    const now = new Date(2030, 0, 7, 13, 30);
    const post = await db.socialPost.create({ data: { deskId: desk.id, date: "2030-01-10", time: "09:00", platform: "facebook", goal: "sales", kind: "T", headline: "H", caption: "Free on KU", status: "approved" }, include: { desk: true } });
    const jpeg = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#000" } }).jpeg().toBuffer();
    expect(await queueApprovedPost(post, user.id, now, jpeg)).toEqual({ date: "2030-01-10", moved: false, buffer: "facebook", note: "" });
    expect(seen[0].url.pathname).toBe("/v26.0/111/photos");
    expect(seen[0].form?.get("published")).toBe("false");
    expect(seen[0].form?.get("caption")).toBe("Free on KU");
    expect(seen[0].form?.get("scheduled_publish_time")).toBe(String(Math.floor(+new Date(2030, 0, 10, 9, 0) / 1000)));
    expect(seen[0].form?.get("access_token")).toBe("p1");
    const saved = await db.socialPost.findUniqueOrThrow({ where: { id: post.id }, include: { desk: true } });
    expect(saved.fbPostId).toBe("111_555");
    expect(await unqueuePost(saved)).toBe("");
    expect(seen[1].method).toBe("DELETE");
    expect(seen[1].url.pathname).toBe("/v26.0/111_555");
    expect((await db.socialPost.findUniqueOrThrow({ where: { id: post.id } })).fbPostId).toBe("");
    // Too far ahead or too soon: refused with a plain reason, approval kept.
    await expect(schedulePagePost({ id: "111", name: "x", token: "p1" }, { caption: "c", at: new Date(+now + 5 * 60_000) }, now)).rejects.toThrow(/10 minutes/);
    await expect(schedulePagePost({ id: "111", name: "x", token: "p1" }, { caption: "c", at: new Date(+now + 40 * 86_400_000) }, now)).rejects.toThrow(/30 days/);
  });

  it("reports an expired Facebook login plainly", async () => {
    configure();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { message: "Error validating access token", code: 190 } }, { status: 400 })));
    await expect(schedulePagePost({ id: "111", name: "x", token: "p1" }, { caption: "c", at: new Date(Date.now() + 3_600_000) })).rejects.toThrow(/Connect Facebook again/);
  });
});

describe("manuscript upload from the Social desk", () => {
  it("makes a book in the Editor, links it for quotes", async () => {
    const u = await db.user.create({ data: { email: `ms-${Date.now()}@test.local`, name: "Mark", passwordHash: "" } });
    const desk = await getOrCreateDesk(u.id);
    await db.socialDesk.update({ where: { id: desk.id }, data: { bookTitle: "Collateral Hearts", authorName: "A. Author" } });
    const r = await uploadDeskManuscript(u.id, desk.id, { name: "Collateral_Hearts_final.txt", type: "text/plain", data: Buffer.from(BOOK) });
    expect(r).toMatchObject({ title: "Collateral Hearts", chapters: 3 });
    const d = await db.socialDesk.findUniqueOrThrow({ where: { id: desk.id } });
    expect(d.projectId).toBe(r.projectId);
    expect((await db.project.findUniqueOrThrow({ where: { id: r.projectId } })).authorName).toBe("A. Author");
    expect((await loadBook(d, [])).length).toBe(3);
  });

  it("leaves nothing behind when the file can't be read", async () => {
    const u = await db.user.create({ data: { email: `ms-bad-${Date.now()}@test.local`, name: "Mark", passwordHash: "" } });
    const desk = await getOrCreateDesk(u.id);
    await expect(uploadDeskManuscript(u.id, desk.id, { name: "book.docx", type: "application/octet-stream", data: Buffer.from("not a docx") })).rejects.toThrow();
    expect(await db.project.count({ where: { userId: u.id } })).toBe(0);
    expect((await db.socialDesk.findUniqueOrThrow({ where: { id: desk.id } })).projectId).toBeNull();
  });
});

describe("TikTok video preview timing", () => {
  it("reads the timings Claude writes and gives untimed shots 3 seconds each", () => {
    expect(scenesFromBeats(["0:00-0:03 Face to camera", "0:03-0:10 Tell them why", "0:10-0:17 Hold up the book"])).toEqual([
      { start: 0, end: 3, text: "Face to camera" },
      { start: 3, end: 10, text: "Tell them why" },
      { start: 10, end: 17, text: "Hold up the book" },
    ]);
    expect(scenesFromBeats(["0-3s: hook text over the cover", "3-8s: mood footage", 'End: cover + "Free on KU"'])).toEqual([
      { start: 0, end: 3, text: "hook text over the cover" },
      { start: 3, end: 8, text: "mood footage" },
      { start: 8, end: 11, text: 'End: cover + "Free on KU"' },
    ]);
    expect(scenesFromBeats(["Author at the desk", "", "Laptop"])).toEqual([
      { start: 0, end: 3, text: "Author at the desk" },
      { start: 3, end: 6, text: "Laptop" },
    ]);
    // Overlapping or backwards timings never run the clock backwards.
    const odd = scenesFromBeats(["0-5s a", "2-4s b"]);
    expect(odd[1]).toEqual({ start: 5, end: 7, text: "b" });
    expect(sceneAt(odd, 6).text).toBe("b");
    expect(sceneAt(odd, 99).text).toBe("b");
  });
});

describe("Claude Code output with images", () => {
  it("sends images as content blocks and reads the result record from stream output", () => {
    const line = JSON.parse(imageMessage("Describe these", [{ mime: "image/jpeg", data: "AAAA" }]));
    expect(line.message.content).toEqual([
      { type: "text", text: "Describe these" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } },
    ]);
    const out = ['{"type":"system"}', '{"type":"result","is_error":false,"structured_output":{"ok":1}}', ""].join("\n");
    expect(parseCliOutput(out)?.structured_output).toEqual({ ok: 1 });
    expect(parseCliOutput('{"type":"result","result":"x"}')?.result).toBe("x");
    expect(parseCliOutput("not json")).toBeNull();
  });
});

describe("Buffer hand-off", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.BUFFER_API_KEY;
  });

  it("explains what to do when no key is set", async () => {
    await expect(createBufferDraft({ channelId: "chan_123456", text: "hi", date: "2030-01-01", time: "09:00" })).rejects.toThrow(/BUFFER_API_KEY/);
  });

  it("creates a draft at the planned time, and falls back to the queue if Buffer won't take the time", async () => {
    process.env.BUFFER_API_KEY = "test-key";
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const q = JSON.parse(String(init.body)).query as string;
      calls.push(q);
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
      const ok = q.includes("addToQueue");
      return new Response(JSON.stringify({ data: { createPost: ok ? { post: { id: "buf_1" } } : { message: "dueAt not allowed for drafts" } } }), { status: 200 });
    }));
    const id = await createBufferDraft({ channelId: "chan_123456", text: 'Line "one"\nLine two', date: "2030-01-01", time: "09:00" });
    expect(id).toBe("buf_1");
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatch(/customScheduled/);
    expect(calls[0]).toMatch(/saveToDraft: true/);
    expect(calls[0]).toContain(JSON.stringify('Line "one"\nLine two'));
  });

  // Mark (2026-12-14): approving a post must put it in the queue to be posted.
  it("approving queues a post for its day, or tomorrow if its time has passed, and hands it to Buffer when connected", async () => {
    const now = new Date(2030, 0, 7, 13, 30); // Monday 1:30 PM local
    expect(queueDate("2030-01-10", "09:00", now)).toBe("2030-01-10"); // Thursday stays Thursday
    expect(queueDate("2030-01-07", "18:00", now)).toBe("2030-01-07"); // later today stays today
    expect(queueDate("2030-01-07", "13:40", now)).toBe("2030-01-08"); // too close: tomorrow
    expect(queueDate("2030-01-07", "09:00", now)).toBe("2030-01-08"); // passed: tomorrow
    expect(queueDate("2030-01-02", "09:00", now)).toBe("2030-01-08"); // last week: tomorrow

    const { desk, user } = await setup("queue");
    await db.socialDesk.update({ where: { id: desk.id }, data: { bufferFacebookChannel: "chan_fb123", bufferTiktokChannel: "" } });
    const make = (platform: string, date: string) =>
      db.socialPost.create({ data: { deskId: desk.id, date, time: "09:00", platform, goal: "sales", kind: "Test", headline: "H", caption: "C", status: "approved" }, include: { desk: true } });
    // No Buffer key: queued only.
    const a = await make("facebook", "2030-01-02");
    expect(await queueApprovedPost(a, user.id, now)).toEqual({ date: "2030-01-08", moved: true, buffer: "off", note: "" });
    expect((await db.socialPost.findUniqueOrThrow({ where: { id: a.id } })).date).toBe("2030-01-08");
    // Buffer connected: Facebook is scheduled to publish with its graphic; TikTok becomes a reminder.
    process.env.BUFFER_API_KEY = "test-key";
    await db.socialDesk.update({ where: { id: desk.id }, data: { bufferTiktokChannel: "chan_tt123" } });
    const calls: { url: string; body: string; headers: Record<string, string> }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      const body = typeof init.body === "string" ? init.body : `<${(init.body as Uint8Array).length} bytes>`;
      calls.push({ url, body, headers: init.headers as Record<string, string> });
      if (url.startsWith("https://uploads.buffer.com")) return new Response(JSON.stringify({ id: "asset_77", status: "ready" }), { status: 201 });
      const q = JSON.parse(body).query as string;
      if (q.includes("channel(input")) return new Response(JSON.stringify({ data: { channel: { organizationId: "org_42" } } }), { status: 200 });
      return new Response(JSON.stringify({ data: { createPost: { post: { id: q.includes("notification") ? "buf_tt" : "buf_fb" } } } }), { status: 200 });
    }));
    const jpeg = await sharp({ create: { width: 20, height: 20, channels: 3, background: "#7a4b2a" } }).jpeg().toBuffer();
    const b = await make("facebook", "2030-01-10");
    expect(await queueApprovedPost(b, user.id, now, jpeg)).toEqual({ date: "2030-01-10", moved: false, buffer: "scheduled", note: "" });
    const bb = await db.socialPost.findUniqueOrThrow({ where: { id: b.id } });
    expect([bb.bufferPostId, bb.bufferMode]).toEqual(["buf_fb", "scheduled"]);
    const upload = calls.find((c) => c.url.startsWith("https://uploads.buffer.com"))!;
    expect(upload.headers["Upload-Metadata"]).toContain(`organizationId ${Buffer.from("org_42").toString("base64")}`);
    expect(upload.headers["Upload-Length"]).toBe(String(jpeg.length));
    const fbCreate = calls.map((c) => c.body).find((x) => x.includes("createPost"))!;
    expect(fbCreate).toMatch(/schedulingType: automatic/);
    expect(fbCreate).toContain(new Date(2030, 0, 10, 9, 0).toISOString());
    expect(fbCreate).toContain('assets: [{ image: { id: \\"asset_77\\" } }]');
    expect(fbCreate).not.toMatch(/saveToDraft/);
    calls.length = 0;
    const c = await make("tiktok", "2030-01-10");
    expect((await queueApprovedPost(c, user.id, now)).buffer).toBe("reminder");
    expect(calls.some((x) => x.url.startsWith("https://uploads"))).toBe(false);
    expect(calls[0].body).toMatch(/schedulingType: notification/);
    // Undo takes it back out of Buffer.
    calls.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      calls.push({ url: _u, body: String(init.body), headers: {} });
      return new Response(JSON.stringify({ data: { deletePost: { id: "buf_fb" } } }), { status: 200 });
    }));
    expect(await unqueuePost(await db.socialPost.findUniqueOrThrow({ where: { id: b.id }, include: { desk: true } }))).toBe("");
    expect(calls[0].body).toMatch(/deletePost\(input: \{ id: \\"buf_fb\\" \}\)/);
    expect((await db.socialPost.findUniqueOrThrow({ where: { id: b.id } })).bufferPostId).toBe("");
    // Buffer refusing doesn't undo the approval; the reason is kept on the post.
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    const d = await make("facebook", "2030-01-10");
    expect((await queueApprovedPost(d, user.id, now, jpeg)).buffer).toBe("failed");
    const dd = await db.socialPost.findUniqueOrThrow({ where: { id: d.id } });
    expect(dd.status).toBe("approved");
    expect(dd.bufferError).toMatch(/rejected the API key/);
  });

  it("asks Facebook for a post type if needed, and falls back to a Buffer draft rather than losing the post", async () => {
    process.env.BUFFER_API_KEY = "test-key";
    const qs: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      const q = JSON.parse(String(init.body)).query as string;
      qs.push(q);
      if (q.includes("saveToDraft")) return new Response(JSON.stringify({ data: { createPost: { post: { id: "buf_draft" } } } }), { status: 200 });
      return new Response(JSON.stringify({ data: { createPost: { message: q.includes("metadata") ? "Channel can't schedule posts" : "metadata.facebook.type is required" } } }), { status: 200 });
    }));
    const r = await scheduleBufferPost({ channelId: "chan_fb123", text: "Hi", date: "2030-01-10", time: "09:00" }, new Date(2030, 0, 7));
    expect(r.mode).toBe("draft");
    expect(r.note).toMatch(/Channel can't schedule posts.*draft in Buffer/);
    expect(qs[1]).toMatch(/metadata: \{ facebook: \{ type: post \} \}/);
    expect(qs[2]).toMatch(/saveToDraft: true/);
  });

  it("only accepts a real JPEG as the graphic sent at approval", async () => {
    const jpeg = await sharp({ create: { width: 4, height: 4, channels: 3, background: "#000" } }).jpeg().toBuffer();
    expect(parseGraphic(`data:image/jpeg;base64,${jpeg.toString("base64")}`)?.length).toBe(jpeg.length);
    expect(parseGraphic(`data:image/jpeg;base64,${Buffer.from("<svg/>").toString("base64")}`)).toBeUndefined();
    expect(parseGraphic("data:image/svg+xml;base64,PHN2Zy8+")).toBeUndefined();
    expect(parseGraphic(`data:image/jpeg;base64,${"A".repeat(4_200_000)}`)).toBeUndefined();
    expect(parseGraphic(42)).toBeUndefined();
  });

  it("reports a rejected key plainly and refuses a malformed channel id", async () => {
    process.env.BUFFER_API_KEY = "bad";
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    await expect(createBufferDraft({ channelId: "chan_123456", text: "x", date: "2030-01-01", time: "09:00" })).rejects.toThrow(/rejected the API key/);
    await expect(createBufferDraft({ channelId: '") { evil }', text: "x", date: "2030-01-01", time: "09:00" })).rejects.toBeInstanceOf(BufferError);
  });
});
