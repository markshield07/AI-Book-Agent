// The social media agent ("the marketer"). Writes one day of post ideas for a plan of
// slots (time + goal); every idea comes back as a TikTok video script AND a Facebook
// graphic + caption. Runs on the owner's Claude subscription through Claude Code,
// or on offline templates (AI_PROVIDER=rules, used by tests and CI). Never publishes.
import { campaignBrief } from "./campaign";
import { z } from "zod";
import { callClaudeJson, type PromptImage } from "../ai/claude-code";
import { configuredProviderName } from "../ai";
import type { Usage } from "../ai/types";
import type { BookChapter } from "./book";
import { DEFAULT_VOICE, GOAL_HINT, formatTime, type Goal } from "./constants";

export interface Slot {
  slot: number;
  time: string;
  goal: Goal;
  quote?: boolean; // this idea must be built on a verbatim line from the book
}

export interface DeskBrief {
  bookTitle: string;
  authorName: string;
  amazonUrl: string;
  pitch: string;
  audience: string;
  voice: string;
  lookNotes: string;
  genre: string;
}

export interface DraftRequest {
  date: string; // YYYY-MM-DD
  brief: DeskBrief;
  slots: Slot[];
  excerpt: BookChapter[];
  spoilerLabels: string[];
  spoilerTerms: string[];
  recentHeadlines: string[];
  learning: string; // what has worked so far, or ""
  styleImages: StyleImageBrief[]; // the author's style images, numbered from 1
  retryNotes?: string[]; // why earlier drafts for these slots were thrown out
}

export interface StyleImageBrief {
  n: number;
  filename: string;
  description: string;
}

export const DraftSchema = z.object({
  slot: z.number().int(),
  kind: z.string(),
  quote: z.string(),
  quote_chapter: z.number().int(),
  image: z.number().int(), // style image number (1-based), 0 = none
  tiktok: z.object({ headline: z.string(), caption: z.string(), beats: z.array(z.string()) }),
  facebook: z.object({ headline: z.string(), caption: z.string(), boost_idea: z.number().int() }),
});
export type RawDraft = z.infer<typeof DraftSchema>;
export const DraftResponseSchema = z.object({ posts: z.array(DraftSchema) });

export const ImageNotesSchema = z.object({ images: z.array(z.object({ n: z.number().int(), description: z.string() })) });

export interface SocialWriter {
  readonly name: string;
  /** true when book text leaves this computer */
  readonly external: boolean;
  draftDay(req: DraftRequest): Promise<{ posts: RawDraft[]; usage: Usage }>;
  /** Looks at style images (numbered from 1 in order) and says what each shows. */
  describeImages?(images: (PromptImage & { n: number; filename: string })[]): Promise<{ n: number; description: string }[]>;
}

export const IMAGE_LOOKER = `You look at the style images a self-published author uploaded for her book's social media. For each image, write one or two plain sentences (at most 45 words) saying what it shows: the people (describe them respectfully, as the author would), the setting, the era, the mood, the colours and light, and any text on it. Say what kind of post it would suit (a quote graphic, a mood shot for a video, a cover or book photo). Do not guess names or identities of real people. Answer for every image by its number.`;

export const MARKETER = `You are the social media marketer for a self-published novel: a seasoned book marketer who has grown debut authors on BookTok and in Facebook reader groups. You write organic posts that sound like the author herself talking to her readers, never like an ad agency. (You are an AI; never claim personal history.)

The brand voice comes first. Every word must sound like the voice described in the brief.

Hard rules, no exceptions:
- Never invent a quote. If an idea uses a line from the book, copy it character for character from the excerpt into "quote" and give its chapter number in "quote_chapter". Otherwise leave "quote" empty and 0. Never put words in quotation marks in a headline or caption unless they are exactly the "quote".
- Never quote, hint at, tease or allude to anything in the spoiler zones, and never use the forbidden words.
- Never invent reviews, ratings, sales numbers, rankings, awards, endorsements or reader reactions. No fake urgency, no "bestseller".
- No song lyrics, no other authors' or brands' copyrighted material.
- Goals:
  - reviews: speak to people who already finished the book and ask for an Amazon rating or review. No spoilers for new readers.
  - sales: a hook (a verbatim quote or a teaser) plus where to read it. The book is in Kindle Unlimited, so "free to read with Kindle Unlimited" is true.
  - followers: the author's own story, behind the scenes, trends, nostalgia and polls that invite comments.
- Every idea is written twice, once per platform, sharing the same hook and quote:
  - "tiktok": a short video the author films herself. "headline" is the on-screen hook text (one line), "beats" is a shot list of 3 to 6 short lines with timings, and "caption" ends with "Link in bio." when the goal is sales, then 3 to 5 relevant hashtags.
  - "facebook": a square graphic plus a caption. "headline" is the text printed on the graphic (at most 20 words). The caption is warm and conversational and, for sales, invites readers to find the book on Amazon. Never promise a comment or paste a URL. The app appends the configured Amazon link. "boost_idea" may suggest 3 to 7 dollars if the post is worth boosting once it does well on its own; otherwise 0.
- Vary the formats ("kind"): hook quote, POV teaser, character card, nostalgia list, poll, behind the scenes, trend, review ask, thank you, reader question, first lines, tropes, day in the life, shout-out to other Black authors or readers.
- Book quotes: slots marked "MUST quote the book" have to use a verbatim line from the excerpt. Pick lines with voice, heat or tension that make a stranger want chapter one; never a line from a spoiler zone.
- Style images: when the brief lists the author's style images, every idea uses one: pick the one that best fits and put its number in "image" (vary them across the day; 0 only when none is listed). The Facebook graphic is printed on that image, so the headline must suit it, and the TikTok shot list should use it (as the opening frame, a backdrop or a mood shot) and match its look.
- Write exactly one idea per slot, using the slot number and goal you are given.`;

