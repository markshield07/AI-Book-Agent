"use client";
// Makes the square Facebook graphic for a post, in the browser: a style image (or the goal's
// colour) as the background, the post's hook on top, the book's name at the bottom.
// Download the PNG and attach it in Facebook or Buffer. Nothing is uploaded anywhere.
import { useEffect, useRef, useState } from "react";
import type { StyleImageView } from "./types";

const SIZE = 1080;
const GRADIENTS: Record<string, [string, string]> = {
  reviews: ["#f2b33d", "#a8580f"],
  sales: ["#ff7a45", "#c2124f"],
  followers: ["#6d8dff", "#5b2bb5"],
};

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

export function GraphicMaker({ text, footer, goal, images, defaultImageId, filename }: { text: string; footer: string; goal: string; images: StyleImageView[]; defaultImageId?: string; filename: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [bg, setBg] = useState<string>(defaultImageId || images[0]?.id || "");
  const [headline, setHeadline] = useState(text.replace(/\{\{|\}\}/g, ""));
  const [foot, setFoot] = useState(footer);
  const [url, setUrl] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const draw = (img?: HTMLImageElement) => {
      if (cancelled) return;
      if (img) {
        const s = Math.max(SIZE / img.width, SIZE / img.height);
        ctx.drawImage(img, (SIZE - img.width * s) / 2, (SIZE - img.height * s) / 2, img.width * s, img.height * s);
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(0, 0, SIZE, SIZE);
      } else {
        const [a, b] = GRADIENTS[goal] ?? GRADIENTS.sales;
        const g = ctx.createLinearGradient(0, 0, SIZE, SIZE);
        g.addColorStop(0, a);
        g.addColorStop(1, b);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, SIZE, SIZE);
      }
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let size = 84;
      let lines: string[] = [];
      for (; size >= 40; size -= 4) {
        ctx.font = `600 ${size}px Georgia, "Times New Roman", serif`;
        lines = wrap(ctx, headline, SIZE - 180);
        if (lines.length * size * 1.25 < SIZE - 320) break;
      }
      const top = SIZE / 2 - ((lines.length - 1) * size * 1.25) / 2 - 30;
      ctx.shadowColor = "rgba(0,0,0,0.35)";
      ctx.shadowBlur = 12;
      lines.forEach((l, i) => ctx.fillText(l, SIZE / 2, top + i * size * 1.25));
      ctx.shadowBlur = 0;
      ctx.font = `600 34px system-ui, -apple-system, "Segoe UI", sans-serif`;
      ctx.globalAlpha = 0.92;
      ctx.fillText(foot, SIZE / 2, SIZE - 90);
      ctx.globalAlpha = 1;
      setUrl(c.toDataURL("image/png"));
    };
    const src = images.find((i) => i.id === bg)?.url;
    if (src) {
      const img = new Image();
      img.onload = () => draw(img);
      img.onerror = () => draw();
      img.src = src;
    } else draw();
    return () => {
      cancelled = true;
    };
  }, [bg, headline, foot, goal, images]);

  return (
    <div className="mt-3 rounded-lg border border-[var(--color-line)] p-3">
      <canvas ref={canvas} width={SIZE} height={SIZE} className="w-full max-w-xs rounded-md border border-[var(--color-line)]" aria-label="Graphic preview" />
      <label className="mt-3 block text-xs muted">
        Text on the graphic
        <textarea className="input mt-1" rows={3} value={headline} onChange={(e) => setHeadline(e.target.value)} />
      </label>
      <label className="mt-2 block text-xs muted">
        Bottom line
        <input className="input mt-1" value={foot} onChange={(e) => setFoot(e.target.value)} />
      </label>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Background">
        <button type="button" onClick={() => setBg("")} className={`h-12 w-12 rounded-md tile-${goal} ${bg === "" ? "ring-2 ring-[var(--color-social)]" : ""}`} aria-label="Colour background" />
        {images.map((i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <button key={i.id} type="button" onClick={() => setBg(i.id)} className={`h-12 w-12 overflow-hidden rounded-md ${bg === i.id ? "ring-2 ring-[var(--color-social)]" : ""}`} aria-label={`Use ${i.filename}`}>
            <img src={i.url} alt="" className="h-full w-full object-cover" />
          </button>
        ))}
      </div>
      {url && (
        <a href={url} download={filename} className="btn-social mt-3">Download graphic</a>
      )}
    </div>
  );
}
