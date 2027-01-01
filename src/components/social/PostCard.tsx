"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { decidePostAction, editPostAction, sendToBufferAction } from "@/app/(app)/social/actions";
import { GOAL_LABEL, PLATFORM_LABEL, PLACEHOLDER_RE, formatTime } from "@/lib/social/constants";
import { Blanks } from "./Blanks";
import { CopyButton } from "./CopyButton";
import { GraphicMaker } from "./GraphicMaker";
import { MetricsForm } from "./MetricsForm";
import type { PostView, StyleImageView } from "./types";
import { MediaLinks } from "./CompanionPanel";
import { imageForPost } from "./pickImage";
import { graphicDataUrl } from "./renderGraphic";
import { PostPreview } from "./PostPreview";

const shortDay = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
};

export function PostCard({ post, images, bookTitle, authorName = "", bufferReady, facebookReady = false }: { post: PostView; images: StyleImageView[]; bookTitle: string; authorName?: string; bufferReady: boolean; facebookReady?: boolean }) {
  const [photo, setPhoto] = useState<{ url: string; headline: string; caption: string; date: string; time: string }>();
  const [aiGenerated, setAiGenerated] = useState(false);
  const [editing, setEditing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [panel, setPanel] = useState<"" | "graphic" | "numbers">("");
  const [msg, setMsg] = useState<{ error?: string; message?: string }>();
  const [pending, start] = useTransition();
  const [form, setForm] = useState({ headline: post.headline, caption: post.caption, beats: post.beats.join("\n"), time: post.time });
  const hasBlanks = PLACEHOLDER_RE.test(`${post.headline}\n${post.caption}\n${post.beats.join("\n")}`);
  const tt = post.platform === "tiktok";
  const image = imageForPost(post, images);
  // Approving schedules the post for real when Facebook (for Facebook posts) or Buffer is connected.
  const schedules = tt ? bufferReady : facebookReady || bufferReady;

  const run = (fn: () => Promise<{ error?: string; message?: string } | undefined>) =>
    start(async () => {
      const r = await fn();
      setMsg(r?.error ? r : undefined);
      if (r?.message && !r.error && /Buffer|[Qq]ueued/.test(r.message)) setMsg(r);
    });

  const script = tt ? `${post.headline}\n\nShot list:\n${post.beats.map((b, i) => `${i + 1}. ${b}`).join("\n")}\n\nCaption:\n${post.caption}` : post.caption;

  return (
    <article className={`card grid grid-cols-[76px_minmax(0,1fr)] gap-4 p-4 sm:grid-cols-[96px_minmax(0,1fr)] ${post.status === "rejected" ? "opacity-60" : ""} ${post.status === "approved" || post.status === "posted" ? "border-emerald-300" : ""}`}>
      <button
        type="button"
        onClick={() => setPreviewing(true)}
        aria-label={`Preview the ${PLATFORM_LABEL[post.platform]} post`}
        className={`group relative flex items-end self-start overflow-hidden rounded-lg p-2 text-left text-[12px] font-semibold leading-tight text-white ${image ? "bg-stone-800" : `tile-${post.goal}`} ${tt ? "aspect-[9/16]" : "aspect-square"}`}
      >
        {image && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.url} alt="" title={image.description || image.filename} className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-black/10" />
          </>
        )}
        <span className="absolute left-1.5 top-1.5 z-10 rounded bg-black/40 px-1.5 text-[10px]">{PLATFORM_LABEL[post.platform]}</span>
        <span className="relative z-10 line-clamp-6"><Blanks text={post.headline} /></span>
        <span className="absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-[10px]" aria-hidden>{tt ? "▶" : "⤢"}</span>
      </button>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2 text-sm muted">
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold goal-${post.goal}`}>{GOAL_LABEL[post.goal]}</span>
          <span>{formatTime(post.time)}</span>
          {post.edited && <span>· edited</span>}
          {post.quote && <span className="rounded-full border border-[var(--color-line)] bg-white px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)]">From the book · ch. {post.quoteChapter}</span>}
        </div>
        <h3 className="mt-1 font-medium">{post.kind}</h3>
        {post.quote && <blockquote className="mt-1 border-l-2 border-[var(--color-social)] pl-2 text-sm italic">{post.quote}</blockquote>}

        {editing ? (
          <form
            className="mt-2 space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const r = await editPostAction(post.id, { headline: form.headline, caption: form.caption, beats: form.beats.split("\n"), time: form.time });
                if (!r?.error) setEditing(false);
                return r;
              });
            }}
          >
            <label className="block text-xs muted">{tt ? "On-screen hook" : "Text on the graphic"}
              <textarea className="input mt-1" rows={2} value={form.headline} onChange={(e) => setForm({ ...form, headline: e.target.value })} />
            </label>
            <label className="block text-xs muted">Caption
              <textarea className="input mt-1" rows={6} value={form.caption} onChange={(e) => setForm({ ...form, caption: e.target.value })} />
            </label>
            {tt && (
              <label className="block text-xs muted">Shot list (one per line)
                <textarea className="input mt-1" rows={4} value={form.beats} onChange={(e) => setForm({ ...form, beats: e.target.value })} />
              </label>
            )}
            <label className="block text-xs muted">Time
              <input type="time" className="input mt-1 w-auto" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
            </label>
            <div className="flex flex-wrap gap-2">
              <button className="btn-social min-h-11" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
              <button type="button" className="btn-ghost min-h-11" onClick={() => setEditing(false)}>Cancel</button>
            </div>
          </form>
        ) : (
          <>
            <p className="mt-1 whitespace-pre-wrap break-words text-[15px]"><Blanks text={post.caption} /></p>
            {tt && post.beats.length > 0 && (
              <ol className="mt-2 list-decimal pl-5 text-sm muted">
                {post.beats.map((b, i) => <li key={i}><Blanks text={b} /></li>)}
              </ol>
            )}
            {post.boostIdea > 0 && post.status !== "rejected" && <p className="mt-2 text-sm font-semibold text-[var(--color-social)]">Suggested boost: ${post.boostIdea} if it does well on its own</p>}
            {hasBlanks && post.status === "draft" && <p className="mt-2 text-sm text-amber-800">Fill in the highlighted blanks from the book before approving.</p>}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {post.status === "draft" && (
                <>
                  <button
                    className="btn-social min-h-11"
                    disabled={pending}
                    title={schedules ? (tt ? "Approve, and Buffer reminds your phone at its time" : "Approve, and it publishes on Facebook with its graphic at its time") : undefined}
                    onClick={() =>
                      run(async () => {
                        // With Buffer connected, the Facebook graphic goes along so Buffer can publish it.
                        const graphic = !tt && schedules ? await graphicDataUrl({ src: image?.url, goal: post.goal, headline: post.headline.replace(/\{\{|\}\}/g, ""), footer: `${bookTitle || "Read it now"} · Free on Kindle Unlimited` }, "image/jpeg") : undefined;
                        return decidePostAction(post.id, "approve", graphic);
                      })
                    }
                  >
                    {schedules ? (tt ? "Approve & remind me" : "Approve & schedule") : "Approve"}
                  </button>
                  {tt && bufferReady && !hasBlanks && (
                    <button className="btn-ghost min-h-11" disabled={pending} onClick={() => run(async () => {
                      const url = await graphicDataUrl({ src: image?.url, goal: post.goal, headline: post.headline, footer: [bookTitle, authorName].filter(Boolean).join(" · ") }, "image/jpeg");
                      if (!url) return { error: "Could not render the photo." };
                      setPhoto({ url, headline: post.headline, caption: post.caption, date: post.date, time: post.time });
                      return undefined;
                    })}>Preview TikTok photo</button>
                  )}
                  {photo && tt && bufferReady && (
                    <div className="w-full space-y-2 rounded-xl border p-3 text-sm">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photo.url} alt="TikTok photo preview" className="w-full max-w-xs" />
                      <p className="whitespace-pre-wrap">{photo.caption}</p>
                      <p>Buffer will publish this photo and caption with a promotional label on {shortDay(photo.date)} at {formatTime(photo.time)}. Past or imminent slots move to tomorrow. No video or reminder.</p>
                      <label className="block"><input type="checkbox" checked={aiGenerated} onChange={e => setAiGenerated(e.target.checked)} /> Label this media as AI-generated</label>
                      <button className="btn-social min-h-11" disabled={pending} onClick={() => run(async () => {
                        const { url, ...review } = photo;
                        const result = await decidePostAction(post.id, "approve", url, { ...review, aiGenerated });
                        setPhoto(undefined);
                        return result;
                      })}>Approve & schedule TikTok photo</button>
                      <button className="btn-ghost min-h-11" disabled={pending} onClick={() => setPhoto(undefined)}>Cancel</button>
                    </div>
                  )}
                  <button className="btn-ghost min-h-11" disabled={pending} onClick={() => { setPhoto(undefined); setEditing(true); }}>Edit</button>
                  <button className="btn-ghost min-h-11" disabled={pending} onClick={() => run(() => decidePostAction(post.id, "reject"))}>Reject</button>
                </>
              )}
              {post.status === "approved" && (
                <>
                  <span className="text-sm font-semibold text-emerald-700">Approved · queued {shortDay(post.date)}, {formatTime(post.time)}</span>
                  <CopyButton text={script} label={tt ? "Copy script" : "Copy caption"} className="btn-ghost min-h-11" />
                  {bufferReady && !post.bufferPostId && !post.fbPostId && (
                    <button className="btn-ghost min-h-11" disabled={pending} onClick={() => run(() => sendToBufferAction(post.id))}>Send to Buffer</button>
                  )}
                  {post.fbPostId && <span className="text-sm muted">Scheduled on Facebook (publishes itself)</span>}
                  {post.bufferPostId && (
                    <span className="text-sm muted">
                      {post.bufferMode === "scheduled" ? "Scheduled in Buffer (publishes itself)" : post.bufferMode === "reminder" ? "Buffer reminder set" : "Draft in Buffer"}
                    </span>
                  )}
                  <button className="btn-ghost min-h-11" disabled={pending} onClick={() => run(() => decidePostAction(post.id, "posted"))}>Mark posted</button>
                  <button className="btn-ghost min-h-11" disabled={pending} onClick={() => setEditing(true)}>Edit</button>
                  <button className="btn-ghost min-h-11" disabled={pending} onClick={() => run(() => decidePostAction(post.id, "undo"))}>Undo</button>
                </>
              )}
              {post.status === "rejected" && (
                <>
                  <span className="text-sm muted">Rejected</span>
                  <button className="btn-ghost min-h-11" disabled={pending} onClick={() => run(() => decidePostAction(post.id, "undo"))}>Undo</button>
                </>
              )}
              {post.status === "posted" && (
                <>
                  <span className="text-sm font-semibold text-emerald-700">Posted</span>
                  <button className="btn-ghost min-h-11" onClick={() => setPanel(panel === "numbers" ? "" : "numbers")}>{post.views != null || post.likes != null ? "Update numbers" : "Enter numbers"}</button>
                  <button className="btn-ghost min-h-11" disabled={pending} onClick={() => run(() => decidePostAction(post.id, "undo"))}>Undo</button>
                </>
              )}
              {!hasBlanks && ["draft","approved"].includes(post.status) && <Link className="btn-social min-h-11" href={`/social/studio?post=${post.id}`}>Open Studio</Link>}
              <button className="btn-ghost min-h-11" onClick={() => setPreviewing(true)}>{tt ? "Play preview" : "Preview"}</button>
              {!tt && post.status !== "rejected" && (
                <button className="btn-ghost min-h-11" onClick={() => setPanel(panel === "graphic" ? "" : "graphic")}>{panel === "graphic" ? "Hide graphic" : "Make graphic"}</button>
              )}
            </div>
            {post.mediaState==="ready"?<MediaLinks postId={post.id}/>:post.mediaState&&<p className="text-xs muted">Creative companion · {post.mediaState}</p>}
            {post.bufferError && <p className={`mt-2 text-sm ${post.bufferPostId || post.fbPostId ? "text-amber-800" : "text-red-700"}`}>{post.bufferError}</p>}
          </>
        )}
        {msg?.error && <p role="alert" className="mt-2 text-sm text-red-700">{msg.error}</p>}
        {msg?.message && <p role="status" className="mt-2 text-sm text-emerald-800">{msg.message}</p>}
        {panel === "graphic" && !tt && (
          <GraphicMaker text={post.headline} footer={`${bookTitle || "Read it now"} · Free on Kindle Unlimited`} goal={post.goal} images={images} defaultImageId={image?.id ?? ""} filename={`${post.date}-${post.kind.replace(/[^\w]+/g, "-").toLowerCase()}.png`} />
        )}
        {panel === "numbers" && <MetricsForm post={post} onDone={() => setPanel("")} />}
        {previewing && <PostPreview post={post} image={image} bookTitle={bookTitle} authorName={authorName} onClose={() => setPreviewing(false)} />}
      </div>
    </article>
  );
}
