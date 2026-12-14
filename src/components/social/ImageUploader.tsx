"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function ImageUploader({ remaining }: { remaining: number }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    if (files.length > remaining) {
      setError(`You can add ${remaining} more image${remaining === 1 ? "" : "s"}.`);
      return;
    }
    setBusy(true);
    const form = new FormData();
    for (const f of Array.from(files)) form.append("file", f);
    try {
      const res = await fetch("/api/social/images", { method: "POST", body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setError(body.error || "Upload failed.");
      router.refresh();
    } catch {
      setError("Upload failed. Check the connection and try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <div>
      <label className={`block cursor-pointer rounded-xl border-2 border-dashed border-[var(--color-line)] p-5 text-center text-sm muted ${remaining <= 0 ? "pointer-events-none opacity-50" : ""}`}>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="sr-only" disabled={busy || remaining <= 0} onChange={(e) => upload(e.target.files)} aria-label="Add style images" />
        {busy ? "Uploading…" : remaining > 0 ? "Tap to add images from your camera roll" : "20 images is the limit"}
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
