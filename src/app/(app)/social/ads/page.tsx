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
  const [spent, candidates, approved, ideas] = await Promise.all([
    weekSpend(desk.id, week),
    boostCandidates(desk.id),
    db.socialPost.findMany({ where: { deskId: desk.id, boostWeek: week, boostStatus: { in: ["approved", "declined"] } }, orderBy: { updatedAt: "desc" } }),
    db.socialPost.findMany({ where: { deskId: desk.id, platform: "facebook", boostIdea: { gt: 0 }, status: { in: ["draft", "approved"] }, date: { gte: week } }, orderBy: [{ date: "asc" }, { time: "asc" }], take: 10 }),
  ]);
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
        <h2 className="font-medium">Ready to boost</h2>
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
