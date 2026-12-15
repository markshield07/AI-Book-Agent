// The posting queue. Approving a post puts it in line for its planned day and time; if that
// moment has already passed (or is about to), it moves to the next day at the same time.
// When Buffer is connected for that platform, the post is handed to Buffer for that time:
// Facebook posts are scheduled to publish by themselves with their graphic; TikTok posts become
// a phone reminder (the video still has to be filmed). Undo or Reject takes them back out.
import type { SocialPost, SocialDesk } from "@prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { addDays, localInstant, todayKey } from "./dates";
import { bufferConfigured, scheduleBufferPost, deleteBufferPost, BufferError, type BufferMode } from "./buffer";

/** Minutes of notice a post needs to still go out at its planned time. */
export const QUEUE_LEAD_MINUTES = 15;

/** The day a just-approved post should go out: its planned day, or tomorrow if that time has passed. */
export function queueDate(date: string, time: string, now = new Date()): string {
  if (+localInstant(date, time) - +now >= QUEUE_LEAD_MINUTES * 60_000) return date;
  return addDays(todayKey(now), 1);
}

/** Puts an approved post in the queue. Never fails the approval: Buffer problems are saved on the post. */
export async function queueApprovedPost(post: SocialPost & { desk: SocialDesk }, userId: string, now = new Date(), graphic?: Buffer) {
  const date = queueDate(post.date, post.time, now);
  const moved = date !== post.date;
  if (moved) await db.socialPost.update({ where: { id: post.id }, data: { date } });
  let buffer: BufferMode | "failed" | "off" = "off";
  let note = "";
  const tiktok = post.platform === "tiktok";
  const channelId = tiktok ? post.desk.bufferTiktokChannel : post.desk.bufferFacebookChannel;
  if (bufferConfigured() && channelId && !post.bufferPostId) {
    try {
      const r = await scheduleBufferPost(
        {
          channelId,
          text: post.caption,
          date,
          time: post.time,
          reminder: tiktok,
          image: !tiktok && graphic ? { data: graphic, filename: `${date}-${post.id}.jpg` } : undefined,
        },
        now
      );
      await db.socialPost.update({ where: { id: post.id }, data: { bufferPostId: r.id, bufferMode: r.mode, bufferError: r.note } });
      await audit("social.sent_to_buffer", { userId, details: { postId: post.id, mode: r.mode } });
      buffer = r.mode;
      note = r.note;
    } catch (e) {
      const msg = e instanceof BufferError ? e.message : "Couldn't send to Buffer.";
      if (!(e instanceof BufferError)) console.error(e);
      await db.socialPost.update({ where: { id: post.id }, data: { bufferError: msg } });
      buffer = "failed";
      note = msg;
    }
  }
  return { date, moved, buffer, note };
}

/** Takes a post back out of Buffer (Undo or Reject). Returns a problem to show, or "". */
export async function unqueuePost(post: SocialPost): Promise<string> {
  if (!post.bufferPostId) return "";
  try {
    await deleteBufferPost(post.bufferPostId);
    await db.socialPost.update({ where: { id: post.id }, data: { bufferPostId: "", bufferMode: "", bufferError: "" } });
    return "";
  } catch (e) {
    const msg = e instanceof BufferError ? e.message : "Couldn't reach Buffer.";
    await db.socialPost.update({ where: { id: post.id }, data: { bufferPostId: "", bufferMode: "", bufferError: "" } });
    return `Undone here, but Buffer didn't remove it (${msg}). Delete it in Buffer so it doesn't go out.`;
  }
}

/** A Facebook graphic sent from the browser at approval time: a JPEG data URL, at most 3 MB. */
export function parseGraphic(dataUrl: unknown): Buffer | undefined {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/jpeg;base64,")) return undefined;
  const b64 = dataUrl.slice("data:image/jpeg;base64,".length);
  if (b64.length > 4_100_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return undefined;
  const buf = Buffer.from(b64, "base64");
  return buf.length > 2 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? buf : undefined;
}
