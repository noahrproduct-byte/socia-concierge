// The stage over covered footage, checked on Noah's own founder ad: his words (the case's raw transcript), the part
// his edit covers, and the beats his own edit puts there (docs/video-editing/patterns/noah-founder-edit.md).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { stageBeats, type HeardWord } from "./coverStage";

const SRT = readFileSync(new URL("./__fixtures__/founder-transcript.srt", import.meta.url), "utf8");
const sec = (t: string) => { const [h, m, s] = t.replace(",", ".").split(":").map(Number); return h * 3600 + m * 60 + s; };
/** His words, each cue's words spread evenly over it (the case keeps no word timings). */
const heard: HeardWord[] = SRT.trim().split(/\n\s*\n/).flatMap((cue) => {
  const [, times, ...text] = cue.split("\n");
  const [a, b] = times.split(" --> ").map(sec);
  const ws = text.join(" ").split(/\s+/).filter(Boolean);
  return ws.map((w, i) => ({ text: w, at: Math.round((a + ((b - a) * i) / ws.length) * 100) / 100, key: `c1@${Math.round((a + ((b - a) * i) / ws.length) * 1000)}` }));
});
// His edit covers the notebook from 20 s, apart from "all in one place" back on camera at about 33 s.
const SPANS = [{ at: 20.5, end: 32.9 }, { at: 37.2, end: 67 }];
const beats = stageBeats(heard, SPANS, ["SOCIA"]);
const startOf = (b: (typeof beats)[number]) => b.atSec ?? heard.find((w) => w.key === b.key)!.at;

describe("the stage over covered footage, on Noah's founder ad", () => {
  it("\"what to post, what to say, how to film it\" comes on as his ticking list", () => {
    const list = beats.find((b) => b.kind === "sequence" && b.items?.[0].text.startsWith("What to post"));
    expect(list?.items?.map((x) => x.text)).toEqual(["What to post", "What to say", "How to film it"]);
  });
  it("\"no expensive agencies, no complicated editing software\" comes on as his NO rows", () => {
    const rows = beats.find((b) => b.kind === "sequence" && b.items?.[0].text.startsWith("No "));
    expect(rows?.items?.slice(0, 2).map((x) => x.text)).toEqual(["No expensive agencies", "No complicated editing software"]);
  });
  it("\"simpler, faster, and more affordable\" stacks", () => {
    const q = beats.find((b) => b.kind === "sequence" && b.items?.[0].text === "Simpler.");
    expect(q?.items?.map((x) => x.text)).toEqual(["Simpler.", "Faster.", "More affordable."]);
  });
  it("25% is the big figure on its own, with what it is", () => {
    const c = beats.find((b) => b.kind === "counter");
    expect(c).toMatchObject({ text: "25%", plain: true, label: "off their first month" });
  });
  it("the brand's name is its wordmark, spelled the brand's way", () => {
    expect(beats.some((b) => b.kind === "line" && b.text === "SOCIA")).toBe(true);
  });
  it("a new beat at least every 3 seconds over the covered stretches, every one marked a beat, every word on it said", () => {
    const said = new Set(heard.map((w) => w.text.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "")));
    for (const g of SPANS) {
      // A list's rows each come on with their own words: each is a new beat on screen, as his ticking checklist is.
      const starts = beats.flatMap((b) => [startOf(b), ...(b.items ?? []).map((x) => heard.find((w) => w.key === x.key)!.at)]).filter((t) => t >= g.at - 0.3 && t < g.end).sort((a, b) => a - b);
      [g.at, ...starts].forEach((t, i, all) => { if (i) expect(t - all[i - 1], `gap before ${t}`).toBeLessThanOrEqual(3.2); });
    }
    for (const b of beats) {
      expect(b.beat).toBe(true);
      for (const w of [b.text, b.label ?? "", ...(b.items ?? []).map((x) => x.text)].join(" ").split(/\s+/).map((x) => x.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "")).filter(Boolean)) {
        expect(said.has(w) || w === "socia", `"${w}" was said`).toBe(true);
      }
    }
  });
});