export function draftSystemPrompt(): string {
  return MARKETER;
}

export function draftUserPrompt(r: DraftRequest): string {
  const b = r.brief;
  const lines = [
    `Book: ${b.bookTitle || "(untitled)"} by ${b.authorName || "the author"}${b.genre ? ` (${b.genre})` : ""}.`,
    b.pitch && `Pitch (spoiler-free): ${b.pitch}`,
    b.audience && `Audience: ${b.audience}`,
    `Brand voice (most important): ${b.voice.trim() || DEFAULT_VOICE}`,
    b.lookNotes && `Visual look of the brand (for shot lists and graphics): ${b.lookNotes}`,
    campaignBrief(r.date),
    "",
    `Posting date: ${r.date}.`,
    "Slots to fill:",
    ...r.slots.map((s) => `- slot ${s.slot}: ${formatTime(s.time)}, goal ${s.goal} (${GOAL_HINT[s.goal]})${s.quote && r.excerpt.length ? ". MUST quote the book: copy one strong, spoiler-free line (or two short sentences) character for character from the excerpt into \"quote\", build the hook around it, and print it on the graphic" : ""}`),
    "",
    r.spoilerLabels.length ? `Spoiler zones (never quote or hint at): ${r.spoilerLabels.join("; ")}` : "Spoiler zones: none set. Still avoid the ending and major twists.",
    r.spoilerTerms.length ? `Forbidden words: ${r.spoilerTerms.join(", ")}` : "",
    r.recentHeadlines.length ? `Recent posts (don't repeat these hooks):\n${r.recentHeadlines.map((h) => `- ${h}`).join("\n")}` : "",
    r.learning ? `What has worked so far: ${r.learning}` : "",
    r.styleImages.length
      ? `The author's style images (pick one per idea by number for "image"):\n${r.styleImages.map((im) => `${im.n}. ${im.description || `(not described yet) file "${im.filename}"`}`).join("\n")}`
      : "No style images uploaded yet: set every image to 0.",
    r.retryNotes?.length
      ? `Your earlier drafts for these slots were thrown out by the word-for-word check (${r.retryNotes.join("; ")}). This time copy the quote exactly as it appears in ONE paragraph of the excerpt: same words, same punctuation, no "..." to skip words, nothing changed or fixed. Put no other words in quotation marks anywhere.`
      : "",
    "",
    r.excerpt.length
      ? `Excerpt from the book (safe to quote, spoiler chapters removed):\n${r.excerpt.map((c) => `<chapter number="${c.number}" title="${c.title.replace(/"/g, "'")}">\n${c.text}\n</chapter>`).join("\n")}`
      : "No manuscript is linked yet, so do not quote the book: leave every quote empty and write teasers from the pitch only.",
  ];
  return lines.filter((l): l is string => typeof l === "string").join("\n").replace(/\n{3,}/g, "\n\n");
}

