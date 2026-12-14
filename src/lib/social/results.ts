// Results and the learning loop: which goal, platform and post type performs best, the
// recommended goal mix after two weeks, and boost suggestions under the weekly ad cap.
import type { SocialPost } from "@prisma/client";
import { db, writeTransaction } from "../db";
import { BOOST_MAX, BOOST_MIN, GOALS, type Goal } from "./constants";
import { addDays, todayKey, weekStart } from "./dates";

type Metrics = Pick<SocialPost, "views" | "likes" | "comments" | "shares" | "clicks">;

export const hasMetrics = (p: Metrics) => [p.views, p.likes, p.comments, p.shares, p.clicks].some((v) => v != null);

/** Weighted engagement: comments, shares and link clicks count more than likes. */
export function engagement(p: Metrics): number {
  return (p.likes ?? 0) + 2 * (p.comments ?? 0) + 3 * (p.shares ?? 0) + 3 * (p.clicks ?? 0);
}

/** Engagement per 100 views (falls back to raw engagement when views weren't entered). */
export function engagementRate(p: Metrics): number {
  return p.views ? (engagement(p) / p.views) * 100 : engagement(p);
}

export interface Group {
  key: string;
  posts: number;
  avgViews: number;
  avgEngagement: number;
  avgRate: number;
}

function group<T extends Metrics>(posts: T[], keyOf: (p: T) => string): Group[] {
  const m = new Map<string, T[]>();
  for (const p of posts) m.set(keyOf(p), [...(m.get(keyOf(p)) ?? []), p]);
  return [...m.entries()]
    .map(([key, ps]) => ({
      key,
      posts: ps.length,
      avgViews: ps.reduce((s, p) => s + (p.views ?? 0), 0) / ps.length,
      avgEngagement: ps.reduce((s, p) => s + engagement(p), 0) / ps.length,
      avgRate: ps.reduce((s, p) => s + engagementRate(p), 0) / ps.length,
    }))
    .sort((a, b) => b.avgRate - a.avgRate);
}

export interface Report {
  measured: number;
  daysTracked: number;
  ready: boolean; // two weeks of data and enough measured posts to shift the mix
  byGoal: Group[];
  byPlatform: Group[];
  byKind: Group[];
  recommendedMix: Record<Goal, number> | null;
}

export async function performanceReport(deskId: string, now = new Date()): Promise<Report> {
  const desk = await db.socialDesk.findUniqueOrThrow({ where: { id: deskId } });
  const posts = (await db.socialPost.findMany({ where: { deskId, status: "posted" } })).filter(hasMetrics);
  const first = posts.map((p) => p.date).sort()[0];
  const daysTracked = first ? Math.round((+new Date(todayKey(now)) - +new Date(first)) / 86_400_000) + 1 : 0;
  const byGoal = group(posts, (p) => p.goal);
  const ready = daysTracked >= 14 && posts.length >= 6;
  return {
    measured: posts.length,
    daysTracked,
    ready,
    byGoal,
    byPlatform: group(posts, (p) => p.platform),
    byKind: group(posts, (p) => `${p.platform}:${p.kind}`),
    recommendedMix: ready ? recommendMix({ reviews: desk.mixReviews, sales: desk.mixSales, followers: desk.mixFollowers }, byGoal) : null,
  };
}

/** Moves the mix halfway toward what performs, keeping every goal at 15% or more. */
export function recommendMix(current: Record<Goal, number>, byGoal: Group[]): Record<Goal, number> {
  const rates = Object.fromEntries(GOALS.map((g) => [g, byGoal.find((x) => x.key === g && x.posts >= 2)?.avgRate ?? null])) as Record<Goal, number | null>;
  const known = GOALS.filter((g) => rates[g] != null);
  if (known.length < 2) return current;
  const sum = known.reduce((s, g) => s + (rates[g] as number), 0) || 1;
  const target = Object.fromEntries(GOALS.map((g) => [g, rates[g] == null ? current[g] : ((rates[g] as number) / sum) * (100 - GOALS.filter((x) => rates[x] == null).reduce((s, x) => s + current[x], 0))])) as Record<Goal, number>;
  const blended = GOALS.map((g) => ({ g, v: Math.max(15, (current[g] + target[g]) / 2) }));
  return normalizeMix(Object.fromEntries(blended.map((b) => [b.g, b.v])) as Record<Goal, number>);
}

