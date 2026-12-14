"use client";
// Full-screen preview of a post as it would appear in the feed: a Facebook-style post with the
// graphic, or a playable vertical video preview of the TikTok script (the style image with the
// hook text and each shot's direction on screen, timed from the shot list). These are mock-ups
// drawn in the browser; nothing is posted or uploaded.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { graphicDataUrl } from "./renderGraphic";
import { sceneAt, scenesFromBeats } from "./timeline";
import type { PostView, StyleImageView } from "./types";

const strip = (t: string) => t.replace(/\{\{|\}\}/g, "");

export function PostPreview({ post, image, bookTitle, authorName, onClose }: { post: PostView; image?: StyleImageView; bookTitle: string; authorName: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);
  const tt = post.platform === "tiktok";
  const name = authorName || bookTitle || "Your page";
  // Rendered on <body> so a faded (rejected) card or the phone tab bar can't sit on top of it.
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${tt ? "TikTok" : "Facebook"} preview`} className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" onClick={onClose}>
      <div className="flex max-h-full w-full max-w-md flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between text-white">
          <p className="text-sm font-medium">{tt ? "TikTok preview" : "Facebook preview"} · {post.kind}</p>
          <button ref={closeRef} className="rounded-md bg-white/15 px-3 py-1.5 text-sm hover:bg-white/25" onClick={onClose}>Close</button>
        </div>
        <div className="min-h-0 overflow-y-auto">
          {tt ? <TikTokPreview post={post} image={image} name={name} /> : <FacebookPreview post={post} image={image} name={name} bookTitle={bookTitle} />}
        </div>
        <p className="mt-2 text-center text-xs text-white/75">
          {tt ? "A preview of the video to film from this shot list. The text on screen and the timing follow the script." : "How the post will look in the feed. The graphic is the one you can download with Make graphic."}
        </p>
      </div>
    </div>,
    document.body
  );
}

function Avatar({ name }: { name: string }) {
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] font-serif text-lg text-white">{name.trim()[0]?.toUpperCase() ?? "A"}</span>;
}

function FacebookPreview({ post, image, name, bookTitle }: { post: PostView; image?: StyleImageView; name: string; bookTitle: string }) {
  const [src, setSrc] = useState("");
  const [more, setMore] = useState(false);
  useEffect(() => {
    let live = true;
    graphicDataUrl({ src: image?.url, goal: post.goal, headline: strip(post.headline), footer: `${bookTitle || "Read it now"} · Free on Kindle Unlimited` }).then((u) => live && setSrc(u));
    return () => {
      live = false;
    };
  }, [image?.url, post.goal, post.headline, bookTitle]);
  const caption = strip(post.caption);
  const long = caption.length > 220;
  return (
    <article className="overflow-hidden rounded-xl bg-white text-[#1c1e21] shadow-xl" style={{ fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" }}>
      <header className="flex items-center gap-2.5 px-4 pt-3">
        <Avatar name={name} />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold">{name}</p>
          <p className="text-xs text-[#65676b]">Just now · Public</p>
        </div>
        <span className="ml-auto text-xl leading-none text-[#65676b]" aria-hidden>···</span>
      </header>
      <p className="whitespace-pre-wrap break-words px-4 py-3 text-[15px] leading-snug">
        {long && !more ? `${caption.slice(0, 200).trimEnd()}… ` : caption}
        {long && !more && <button className="font-semibold text-[#65676b]" onClick={() => setMore(true)}>See more</button>}
      </p>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={strip(post.headline)} className="aspect-square w-full bg-stone-200 object-cover" />
      ) : (
        <div className="aspect-square w-full animate-pulse bg-stone-200" />
      )}
      <div className="flex items-center justify-between px-4 py-2 text-[13px] text-[#65676b]">
        <span>{post.likes ? `${post.likes} reactions` : "Be the first to react"}</span>
        <span>{post.comments ? `${post.comments} comments` : ""}</span>
      </div>
      <div className="mx-3 grid grid-cols-3 border-t border-[#ced0d4] py-1 text-center text-[14px] font-semibold text-[#65676b]">
        <span className="py-1.5">Like</span>
        <span className="py-1.5">Comment</span>
        <span className="py-1.5">Share</span>
      </div>
    </article>
  );
}

const TT_GRADIENTS: Record<string, string> = {
  reviews: "linear-gradient(160deg,#f2b33d,#a8580f)",
  sales: "linear-gradient(160deg,#ff7a45,#c2124f)",
  followers: "linear-gradient(160deg,#6d8dff,#5b2bb5)",
};

function TikTokPreview({ post, image, name }: { post: PostView; image?: StyleImageView; name: string }) {
  const scenes = useMemo(() => {
    const s = scenesFromBeats(post.beats);
    return s.length ? s : [{ start: 0, end: 6, text: "" }];
  }, [post.beats]);
  const total = scenes[scenes.length - 1].end;
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const raf = useRef(0);
  const last = useRef<number | null>(null);

  const tick = useCallback(
    (now: number) => {
      const prev = last.current ?? now;
      last.current = now;
      setT((cur) => {
        const next = cur + (now - prev) / 1000;
        if (next >= total) {
          setPlaying(false);
          return total;
        }
        return next;
      });
      raf.current = requestAnimationFrame(tick);
    },
    [total]
  );
  useEffect(() => {
    if (!playing) return;
    last.current = null;
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, tick]);

  const toggle = () => {
    if (!playing && t >= total) setT(0);
    setPlaying((p) => !p);
  };
  const scene = sceneAt(scenes, t);
  const index = scenes.indexOf(scene);
  const caption = strip(post.caption);
  const zoom = 1 + 0.12 * (t / total);
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  return (
    <div className="relative mx-auto max-w-full overflow-hidden rounded-2xl bg-black text-white shadow-xl" style={{ height: "min(76vh, 760px, calc((100vw - 24px) * 16 / 9))", aspectRatio: "9 / 16", fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" }}>
      <button className="absolute inset-0 z-0 h-full w-full" onClick={toggle} aria-label={playing ? "Pause preview" : "Play preview"}>
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image.url} alt="" className="h-full w-full object-cover" style={{ transform: `scale(${zoom})`, transition: playing ? "transform 120ms linear" : undefined }} />
        ) : (
          <span className="block h-full w-full" style={{ background: TT_GRADIENTS[post.goal] ?? TT_GRADIENTS.sales }} />
        )}
        <span className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/70" />
      </button>

      {/* progress, one segment per shot */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex gap-1" aria-hidden>
        {scenes.map((s, i) => (
          <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30" style={{ flexGrow: s.end - s.start }}>
            <span className="block h-full bg-white" style={{ width: `${Math.max(0, Math.min(1, (t - s.start) / (s.end - s.start))) * 100}%` }} />
          </span>
        ))}
      </div>

      {/* hook text, as typed on screen */}
      <p className="pointer-events-none absolute inset-x-6 top-[14%] z-10 text-center text-[22px] font-extrabold leading-tight [text-shadow:0_2px_8px_rgba(0,0,0,.6)]">{strip(post.headline)}</p>

      {/* the current shot's direction */}
      {scene.text && (
        <p className="pointer-events-none absolute inset-x-6 top-[48%] z-10 rounded-lg bg-black/55 px-3 py-2 text-center text-sm leading-snug" aria-live="polite">
          <span className="mb-0.5 block text-[11px] uppercase tracking-wide text-white/70">Shot {index + 1} of {scenes.length}</span>
          {scene.text}
        </p>
      )}

      {!playing && (
        <span className="pointer-events-none absolute left-1/2 top-[36%] z-10 flex h-16 w-16 -translate-x-1/2 items-center justify-center rounded-full bg-black/45 text-3xl" aria-hidden>▶</span>
      )}

      {/* side actions */}
      <div className="pointer-events-none absolute bottom-24 right-2.5 z-10 flex flex-col items-center gap-4 text-center text-[11px] font-semibold" aria-hidden>
        <span className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white bg-[var(--color-accent)] font-serif text-lg">{name.trim()[0]?.toUpperCase() ?? "A"}</span>
        <span><span className="block text-2xl leading-none">♥</span>{post.likes ?? 0}</span>
        <span><span className="block text-2xl leading-none">💬</span>{post.comments ?? 0}</span>
        <span><span className="block text-2xl leading-none">↗</span>{post.shares ?? 0}</span>
      </div>

      {/* name and caption */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 pr-14 text-[13px] leading-snug [text-shadow:0_1px_4px_rgba(0,0,0,.6)]">
        <p className="font-semibold">@{name.toLowerCase().replace(/[^a-z0-9]+/g, "")}</p>
        <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words">{caption}</p>
        <p className="mt-1.5 text-xs text-white/85">♫ original sound · {fmt(t)} / {fmt(total)}</p>
      </div>
    </div>
  );
}
