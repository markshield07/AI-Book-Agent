"use client";
import { useState, useTransition } from "react";
import { boostAction } from "@/app/(app)/social/actions";
import { BOOST_MAX, BOOST_MIN } from "@/lib/social/constants";

export function BoostControls({ postId, suggested, status, amount }: { postId: string; suggested: number; status: string; amount: number }) {
  const [value, setValue] = useState(suggested);
  const [msg, setMsg] = useState<{ error?: string; message?: string }>();
  const [pending, start] = useTransition();
  const go = (d: "approve" | "decline" | "undo") => start(async () => setMsg(await boostAction(postId, d, value)));
  return (
    <div className="flex flex-col items-end gap-1">
      {status ? (
        <button className="btn-ghost min-h-11" disabled={pending} onClick={() => go("undo")}>{status === "approved" ? `Approved $${amount}` : "Declined"} · undo</button>
      ) : (
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor={`amt-${postId}`}>Amount</label>
          <select id={`amt-${postId}`} className="input w-auto" value={value} onChange={(e) => setValue(Number(e.target.value))}>
            {Array.from({ length: BOOST_MAX - BOOST_MIN + 1 }, (_, i) => BOOST_MIN + i).map((n) => <option key={n} value={n}>${n}</option>)}
          </select>
          <button className="btn-social min-h-11" disabled={pending} onClick={() => go("approve")}>Approve</button>
          <button className="btn-ghost min-h-11" disabled={pending} onClick={() => go("decline")}>No</button>
        </div>
      )}
      {msg?.error && <p role="alert" className="text-sm text-red-700">{msg.error}</p>}
      {msg?.message && <p role="status" className="max-w-xs text-right text-sm text-emerald-800">{msg.message}</p>}
    </div>
  );
}
