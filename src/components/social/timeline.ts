// Turns a TikTok shot list into timed scenes for the video preview.
// Understands "0:00-0:03 Face to camera", "0-3s: hook text", "3-8s mood footage" and plain lines
// (which get 3 seconds each, following on from the previous scene).

export interface Scene {
  start: number; // seconds
  end: number;
  text: string;
}

const DEFAULT_SECONDS = 3;
const MAX_SECONDS = 180;

function toSeconds(t: string): number {
  const [a, b] = t.split(":");
  return b === undefined ? Number(a) : Number(a) * 60 + Number(b);
}

export function scenesFromBeats(beats: string[]): Scene[] {
  const scenes: Scene[] = [];
  let cursor = 0;
  for (const raw of beats) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^\(?\s*(\d{1,2}(?::\d{2})?)\s*s?\s*[-–—]\s*(\d{1,2}(?::\d{2})?)\s*s?\s*\)?\s*[:.\-–—]?\s*(.*)$/i);
    let start = cursor;
    let end = cursor + DEFAULT_SECONDS;
    let text = line;
    if (m) {
      const a = toSeconds(m[1]);
      const b = toSeconds(m[2]);
      if (Number.isFinite(a) && Number.isFinite(b) && b > a) {
        start = Math.max(a, cursor); // scenes never overlap or run backwards
        end = start + (b - a);
        text = m[3].trim() || line;
      }
    }
    if (start >= MAX_SECONDS) break;
    scenes.push({ start, end: Math.min(end, MAX_SECONDS), text });
    cursor = Math.min(end, MAX_SECONDS);
  }
  return scenes;
}

export const sceneAt = (scenes: Scene[], t: number) => scenes.find((s) => t >= s.start && t < s.end) ?? scenes[scenes.length - 1];
