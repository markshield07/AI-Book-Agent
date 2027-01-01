import type { SocialPost, SocialImage } from "@prisma/client";
import type { PostView, StyleImageView } from "@/components/social/types";
import { parseBeats } from "./desk";

export function toPostView(p: SocialPost & {companion?:{state:string}|null}): PostView {
  return {
    mediaState:p.companion?.state, id: p.id, date: p.date, time: p.time,
    platform: p.platform === "tiktok" ? "tiktok" : "facebook",
    goal: p.goal === "reviews" || p.goal === "followers" ? p.goal : "sales",
    kind: p.kind, headline: p.headline, caption: p.caption, beats: parseBeats(p.beats),
    quote: p.quote, quoteChapter: p.quoteChapter, ideaId: p.ideaId, imageId: p.imageId,
    status: (["draft", "approved", "rejected", "posted"].includes(p.status) ? p.status : "draft") as PostView["status"],
    edited: p.edited, source: p.source, boostIdea: p.boostIdea, boostStatus: p.boostStatus, boostAmount: p.boostAmount,
    bufferPostId: p.bufferPostId, bufferMode: p.bufferMode, fbPostId: p.fbPostId, bufferError: p.bufferError, postUrl: p.postUrl,
    views: p.views, likes: p.likes, comments: p.comments, shares: p.shares, clicks: p.clicks,
  };
}

export const toImageView = (i: SocialImage): StyleImageView => ({ id: i.id, url: `/api/social/images/${i.id}`, filename: i.filename, description: i.description });

