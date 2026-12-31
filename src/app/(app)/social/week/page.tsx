import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { dayLabel, todayKey, weekDays } from "@/lib/social/dates";
import { dailyPick } from "@/lib/social/campaign";
import { PLATFORM_LABEL, PLATFORMS } from "@/lib/social/constants";
import { QUEUE_LEAD_MINUTES } from "@/lib/social/queue";
import { bufferConfigured } from "@/lib/social/buffer";
import { connectedPage } from "@/lib/social/facebook";
import { toImageView, toPostView } from "@/lib/social/view";
import { ActionForm } from "@/components/ActionForm";
import { AutoRefresh } from "@/components/social/AutoRefresh";
import { PostCard } from "@/components/social/PostCard";
import { draftWeekAction } from "../actions";

export default async function WeekPage() {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const now = new Date();
  const days = weekDays(todayKey(now));
  const cutoff = new Date(+now + (QUEUE_LEAD_MINUTES + 1) * 60_000);
  const [posts, images] = await Promise.all([
    db.socialPost.findMany({ where: { deskId: desk.id, date: { in: days } }, orderBy: [{ time: "asc" }, { id: "asc" }] }),
    db.socialImage.findMany({ where: { deskId: desk.id }, orderBy: { createdAt: "asc" } }),
  ]);
  const running = desk.genStatus === "running" || !!desk.genRequested;
  const previous = new Map<string, string>();
  const imageViews = images.map(toImageView);
  const targets = ["reviews", "followers", "sales", "followers", "sales", "followers", "sales"];
  const plan = days.map(day => {
    const earliest = day < todayKey(cutoff) ? "24:00" : day === todayKey(cutoff) ? cutoff.toTimeString().slice(0, 5) : "00:00";
    const target = targets[new Date(day + "T12:00:00Z").getUTCDay()];
    const rows = posts.filter(p => p.date === day);
    const picks = PLATFORMS.map(platform => {
      const post = dailyPick(rows, platform, target, previous.get(platform) ?? "", earliest);
      if (post) previous.set(platform, post.kind);
      return { platform, post };
    });
    return { day, picks };
  });

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <Link className="text-sm underline" href="/social">All drafts</Link>
      <h1 className="mt-3 font-serif text-3xl">{desk.bookTitle || "Your book"} · Next 7 days</h1>
      <p className="mt-2 text-sm muted">One pick per channel each day. We alternate sales, conversation and review requests when available. Existing approvals take priority. Open any day to swap in a different draft.</p>
      <p className="mt-2 text-sm">Review the caption and destination before approving. Check that your TikTok bio links to the book. A reminder still needs you to post.</p>
      {!desk.amazonUrl && <Link className="underline" href="/social/library">Set your Amazon link before drafting sales posts</Link>}
      {running ? <><AutoRefresh /><p role="status">Drafting…</p></> :
        <ActionForm action={draftWeekAction} submit="Draft missing days" submitClass="btn-social mt-4" />}
      {desk.genStatus === "failed" && <p role="alert">{desk.genError}</p>}
      {plan.map(({ day, picks }) => (
        <section key={day} className="mt-6 space-y-2">
          <h2 className="font-medium">{dayLabel(day).long} · <Link className="text-sm underline" href={`/social?day=${day}`}>All options</Link></h2>
          {picks.map(({ platform, post }) => post ? (
            <PostCard key={post.id} post={toPostView(post)} images={imageViews} bookTitle={desk.bookTitle} authorName={desk.authorName}
              bufferReady={bufferConfigured() && !!(platform === "tiktok" ? desk.bufferTiktokChannel : desk.bufferFacebookChannel)}
              facebookReady={!!connectedPage(desk)} />
          ) : <p key={platform} className="text-sm muted">{PLATFORM_LABEL[platform]} · No upcoming pick. Check times and blanks or request drafts.</p>)}
        </section>
      ))}
    </main>
  );
}
