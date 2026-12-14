import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { clearOfLines, clearOfShown, shownWords } from "./captionClear";
import { captionPages, clearOfText, type CaptionPageSpan } from "./timeline";
import type { Edl, TranscriptWord } from "./types";

const page = (from: number, frames: number): CaptionPageSpan => ({ page: { text: "x", startMs: (from / 30) * 1000, durationMs: (frames / 30) * 1000, tokens: [] }, from, durationInFrames: frames, key: `p@${from}` }) as unknown as CaptionPageSpan;
const line = (at: number, end: number) => ({ id: `t${at}`, at, end, text: "A line", role: "mid" as const });

describe("captions stay on for every word said, unless a designed line or the ending is up", () => {
  it("a quickly said word keeps its caption (the old rule dropped every page under 0.3 s)", () => {
    const quick = [page(0, 6), page(6, 7), page(13, 7)];
    // With a designed line elsewhere in the video (with none, the old rule never ran).
    expect(clearOfLines(quick, { text: [line(10, 11)] }, 30)).toEqual(quick);
    expect(clearOfText(quick, { text: [line(10, 11)] }, 30)).toEqual([]);
  });
  it("a page that starts under a line or the ending card is left out; one cut to a sliver by it too", () => {
    const out = clearOfLines([page(0, 30), page(85, 30), page(95, 20), page(150, 30)], { text: [line(3, 4)] }, 30, 160);
    // 0 runs into the line at 90 frames? No: it ends at 30. 85 is cut to 5 frames by the line at 90: dropped.
    // 95 starts under the line (90 to 120): dropped. 150 is cut by the card at 160 to 10 frames: kept.
    expect(out.map((p) => [p.from, p.durationInFrames])).toEqual([[0, 30], [150, 10]]);
  });
});

// Noah's founder ad, one word at a time (the "pop" captions the 2026-12-13 run used), words spread over each line said.
const SRT = readFileSync(new URL("./__fixtures__/founder-transcript.srt", import.meta.url), "utf8");
const sec = (t: string) => { const [h, m, s] = t.replace(",", ".").split(":").map(Number); return h * 3600 + m * 60 + s; };
const W: TranscriptWord[] = SRT.trim().split(/\n\s*\n/).flatMap((cue) => {
  const [, times, ...text] = cue.split("\n");
  const [a, b] = times.split(" --> ").map(sec);
  const ws = text.join(" ").split(/\s+/).filter(Boolean);
  return ws.map((w, i) => { const at = a + ((b - a) * i) / ws.length; return { text: w, startMs: Math.round(at * 1000), endMs: Math.round((at + ((b - a) / ws.length) * 0.9) * 1000), confidence: 1 }; });
});
const seg = (id: string, a: number, b: number) => ({ id, clipId: "c1", in: a, out: b, role: "body" as const, note: "" });
const edl = {
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 60, max: 68 }, captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
  segments: [seg("s1", 0.27, 10.4), seg("s2", 12, 18.8), seg("s3", 19.9, 35.2), seg("s4", 37.1, 49.07), seg("s5", 49.49, 67.23)],
  text: [line(18.43, 19.68), line(19.63, 25.23), line(26.96, 30.43), line(35.53, 40.13)],
} as unknown as Edl;

describe("the founder ad keeps its captions to the end (2026-12-13 run: none from 44.7 s, and no ask)", () => {
  const all = captionPages(edl, { c1: W }, 30, 0, 1);
  const end = 61.9 * 30;
  const shown = clearOfLines(all, edl, 30, end - 51 + 9);
  it("every page is drawn but one under a designed line or the ending, or cut to a sliver by one", () => {
    const starts = [...edl.text.map((t) => Math.round(t.at * 30)), end - 42];
    const hidden = all.filter((p) => !shown.some((q) => q.key === p.key));
    for (const p of hidden) {
      const under = edl.text.some((t) => p.from >= Math.round(t.at * 30) && p.from < Math.round(t.end * 30)) || p.from >= end - 42;
      const sliver = starts.some((b) => b > p.from && b - p.from < 9);
      expect(under || sliver, `"${p.page.text}" at ${(p.from / 30).toFixed(2)} s`).toBe(true);
    }
    // The old rule drew far fewer.
    expect(clearOfText(all, edl, 30, end - 42).length).toBeLessThan(shown.length - 40);
  });
  it("no second of speech after the last designed line goes without a caption until the ending card", () => {
    for (let f = Math.round(40.2 * 30); f < end - 51; f += 30) {
      const said = all.some((p) => f >= p.from && f < p.from + p.durationInFrames);
      if (said) expect(shown.some((p) => f >= p.from && f < p.from + p.durationInFrames), `a caption at ${(f / 30).toFixed(1)} s`).toBe(true);
    }
  });
  it("the ask to comment is captioned as it is said", () => {
    expect(shown.some((p) => /comment/i.test(p.page.text))).toBe(true);
  });
});

describe("a caption a graphic already shows is left out (founder ad, 2026-12-13: \"AGENCIES,\" under \"Expensive agencies\")", () => {
  const p = (from: number, text: string): CaptionPageSpan => ({ page: { text, startMs: (from / 30) * 1000, durationMs: 300, tokens: [] }, from, durationInFrames: 9, key: `k${from}` });
  const g = { from: 100, to: 200, text: "No expensive agencies No complicated editing software" };
  it("hidden while the graphic shows every one of its words; kept when it says something else or the graphic is gone", () => {
    const out = clearOfShown([p(110, " AGENCIES,"), p(120, " no complicated"), p(130, " we're"), p(210, " agencies")], [g]);
    expect(out.map((x) => x.from)).toEqual([130, 210]);
  });
  it("small words said under a graphic that has them are never a repeat (sentinel, 2026-12-13)", () => {
    const built = { from: 0, to: 300, text: "Built for you" };
    const out = clearOfShown([p(10, " YOU"), p(20, " GET"), p(30, " FOR"), p(40, " to the"), p(50, " BUILT")], [built]);
    expect(out.map((x) => x.from)).toEqual([10, 20, 30, 40]);
  });
  it("an effect's words count: its text and its lines (founder ad rerun, 2026-12-14: the card pair at 37 s)", () => {
    const pair = { kind: "effect", fx: "cards", text: "Expensive agencies", lines: ["SOCIA"] };
    expect(shownWords(pair)).toBe("Expensive agencies SOCIA");
    const out = clearOfShown([p(110, " EXPENSIVE"), p(120, " AGENCIES,"), p(130, " COMPLICATED")], [{ from: 100, to: 200, text: shownWords(pair) }]);
    expect(out.map((x) => x.from)).toEqual([130]);
    expect(shownWords({ text: "", label: "Saved", items: [{ text: "Time" }], motion: { layers: [{ type: "text", text: "Faster" }, { type: "shape" }] } })).toBe("Saved Time Faster");
  });
  it("nothing on screen: every caption stays", () => {
    const pages = [p(0, " hi")];
    expect(clearOfShown(pages, [])).toBe(pages);
  });
});
