import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { json } from "@/lib/api";
import { db } from "@/lib/db";
import { getFile } from "@/lib/storage";

// Serve one style image to the owner. The type was sniffed from the bytes at upload.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const img = await db.socialImage.findFirst({ where: { id, desk: { userId: user.id } } });
  if (!img) return json({ error: "Not found" }, 404);
  let buf: Buffer;
  try {
    buf = await getFile(img.storageKey);
  } catch {
    return json({ error: "Not found" }, 404);
  }
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": img.mime,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
