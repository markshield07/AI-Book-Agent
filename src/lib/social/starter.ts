// The starter week from the "Collateral Hearts social desk" prototype (drafted 2026-12-13):
// 30 posts across 7 days. {{Blanks}} mark quotes and details to fill in from the real
// manuscript; a post with a blank can't be approved until it's filled. No quotes are made up.
import { writeTransaction } from "../db";
import { addDays } from "./dates";

type Row = [number, string, "tt" | "fb", "rev" | "sale" | "fol", string, string, string, string[] | null, number?];

const ROWS: Row[] = [
  [0, "9:00 AM", "tt", "fol", "Author intro", "I wrote a love story set in 2003 Los Angeles.", "Hi, I'm the author of Collateral Hearts. It's a love story set in early-2000s LA, about Nia and Tate and what loving someone can cost you. I'm new here, so follow along.\n#booktok #romancebooks #debutauthor", ['0–2s: her at the desk, text "I wrote a book"', "2–7s: early-2000s photos, pager, flip phone", '7–12s: "It\'s about Nia and Tate…"', 'End: "Follow along, I\'m new here"']],
  [0, "11:00 AM", "fb", "sale", "Hook quote", "{{Quote from chapter 1–3}}", "Some love comes with collateral.\n\nCollateral Hearts is free to read with Kindle Unlimited. Link in the comments.", null, 5],
  [0, "4:00 PM", "tt", "sale", "POV teaser", "POV: it's 2003 and your pager goes off. It's the one person you swore you were done with.", "Nia knows better. She answers anyway.\nCollateral Hearts, free on Kindle Unlimited. Link in bio.\n#booktok #2000s #urbanromance", ["Text-on-screen over a close-up of a pager", "Cut to a dark street at night", 'End card: book cover + "Free on KU"']],
  [0, "7:00 PM", "fb", "rev", "Reader question", "Finished Collateral Hearts? Nia or Tate: who was right?", "No spoilers for the new readers, please.\n\nIf you've finished it, a quick rating on Amazon helps the next reader find it more than you'd think.", null],
  [1, "9:00 AM", "tt", "fol", "Nostalgia list", "Things in my book if you grew up in 2000s LA", "Flip phones, two-way pagers, burned CDs, Sunday afternoons on the block. Which one takes you back?\n#2000s #losangeles #booktok", ["One item per beat, 1.5s each", 'Last frame: "All of it is in Collateral Hearts"']],
  [1, "12:00 PM", "fb", "fol", "Behind the scenes", "Every book starts with one scene.", "Every book starts with one scene I can't stop thinking about. Ask me which one came first for Collateral Hearts and I'll answer in the comments.", null],
  [1, "5:00 PM", "tt", "sale", "Hook quote", "{{Short quote, no spoilers}}", "Read the rest free on Kindle Unlimited. Link in bio.\n#booktok #romancebooks", ["Quote typed out over a slow pan of the cover", "Hold on the last line 2s"]],
  [1, "7:00 PM", "fb", "rev", "Review ask", "One month in. Here's how you can help.", "Collateral Hearts has been out a month and readers are turning pages every day. Thank you.\n\nIf you've finished it, a star rating or one sentence on Amazon tells the next reader it's worth their time.", null],
  [2, "9:00 AM", "fb", "sale", "Character card: Nia", "Meet Nia.", "Meet Nia: {{three words that describe her}}.\n\nHer story is free with Kindle Unlimited. Link in the comments.", null, 5],
  [2, "12:00 PM", "tt", "fol", "Trend: without telling me", "Tell me you grew up in 2000s LA without telling me.", "I'll go first: I wrote a whole novel about it. Your turn in the comments.\n#2000s #la #booktok", ["Her to camera, text prompt", "Cut to the book on a Kindle"]],
  [2, "6:00 PM", "tt", "rev", "Stitch prompt", "Read Collateral Hearts? Stitch this with your face at the ending.", "No spoilers, just reactions. And if you loved it, the review link is in my bio.\n#booktok", ["Prompt on screen 3s", "Leave space for the stitch"]],
  [2, "8:00 PM", "fb", "sale", "KU reminder", "Already have Kindle Unlimited? This one's free.", "Already a Kindle Unlimited member? Collateral Hearts costs you nothing extra. Link in the comments.", null],
  [3, "9:00 AM", "tt", "sale", "Character card: Tate", "Meet Tate.", "Meet Tate: {{three words that describe him}}. Free on Kindle Unlimited, link in bio.\n#booktok #bookboyfriend", ["Slow push-in on a mood image from the style board", "Name card, then three words", "End card: cover"]],
  [3, "12:00 PM", "fb", "fol", "Poll", "Pagers or flip phones?", 'Settle it: what was the better way to get a "call me" in 2003? Pagers or flip phones?', null],
  [3, "5:00 PM", "tt", "fol", "Day in the life", "A day in the life of a debut author", "Coffee, edits, checking page reads, more coffee.\n#authortok #writingcommunity", ["Morning coffee shot", "Laptop with manuscript", "Checking KDP dashboard", 'Night: "Thanks for reading"']],
  [3, "7:00 PM", "fb", "rev", "Thank you", "To everyone reading Collateral Hearts right now: thank you.", "To everyone reading Collateral Hearts right now: thank you. If you have a minute when you finish, an Amazon review means the world to a new author.", null],
  [4, "9:00 AM", "tt", "sale", "Hook quote", "{{Quote with tension, no spoilers}}", "Free on Kindle Unlimited. Link in bio.\n#booktok #romancebooks", ["Quote over rain-on-window footage", "End card: cover"]],
  [4, "11:00 AM", "fb", "sale", "Gift idea", "Last-minute gift for the romance reader in your life", "Kindle books can be sent as gifts right from Amazon, no wrapping needed. Collateral Hearts link in the comments.", null, 7],
  [4, "3:00 PM", "tt", "fol", "Tropes", "Tropes in Collateral Hearts", "{{Three tropes from the book}}. Which one gets you every time?\n#booktok #tropes", ["One trope per beat with a style-board image", 'End: "Follow for more"']],
  [4, "6:00 PM", "fb", "rev", "Shout-out", "Left a review? Tell me.", 'Left a review for Collateral Hearts? Comment "done" and I\'ll thank you personally.', null],
  [4, "8:00 PM", "tt", "sale", "Friday night", "Your Friday night plans: one more chapter.", "One more chapter turns into four. Free on Kindle Unlimited, link in bio.\n#fridaynight #booktok", ["Cozy shot: blanket, Kindle glow", "Text overlay, soft music"]],
  [5, "10:00 AM", "fb", "fol", "Ask me anything", "Questions for the author? Ask me anything.", "It's Saturday and I'm here all day. Ask me anything about writing Collateral Hearts, Nia and Tate, or being a first-time author.", null],
  [5, "12:00 PM", "tt", "rev", "React prompt", "Describe the ending in one emoji. No spoilers.", "Finished Collateral Hearts? One emoji in the comments. Then the review link is in my bio.\n#booktok", ["Prompt on screen", "Her guessing reactions to camera"]],
  [5, "4:00 PM", "tt", "sale", "Soundtrack vibe", "If Collateral Hearts had a soundtrack", "Slow jams on the car radio, late nights, one song you can't hear without thinking of someone. Read it free on KU.\n#booktok #2000srnb", ["Vibe images from the style board", "Text: the mood of each act, no song lyrics"]],
  [5, "7:00 PM", "fb", "sale", "First page", "Read the first page.", "Here's how it starts:\n\n{{Opening lines of chapter 1}}\n\nKeep reading free on Kindle Unlimited. Link in the comments.", null],
  [6, "10:00 AM", "tt", "fol", "Sunday reset", "Sunday plan: coffee, blanket, a 2003 love story.", "What are you reading this Sunday?\n#sundayreset #booktok", ["Slow cozy montage", "Book on Kindle at the end"]],
  [6, "12:00 PM", "fb", "rev", "Week recap", "A week of new readers. Thank you.", "This week more of you found Collateral Hearts than ever. If you finished it, a rating on Amazon helps it reach the next reader.", null],
  [6, "3:00 PM", "tt", "sale", "Hook quote", "{{Quote about loyalty or risk}}", "Free on Kindle Unlimited. Link in bio.\n#booktok #romancebooks", ["Quote over night-drive footage", "End card: cover"]],
  [6, "6:00 PM", "fb", "fol", "Tag a friend", "Tag a friend who'd love Nia and Tate.", "Tag the friend who still has a box of burned CDs. They need this book.", null, 3],
  [6, "8:00 PM", "tt", "rev", "Sound off", "Who's finished it? Sound off.", 'Finished Collateral Hearts? Say "done" below. Review link in bio.\n#booktok', ["Her to camera", "Comment-reply style text"]],
];

const GOAL = { rev: "reviews", sale: "sales", fol: "followers" } as const;

export function to24h(t: string): string {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(t.trim());
  if (!m) return "12:00";
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === "PM") h += 12;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

export const STARTER_COUNT = ROWS.length;

/** Adds the starter week to the desk, starting on `monday`. Skips days that already have posts. */
export async function loadStarterWeek(deskId: string, monday: string): Promise<number> {
  return writeTransaction(async (tx) => {
    const taken = new Set(
      (await tx.socialPost.findMany({ where: { deskId, date: { gte: monday, lte: addDays(monday, 6) } }, select: { date: true } })).map((p) => p.date)
    );
    let n = 0;
    for (const [d, time, p, g, kind, headline, caption, beats, boost] of ROWS) {
      const date = addDays(monday, d);
      if (taken.has(date)) continue;
      await tx.socialPost.create({
        data: {
          deskId, date, time: to24h(time), platform: p === "tt" ? "tiktok" : "facebook", goal: GOAL[g], kind, headline, caption,
          beats: JSON.stringify(beats ?? []), boostIdea: boost ?? 0, source: "starter",
        },
      });
      n++;
    }
    return n;
  });
}

