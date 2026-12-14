// The posting queue. Approving a post puts it in line for its planned day and time; if that
// moment has already passed (or is about to), it moves to the next day at the same time.
// When Buffer is connected for that platform, the post is handed to Buffer for that time
// automatically (as a draft there, because the graphic or video still has to be attached).
import type { SocialPost, SocialDesk } from "@prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { addDays, localInstant, todayKey } from "./dates";
import { bufferConfigured, createBufferDraft, BufferError } from "./buffer";

/** Minutes of notice a post needs to still go out at its planned time. */
export const QUEUE_LEAD_MINUTES = 15;

/** The day a just-approved post should go out: its planned day, or tomorrow if that time has passed. */
export function queueDate(date: string, time: string, now = new Date()): string {
  if (+localInstant(date, time) - +now >= QUEUE_LEAD_MINUTES * 60_000) return date;
  return addDays(todayKey(now), 1);
}

/** Puts an approved post in the queue. Never fails the approval: Buffer problems are saved on the post. */
export async function queueApprovedPost(post: SocialPost & { desk: SocialDesk }, userId: string, now = new Date()) {
  const date = queueDate(post.date, post.time, now);
  const moved = date !== post.date;
  if (moved) await db.socialPost.update({ where: { id: post.id }, data: { date } });
  let buffer: "sent" | "failed" | "off" = "off";
  const channelId = post.platform === "tiktok" ? post.desk.bufferTiktokChannel : post.desk.bufferFacebookChannel;
  if (bufferConfigured() && channelId && !post.bufferPostId) {
    try {
      const id = await createBufferDraft({ channelId, text: post.caption, date, time: post.time }, now);
      await db.socialPost.update({ where: { id: post.id }, data: { bufferPostId: id, bufferError: "" } });
      await audit("social.sent_to_buffer", { userId, details: { postId: post.id, auto: true } });
      buffer = "sent";
    } catch (e) {
      const msg = e instanceof BufferError ? e.message : "Couldn't send to Buffer.";
      if (!(e instanceof BufferError)) console.error(e);
      await db.socialPost.update({ where: { id: post.id }, data: { bufferError: msg } });
      buffer = "failed";
    }
  }
  return { date, moved, buffer };
}
