import { requireUser } from "@/lib/auth";
import { json, handleError } from "@/lib/api";
import { getOrCreateDesk } from "@/lib/social/desk";
import { addStyleImages, ImageError } from "@/lib/social/images";
import { MAX_IMAGE_BYTES, MAX_STYLE_IMAGES } from "@/lib/social/constants";

// Upload style images (multipart, field "file", one or more).
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const desk = await getOrCreateDesk(user.id);
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return json({ error: "Choose one or more images to upload." }, 400);
    }
    const files = form.getAll("file").filter((f): f is File => f instanceof File);
    if (!files.length) return json({ error: "Choose one or more images to upload." }, 400);
    if (files.length > MAX_STYLE_IMAGES) return json({ error: `Up to ${MAX_STYLE_IMAGES} images at a time.` }, 400);
    if (files.some((f) => f.size > MAX_IMAGE_BYTES)) return json({ error: "Each image must be 10 MB or smaller." }, 413);
    const added = await addStyleImages(desk.id, await Promise.all(files.map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) }))));
    return json({ added: added.length });
  } catch (e) {
    if (e instanceof ImageError) return json({ error: e.message }, 422);
    return handleError(e);
  }
}
