import { describe, it, expect } from "vitest";
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from "docx";
import { importManuscript, importPlainText, importMarkdown, ImportError, parseMdInline } from "@/lib/doc/import";

describe("plain text import", () => {
  it("detects chapters, scene breaks and dialogue", () => {
    const r = importPlainText(
      `The Long Night\n\nby A. Writer\n\nChapter One\n\n"Hey," she said. "You good?"\n\nHe wasn't.\n\n* * *\n\nMorning came.\n\nChapter Two\n\nIt rained.`
    );
    expect(r.chapters.map((c) => [c.title, c.kind])).toEqual([
      ["Opening pages", "front"],
      ["Chapter One", "chapter"],
      ["Chapter Two", "chapter"],
    ]);
    expect(r.detectedTitle).toBe("The Long Night");
    expect(r.stats.sceneBreaks).toBe(1);
    expect(r.stats.dialogueParagraphs).toBe(1);
    expect(r.chapters[1].paragraphs[2].style).toBe("scene_break");
  });
  it("imports a single chapter without headings", () => {
    const r = importPlainText("Just one paragraph of text.\nAnd another.");
    expect(r.chapters).toHaveLength(1);
    expect(r.chapters[0].paragraphs).toHaveLength(2);
    expect(r.warnings[0].message).toMatch(/single chapter/);
  });
  it("preserves accented and non-Latin text exactly", () => {
    const t = "Chapter 1\n\nZoë said “¿Qué pasa?” — 東京 was naïve.";
    expect(importPlainText(t).chapters[0].paragraphs[0].text).toBe("Zoë said “¿Qué pasa?” — 東京 was naïve.");
  });
});

describe("markdown import", () => {
  it("keeps italics and bold", () => {
    const r = importMarkdown("# Prologue\n\nShe *really* meant it. **Never** again.");
    const p = r.chapters[0].paragraphs[0];
    expect(p.text).toBe("She really meant it. Never again.");
    expect(p.marks.map((m) => [p.text.slice(m.start, m.end), m.type])).toEqual([["really", "italic"], ["Never", "bold"]]);
  });
  it("does not treat snake_case as italics", () => {
    expect(parseMdInline("call my_var_name now").marks).toHaveLength(0);
  });
});

