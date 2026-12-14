// Style images (up to 20) that set the look of the graphics and video shot lists.
// The file type is decided from the file's own bytes, never from its name or the browser's
// claim, and only plain raster formats are accepted (no SVG, which can carry scripts).
import { db } from "../db";
import { newStorageKey, putFile, deleteFile, getFile } from "../storage";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, MAX_STYLE_IMAGES } from "./constants";

export class ImageError extends Error {}

export function sniffImage(buf: Buffer): string | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("latin1"))) return "image/gif";
  return null;
}

export async function addStyleImages(deskId: string, files: { name: string; data: Buffer }[]) {
  const count = await db.socialImage.count({ where: { deskId } });
  if (count + files.length > MAX_STYLE_IMAGES) throw new ImageError(`You can keep up to ${MAX_STYLE_IMAGES} style images. Remove some first.`);
  const added: string[] = [];
  for (const f of files) {
    if (!f.data.length) throw new ImageError(`${f.name} is empty.`);
    if (f.data.length > MAX_IMAGE_BYTES) throw new ImageError(`${f.name} is larger than 10 MB.`);
    const mime = sniffImage(f.data);
    if (!mime) throw new ImageError(`${f.name} isn't a JPEG, PNG, WebP or GIF image. (iPhone HEIC photos: share them as JPEG.)`);
    const key = newStorageKey("social-images");
    await putFile(key, f.data);
    const safeName = (f.name || "image").replace(/[^\w.\- ]/g, "_").slice(0, 120) || `image.${IMAGE_TYPES[mime]}`;
    const img = await db.socialImage.create({ data: { deskId, storageKey: key, filename: safeName, mime, sizeBytes: f.data.length } });
    added.push(img.id);
  }
  return added;
}

export async function removeStyleImage(imageId: string, deskId: string) {
  const img = await db.socialImage.findFirst({ where: { id: imageId, deskId } });
  if (!img) return;
  await db.socialImage.delete({ where: { id: img.id } });
  await deleteFile(img.storageKey).catch(() => {});
}

/** A copy of a style image small enough to show Claude (longest side 1024 px, JPEG). */
export async function imageForPrompt(storageKey: string): Promise<{ mime: string; data: string }> {
  const { default: sharp } = await import("sharp");
  const buf = await sharp(await getFile(storageKey), { animated: false })
    .rotate()
    .resize(1024, 1024, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer();
  return { mime: "image/jpeg", data: buf.toString("base64") };
}

const DESCRIBE_BATCH = 5;

/**
 * Has the writer look at style images that haven't been described yet and saves what it saw,
 * so drafts can pick the right image for each idea. An image that can't be read or described
 * is skipped (drafting still goes ahead and simply names it by file).
 */
export async function describePendingImages(
  deskId: string,
  writer: { describeImages?(images: { n: number; filename: string; mime: string; data: string }[]): Promise<{ n: number; description: string }[]> }
): Promise<number> {
  if (!writer.describeImages) return 0;
  const pending = await db.socialImage.findMany({ where: { deskId, description: "" }, orderBy: { createdAt: "asc" }, take: MAX_STYLE_IMAGES });
  let described = 0;
  for (let i = 0; i < pending.length; i += DESCRIBE_BATCH) {
    const batch = pending.slice(i, i + DESCRIBE_BATCH);
    const prepared: { n: number; id: string; filename: string; mime: string; data: string }[] = [];
    for (const img of batch) {
      try {
        prepared.push({ n: prepared.length + 1, id: img.id, filename: img.filename, ...(await imageForPrompt(img.storageKey)) });
      } catch (e) {
        console.error("[social] couldn't read style image", img.id, e);
      }
    }
    if (!prepared.length) continue;
    const notes = await writer.describeImages(prepared.map(({ id: _id, ...p }) => p));
    for (const note of notes) {
      const img = prepared.find((p) => p.n === note.n);
      const text = note.description.replace(/\s+/g, " ").trim().slice(0, 400);
      if (!img || !text) continue;
      await db.socialImage.updateMany({ where: { id: img.id, deskId }, data: { description: text } });
      described++;
    }
  }
  return described;
}
