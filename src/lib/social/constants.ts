// Shared constants for the Social Media workspace. Safe to import from client components.

export const PLATFORMS = ["tiktok", "facebook"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_LABEL: Record<Platform, string> = { tiktok: "TikTok", facebook: "Facebook" };

export const GOALS = ["reviews", "sales", "followers"] as const;
export type Goal = (typeof GOALS)[number];
export const GOAL_LABEL: Record<Goal, string> = { reviews: "Reviews", sales: "Sales", followers: "Followers" };
export const GOAL_HINT: Record<Goal, string> = {
  reviews: "Speaks to readers who finished the book and asks them to rate it on Amazon.",
  sales: "A hook quote or teaser plus the link.",
  followers: "The author's story, trends and polls.",
};

export const POST_STATUSES = ["draft", "approved", "rejected", "posted"] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

/** Caption limits we enforce before a post can be approved. */
export const CAPTION_LIMIT: Record<Platform, number> = { tiktok: 2200, facebook: 5000 };

/** Default posting times (local, 24h) used in order for each day's drafts. */
export const DEFAULT_SLOTS = ["09:00", "12:00", "15:00", "18:00", "20:00", "21:00", "10:00", "17:00"];

/** Boosts: small amounts only, on Facebook only, each approved by a person. */
export const BOOST_MIN = 3;
export const BOOST_MAX = 7;

export const MAX_STYLE_IMAGES = 20;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** {{blank}} markers the person must fill in before a post can be approved. */
export const PLACEHOLDER_RE = /\{\{[^}]*\}\}/;

export function formatTime(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

/**
 * The brand voice (Mark, 2026-12-14: "the most important piece"). Pre-filled in Library and
 * used whenever the voice box is left empty. Editable by the owner.
 */
export const DEFAULT_VOICE = `Proudly pro-Black. The author is a Black woman writing Black love stories, and this brand celebrates Black love, Black joy, Black women and Black readers. Talk to the Black book community (BlackBookTok, Black book clubs, Black romance readers) as one of them: warm, confident, culturally fluent and unapologetic. Center Black characters, Black Los Angeles and the early-2000s culture they lived in, and lift up other Black authors and readers. Use hashtags such as #BlackBookTok #BlackAuthors #BlackRomance #BlackLove #SupportBlackAuthors where they fit. Celebrate, don't preach. Never trade in stereotypes, trauma for clicks or putting other groups down, and use slang or AAVE only where it sounds natural for the author, never as a caricature.`;