describe("docx import", () => {
  it("reads headings, italics and scene breaks from a real .docx", async () => {
    const doc = new Document({
      sections: [{
        children: [
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Chapter 1")] }),
          new Paragraph({ children: [new TextRun("It was "), new TextRun({ text: "cold", italics: true }), new TextRun(".")] }),
          new Paragraph({ children: [new TextRun("#")] }),
          new Paragraph({ children: [new TextRun("Later.")] }),
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Chapter 2")] }),
          new Paragraph({ children: [new TextRun({ text: "Bold", bold: true }), new TextRun(" start.")] }),
        ],
      }],
    });
    const buf = await Packer.toBuffer(doc);
    const r = await importManuscript("book.docx", buf);
    expect(r.chapters.map((c) => c.title)).toEqual(["Chapter 1", "Chapter 2"]);
    const p = r.chapters[0].paragraphs[0];
    expect(p.text).toBe("It was cold.");
    expect(p.marks).toEqual([{ start: 7, end: 11, type: "italic" }]);
    expect(r.chapters[0].paragraphs[1].style).toBe("scene_break");
    expect(r.stats.boldSpans).toBe(1);
  });
  it("rejects corrupt and unsupported files with a clear message", async () => {
    await expect(importManuscript("book.docx", Buffer.from("not a zip"))).rejects.toThrow(ImportError);
    await expect(importManuscript("book.pdf", Buffer.from("%PDF"))).rejects.toThrow(/aren't supported yet/);
    await expect(importManuscript("book.txt", Buffer.from([0, 1, 2]))).rejects.toThrow(/binary/);
    await expect(importManuscript("book.exe", Buffer.from("x"))).rejects.toThrow(/isn't supported/);
  });
});

describe("EPUB import", () => {
  async function makeEpub(chapters: string[], opts: { encryption?: string; noContainer?: boolean } = {}) {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    zip.file("mimetype", "application/epub+zip", { compression: "STORE" });
    if (!opts.noContainer)
      zip.file("META-INF/container.xml", `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`);
    if (opts.encryption) zip.file("META-INF/encryption.xml", opts.encryption);
    const items = chapters.map((_, i) => `<item id="c${i}" href="text/ch${i}.xhtml" media-type="application/xhtml+xml"/>`).join("");
    const refs = chapters.map((_, i) => `<itemref idref="c${i}"/>`).join("");
    zip.file("OEBPS/content.opf", `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Collateral &amp; Hearts</dc:title></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${items}</manifest><spine><itemref idref="nav"/>${refs}</spine></package>`);
    zip.file("OEBPS/nav.xhtml", `<html><body><nav epub:type="toc"><ol><li>Contents should not import</li></ol></nav></body></html>`);
    chapters.forEach((body, i) => zip.file(`OEBPS/text/ch${i}.xhtml`, `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title><style>p{}</style></head><body>${body}</body></html>`));
    return Buffer.from(await zip.generateAsync({ type: "nodebuffer" }));
  }

  it("reads chapters in spine order with headings, italics, quotes and pretty-printed whitespace", async () => {
    const buf = await makeEpub([
      `<section><h1>Chapter One</h1>\n  <p>"Hey," Nia said.\n    <em>You good?</em></p><p>Tate wasn&#8217;t.</p></section>`,
      `<h2>Chapter Two</h2><blockquote><p>A letter.</p></blockquote><p>It rained.<img src="a.jpg"/></p><aside epub:type="footnote"><p>Hidden note</p></aside>`,
    ]);
    const r = await importManuscript("book.epub", buf);
    expect(r.detectedTitle).toBe("Collateral & Hearts");
    const chs = r.chapters.filter((c) => c.kind === "chapter");
    expect(chs.map((c) => c.title)).toEqual(["Chapter One", "Chapter Two"]);
    const p = chs[0].paragraphs[0];
    expect(p.text).toBe(`"Hey," Nia said. You good?`);
    expect(p.marks).toEqual([{ start: 17, end: 26, type: "italic" }]);
    expect(chs[0].paragraphs[1].text).toBe("Tate wasn’t.");
    const all = JSON.stringify(r.chapters);
    expect(all).not.toContain("Contents should not import");
    expect(all).not.toContain("Hidden note");
    expect(chs[1].paragraphs.map((x) => x.text)).toEqual(["A letter.", "It rained."]);
    expect(r.warnings.some((w) => /1 image/.test(w.message))).toBe(true);
  });

  it("imports the app's own Kindle EPUB export with every chapter", async () => {
    const { buildBook } = await import("@/lib/publish/book");
    const { readPublishing } = await import("@/lib/publish/settings");
    const { buildEpub } = await import("@/lib/publish/epub");
    const { lighthouseSnapshot } = await import("../samples/book-fixture");
    const chs = await lighthouseSnapshot();
    const PROJECT = { id: "proj-1", title: "The Lighthouse at Gull's End", authorName: "M. Shield", language: "en-US" };
    const book = buildBook(chs, PROJECT, readPublishing({}));
    const { buf } = await buildEpub(book, { projectId: PROJECT.id, isFiction: true });
    const r = await importManuscript("lighthouse.epub", Buffer.from(buf));
    const text = r.chapters.flatMap((c) => c.paragraphs.map((p) => p.text)).join("\n");
    expect(text).toContain("Forty-one to the gate. Sixty to the tower door.");
    const srcChapters = chs.filter((c) => c.kind === "chapter").map((c) => c.title);
    for (const t of srcChapters) expect(r.chapters.map((c) => c.title)).toContain(t);
  });

  it("refuses DRM-protected EPUBs but accepts font obfuscation", async () => {
    const drm = `<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>`;
    await expect(importManuscript("b.epub", await makeEpub(["<p>x</p>"], { encryption: drm }))).rejects.toThrow(/copy-protected/);
    const fonts = `<encryption><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></enc:EncryptedData></encryption>`;
    const r = await importManuscript("b.epub", await makeEpub(["<h1>Chapter 1</h1><p>Words.</p>"], { encryption: fonts }));
    expect(r.chapters.some((c) => c.paragraphs.some((p) => p.text === "Words."))).toBe(true);
  });

  it("explains broken EPUBs and .kcb files", async () => {
    await expect(importManuscript("b.epub", Buffer.from("not a zip"))).rejects.toThrow(ImportError);
    await expect(importManuscript("b.epub", await makeEpub(["<p>x</p>"], { noContainer: true }))).rejects.toThrow(/table of contents/);
    await expect(importManuscript("b.epub", await makeEpub(["<div></div>"]))).rejects.toThrow(/any text/);
    await expect(importManuscript("Book_KC.kcb", Buffer.from('{"a":1}'))).rejects.toThrow(/Kindle Create/);
  });
});
