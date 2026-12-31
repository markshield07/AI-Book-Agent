import { db } from "../db";
import { addDays, localInstant, todayKey } from "./dates";
import { readBufferSnapshot, bufferConfigured } from "./buffer";

// Capture one early organic observation. Never overwrite manual numbers, paid posts,
// reminder-only posts or edits that raced the network request.
export async function collectSocialSnapshots(now = new Date()) {
  if (process.env.SOCIAL_BUFFER_METRICS !== "1" || !bufferConfigured()) return;
  const rows = await db.socialPost.findMany({
    where: {
      date: { gte: addDays(todayKey(now), -7), lt: todayKey(now) },
      status: { in: ["approved", "posted"] }, boostStatus: "", bufferMode: "scheduled",
      fbPostId: "", bufferPostId: { not: "" }, views: null, likes: null, comments: null, shares: null, clicks: null,
    },
    select: { id: true, date: true, time: true, updatedAt: true, platform: true, bufferPostId: true,
      desk: { select: { bufferFacebookChannel: true, bufferTiktokChannel: true } } },
    orderBy: [{ date: "desc" }, { id: "asc" }],
  });
  const due = rows.filter(p => +now - +localInstant(p.date, p.time) >= 86_400_000);
  for (const p of due.slice(0, 16)) {
    const channel = p.platform === "facebook" ? p.desk.bufferFacebookChannel : p.desk.bufferTiktokChannel;
    try {
      const snapshot = await readBufferSnapshot(p.bufferPostId, channel, now);
      if (snapshot) await db.socialPost.updateMany({
        where: { id: p.id, updatedAt: p.updatedAt, bufferPostId: p.bufferPostId, boostStatus: "" },
        data: { ...snapshot, status: "posted" },
      });
    } catch (e) {
      console.warn("[social] Buffer metrics unavailable. Manual entry remains available.");
      if (e instanceof Error && /limit|API key/i.test(e.message)) break;
    }
  }
}