export function normalizeMix(m: Record<Goal, number>): Record<Goal, number> {
  const vals = GOALS.map((g) => Math.max(0, Number.isFinite(m[g]) ? m[g] : 0));
  const total = vals.reduce((a, b) => a + b, 0);
  if (!total) return { reviews: 30, sales: 40, followers: 30 };
  const exact = vals.map((v) => (v / total) * 100);
  const out = exact.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  exact.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((a, b) => b.r - a.r).forEach(({ i }) => { if (left > 0) { out[i]++; left--; } });
  return { reviews: out[0], sales: out[1], followers: out[2] };
}

/** One line for the writer about what's working, once there's data. */
export async function learningSummary(deskId: string): Promise<string> {
  const r = await performanceReport(deskId);
  if (r.measured < 3) return "";
  const best = r.byKind.slice(0, 3).map((k) => k.key.replace(":", " ")).join(", ");
  return `Best-performing post types so far: ${best}. Best goal: ${r.byGoal[0]?.key ?? "n/a"}. Lean toward these formats.`;
}

// ---------- Boosts ----------

export class BoostError extends Error {}

export async function weekSpend(deskId: string, week: string): Promise<number> {
  const r = await db.socialPost.aggregate({ where: { deskId, boostStatus: "approved", boostWeek: week }, _sum: { boostAmount: true } });
  return r._sum.boostAmount ?? 0;
}

/**
 * Boost candidates: Facebook posts already posted in the last 7 days, with numbers entered,
 * doing at least as well as the median of measured Facebook posts. Suggested $3-7 by rank.
 */
export async function boostCandidates(deskId: string, now = new Date()) {
  const since = addDays(todayKey(now), -7);
  const fb = (await db.socialPost.findMany({ where: { deskId, platform: "facebook", status: "posted" } })).filter(hasMetrics);
  const rates = fb.map(engagementRate).sort((a, b) => a - b);
  const median = rates.length ? rates[Math.floor((rates.length - 1) / 2)] : 0;
  return fb
    .filter((p) => p.date >= since && p.boostStatus === "" && engagement(p) > 0 && engagementRate(p) >= median)
    .sort((a, b) => engagementRate(b) - engagementRate(a))
    .slice(0, 6)
    .map((p, i) => ({ post: p, suggested: p.boostIdea >= BOOST_MIN ? Math.min(BOOST_MAX, p.boostIdea) : [7, 5, 5, 3, 3, 3][i] }));
}

export async function decideBoost(userId: string, postId: string, decision: "approve" | "decline" | "undo", amount: number, now = new Date()) {
  return writeTransaction(async (tx) => {
    const p = await tx.socialPost.findFirst({ where: { id: postId, desk: { userId } }, include: { desk: true } });
    if (!p) throw new BoostError("Post not found.");
    if (decision === "undo") {
      await tx.socialPost.update({ where: { id: p.id }, data: { boostStatus: "", boostAmount: 0, boostWeek: "" } });
      return;
    }
    if (decision === "decline") {
      await tx.socialPost.update({ where: { id: p.id }, data: { boostStatus: "declined", boostAmount: 0, boostWeek: "" } });
      return;
    }
    if (p.platform !== "facebook") throw new BoostError("Boosts are Facebook only for now. TikTok stays organic.");
    if (p.status !== "posted" || !hasMetrics(p)) throw new BoostError("Only boost a post that's already live and has its numbers entered, so we know it's doing well on its own.");
    if (!Number.isInteger(amount) || amount < BOOST_MIN || amount > BOOST_MAX) throw new BoostError(`Boosts are $${BOOST_MIN} to $${BOOST_MAX}.`);
    const week = weekStart(todayKey(now));
    const agg = await tx.socialPost.aggregate({ where: { deskId: p.deskId, boostStatus: "approved", boostWeek: week, id: { not: p.id } }, _sum: { boostAmount: true } });
    const spent = agg._sum.boostAmount ?? 0;
    if (spent + amount > p.desk.weeklyAdCap)
      throw new BoostError(`That would go over the $${p.desk.weeklyAdCap} weekly cap ($${spent} already approved this week).`);
    await tx.socialPost.update({ where: { id: p.id }, data: { boostStatus: "approved", boostAmount: amount, boostWeek: week } });
    await tx.auditEvent.create({ data: { action: "social.boost_approved", userId, details: { postId: p.id, amount, week } } });
  });
}

