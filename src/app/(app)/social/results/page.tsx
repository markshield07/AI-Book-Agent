import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { performanceReport, type Group } from "@/lib/social/results";
import { GOALS, GOAL_LABEL, PLATFORM_LABEL, type Goal, type Platform } from "@/lib/social/constants";
import { todayKey, weekDays, weekStart } from "@/lib/social/dates";
import { toPostView } from "@/lib/social/view";
import { ActionForm } from "@/components/ActionForm";
import { PostedList } from "@/components/social/PostedList";
import { saveSnapshotAction, applyMixAction } from "../actions";

const GOAL_BAR: Record<Goal, string> = { reviews: "#b08a2e", sales: "#7a4b2a", followers: "#55788b" };

function label(key: string) {
  if (key in GOAL_LABEL) return GOAL_LABEL[key as Goal];
  if (key in PLATFORM_LABEL) return PLATFORM_LABEL[key as Platform];
  const [p, k] = key.split(":");
  return `${PLATFORM_LABEL[p as Platform] ?? p} · ${k}`;
}

function Table({ title, rows }: { title: string; rows: Group[] }) {
  if (!rows.length) return null;
  return (
    <div className="mt-4 overflow-x-auto">
      <h3 className="text-sm font-medium">{title}</h3>
      <table className="mt-1 w-full text-sm">
        <thead><tr className="text-left text-xs muted"><th className="py-1 font-normal">Group</th><th className="font-normal">Posts</th><th className="font-normal">Avg views</th><th className="font-normal">Avg engagement</th><th className="font-normal">Per 100 views</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className="border-t border-[var(--color-line)]">
              <td className="py-1.5">{label(r.key)}{i === 0 && rows.length > 1 ? " ★" : ""}</td>
              <td className="tabular-nums">{r.posts}</td>
              <td className="tabular-nums">{Math.round(r.avgViews)}</td>
              <td className="tabular-nums">{r.avgEngagement.toFixed(1)}</td>
              <td className="tabular-nums">{r.avgRate.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function ResultsPage() {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const days = weekDays(weekStart(todayKey()));
  const [report, snapshots, week, posted] = await Promise.all([
    performanceReport(desk.id),
    db.socialSnapshot.findMany({ where: { deskId: desk.id }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] }),
    db.socialPost.findMany({ where: { deskId: desk.id, date: { gte: days[0], lte: days[6] }, status: { not: "rejected" } }, select: { goal: true, platform: true } }),
    db.socialPost.findMany({ where: { deskId: desk.id, status: "posted" }, orderBy: [{ date: "desc" }, { time: "desc" }], take: 60 }),
  ]);
  const first = snapshots[0];
  const last = snapshots[snapshots.length - 1];
  const kpi = (v: number | null | undefined, base: number | null | undefined, prefix = "") =>
    v == null ? "—" : `${prefix}${v}${base != null && first !== last ? ` (${v - base >= 0 ? "+" : ""}${Math.round((v - base) * 100) / 100})` : ""}`;
  const total = week.length || 1;

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="font-serif text-3xl">Results</h1>
      <p className="mt-1 muted">How the book and the posts are doing, and what to post more of.</p>

      <section className="card mt-4 grid grid-cols-2 gap-4 p-5 sm:grid-cols-3">
        {[
          [kpi(last?.royaltiesPerDay, first?.royaltiesPerDay, "$"), "KU royalties a day"],
          [kpi(last?.kuPagesPerDay, first?.kuPagesPerDay), "KU pages read a day"],
          [kpi(last?.sales, first?.sales), "Sales"],
          [kpi(last?.reviews, first?.reviews), "Reviews"],
          [kpi(last?.followersTiktok, first?.followersTiktok), "TikTok followers"],
          [kpi(last?.followersFacebook, first?.followersFacebook), "Facebook followers"],
        ].map(([v, l]) => (
          <div key={l}><p className="font-serif text-2xl">{v}</p><p className="text-xs muted">{l}</p></div>
        ))}
        <p className="col-span-full text-xs muted">{first ? `Baseline from ${first.date}${last !== first ? `, latest ${last.date}` : ""}. Change since baseline in brackets.` : "Enter today's numbers below as the baseline."}</p>
      </section>

      <section className="card mt-4 p-5">
        <h2 className="font-medium">This week&apos;s mix</h2>
        {GOALS.map((g) => {
          const n = week.filter((p) => p.goal === g).length;
          return (
            <div key={g} className="mt-2 grid grid-cols-[86px_minmax(0,1fr)_32px] items-center gap-3 text-sm">
              <span>{GOAL_LABEL[g]}</span>
              <div className="h-3 overflow-hidden rounded-full bg-stone-100"><div className="h-full" style={{ width: `${(n / total) * 100}%`, background: GOAL_BAR[g] }} /></div>
              <span className="text-right tabular-nums">{n}</span>
            </div>
          );
        })}
        {(["tiktok", "facebook"] as const).map((p) => {
          const n = week.filter((x) => x.platform === p).length;
          return (
            <div key={p} className="mt-2 grid grid-cols-[86px_minmax(0,1fr)_32px] items-center gap-3 text-sm">
              <span>{PLATFORM_LABEL[p]}</span>
              <div className="h-3 overflow-hidden rounded-full bg-stone-100"><div className="h-full bg-stone-500" style={{ width: `${(n / total) * 100}%` }} /></div>
              <span className="text-right tabular-nums">{n}</span>
            </div>
          );
        })}
        <p className="mt-3 text-xs muted">Target mix: reviews {desk.mixReviews}%, sales {desk.mixSales}%, followers {desk.mixFollowers}%.</p>
      </section>

      <section className="card mt-4 p-5">
        <h2 className="font-medium">What&apos;s working</h2>
        <p className="mt-1 text-sm muted">
          {report.measured} posts with numbers over {report.daysTracked} days.{" "}
          {report.ready ? "Two weeks of data: here's the recommended shift." : "After two weeks (and at least 6 measured posts) this recommends a new goal mix."}
        </p>
        {report.recommendedMix && (
          <form action={applyMixAction} className="mt-3 rounded-lg bg-stone-50 p-3 text-sm">
            <p>Recommended mix: reviews {report.recommendedMix.reviews}%, sales {report.recommendedMix.sales}%, followers {report.recommendedMix.followers}%.</p>
            {GOALS.map((g) => <input key={g} type="hidden" name={g} value={report.recommendedMix![g]} />)}
            <button className="btn-social mt-2">Use this mix from now on</button>
          </form>
        )}
        <Table title="By goal" rows={report.byGoal} />
        <Table title="By platform" rows={report.byPlatform} />
        <Table title="By post type" rows={report.byKind} />
      </section>

      <section className="card mt-4 p-5">
        <h2 className="font-medium">Live posts</h2>
        <PostedList posts={posted.map(toPostView)} />
      </section>

      <section className="card mt-4 p-5">
        <h2 className="font-medium">Enter the book&apos;s numbers</h2>
        <p className="mt-1 text-sm muted">From the KDP dashboard, the Amazon page and the two profiles. Once a week is plenty.</p>
        <ActionForm action={saveSnapshotAction} submit="Save numbers" submitClass="btn-social" className="mt-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="text-sm">Date<input type="date" name="date" defaultValue={todayKey()} className="input mt-1" /></label>
            <label className="text-sm">KU royalties a day ($)<input name="royaltiesPerDay" inputMode="decimal" className="input mt-1" /></label>
            <label className="text-sm">KU pages a day<input name="kuPagesPerDay" inputMode="numeric" className="input mt-1" /></label>
            <label className="text-sm">Sales (total)<input name="sales" inputMode="numeric" className="input mt-1" /></label>
            <label className="text-sm">Reviews (total)<input name="reviews" inputMode="numeric" className="input mt-1" /></label>
            <label className="text-sm">TikTok followers<input name="followersTiktok" inputMode="numeric" className="input mt-1" /></label>
            <label className="text-sm">Facebook followers<input name="followersFacebook" inputMode="numeric" className="input mt-1" /></label>
          </div>
          <label className="mt-3 block text-sm">Notes<input name="notes" className="input mt-1" /></label>
          <div className="h-3" />
        </ActionForm>
      </section>
    </main>
  );
}
