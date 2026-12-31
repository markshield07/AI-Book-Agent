import { salesTest } from "@/lib/social/campaign";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { boostCandidates, engagement, weekSpend } from "@/lib/social/results";
import { dayLabel, todayKey, weekStart } from "@/lib/social/dates";
import { BoostControls } from "@/components/social/BoostControls";

export default async function AdsPage() {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const week = weekStart(todayKey());
  const [spent, ranked, approved, ideas, sales] = await Promise.all([
    weekSpend(desk.id, week),
    boostCandidates(desk.id),
    db.socialPost.findMany({ where: { deskId: desk.id, boostWeek: week, boostStatus: { in: ["approved", "declined"] } }, orderBy: { updatedAt: "desc" } }),
    db.socialPost.findMany({ where: { deskId: desk.id, platform: "facebook", boostIdea: { gt: 0 }, status: { in: ["draft", "approved"] }, date: { gte: week } }, orderBy: [{ date: "asc" }, { time: "asc" }], take: 10 }),
    db.socialPost.findMany({ where: { deskId: desk.id, platform: "facebook", status: "posted", goal: "sales", postedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } }),
  ]);
  const { pick, measured } = salesTest(sales, desk.weeklyAdCap - spent, new Date());
  const candidates = ranked.filter(c => c.post.id !== pick?.post.id);
  const pct = desk.weeklyAdCap ? Math.min(100, (spent / desk.weeklyAdCap) * 100) : 100;

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="font-serif text-3xl">Ads</h1>
      <p className="mt-1 muted">Small Facebook boosts for posts that are already doing well. Nothing is spent without your OK.</p>
      <section className="card mt-4 p-5">
        <h2 className="font-medium">Weekly budget</h2>
        <div className="mt-3 h-3.5 overflow-hidden rounded-full bg-stone-100"><div className="h-full bg-[var(--color-social)]" style={{ width: `${pct}%` }} /></div>
        <p className="mt-2 text-sm">${spent} of ${desk.weeklyAdCap} approved this week (week of {dayLabel(week).long.replace(/^\w+, /, "")}).</p>
        <p className="mt-2 text-sm muted">Hard cap of ${desk.weeklyAdCap} a week, spent as $3–7 boosts. A boost can only be approved for a Facebook post that is already live and doing well on its own. TikTok stays organic for now. After approving, run the boost from the post in Meta for that amount: the app never spends money by itself.</p>
      </section>

      <section className="card mt-4 p-5">
        <h2 className="font-medium">Sales test · Facebook</h2>
        <p className="mt-1 text-sm muted">Enter organic link clicks and views after 24 hours, including zero clicks. Exclude paid traffic. Clicks indicate interest and cannot confirm purchases.</p>
        {pick ? (
          <div className="mt-3 space-y-2">
            <p className="font-medium">{pick.post.headline}</p>
            <p className="text-sm">{pick.post.clicks} clicks on {pick.post.views} views ({(pick.rate * 100).toFixed(2)}%) vs. {(pick.median * 100).toFixed(2)}% median for {pick.sample} earlier sales posts. Suggested total test budget ${pick.amount}.</p>
            <BoostControls postId={pick.post.id} suggested={pick.amount} status="" amount={0} />
          </div>
        ) : <p className="mt-2 text-sm">Hold the budget. {measured} usable posts in 30 days. A test needs at least $3 left, three earlier posts and a 1–7 day old winner with 3+ clicks that beats the median by at least 50%. Each post needs 100+ views.</p>}
      </section>
      <section className="card mt-4 p-5">
        <h2 className="font-medium">Other engagement ideas</h2>
        <p className="text-sm muted">These rank by interactions and may lack click data. Use the sales test above for traffic decisions.</p>
        {candidates.length === 0 ? (
          <p className="mt-2 text-sm muted">Nothing yet. Once Facebook posts are live, enter their numbers (Approve tab, or Results) and the best performers show up here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-[var(--color-line)]">
            {candidates.map(({ post, suggested }) => (
              <li key={post.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-medium">{post.kind} · {dayLabel(post.date).long}</p>
                  <p className="truncate text-sm muted">{post.headline}</p>
                  <p className="text-xs muted">{post.views ?? "?"} views · engagement {engagement(post)}</p>
                </div>
                <BoostControls postId={post.id} suggested={suggested} status="" amount={0} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {approved.length > 0 && (
        <section className="card mt-4 p-5">
          <h2 className="font-medium">Decided this week</h2>
          <p className="mt-1 text-sm muted">For each approved boost, open the post on Facebook, tap Boost post and set the approved amount. The app never spends money by itself.</p>
          <ul className="mt-2 divide-y divide-[var(--color-line)]">
            {approved.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0"><p className="font-medium">{p.kind}</p><p className="truncate text-sm muted">{p.headline}</p></div>
                <BoostControls postId={p.id} suggested={p.boostAmount || 5} status={p.boostStatus} amount={p.boostAmount} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {ideas.length > 0 && (
        <section className="card mt-4 p-5">
          <h2 className="font-medium">Planned posts worth boosting if they perform</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {ideas.map((p) => <li key={p.id}>${p.boostIdea} · {dayLabel(p.date).weekday} · {p.kind}</li>)}
          </ul>
        </section>
      )}
    </main>
  );
}
