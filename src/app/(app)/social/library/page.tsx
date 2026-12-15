import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { loadBook } from "@/lib/social/book";
import { bufferConfigured, listBufferChannels, BufferError, type BufferChannel } from "@/lib/social/buffer";
import { DEFAULT_VOICE, MAX_STYLE_IMAGES } from "@/lib/social/constants";
import { providerInfo } from "@/lib/ai";
import { ActionForm } from "@/components/ActionForm";
import { ImageUploader } from "@/components/social/ImageUploader";
import { ManuscriptUploader } from "@/components/social/ManuscriptUploader";
import { saveDeskAction, addSpoilerAction, removeSpoilerAction, removeImageAction, pickFacebookPageAction, disconnectFacebookAction } from "../actions";
import { facebookConfigured, openPages, redirectUri, connectedPage } from "@/lib/social/facebook";
import { headers } from "next/headers";

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ fb?: string }> }) {
  const fbMessage = String((await searchParams).fb ?? "").slice(0, 300);
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const [books, images, spoilers] = await Promise.all([
    db.project.findMany({ where: { userId: user.id, archived: false }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, authorName: true } }),
    db.socialImage.findMany({ where: { deskId: desk.id }, orderBy: { createdAt: "asc" } }),
    db.socialSpoiler.findMany({ where: { deskId: desk.id }, orderBy: { createdAt: "asc" } }),
  ]);
  const book = await loadBook(desk, spoilers);
  const h = await headers();
  const fbRedirect = redirectUri(`${h.get("x-forwarded-proto") === "https" ? "https" : "http"}://${h.get("host") ?? "localhost:3100"}`);
  const fbPages = facebookConfigured() ? openPages(desk.fbPages) : [];
  const fbPage = connectedPage(desk);
  const words = book.reduce((n, c) => n + c.words, 0);
  const info = providerInfo();
  let channels: BufferChannel[] = [];
  let bufferError = "";
  if (bufferConfigured()) {
    try {
      channels = await listBufferChannels();
    } catch (e) {
      bufferError = e instanceof BufferError ? e.message : "Couldn't load Buffer channels.";
    }
  }
  const channelSelect = (name: string, value: string, label: string) => (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <select id={name} name={name} defaultValue={value} className="input">
        <option value="">Not connected</option>
        {channels.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.service})</option>)}
        {value && !channels.some((c) => c.id === value) && <option value={value}>Saved channel {value}</option>}
      </select>
    </div>
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="font-serif text-3xl">Library</h1>
      <p className="mt-1 muted">Everything the marketer works from: the book, the look, the spoiler zones and the rules.</p>

      <section id="facebook" className="card mt-6 p-5">
        <h2 className="font-serif text-xl">Facebook</h2>
        {fbMessage && <p role="status" className="mt-2 rounded-lg bg-[var(--color-accent-soft)] p-3 text-sm">{fbMessage}</p>}
        {!facebookConfigured() ? (
          <div className="mt-2 space-y-2 text-sm muted">
            <p>Connect the book&apos;s Facebook Page so approving a Facebook post schedules it there, with its graphic, at its time.</p>
            <p>
              One-time setup: create a free app at developers.facebook.com, add <strong>Facebook Login for Business</strong>, and add this address under Valid OAuth Redirect URIs:
            </p>
            <code className="block break-all rounded bg-stone-100 p-2 text-xs text-[var(--color-ink)]">{fbRedirect}</code>
            <p>Then put the app&apos;s App ID and App Secret in the environment as <code>FACEBOOK_APP_ID</code> and <code>FACEBOOK_APP_SECRET</code> (on Render: the service&apos;s Environment tab) and come back here.</p>
          </div>
        ) : (
          <div className="mt-2 space-y-3 text-sm">
            {fbPage ? (
              <p>Connected to <strong>{fbPage.name}</strong>. Approving a Facebook post schedules it on this Page with its graphic. Undo, Reject or editing takes it back off.</p>
            ) : fbPages.length ? (
              <p>Connected. Pick the book&apos;s Page:</p>
            ) : (
              <p className="muted">Not connected. You&apos;ll sign in with Facebook and choose the book&apos;s Page. Redirect address for the Meta app: <code className="break-all">{fbRedirect}</code></p>
            )}
            {fbPages.length > 1 && (
              <ActionForm action={pickFacebookPageAction} submit="Use this Page" submitClass="btn-ghost" className="flex flex-wrap items-end gap-2">
                <select name="pageId" defaultValue={desk.fbPageId} className="input w-auto" aria-label="Facebook Page">
                  {fbPages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </ActionForm>
            )}
            <div className="flex flex-wrap gap-2">
              <a href="/api/social/facebook/connect" className="btn-social">{fbPages.length ? "Reconnect Facebook" : "Connect Facebook"}</a>
              {fbPages.length > 0 && <ActionForm action={disconnectFacebookAction} submit="Disconnect" submitClass="btn-ghost" confirm="Disconnect Facebook?" />}
            </div>
          </div>
        )}
      </section>

      {/* Outside the form below: that form is re-created when the linked book changes, which would wipe the upload message. */}
      <section className="card mt-6 p-5">
        <h2 className="font-serif text-xl">Manuscript</h2>
        <div className="mt-3"><ManuscriptUploader linked={Boolean(desk.projectId)} /></div>
      </section>

      <ActionForm key={desk.projectId ?? "none"} action={saveDeskAction} submit="Save" submitClass="btn-social" className="mt-6 space-y-6">
        <section className="card space-y-4 p-5">
          <h2 className="font-serif text-xl">The book</h2>
          <div>
            <label className="label" htmlFor="projectId">Manuscript (from the Editor)</label>
            <select id="projectId" name="projectId" defaultValue={desk.projectId ?? ""} className="input">
              <option value="">No manuscript linked</option>
              {books.map((b) => <option key={b.id} value={b.id}>{b.title} · {b.authorName}</option>)}
            </select>
            <p className="mt-1 text-xs muted">
              {desk.projectId
                ? `${book.length} chapters, ${words.toLocaleString()} words. Quotes are checked word for word against the latest approved text.`
                : "Upload the manuscript above, or pick a book you already uploaded in the Editor. Without it, posts can't quote the book."}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="bookTitle">Book title</label><input id="bookTitle" name="bookTitle" className="input" defaultValue={desk.bookTitle} /></div>
            <div><label className="label" htmlFor="authorName">Author or pen name</label><input id="authorName" name="authorName" className="input" defaultValue={desk.authorName} /></div>
          </div>
          <div><label className="label" htmlFor="amazonUrl">Amazon link</label><input id="amazonUrl" name="amazonUrl" className="input" defaultValue={desk.amazonUrl} placeholder="https://www.amazon.com/dp/…" /></div>
          <div><label className="label" htmlFor="pitch">Spoiler-free pitch</label><textarea id="pitch" name="pitch" rows={3} className="input" defaultValue={desk.pitch} placeholder="An early-2000s Los Angeles love story about Nia and Tate…" /></div>
          <div><label className="label" htmlFor="audience">Who it&apos;s for</label><input id="audience" name="audience" className="input" defaultValue={desk.audience} placeholder="Urban romance readers, BookTok, 2000s nostalgia" /></div>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-serif text-xl">The marketer</h2>
          <div>
            <label className="label" htmlFor="voice">Brand voice (the most important setting)</label>
            <textarea id="voice" name="voice" rows={7} className="input" defaultValue={desk.voice || DEFAULT_VOICE} />
            <p className="mt-1 text-xs muted">Every post is written in this voice. Add tone, words to avoid and things to always mention. Clear the box to go back to the default.</p>
          </div>
          <div><label className="label" htmlFor="lookNotes">The look (what the style images say)</label><input id="lookNotes" name="lookNotes" className="input" defaultValue={desk.lookNotes} placeholder="Warm night tones, LA streets, 2000s film grain" /></div>
          <div>
            <label className="label" htmlFor="postsPerDay">Post ideas per day</label>
            <input id="postsPerDay" name="postsPerDay" type="number" min={1} max={8} className="input w-32" defaultValue={desk.postsPerDay} />
            <p className="mt-1 text-xs muted">Each idea is drafted twice: a TikTok video script and a Facebook graphic with caption.</p>
          </div>
          <fieldset>
            <legend className="label">Goal mix (%)</legend>
            <div className="grid grid-cols-3 gap-3">
              <label className="text-sm">Reviews<input name="mixReviews" type="number" min={0} max={100} className="input mt-1" defaultValue={desk.mixReviews} /></label>
              <label className="text-sm">Sales<input name="mixSales" type="number" min={0} max={100} className="input mt-1" defaultValue={desk.mixSales} /></label>
              <label className="text-sm">Followers<input name="mixFollowers" type="number" min={0} max={100} className="input mt-1" defaultValue={desk.mixFollowers} /></label>
            </div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="autoDaily" defaultChecked={desk.autoDaily} /> Draft posts every day on its own (keeps today and the next two days filled)</label>
          {info.external && !user.aiConsentAt && (
            <label className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm"><input type="checkbox" name="consent" className="mt-1" /> I&apos;m happy for excerpts of the linked book to be sent to Claude (using your Claude subscription) to write posts. Spoiler chapters are never sent.</label>
          )}
          <p className="text-xs muted">Writer: {info.name === "claude-code" ? "Claude, using your Claude subscription (no API key, no extra cost)" : "offline templates (Claude Code isn't set up on this computer)"}.</p>
        </section>

        <section className="card space-y-4 p-5">
          <h2 className="font-serif text-xl">Ads and scheduler</h2>
          <div><label className="label" htmlFor="weeklyAdCap">Weekly ad cap ($, at most 20)</label><input id="weeklyAdCap" name="weeklyAdCap" type="number" min={0} max={20} className="input w-32" defaultValue={desk.weeklyAdCap} /></div>
          {bufferConfigured() ? (
            <>
              {bufferError && <p className="text-sm text-red-700">{bufferError}</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                {channelSelect("bufferFacebookChannel", desk.bufferFacebookChannel, "Buffer channel for Facebook")}
                {channelSelect("bufferTiktokChannel", desk.bufferTiktokChannel, "Buffer channel for TikTok")}
              </div>
              <p className="text-xs muted">Approving a post is the go-ahead. Facebook posts are scheduled in Buffer with their graphic and publish by themselves at their time. TikTok posts need a video, so Buffer sends a reminder to your phone at their time: film it from the script, then post it from the reminder. Undo or Reject takes a post back out of Buffer.</p>
            </>
          ) : (
            <>
              <input type="hidden" name="bufferFacebookChannel" value={desk.bufferFacebookChannel} />
              <input type="hidden" name="bufferTiktokChannel" value={desk.bufferTiktokChannel} />
              <p className="text-sm muted">
                Buffer isn&apos;t connected, so nothing is posted for you: approved posts wait in the Queue to be copied and posted by hand. To have approved posts go out through Buffer, connect your Facebook Page and TikTok in Buffer, create an API key there (Settings, API), and add it as <code>BUFFER_API_KEY</code> (on Render: the service&apos;s Environment tab; on a computer: the <code>.env</code> file), then pick the channels here.
              </p>
            </>
          )}
        </section>
      </ActionForm>

      <section className="card mt-6 p-5">
        <h2 className="font-serif text-xl">Style images <span className="text-sm font-normal muted">{images.length} of {MAX_STYLE_IMAGES}</span></h2>
        <p className="mt-1 text-sm muted">Claude looks at each image and picks one for every post idea: it becomes the background of the Facebook graphic and the look of the TikTok shot list. Hover or tap an image to see what Claude saw.</p>
        <div className="mt-3"><ImageUploader remaining={MAX_STYLE_IMAGES - images.length} /></div>
        {images.length > 0 && (
          <ul className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6">
            {images.map((i) => (
              <li key={i.id} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/social/images/${i.id}`} alt={i.description || i.filename} title={i.description || "Claude will look at this image the next time it drafts posts."} className="aspect-square w-full rounded-lg object-cover" />
                <form action={removeImageAction} className="absolute right-1 top-1">
                  <input type="hidden" name="id" value={i.id} />
                  <button className="rounded bg-black/60 px-1.5 text-xs text-white" aria-label={`Remove ${i.filename}`}>✕</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card mt-6 p-5">
        <h2 className="font-serif text-xl">Spoiler zones</h2>
        <p className="mt-1 text-sm muted">Never quoted or hinted at. Chapters in a zone are never sent to Claude, and any post containing a forbidden word is thrown out.</p>
        <ul className="mt-3 divide-y divide-[var(--color-line)]">
          {spoilers.length === 0 && <li className="py-2 text-sm muted">None yet. Add the ending and any big twists.</li>}
          {spoilers.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                <span className="font-medium">{s.label}</span>
                {(s.fromChapter || s.toChapter) && <span className="muted"> · chapters {s.fromChapter ?? 1}–{s.toChapter ?? "end"}</span>}
                {s.terms && <span className="muted"> · words: {s.terms}</span>}
              </span>
              <form action={removeSpoilerAction}><input type="hidden" name="id" value={s.id} /><button className="btn-ghost">Remove</button></form>
            </li>
          ))}
        </ul>
        <ActionForm action={addSpoilerAction} submit="Add spoiler zone" submitClass="btn-social" className="mt-3 space-y-3">
          <div><label className="label" htmlFor="label">What it is</label><input id="label" name="label" className="input" placeholder="Chapters 22–25, the reveal" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="label" htmlFor="fromChapter">From chapter</label><input id="fromChapter" name="fromChapter" inputMode="numeric" className="input" placeholder="22" /></div>
            <div><label className="label" htmlFor="toChapter">To chapter (blank = the end)</label><input id="toChapter" name="toChapter" inputMode="numeric" className="input" /></div>
          </div>
          <div><label className="label" htmlFor="terms">Words a post may never contain (comma separated)</label><input id="terms" name="terms" className="input" placeholder="names or events from the twist" /></div>
        </ActionForm>
        {book.length > 0 && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer muted">Chapter numbers in the linked book</summary>
            <ol className="mt-2 grid gap-1 sm:grid-cols-2">
              {book.map((c) => <li key={c.number} className={c.spoiler ? "text-red-700" : ""}>{c.number}. {c.title}{c.spoiler ? " (spoiler zone)" : ""}</li>)}
            </ol>
          </details>
        )}
      </section>
    </main>
  );
}
