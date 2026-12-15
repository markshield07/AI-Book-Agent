import { requireUser } from "@/lib/auth";
import { json, handleError } from "@/lib/api";
import { getOrCreateDesk } from "@/lib/social/desk";
import { uploadDeskManuscript } from "@/lib/social/manuscript";
import { MAX_UPLOAD_BYTES, ImportError } from "@/lib/doc/import";

// Upload the manuscript from the Social desk (multipart, field "file": DOCX, EPUB, TXT or Markdown).
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const desk = await getOrCreateDesk(user.id);
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      return json({ error: "Choose the manuscript file to upload." }, 400);
    }
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return json({ error: "Choose the manuscript file to upload." }, 400);
    if (file.size > MAX_UPLOAD_BYTES) return json({ error: "The file is larger than the 25 MB limit." }, 413);
    const r = await uploadDeskManuscript(user.id, desk.id, { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) });
    return json(r);
  } catch (e) {
    if (e instanceof ImportError) return json({ error: e.message }, 422);
    return handleError(e);
  }
}