export class ClaudeSocialWriter implements SocialWriter {
  readonly name = "claude-code";
  readonly external = true;
  constructor(
    private model: string = process.env.AI_SOCIAL_MODEL || "sonnet",
    private effort: string = process.env.AI_SOCIAL_EFFORT || "medium"
  ) {}
  async draftDay(req: DraftRequest) {
    const { result, usage } = await callClaudeJson(draftSystemPrompt(), draftUserPrompt(req), DraftResponseSchema, {
      model: this.model,
      effort: this.effort,
      timeoutMs: 10 * 60_000,
      limitMessage: "Your Claude subscription's usage limit was reached. Drafts will be written once it resets; you can also press Draft posts again later.",
    });
    return { posts: result.posts, usage };
  }
  async describeImages(images: (PromptImage & { n: number; filename: string })[]) {
    const list = images.map((im) => `Image ${im.n}: file "${im.filename}"`).join("\n");
    const { result } = await callClaudeJson(IMAGE_LOOKER, `The images follow, in this order:\n${list}`, ImageNotesSchema, {
      model: this.model,
      effort: "low",
      timeoutMs: 5 * 60_000,
      images,
      limitMessage: "Your Claude subscription's usage limit was reached. Drafts will be written once it resets; you can also press Draft posts again later.",
    });
    return result.images;
  }
}

/** Offline templates: no AI, no network. Quotes are lifted from the book itself, so they always verify. */
export class RulesSocialWriter implements SocialWriter {
  readonly name = "rules";
  readonly external = false;
  async draftDay(req: DraftRequest) {
    const t = req.brief.bookTitle || "my book";
    const lines = pickLines(req.excerpt);
    let li = 0;
    const imgs = req.styleImages;
    const pick = (slot: number) => (imgs.length ? imgs[(slot - 1) % imgs.length].n : 0);
    const posts = req.slots.map((s): RawDraft => {
      if (s.goal === "sales" || (s.quote && lines.length)) {
        const line = lines.length ? lines[li++ % lines.length] : undefined;
        const hook = line ? line.text : `A Black love story you won't put down.`;
        return {
          slot: s.slot, kind: line ? "Hook quote" : "Teaser", quote: line?.text ?? "", quote_chapter: line?.chapter ?? 0, image: pick(s.slot),
          tiktok: {
            headline: hook,
            caption: `${t}: Black love, free to read with Kindle Unlimited. Link in bio.\n#BlackBookTok #BlackRomance #BlackAuthors #kindleunlimited`,
            beats: ["0-3s: hook text over a slow pan of the cover", "3-8s: mood footage from the style board", 'End: cover + "Free on KU"'],
          },
          facebook: { headline: hook, caption: `${t} is available with Kindle Unlimited.`, boost_idea: 5 },
        };
      }
      if (s.goal === "reviews")
        return {
          slot: s.slot, kind: "Review ask", quote: "", quote_chapter: 0, image: pick(s.slot),
          tiktok: {
            headline: `Finished ${t}? Describe it in one emoji.`,
            caption: `No spoilers for the new readers, please. If you loved it, the review link is in my bio. Every review helps a Black author get seen.\n#BlackBookTok #SupportBlackAuthors`,
            beats: ["Prompt on screen 3s", "Author reacting to camera", 'End: "Review link in bio"'],
          },
          facebook: { headline: `Finished ${t}? You can help the next reader find it.`, caption: `Thank you for reading. A star rating or one sentence on Amazon helps a Black author's book reach the next reader.`, boost_idea: 0 },
        };
      return {
        slot: s.slot, kind: "Behind the scenes", quote: "", quote_chapter: 0, image: pick(s.slot),
        tiktok: {
          headline: `Writing the Black love story I wanted to read`,
          caption: `Debut author life. Follow along and tell me your favorite Black romance.\n#BlackBookTok #BlackAuthors #debutauthor`,
          beats: ["Author at the desk", "Laptop with the manuscript", "Stack of favorite Black romances", 'End: "Follow along"'],
        },
        facebook: { headline: `Who's your favorite Black romance author?`, caption: `Tell me in the comments. I read every one, and I'm adding to my list.`, boost_idea: 3 },
      };
    });
    return { posts, usage: { inputTokens: 0, outputTokens: 0 } };
  }
  async describeImages(images: { n: number; filename: string }[]) {
    return images.map((im) => ({ n: im.n, description: `Style image "${im.filename}"` }));
  }
}

/** Short, quotable sentences from the excerpt (dialogue first). */
export function pickLines(excerpt: BookChapter[]): { text: string; chapter: number }[] {
  const out: { text: string; chapter: number }[] = [];
  for (const c of excerpt) {
    for (const para of c.text.split("\n")) {
      for (const sentence of para.match(/[^.!?]+[.!?]+["”]?/g) ?? []) {
        const s = sentence.trim();
        const n = s.split(/\s+/).length;
        if (n >= 6 && n <= 25) out.push({ text: s, chapter: c.number });
      }
    }
  }
  return out.sort((a, b) => Number(/["“]/.test(b.text)) - Number(/["“]/.test(a.text))).slice(0, 50);
}

export function getSocialWriter(): SocialWriter {
  return configuredProviderName() === "claude-code" ? new ClaudeSocialWriter() : new RulesSocialWriter();
}
