// The filming page's guidance for one shot (Home redesign, 2026-12-21), read from the plan's own words: the shot's
// "How to film" sentence and its "What to film" line. Nothing here is generated; a tip the words don't give is left
// out. Pure.
import type { PlanBeat } from "./schema";
import { framingOf, moveOf } from "./shotDetail";

export type FilmTips = { phone: string | null; light: string | null; move: string | null };
/** Where the subject sits in the 9:16 guide. */
export type FrameZone = "close" | "medium" | "wide" | "top" | "selfie";

const PHONE = /\b(phone|camera|arm'?s length|chest height|eye level|eye height|waist height|table height|counter height|upright|vertical|tripod|propped|landscape|portrait)\b/i;
const LIGHT = /\b(light|lit|window|sun|sunlight|daylight|lamp|shade|shadow|bright)\b/i;
const MOVE = /\b(hold|still|steady|move|moves|pan|tilt|walk|follow|push|pull|slide|orbit|track|static|seconds)\b/i;

const sentence = (s: string) => {
  const t = s.trim().replace(/[\s,;:]+$/, "");
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}` : "";
};

/**
 * The shot's "How to film" sentence split into its parts (the plan writes it as clauses joined by ";"), each part
 * given to the first tip it speaks to: the phone, the light, or the movement. Keeping things out of frame goes with the
 * phone. A tip with no part of its own falls back to the move the shot's words name.
 */
export function tipsOf(b: Pick<PlanBeat, "how" | "show" | "say">): FilmTips {
  const tips: FilmTips = { phone: null, light: null, move: null };
  const parts = (b.how ?? "").split(/;|\.\s+/).map((p) => p.trim()).filter(Boolean);
  for (const p of parts) {
    const key: keyof FilmTips | null = LIGHT.test(p) && !tips.light ? "light" : PHONE.test(p) && !tips.phone ? "phone" : MOVE.test(p) && !tips.move ? "move" : /out of (the )?frame|clutter|background/i.test(p) && !tips.phone ? "phone" : null;
    // The tip's own label says "Phone", so a part that opens with the word reads on without it ("Upright at bench height").
    if (key) tips[key] = sentence(key === "phone" && /^(the |your )?phone\s+\S/i.test(p) && p.split(/\s+/).length > 2 ? p.replace(/^(the |your )?phone\s+/i, "") : p);
  }
  if (!tips.move) {
    const m = moveOf(`${b.show ?? ""} ${b.how ?? ""}`);
    if (m) tips.move = sentence(m === "Static" ? "Hold the phone still for the whole shot" : `${m}`);
  }
  return tips;
}

/** Where the guide puts the subject, from the framing the shot's words name; a medium shot when they name none. */
export function zoneOf(b: Pick<PlanBeat, "how" | "show">): FrameZone {
  const f = (framingOf(`${b.show ?? ""}. ${b.how ?? ""}`) ?? "").toLowerCase();
  if (f.startsWith("close")) return "close";
  if (f.startsWith("wide")) return "wide";
  if (f.startsWith("top")) return "top";
  if (f.startsWith("selfie")) return "selfie";
  return "medium";
}

/** One short, true line to start each shot: the first sets the hook, the last finishes, the rest keep it simple. */
export function cheerOf(at: number, total: number): string {
  if (total <= 1) return "One shot, and your video is filmed.";
  if (at === 0) return "Start strong. This is what people see first.";
  if (at === total - 1) return "Last shot. Then SOCIA builds your video.";
  return "Keep it simple. One good take is enough.";
}

/** Each shot's share of the video's length, for blocks as wide as their shots; equal shares when lengths are missing. */
export function shotShares(beats: Pick<PlanBeat, "from" | "to">[]): number[] {
  const lens = beats.map((b) => (Number.isFinite(b.to - b.from) && b.to > b.from ? b.to - b.from : 0));
  const sum = lens.reduce((a, b) => a + b, 0);
  return sum > 0 && lens.every((l) => l > 0) ? lens.map((l) => l / sum) : beats.map(() => 1 / Math.max(1, beats.length));
}

/** "3 seconds", "1 second"; null when the shot has no length. */
export function secondsWords(b: Pick<PlanBeat, "from" | "to">): string | null {
  const s = Math.round(b.to - b.from);
  return Number.isFinite(s) && s > 0 ? `${s} ${s === 1 ? "second" : "seconds"}` : null;
}
