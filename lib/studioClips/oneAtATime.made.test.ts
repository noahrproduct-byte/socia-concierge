import { describe, expect, it } from "vitest";
import { TEXT_PRESETS, isTextPresetId } from "@/lib/textPresets";
import type { AccountContext } from "./analysis";
import type { ClipForEdl, RawEdl } from "./edl";
import { shaped } from "./server";
import type { EdlText } from "./types";

// One line at a time in each place, on the cut as SOCIA finishes it (sentinel round 1, 2026-12-23): the pacing gives
// each line its reading time without looking at the next line, so lines that did not meet when the cut was validated
// were drawn on top of each other in the finished cut.

const clip = (id: string, position: number): ClipForEdl => ({ id, position, durationSec: 6, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false } as ClipForEdl);
const clips = [clip("c1", 0), clip("c2", 1), clip("c3", 2), clip("c4", 3)];
const acct: AccountContext = { niche: null, location: null, goals: null, brand: null };
const raw = (text: RawEdl["text"]): RawEdl => ({
  targetSec: { min: 10, max: 20 },
  segments: [{ clipId: "c1", in: 0, out: 3, role: "opener" }, { clipId: "c2", in: 0, out: 3, role: "body" }, { clipId: "c3", in: 0, out: 3, role: "body" }, { clipId: "c4", in: 0, out: 3, role: "ending" }],
  text, enhance: [], cta: null, music: null, caption: "Come in.", notes: [],
});
const place = (t: EdlText) => t.slot ?? (isTextPresetId(t.presetId) ? TEXT_PRESETS[t.presetId].slot : "top");
/** Pairs of lines on screen together in the same place. */
const pairs = (ls: EdlText[]) => ls.flatMap((a, i) => ls.slice(i + 1).filter((b) => place(a) === place(b) && Math.min(a.end, b.end) - Math.max(a.at, b.at) > 0.005).map((b) => [a, b] as const));
const clashes = (ls: EdlText[]) => pairs(ls).map(([a, b]) => `${a.text} [${a.at}, ${a.end}] over ${b.text} [${b.at}, ${b.end}]`);

const HOOK = "If you're in Nashville this Christmas, stop scrolling. We have a gift for you.";

describe("a cut SOCIA makes has one line at a time in each place", () => {
  it("the long hook and the line after it (were both at the top for 1.15 s)", () => {
    const edl = shaped(raw([{ at: 0, end: 3, text: HOOK, role: "opening" }, { at: 2, end: 5, text: "Every guest gets a special holiday surprise", role: "middle" }]), clips, acct, null, "process", null);
    expect(edl.text.map((t) => t.text)).toEqual([HOOK, "Every guest gets a special holiday surprise"]);
    expect(clashes(edl.text)).toEqual([]);
    for (const t of edl.text) expect(t.end - t.at, t.text).toBeGreaterThanOrEqual(0.5);
  });
  it("three lines that never met when the model timed them", () => {
    const edl = shaped(raw([
      { at: 0, end: 2.5, text: HOOK, role: "opening" },
      { at: 2.5, end: 4, text: "Every guest gets a special holiday surprise", role: "middle" },
      { at: 4, end: 7, text: "Call today to place your holiday order", role: "middle" },
    ]), clips, acct, null, "process", null);
    expect(edl.text).toHaveLength(3);
    expect(clashes(edl.text)).toEqual([]);
  });
  it("many timings of four lines: none left together in one place, every line and its words kept", () => {
    const words = [HOOK, "Every guest gets a special holiday surprise", "Call today to place your holiday order", "Open every day from 7am"];
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let run = 0; run < 60; run++) {
      const text = words.map((w, i) => { const at = Math.round(rnd() * 90) / 10; return { at, end: Math.round((at + 1 + rnd() * 3) * 10) / 10, text: w, role: i === 0 ? "opening" as const : "middle" as const }; });
      const edl = shaped(raw(text), clips, acct, null, "process", null);
      // Left alone by design: two lines whose time together is under a second (oneAtATime.ts).
      const left = pairs(edl.text).filter(([a, b]) => Math.max(a.end, b.end) - Math.min(a.at, b.at) >= 1).map(([a, b]) => `${a.text} [${a.at}, ${a.end}] over ${b.text} [${b.at}, ${b.end}]`);
      expect(left, `run ${run}: ${JSON.stringify(text.map((t) => [t.at, t.end]))}`).toEqual([]);
      for (const t of edl.text) expect(words).toContain(t.text);
    }
  });
});
