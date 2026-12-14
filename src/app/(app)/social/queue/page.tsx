import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { dayLabel, todayKey } from "@/lib/social/dates";
import { toImageView, toPostView } from "@/lib/social/view";
import { bufferConfigured } from "@/lib/social/buffer";
import { PostCard } from "@/components/social/PostCard";

// The posting queue: every approved post that hasn't gone out yet, in the order it goes out.
export default async function QueuePage() {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const today = todayKey();
  const [posts, images] = await Promise.all([
    db.socialPost.findMany({ where: { deskId: desk.id, status: "approved" }, orderBy: [{ date: "asc" }, { time: "asc" }, { platform: "asc" }] }),
    db.socialImage.findMany({ where: { deskId: desk.id }, orderBy: { createdAt: "asc" } }),
  ]);
  const imageViews = images.map(toImageView);
  const bufferOn = bufferConfigured() && Boolean(desk.bufferFacebookChannel || desk.bufferTiktokChannel);
  const missed = posts.filter((p) => p.date < today);
  const upcoming = posts.filter((p) => p.date >= today);
  const days = [...new Set(upcoming.map((p) => p.date))];

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="font-serif text-3xl">Queue</h1>
      <p className="mt-1 muted">
        Approved posts, in the order they go out. Approving a post puts it here for its day and time; if that time has already passed, it moves to the next day.
        {bufferOn ? " Each one is also sent to Buffer for its time: attach the graphic or video there." : " Post each one at its time (Copy, then Mark posted), or connect Buffer in Library to send them there automatically."}
      </p>

      {posts.length === 0 && (
        <div className="card mt-6 p-6 text-center">
          <p className="muted">Nothing in the queue yet.</p>
          <Link href="/social" className="btn-social mt-4">Review drafts</Link>
        </div>
      )}

      {missed.length > 0 && (
        <section className="mt-6">
          <h2 className="font-serif text-xl">Missed</h2>
          <p className="mt-1 text-sm muted">Approved for a day that has passed and not marked posted. Post them now and mark them posted, or edit the time.</p>
          <div className="mt-3 space-y-3">
            {missed.map((p) => <PostCard key={p.id} post={toPostView(p)} images={imageViews} bookTitle={desk.bookTitle} authorName={desk.authorName} bufferReady={bufferOn} />)}
          </div>
        </section>
      )}

      {days.map((d) => (
        <section key={d} className="mt-6">
          <h2 className="font-serif text-xl">{d === today ? "Today" : dayLabel(d).long}</h2>
          <div className="mt-3 space-y-3">
            {upcoming.filter((p) => p.date === d).map((p) => (
              <PostCard key={p.id} post={toPostView(p)} images={imageViews} bookTitle={desk.bookTitle} authorName={desk.authorName} bufferReady={bufferOn} />
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
