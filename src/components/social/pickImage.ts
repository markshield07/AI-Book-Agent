// Pure helper shared by the server pages and the post card (no database imports).
/**
 * The style image shown with a post: the one picked when it was drafted, or (for older drafts and
 * the starter week) a steady pick from the board so both versions of an idea share the same image.
 */
export function imageForPost<T extends { id: string }>(post: { id: string; ideaId: string; imageId: string }, images: T[]): T | undefined {
  if (!images.length) return undefined;
  const picked = post.imageId && images.find((i) => i.id === post.imageId);
  if (picked) return picked;
  const key = post.ideaId || post.id;
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return images[h % images.length];
}
