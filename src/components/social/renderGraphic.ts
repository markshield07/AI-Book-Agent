// Draws the square Facebook graphic (style image or goal colour, the post's text, the book line).
// Shared by the graphic maker and the Facebook preview so both show exactly the same picture.

export const GRAPHIC_SIZE = 1080;
export const GRAPHIC_GRADIENTS: Record<string, [string, string]> = {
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

export function drawGraphic(ctx: CanvasRenderingContext2D, o: { img?: HTMLImageElement; goal: string; headline: string; footer: string }) {
  const SIZE = GRAPHIC_SIZE;
  if (o.img) {
    const s = Math.max(SIZE / o.img.width, SIZE / o.img.height);
    ctx.drawImage(o.img, (SIZE - o.img.width * s) / 2, (SIZE - o.img.height * s) / 2, o.img.width * s, o.img.height * s);
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(0, 0, SIZE, SIZE);
  } else {
    const [a, b] = GRAPHIC_GRADIENTS[o.goal] ?? GRAPHIC_GRADIENTS.sales;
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
    lines = wrap(ctx, o.headline, SIZE - 180);
    if (lines.length * size * 1.25 < SIZE - 320) break;
  }
  const top = SIZE / 2 - ((lines.length - 1) * size * 1.25) / 2 - 30;
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 12;
  lines.forEach((l, i) => ctx.fillText(l, SIZE / 2, top + i * size * 1.25));
  ctx.shadowBlur = 0;
  ctx.font = `600 34px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.globalAlpha = 0.92;
  ctx.fillText(o.footer, SIZE / 2, SIZE - 90);
  ctx.globalAlpha = 1;
}

/** Loads an image (same-origin style image URL); resolves undefined if it can't be loaded. */
export function loadImage(src?: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    if (!src) return resolve(undefined);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = src;
  });
}

/** The graphic as a PNG data URL (or JPEG, which is what gets sent to Buffer). */
export async function graphicDataUrl(o: { src?: string; goal: string; headline: string; footer: string }, type: "image/png" | "image/jpeg" = "image/png"): Promise<string> {
  const c = document.createElement("canvas");
  c.width = c.height = GRAPHIC_SIZE;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  drawGraphic(ctx, { img: await loadImage(o.src), goal: o.goal, headline: o.headline, footer: o.footer });
  return type === "image/jpeg" ? c.toDataURL("image/jpeg", 0.88) : c.toDataURL("image/png");
}
