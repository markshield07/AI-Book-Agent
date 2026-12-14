"use client";
import { useState } from "react";
import { GOAL_LABEL, PLATFORM_LABEL } from "@/lib/social/constants";
import { MetricsForm } from "./MetricsForm";
import type { PostView } from "./types";

/** Live posts with their numbers; tap one to enter or update them. */
export function PostedList({ posts }: { posts: PostView[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!posts.length) return <p className="mt-2 text-sm muted">No posts marked posted yet. Approve posts, publish them, then tap Mark posted.</p>;
  return (
    <ul className="mt-2 divide-y divide-[var(--color-line)]">
      {posts.map((p) => {
        const has = [p.views, p.likes, p.comments, p.shares, p.clicks].some((v) => v != null);
        return (
          <li key={p.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-medium">{p.date} · {PLATFORM_LABEL[p.platform]} · {GOAL_LABEL[p.goal]} · {p.kind}</p>
                <p className="truncate text-sm muted">{p.headline}</p>
                {has && <p className="text-xs muted">{p.views ?? "–"} views · {p.likes ?? "–"} likes · {p.comments ?? "–"} comments · {p.shares ?? "–"} shares · {p.clicks ?? "–"} clicks</p>}
              </div>
              <button className={has ? "btn-ghost" : "btn-social"} onClick={() => setOpen(open === p.id ? null : p.id)}>{has ? "Update" : "Enter numbers"}</button>
            </div>
            {open === p.id && <MetricsForm post={p} onDone={() => setOpen(null)} />}
          </li>
        );
      })}
    </ul>
  );
}
