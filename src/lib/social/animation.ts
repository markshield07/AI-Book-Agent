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

export const boundaries = [0, .3, .6, .8, 1] as const;
export function frameType(t: number) {
  return t < boundaries[1] ? 0 : t < boundaries[2] ? 1 : t < boundaries[3] ? 2 : 3;
}

export function outputChoice(supported: (mime: string) => boolean, audio = false) {
  const mp4 = audio ? ["video/mp4;codecs=avc1.42002a,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2"] :
    ["video/mp4;codecs=avc1.42002a", "video/mp4;codecs=avc1"];
  return [...mp4, "video/mp4", audio ? "video/webm;codecs=vp8,opus" : "video/webm;codecs=vp8", "video/webm"].find(supported);
}

export function isHearts(title: string) {
  return /^collateral\s+hearts$/i.test(title.trim());
}

export function screenCredit(title: string, author: string) {
  return isHearts(title) && /^(?:mark(?: shield)?)?$/i.test(author.trim()) ? "Ashlei Moore" : author.trim();
}

export function findCover<T extends {filename:string;description:string}>(images:T[]) {
  return images.find(i=>/(?:^|[^a-z])(?:front[ _-]?)?cover(?:[^a-z]|$)/i.test(i.filename+" "+i.description)
    && !/back[ _-]?cover|full[ _-]?wrap/i.test(i.filename+" "+i.description));
}

export type SoundDesign = "pulse" | "wind" | "silent";
export const stories = [
  {
    name:"Worth the risk", look:"ember", sound:"pulse",
    hook:"She knew he was trouble.", turn:"She fell anyway.", payoff:"Some people are worth the consequences.",
    direction:"Early-2000s Los Angeles at sunset. Preserve the pictured faces, hair and clothing. 0–3s: Nia looks over the skyline, breeze lifting her curls. 3–6s: Tate steps closer as the camera arcs gently around them. 6–8s: she turns, their eyes meet, distant red and blue patrol lights glance across their faces. Hold the gaze through 10s. Natural body weight and breathing. No text.",
    description:"Nia knew the risk. Would you have walked away from Tate?",
  },
  {
    name:"One look", look:"noir", sound:"wind",
    hook:"Nia could still walk away.", turn:"Then Tate looked at her.", payoff:"Would you stay?",
    direction:"Early-2000s LA, blue hour. Keep both faces and outfits consistent. 0–3s: Nia turns her shoulders as if to leave. 3–6s: camera tracks past her shoulder as Tate lifts his eyes. 6–8s: hold close on her reaction, a small breath and a hesitation as a passing headlight fades. Hold until 10s. Realistic motion, no text.",
    description:"One look from Tate. That’s all it takes. Would you stay or keep walking?",
  },
  {
    name:"Los Angeles, 2003", look:"paper", sound:"pulse",
    hook:"Los Angeles, 2003.", turn:"Nia. Tate. One summer night.", payoff:"How much can love cost?",
    direction:"Warm streetlights in early-2000s Los Angeles. Preserve both identities and wardrobe. 0–3s: wide shot, wind moves Nia’s hair as traffic passes in soft focus. 3–6s: dolly alongside as Tate falls into step beside her. 6–8s: their hands almost touch, both glance down. Hold to 10s. Natural gait, no text.",
    description:"Take it back to 2003 with Nia and Tate. What song would be playing on that drive through LA?",
  },
] as const;

export type Draft = { platform?:string; id:string; headline:string; caption:string; imageId:string; kind:string; date:string; goal:string };

export function trailerCopy(title:string, draft?:Draft, index=0) {
  if (!draft && isHearts(title)) {
    const {hook,turn,payoff,description}=stories[index] ?? stories[0];
    return {hook,turn,payoff, description:description+"\n\nRead Collateral Hearts by Ashlei Moore on Amazon.", hashtags:"#CollateralHearts #BlackBookTok #UrbanFiction #BookTok"};
  }
  if (!draft) return {hook:"One more chapter.",turn:"Then just one more.",payoff:"What’s keeping you up tonight?",description:title,hashtags:"#BookTok #BookRecommendations"};
  const copy=splitCopy(draft.caption);
  const headline=draft.headline.trim();
  // Keep the question and its setup together. Never inject a second, unrelated prompt.
  if (/house party/i.test(headline) && /fit|wear/i.test(headline) && /2000s/i.test(headline)) {
    return {hook:/\bNYE\b|new year/i.test(headline)?"New Year’s Eve. Early 2000s.":"It’s the early 2000s.",
      turn:"You’re headed to a house party.",payoff:"What are you wearing?", ...copy};
  }
  const sentences=headline.split(/(?<=[.!?])\s+/);
  const words=headline.split(/\s+/);
  if (sentences.length>=3) return {hook:sentences[0],turn:sentences[1],payoff:sentences.slice(2).join(" "),...copy};
  if (sentences.length===2) return {hook:sentences[0],turn:sentences[1],payoff:title,...copy};
  if (words.length>=9) {
    const [hook,turn,payoff]=phraseBreaks(words);
    return {hook,turn,payoff,...copy};
  }
  const next=copy.description.split(/(?<=[.!?])\s+|\n/).find(s=>s && s!==headline && s.length<=75 && !/https?:|link in bio/i.test(s));
  return {hook:headline,turn:next || title,payoff:next ? title : "Find your next read.",...copy};
}

// Keep the source text intact. Prefer clauses and complete prepositional phrases.
export function phraseBreaks(words:string[]) {
  const n=words.length;
  const penalty=(i:number)=>{
    const left=words[i-1], right=words[i];
    if (/^(a|an|the|for|with|from|of|in|on|to|and|or|but|at|his|her|their|my|our|had|was|is|would|could|should|has|have|not|this|that)$/i.test(left)) return 55;
    if (/[,;:—]$/.test(left)) return -6;
    if (/^(for|with|from|to|and|but|when|until|before|after|because|without|as|in|at|on)$/i.test(right)) return -5;
    return 0;
  };
  let best=Infinity, cuts=[1,2];
  for(let i=2;i<=n-4;i++) for(let j=i+2;j<=n-2;j++) {
    const score=penalty(i)+penalty(j)+(i-n/3)**2+(j-i-n/3)**2+(n-j-n/3)**2;
    if(score<best){best=score; cuts=[i,j];}
  }
  return [words.slice(0,cuts[0]),words.slice(cuts[0],cuts[1]),words.slice(cuts[1])].map(w=>w.join(" "));
}

export type CastMember={id:string;name:string;notes:string;thumbnail:string};
export type Effort="high"|"medium";
