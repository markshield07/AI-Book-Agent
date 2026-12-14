// Upload the manuscript straight from the Social desk: it becomes a book in the Editor (same
// import, same "author's text is never modified" rules) and is linked to the desk for quotes.
import { db } from "../db";
import { audit } from "../audit";
import { ingest } from "../editor/ingest";
import { ImportError } from "../doc/import";
import { providerInfo } from "../ai";

export async function uploadDeskManuscript(userId: string, deskId: string, file: { name: string; type: string; data: Buffer }) {
  const [desk, user] = await Promise.all([
    db.socialDesk.findFirstOrThrow({ where: { id: deskId, userId } }),
    db.user.findUniqueOrThrow({ where: { id: userId } }),
  ]);
  const fromName = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 200);
  const title = desk.bookTitle || fromName || "My book";
  const authorName = desk.authorName || user.name || "The author";
  const project = await db.project.create({
    data: { userId, title, authorName, targetFormats: ["kindle", "paperback"], styleSheet: {} },
  });
  try {
    const { report } = await ingest(userId, project.id, file);
    await db.socialDesk.update({
      where: { id: desk.id },
      data: { projectId: project.id, bookTitle: title, authorName },
    });
    // Uploading here is for the marketer: the page says excerpts go to Claude (never spoiler chapters).
    if (providerInfo().external && !user.aiConsentAt) await db.user.update({ where: { id: userId }, data: { aiConsentAt: new Date() } });
    const chapters = report.added.length;
    const words = report.added.reduce((n, c) => n + c.words, 0);
    if (!chapters) throw new ImportError("No chapters were found in that file.");
    await audit("social.manuscript_uploaded", { userId, projectId: project.id, details: { chapters, words } });
    return { projectId: project.id, title, chapters, words };
  } catch (e) {
    await db.socialDesk.updateMany({ where: { id: desk.id, projectId: project.id }, data: { projectId: desk.projectId } });
    await db.project.delete({ where: { id: project.id } }).catch(() => {});
    throw e;
  }
}
