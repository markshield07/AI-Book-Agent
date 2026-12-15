"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function ManuscriptUploader({ linked }: { linked: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    setDone("");
    setBusy(true);
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await fetch("/api/social/manuscript", { method: "POST", body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setError(body.error || "Upload failed.");
      else {
        setDone(`Uploaded and linked: ${body.chapters} chapters, ${Number(body.words).toLocaleString()} words.`);
        router.refresh();
      }
    } catch {
      setError("Upload failed. Check the connection and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div>
      <label className="block cursor-pointer rounded-xl border-2 border-dashed border-[var(--color-line)] p-5 text-center text-sm muted">
        <input ref={input} type="file" accept=".docx,.epub,.txt,.md,.markdown" className="sr-only" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} aria-label="Upload the manuscript" />
        {busy ? "Uploading and reading the chapters…" : linked ? "Upload a newer version of the manuscript (DOCX, EPUB, TXT or Markdown)" : "Tap to upload the manuscript (DOCX, EPUB, TXT or Markdown)"}
      </label>
      <p className="mt-1 text-xs muted">It also appears in the Editor. Uploading it here means excerpts (never the spoiler chapters) are sent to Claude, on your subscription, to write posts.</p>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      {done && <p role="status" className="mt-2 text-sm text-emerald-800">{done}</p>}
    </div>
  );
}
