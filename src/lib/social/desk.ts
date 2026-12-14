// Ownership helpers for the Social Media workspace. Every lookup is scoped to the owner,
// like src/lib/projects.ts does for books.
import { db } from "../db";
import { NotFoundError } from "../projects";
import { DEFAULT_VOICE } from "./constants";

/** The owner's social desk, created on first use. Linked to their most recent book if they have one. */
export async function getOrCreateDesk(userId: string) {
  const existing = await db.socialDesk.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } });
  if (existing) return existing;
  const book = await db.project.findFirst({ where: { userId, archived: false }, orderBy: { updatedAt: "desc" } });
  try {
    return await db.socialDesk.create({
      data: { userId, projectId: book?.id ?? null, bookTitle: book?.title ?? "", authorName: book?.authorName ?? "", voice: DEFAULT_VOICE },
    });
  } catch {
    // created concurrently by another request
    return db.socialDesk.findFirstOrThrow({ where: { userId }, orderBy: { createdAt: "asc" } });
  }
}

export async function getOwnedDesk(deskId: string, userId: string) {
  const d = await db.socialDesk.findFirst({ where: { id: deskId, userId } });
  if (!d) throw new NotFoundError();
  return d;
}

export async function getOwnedPost(postId: string, userId: string) {
  const p = await db.socialPost.findFirst({ where: { id: postId, desk: { userId } }, include: { desk: true } });
  if (!p) throw new NotFoundError();
  return p;
}

export async function getOwnedImage(imageId: string, userId: string) {
  const i = await db.socialImage.findFirst({ where: { id: imageId, desk: { userId } } });
  if (!i) throw new NotFoundError();
  return i;
}

export function parseBeats(beats: string): string[] {
  try {
    const v = JSON.parse(beats);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
