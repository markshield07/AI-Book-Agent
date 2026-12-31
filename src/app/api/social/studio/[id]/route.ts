import { requireUser } from "@/lib/auth";
import { ownedTask, runway } from "@/lib/social/animation-api";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  if (!await ownedTask(user.id, id)) return new Response(null, { status: 404 });
  try {
    const task = await runway("tasks/" + id);
    if (["FAILED", "CANCELLED", "CANCELED"].includes(task.status)) return new Response(null, { status: 422 });
    if (task.status !== "SUCCEEDED") return new Response(null, { status: 202 });
    // Resolve only a provider-supplied result for this user's job, never a client URL.
    const url = new URL(task.output[0]);
    if (url.protocol !== "https:" || url.port || !/\.(cloudfront\.net|runwayml\.com|runwayml\.cloud)$/.test(url.hostname)) throw new Error();
    const clip = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45000) });
    if (!clip.ok || !clip.body || Number(clip.headers.get("content-length")) > 80_000_000) throw new Error();
    return new Response(clip.body, { headers: { "Content-Type": "video/mp4", "Content-Disposition": "attachment; filename=character.mp4", "Cache-Control": "private, no-store" } });
  } catch { return new Response(null, { status: 502 }); }
}
