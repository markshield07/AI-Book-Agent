"use client";
import { useState, useTransition } from "react";
import { saveMetricsAction } from "@/app/(app)/social/actions";
import type { PostView } from "./types";

const FIELDS = [
  ["views", "Views"],
  ["likes", "Likes"],
  ["comments", "Comments"],
  ["shares", "Shares"],
  ["clicks", "Link clicks"],
] as const;

/** Enter the post's numbers from TikTok or Facebook so the learning loop can compare posts. */
export function MetricsForm({ post, onDone }: { post: PostView; onDone?: () => void }) {
  const [vals, setVals] = useState<Record<string, string>>(Object.fromEntries(FIELDS.map(([k]) => [k, post[k] == null ? "" : String(post[k])])));
  const [url, setUrl] = useState(post.postUrl);
  const [msg, setMsg] = useState<{ error?: string; message?: string }>();
  const [pending, start] = useTransition();
  return (
    <form
      className="mt-3 rounded-lg border border-[var(--color-line)] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveMetricsAction(post.id, vals as Record<(typeof FIELDS)[number][0], string>, url);
          setMsg(r);
          if (!r?.error) onDone?.();
        });
      }}
    >
      <p className="text-sm font-medium">Numbers for this post</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {FIELDS.map(([k, label]) => (
          <label key={k} className="text-xs muted">
            {label}
            <input inputMode="numeric" className="input mt-1" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} aria-label={label} />
          </label>
        ))}
      </div>
      <label className="mt-2 block text-xs muted">
        Link to the live post (optional)
        <input className="input mt-1" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
      </label>
      <button className="btn-primary mt-3" disabled={pending}>{pending ? "Saving…" : "Save numbers"}</button>
      {msg?.error && <p role="alert" className="mt-2 text-sm text-red-700">{msg.error}</p>}
    </form>
  );
}
