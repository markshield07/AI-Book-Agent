import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { addDays, dayLabel, isDateKey, todayKey, weekDays, weekStart } from "@/lib/social/dates";
import { toImageView, toPostView } from "@/lib/social/view";
import { bufferConfigured } from "@/lib/social/buffer";
import { connectedPage } from "@/lib/social/facebook";
import { weekSpend } from "@/lib/social/results";
import { STARTER_COUNT } from "@/lib/social/starter";
import { ActionForm } from "@/components/ActionForm";
import { Stat } from "@/components/Stat";
import { PostCard } from "@/components/social/PostCard";
import { AutoRefresh } from "@/components/social/AutoRefresh";
import { requestDraftsAction, loadStarterAction, startFreshAction } from "./actions";

export default async function ApprovePage({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const sp = await searchParams;
  const today = todayKey();
  const day = sp.day && isDateKey(sp.day) ? sp.day : today;
  const monday = weekStart(day);
  const days = weekDays(monday);
  const [weekPosts, images, spent] = await Promise.all([
    db.socialPost.findMany({ include:{companion:{select:{state:true}}}, where: { deskId: desk.id, date: { gte: days[0], lte: days[6] } }, orderBy: [{ date: "asc" }, { time: "asc" }] }),
    db.socialImage.findMany({ where: { deskId: desk.id }, orderBy: { createdAt: "asc" } }),
    weekSpend(desk.id, weekStart(today)),
  ]);
  const posts = weekPosts.filter((p) => p.date === day);
  // TikTok and Facebook versions of the same idea are shown together.
  const groups = new Map<string, typeof posts>();
  for (const p of posts) groups.set(p.ideaId || p.id, [...(groups.get(p.ideaId || p.id) ?? []), p]);
  const ideas = [...groups.values()].map((g) => g.sort((a, b) => (a.platform === "tiktok" ? -1 : 1) - (b.platform === "tiktok" ? -1 : 1)));
  const liveIdeas = ideas.filter((g) => g.some((p) => p.status !== "rejected")).length;
  const imageViews = images.map(toImageView);
  const fbReady = Boolean(connectedPage(desk));
  const count = (st: string) => weekPosts.filter((p) => p.status === st).length;
  const bufferReady = bufferConfigured() && Boolean(desk.bufferFacebookChannel || desk.bufferTiktokChannel);
  const running = desk.genStatus === "running" || Boolean(desk.genRequested);
  const title = desk.bookTitle || "Your book";

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      {running && <AutoRefresh />}
      <h1 className="font-serif text-3xl">{title}</h1>
      <p className="mt-1 muted">Social desk · week of {dayLabel(monday).long.replace(/^\w+, /, "")}. Approve, edit or reject each draft.</p>
      <Link href="/social/week" className="btn-social mt-4">Review the next 7 days</Link>
      <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="This week">
        <Stat label="To review" value={count("draft")} />
        <Stat label="Approved" value={count("approved") + count("posted")} />
        <Stat label="Rejected" value={count("rejected")} />
        <Stat label="Ads left" value={`$${Math.max(0, desk.weeklyAdCap - spent)}`} />
      </section>

      {!desk.bookTitle && !desk.projectId && (
        <div className="card mt-4 p-4 text-sm">
          <p className="font-medium">Set up the book first</p>
          <p className="mt-1 muted">Pick the manuscript, add the Amazon link, spoiler zones and style images so Claude can draft real posts.</p>
          <Link href="/social/library" className="btn-social mt-3">Open Library</Link>
        </div>
      )}

      {(desk.bookTitle || desk.projectId) && (!desk.projectId || images.length === 0) && (
        <div className="card mt-4 p-4 text-sm">
          <p className="font-medium">Drafts will stay general until{!desk.projectId ? " the manuscript is linked" : ""}{!desk.projectId && images.length === 0 ? " and" : ""}{images.length === 0 ? " style images are added" : ""}</p>
          <p className="mt-1 muted">
            {!desk.projectId && "With the manuscript linked, Claude quotes real lines from the book (checked word for word). "}
            {images.length === 0 && "With style images, Claude picks one for each post and builds the graphic and video around it."}
          </p>
          <Link href="/social/library" className="btn-social mt-3">Open Library</Link>
        </div>
      )}

      {(desk.bookTitle || desk.projectId) && !running && count("draft") > 0 && (
        <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
          <p className="muted">Start fresh: remove every draft waiting for review (sample posts included) and have Claude redraft today and the next two days{desk.projectId ? " from the manuscript" : ""}{images.length ? " and your images" : ""}. Approved posts stay.</p>
          <ActionForm action={startFreshAction} submit="Clear drafts and redraft" submitClass="btn-ghost" confirm="Remove all unapproved drafts?" />
        </div>
      )}

      <div className="mt-6 flex items-center justify-between gap-2 text-sm">
        <Link className="btn-ghost" href={`/social?day=${addDays(monday, -7)}`} aria-label="Previous week">←</Link>
        <div className="flex gap-2 overflow-x-auto py-1" role="group" aria-label="Day">
          {days.map((d) => {
            const l = dayLabel(d);
            const left = weekPosts.filter((p) => p.date === d && p.status === "draft").length;
            const any = weekPosts.some((p) => p.date === d);
            return (
              <Link
                key={d}
                href={`/social?day=${d}`}
                aria-current={d === day ? "date" : undefined}
                className={`min-w-[58px] shrink-0 rounded-xl border px-2.5 py-1.5 text-center leading-tight ${d === day ? "border-[var(--color-ink)] bg-[var(--color-ink)] text-white" : "border-[var(--color-line)] bg-white"}`}
              >
                <span className="font-semibold">{l.weekday} {l.day}</span>
                <small className={`block text-xs ${d === day ? "opacity-80" : "muted"}`}>{left ? `${left} to review` : any ? "Done" : d === today ? "Today" : "—"}</small>
              </Link>
            );
          })}
        </div>
        <Link className="btn-ghost" href={`/social?day=${addDays(monday, 7)}`} aria-label="Next week">→</Link>
      </div>

      {desk.genStatus === "failed" && desk.genError && (
        <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">Drafting stopped: {desk.genError}</p>
      )}
      {running && <p role="status" className="mt-3 rounded-lg border border-[var(--color-line)] bg-white p-3 text-sm">Claude is writing drafts{desk.genRequested ? ` for ${desk.genRequested.split(",").map((d) => dayLabel(d).weekday).join(", ")}` : ""}. This page updates by itself.</p>}

      <section className="mt-4 space-y-3" aria-label={`Posts for ${dayLabel(day).long}`}>
        {posts.length === 0 && (
          <div className="card p-6 text-center">
            <p className="muted">No posts for {dayLabel(day).long} yet.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {day >= today && (
                <ActionForm action={requestDraftsAction} submit="Draft posts for this day" submitClass="btn-social">
                  <input type="hidden" name="date" value={day} />
                </ActionForm>
              )}
              {weekPosts.length === 0 && (
                <ActionForm action={loadStarterAction} submit={`Load the starter week (${STARTER_COUNT} posts)`} submitClass="btn-ghost">
                  <input type="hidden" name="date" value={day} />
                </ActionForm>
              )}
            </div>
          </div>
        )}
        {ideas.map((group) =>
          group.length > 1 ? (
            <div key={group[0].ideaId} className="space-y-2 rounded-2xl border border-dashed border-[var(--color-line)] p-2">
              <p className="px-2 text-xs muted">One idea, drafted for TikTok and Facebook. Approve each version on its own.</p>
              {group.map((p) => <PostCard key={p.id} post={toPostView(p)} images={imageViews} bookTitle={desk.bookTitle} authorName={desk.authorName} bufferReady={bufferReady && Boolean(p.platform === "tiktok" ? desk.bufferTiktokChannel : desk.bufferFacebookChannel)} facebookReady={fbReady} />)}
            </div>
          ) : (
            <PostCard key={group[0].id} post={toPostView(group[0])} images={imageViews} bookTitle={desk.bookTitle} authorName={desk.authorName} bufferReady={bufferReady && Boolean(group[0].platform === "tiktok" ? desk.bufferTiktokChannel : desk.bufferFacebookChannel)} facebookReady={fbReady} />
          )
        )}
        {posts.length > 0 && day >= today && liveIdeas < desk.postsPerDay && !running && (
          <ActionForm action={requestDraftsAction} submit="Draft more posts for this day" submitClass="btn-ghost" className="pt-2 text-center">
            <input type="hidden" name="date" value={day} />
          </ActionForm>
        )}
      </section>
    </main>
  );
}
