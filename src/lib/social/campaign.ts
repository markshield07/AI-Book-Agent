// Pure planning helpers. No external calls or approvals.
export function facebookSalesCopy(caption: string, amazonUrl: string): string {
  const url = amazonUrl.trim();
  const copy = caption.replace(/\blink in (?:the |my |first )?comments?\b[.!]?/gi, "").trim();
  if (!/^https:\/\/(?:www\.)?(?:amazon\.[a-z.]{2,10}|amzn\.to|a\.co)\/\S+$/i.test(url)) {
    return copy || "Find the book on Amazon.";
  }
  return copy.includes(url) ? copy : [copy, url].filter(Boolean).join("\n\n");
}

const angles = [
  "Ask finished readers which character they would defend, without explaining the ending.",
  "Open with a two-choice loyalty dilemma a stranger can answer without knowing the book.",
  "Let one short verified line carry the tension. Cut to the cover before the response.",
  "Use one period detail from the text as a memory prompt for readers.",
  "Pitch a character through a choice from the spoiler-free brief. Leave the outcome open.",
  "Give a book club a question that might split the room.",
  "Invite a weekend sample. Name the feeling the opening pages deliver.",
];

export function campaignBrief(date: string) {
  const day = new Date(date + "T12:00:00Z").getUTCDay();
  return "For one compatible slot today, try this angle: " + angles[day] +
    " Respect the assigned goal. Write hooks that also work as standalone photo posts. " +
    "Use the author's cover, hands or text cards for a no-face shot list. No invented author memories.";
}

type Option = {
  platform: string; goal: string; status: string; headline: string; caption: string;
  kind: string; quote: string; time: string; beats: string;
};

// At most one suggestion per channel. Keep approvals visible even when their hand-off failed.
export function dailyPick<T extends Option>(rows: T[], platform: string, target: string, previousKind: string, earliest: string) {
  const onChannel = rows.filter(p => p.platform === platform);
  const covered = onChannel.find(p => p.status === "posted" || p.status === "approved");
  if (covered) return covered;
  const score = (p: T) => 4 * Number(p.goal === target) + 2 * Number(p.kind !== previousKind) + Number(!!p.quote);
  return onChannel.filter(p => p.status === "draft" && p.time >= earliest &&
    !/\{\{/.test(p.headline + p.caption + p.beats))
    .sort((a, b) => score(b) - score(a) || a.time.localeCompare(b.time))[0];
}

type Observation = {
  id: string; platform: string; goal: string; status: string; boostStatus: string;
  postedAt: Date | null; views: number | null; clicks: number | null;
};

// Compare each candidate only with earlier organic sales posts. Missing clicks aren't zeros.
export function salesTest<T extends Observation>(posts: T[], remaining: number, now: Date) {
  const day = 86_400_000;
  const measured = posts.flatMap(post => {
    const age = post.postedAt ? +now - +post.postedAt : NaN;
    if (post.platform !== "facebook" || post.status !== "posted" || post.goal !== "sales" ||
        post.boostStatus === "approved" || !(age >= day && age <= 30 * day) ||
        post.views == null || post.views < 100 || post.clicks == null || post.clicks < 0 ||
        post.clicks > post.views) return [];
    return [{ post, age, rate: post.clicks / post.views }];
  });
  const candidates = measured.flatMap(row => {
    if (row.age > 7 * day || row.post.boostStatus || (row.post.clicks ?? 0) < 3) return [];
    const earlier = measured.filter(x => x.age > row.age).map(x => x.rate).sort((a,b) => a-b);
    if (earlier.length < 3) return [];
    const mid = Math.floor(earlier.length / 2);
    const median = (earlier[mid] + earlier[Math.floor((earlier.length - 1) / 2)]) / 2;
    if (row.rate <= median || row.rate + Number.EPSILON < 1.5 * median) return [];
    return [{ ...row, median, sample: earlier.length }];
  }).sort((a,b) => b.rate - a.rate);
  const amount = Math.min(5, Math.floor(remaining));
  const pick = amount >= 3 && candidates.length ? { ...candidates[0], amount } : null;
  return { pick, measured: measured.length };
}
