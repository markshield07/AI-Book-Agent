export type Medium = "image" | "video" | "none";
export type Mode = "auto" | "motion" | "character";
export type Look = "ember" | "noir" | "paper";

export function chooseMode(mode: Mode, medium: Medium, kind: string, suggestion?: Mode) {
  if (mode !== "auto") return mode;
  if (medium === "none") return "motion";
  if (suggestion && suggestion !== "auto") return suggestion;
  return medium === "video" || /character|pov|dialogue|scene|portrait|meet /i.test(kind) ? "character" : "motion";
}

export function splitCopy(caption: string) {
  // Only peel off trailing tags. Preserve hashtags used as words in a sentence.
  const hashtags = caption.match(/(?:^|\s)(?:#[\p{L}\p{N}_]+\s*)+$/u)?.[0].trim() ?? "";
  return { description: caption.slice(0, hashtags ? caption.lastIndexOf(hashtags) : caption.length).trim(), hashtags };
}

export function dailyCap(value: string | undefined) {
  return value && /^\d{1,3}$/.test(value) ? Math.min(100, Number(value)) : 0;
}

export function deliveryCopy(description: string, hashtags: string) {
  return [description.trim(), hashtags.trim()].filter(Boolean).join("\n\n");
}

export function frameType(t: number) {
  return t < 0.38 ? 0 : t < 0.74 ? 1 : 2;
}

export function outputChoice(supported: (mime: string) => boolean) {
  return ["video/mp4;codecs=avc1.42002a", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp8", "video/webm"].find(supported);
}
