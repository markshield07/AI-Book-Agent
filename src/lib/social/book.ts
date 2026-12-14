// The book as the social agent sees it: numbered chapters from the linked editor project,
// with spoiler zones marked. Quotes in posts are checked against this text word for word,
// so the agent can never put words in the author's mouth.
import type { SocialDesk, SocialSpoiler } from "@prisma/client";
import { assembleManuscript } from "../editor/manuscript";

export interface BookChapter {
  number: number; // 1-based among chapters (front/back matter excluded)
  title: string;
  text: string;
  words: number;
  spoiler: boolean;
}

export async function loadBook(desk: Pick<SocialDesk, "projectId">, spoilers: SocialSpoiler[]): Promise<BookChapter[]> {
  if (!desk.projectId) return [];
  const chapters = await assembleManuscript(desk.projectId, "accepted");
  return chapters
    .filter((c) => c.kind === "chapter")
    .map((c, i) => {
      const text = c.paragraphs.map((p) => p.text).join("\n");
      const number = i + 1;
      return { number, title: c.title, text, words: text.split(/\s+/).filter(Boolean).length, spoiler: inSpoilerZone(number, spoilers) };
    });
}

export function inSpoilerZone(chapter: number, spoilers: Pick<SocialSpoiler, "fromChapter" | "toChapter">[]): boolean {
  return spoilers.some((s) => {
    if (s.fromChapter == null && s.toChapter == null) return false;
    const from = s.fromChapter ?? 1;
    const to = s.toChapter ?? Number.MAX_SAFE_INTEGER;
    return chapter >= from && chapter <= to;
  });
}

export function spoilerTerms(spoilers: Pick<SocialSpoiler, "terms">[]): string[] {
  return spoilers
    .flatMap((s) => s.terms.split(/[,\n]/))
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

/** Folds typographic quotes, dashes, ellipses, case and whitespace so a quote matches the book however it was typed. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[–—―]/g, "-")
    .replace(/…/g, "...")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Strips outer quotation marks and ellipses the agent may wrap around an excerpt. */
function trimQuote(q: string): string {
  return q.trim().replace(/^["'\s.…]+|["'\s.…]+$/g, "");
}

export type QuoteCheck = { ok: true; chapter: number } | { ok: false; reason: string };

export function verifyQuote(quote: string, book: BookChapter[]): QuoteCheck {
  const q = normalizeText(trimQuote(quote));
  const words = q.split(" ").filter(Boolean).length;
  if (words < 3) return { ok: false, reason: "quote too short" };
  if (words > 80) return { ok: false, reason: "quote too long" };
  const hits = book.filter((c) => normalizeText(c.text).includes(q));
  if (!hits.length) return { ok: false, reason: "quote is not in the book word for word" };
  const safe = hits.find((c) => !c.spoiler);
  if (!safe) return { ok: false, reason: "quote comes from a spoiler zone" };
  return { ok: true, chapter: safe.number };
}

export function findSpoilerTerm(text: string, terms: string[]): string | null {
  const t = normalizeText(text);
  for (const term of terms) {
    const n = normalizeText(term);
    if (!n) continue;
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "u");
    if (re.test(t)) return term;
  }
  return null;
}

/** Text inside quotation marks that is long enough to be passed off as a line from the book. */
export function quotedSpans(text: string): string[] {
  const out: string[] = [];
  const re = /[“"]([^“”"]{8,})[”"]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) if (m[1].trim().split(/\s+/).length >= 5) out.push(m[1]);
  return out;
}

/**
 * The slice of the book sent to Claude for one day of drafts: spoiler chapters are never
 * included, and the window rotates through the book day by day so posts don't repeat.
 */
export function excerptForDay(book: BookChapter[], dayIndex: number, wordBudget = 9000): BookChapter[] {
  const safe = book.filter((c) => !c.spoiler);
  if (!safe.length) return [];
  const out: BookChapter[] = [];
  let used = 0;
  const start = ((dayIndex % safe.length) + safe.length) % safe.length;
  for (let i = 0; i < safe.length && used < wordBudget; i++) {
    const c = safe[(start + i) % safe.length];
    const room = wordBudget - used;
    if (c.words <= room) {
      out.push(c);
      used += c.words;
    } else {
      // Cut long chapters at a paragraph boundary.
      const paras = c.text.split("\n");
      const keep: string[] = [];
      let w = 0;
      for (const p of paras) {
        const pw = p.split(/\s+/).filter(Boolean).length;
        if (w + pw > room && keep.length) break;
        keep.push(p);
        w += pw;
      }
      out.push({ ...c, text: keep.join("\n"), words: w });
      used += w;
    }
  }
  return out.sort((a, b) => a.number - b.number);
}
