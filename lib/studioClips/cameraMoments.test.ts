// Designed moments on camera, on Noah's founder ad (2026-12-13 assessment #15: 35 s of one take with nothing on it;
// the problem list at about 4 to 8 s, the name at about 13 s, the steps at about 23 to 31 s).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { cameraMoments, CAMERA_MAX } from "./keepWords";
import { patternPicks } from "./coverStage";
import { repairCut } from "./finishedReview";
import { sceneSound } from "./sceneFx";
import type { Edl, TranscriptWord } from "./types";

const SRT = readFileSync(new URL("./__fixtures__/founder-transcript.srt", import.meta.url), "utf8");
const sec = (t: string) => { const [h, m, s] = t.replace(",", ".").split(":").map(Number); return h * 3600 + m * 60 + s; };
/** His words, each cue's words spread evenly over it (the case keeps no word timings). */
const WORDS: TranscriptWord[] = SRT.trim().split(/\n\s*\n/).flatMap((cue) => {
  const [, times, ...text] = cue.split("\n");
  const [a, b] = times.split(" --> ").map(sec);
  const ws = text.join(" ").split(/\s+/).filter(Boolean);
  const step = (b - a) / ws.length;
  return ws.map((w, i) => ({ text: w, startMs: Math.round((a + step * i) * 1000), endMs: Math.round((a + step * (i + 0.85)) * 1000), confidence: 1 }));
});
const CLIP = { id: "c1", words: WORDS, durationSec: 67.6 };
const beat = { id: "beat-1", kind: "line" as const, key: "", atSec: 40, dur: 3, text: "Edits the videos", beat: true as const };
const cut = (extra: Partial<Edl> = {}): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 30, max: 70 },
  segments: [{ id: "s1", clipId: "c1", in: 0, out: 67, role: "opener", note: "" }],
  covers: [{ id: "cover-1", clipId: "c1", start: 36, end: 67, why: "you asked not to show the notebook" }],
  scenes: [beat], spellings: ["SOCIA"], text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
  ...extra,
}) as Edl;
const startOf = (s: { atSec?: number; key?: string }) => s.atSec ?? Number(s.key!.split("@")[1]) / 1000;

describe("designed moments on camera (founder ad, 2026-12-13)", () => {
  const m = cameraMoments(cut(), [CLIP]);
  it("the problem pair, the name and the steps, each in his own words", () => {
    expect(m.map((x) => x.kind)).toEqual(["sequence", "line", "sequence"]);
    expect(m[0].items?.map((x) => x.text)).toEqual(["Time to create content", "Money to hire a social media agency"]);
    expect(m[1].text).toBe("SOCIA");
    expect(m[2].items?.map((x) => x.text)).toEqual(["What to post", "What to say", "How to film it"]);
  });
  it("cards on the picture, not the stage, all before the cover, two seconds apart at least", () => {
    for (const x of m) { expect(x.beat).toBeUndefined(); expect(x.plain).toBeUndefined(); }
    const spans = m.map((x) => [startOf(x), startOf(x) + x.dur]);
    for (const [, b] of spans) expect(b).toBeLessThan(36);
    for (let i = 1; i < spans.length; i++) expect(spans[i][0] - spans[i - 1][1]).toBeGreaterThanOrEqual(2);
    expect(m.map((x) => x.id)).toEqual(["moment-1", "moment-2", "moment-3"]);
  });
  it("never more than three in a video, and never made twice", () => {
    expect(m.length).toBeLessThanOrEqual(CAMERA_MAX);
    expect(cameraMoments(cut({ scenes: [beat, ...m] }), [CLIP])).toEqual([]);
  });
  it("none in a cut with no graphics at all (the person keeps it clean), none where a graphic is already up", () => {
    expect(cameraMoments(cut({ scenes: [], covers: [] }), [CLIP])).toEqual([]);
    const busy = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, kind: "line" as const, key: "", atSec: i * 7 + 0.5, dur: 6, text: "Mine" }));
    expect(cameraMoments(cut({ scenes: [beat, ...busy] }), [CLIP])).toEqual([]);
  });
  it("the name only the first time: shown already, it is no reveal", () => {
    const named = cameraMoments(cut({ scenes: [beat, { ...beat, id: "x", atSec: 50, text: "SOCIA" }] }), [CLIP]);
    expect(named.some((x) => x.kind === "line")).toBe(false);
  });
});

describe("the pair pattern", () => {
  const w = (t: string, i: number) => ({ text: t, at: i * 0.3, key: `k${i}` });
  const said = (s: string) => s.split(" ").map(w);
  it("two phrases opening on the same word, joined by nor or or", () => {
    const p = patternPicks(said("we never had the time to plan, nor the budget to shoot. Then"));
    expect(p[0].scene.items?.map((x) => x.text)).toEqual(["Time to plan", "Budget to shoot"]);
  });
  it("not when the second phrase opens on another word, or without a mark before it", () => {
    expect(patternPicks(said("we had the time to plan, or we could shoot. Then"))).toEqual([]);
    expect(patternPicks(said("the time to plan or the budget to shoot. Then"))).toEqual([]);
  });
});

describe("graphics SOCIA makes land with a sound", () => {
  it("the finished check adds the moments, keeps them off the face afterwards, and turns graphic sound on", () => {
    const r = repairCut(cut(), [{ id: "c1", position: 0, durationSec: 67.6, words: WORDS }]);
    expect((r.edl.scenes ?? []).filter((x) => x.id.startsWith("moment-")).length).toBe(3);
    expect(r.edl.scenesSound).toBe(true);
    expect(r.fixed.join(" | ")).toMatch(/3 graphics on camera where a list, a figure or the name is said, kept clear of the face/);
    expect(r.fixed).toContain("each new graphic lands with a short sound");
  });
  it("a figure ticks", () => {
    expect(sceneSound("counter", undefined).src).toBe("/editor-sfx/tick.m4a");
  });
});
