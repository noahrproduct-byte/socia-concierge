// Designed moments on camera, on Noah's founder ad (2026-12-13 assessment #15: 35 s of one take with nothing on it;
// the problem list at about 4 to 8 s, the name at about 13 s, the steps at about 23 to 31 s).
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { cameraMoments, CAMERA_MAX } from "./keepWords";
import { patternPicks } from "./coverStage";
import { repairCut } from "./finishedReview";
import { sceneSound } from "./sceneFx";
import { MAX_MOMENTS, MAX_SCENES, sanitizeScenes } from "./scenes";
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
/** The model's own graphic: the cut uses graphics. */
const own = { id: "s-own", kind: "line" as const, key: "", atSec: 50, dur: 3, text: "Edited for you" };
const cut = (extra: Partial<Edl> = {}): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 30, max: 70 },
  segments: [{ id: "s1", clipId: "c1", in: 0, out: 67, role: "opener", note: "" }],
  covers: [{ id: "cover-1", clipId: "c1", start: 36, end: 67, why: "you asked not to show the notebook" }],
  scenes: [beat, own], spellings: ["SOCIA"], text: [], captions: { source: "transcript" }, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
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
    expect(cameraMoments(cut({ scenes: [beat, own, ...m] }), [CLIP])).toEqual([]);
  });
  it("none with graphics off: no graphics at all, or only SOCIA's over covered footage (sentinel, 2026-12-13)", () => {
    expect(cameraMoments(cut({ scenes: [], covers: [] }), [CLIP])).toEqual([]);
    expect(cameraMoments(cut({ scenes: [] }), [CLIP])).toEqual([]);
    expect(cameraMoments(cut({ scenes: [beat] }), [CLIP])).toEqual([]);
  });
  it("none where a graphic is already up", () => {
    const busy = Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, kind: "line" as const, key: "", atSec: i * 7 + 0.5, dur: 6, text: "Mine" }));
    expect(cameraMoments(cut({ scenes: [beat, own, ...busy] }), [CLIP])).toEqual([]);
  });
  it("the name is a reveal unless it was on screen before: a later graphic with it doesn't count", () => {
    expect(cameraMoments(cut({ scenes: [beat, { ...own, text: "SOCIA" }] }), [CLIP]).some((x) => x.kind === "line")).toBe(true);
    const before = cameraMoments(cut({ scenes: [beat, own], text: [{ id: "t", at: 1, end: 3, text: "SOCIA", role: "hook" }] as unknown as Edl["text"] }), [CLIP]);
    expect(before.some((x) => x.kind === "line")).toBe(false);
  });
  it("the cap counts moments already made, and new ids never repeat one", () => {
    const one = cameraMoments(cut({ scenes: [beat, own, { ...m[0], id: "moment-3" }, { ...m[1], id: "moment-1" }] }), [CLIP]);
    expect(one.length).toBe(1);
    expect(one[0].id).toBe("moment-4");
  });
});

describe("their own allowance (founder ad rerun, 2026-12-14: six graphics of its own, nothing in the first 35 s)", () => {
  // The rerun's shape: six graphics of the model's after the cover starts, and beats on the covered footage. Moments
  // counted against the cut's six were made, then dropped by the save while the check's note said they were added.
  const own = Array.from({ length: MAX_SCENES }, (_, i) => ({ id: `g${i + 1}`, kind: "line" as const, key: "", atSec: 37 + i * 4, dur: 2.5, text: `Graphic ${i + 1}` }));
  const beats = [40, 48, 56, 62].map((t, i) => ({ ...beat, id: `beat-${i + 1}`, atSec: t, dur: 1.5 }));
  const full = cut({ scenes: [...own, ...beats] });
  const made = cameraMoments(full, [CLIP]);
  it("made on a cut whose six graphics are taken, all before the cover", () => {
    expect(made.length).toBeGreaterThan(0);
    expect(made.length).toBeLessThanOrEqual(MAX_MOMENTS);
    for (const x of made) { expect(x.camera).toBe(true); expect(startOf(x) + x.dur).toBeLessThan(36); }
  });
  it("every one survives the save, renumbered, and the cut's own six and the beats stay", () => {
    const saved = sanitizeScenes([...own, ...beats, ...made], new Set(["c1"])) ?? [];
    expect(saved.filter((x) => x.camera).length).toBe(made.length);
    expect(saved.filter((x) => !x.camera && !x.beat).length).toBe(MAX_SCENES);
    expect(saved.filter((x) => x.beat).length).toBe(beats.length);
    // After the save they are g-numbered: the flag, not the id, keeps them from being made again.
    expect(saved.some((x) => x.id.startsWith("moment-"))).toBe(false);
    expect(cameraMoments({ ...full, scenes: saved }, [CLIP])).toEqual([]);
  });
  it("the save keeps three at most, and never a seventh graphic of the cut's own", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ id: `x${i}`, kind: "line" as const, key: "", atSec: 2 + i * 5, dur: 1.8, text: "SOCIA", camera: true as const }));
    const saved = sanitizeScenes([...own, { ...own[0], id: "g7" }, ...many], new Set(["c1"])) ?? [];
    expect(saved.filter((x) => x.camera).length).toBe(MAX_MOMENTS);
    expect(saved.filter((x) => !x.camera && !x.beat).length).toBe(MAX_SCENES);
  });
});

describe("the pair pattern", () => {
  const w = (t: string, i: number) => ({ text: t, at: i * 0.3, key: `k${i}` });
  const said = (s: string) => s.split(" ").map(w);
  it("two phrases opening on the same word, joined by nor or or", () => {
    const p = patternPicks(said("we never had the time to plan, nor the budget to shoot. Then"));
    expect(p[0].scene.items?.map((x) => x.text)).toEqual(["Time to plan", "Budget to shoot"]);
  });
  it("not a plain either/or or a question (sentinel, 2026-12-13)", () => {
    for (const t of ["Do you want the red one, or the blue one? Then", "Is it the end, or the beginning? Then", "You can take the train, or the bus. Then", "Is that your dog, or your cat? Then"]) expect(patternPicks(said(t))).toEqual([]);
  });
  it("not when the second phrase opens on another word, or without a mark before it", () => {
    expect(patternPicks(said("we had the time to plan, or we could shoot. Then"))).toEqual([]);
    expect(patternPicks(said("the time to plan or the budget to shoot. Then"))).toEqual([]);
  });
});

describe("the finished check", () => {
  it("adds the moments and says so without claiming where they sit; the person's sound setting is left as it is", () => {
    const r = repairCut(cut(), [{ id: "c1", position: 0, durationSec: 67.6, words: WORDS }], { moments: true });
    expect((r.edl.scenes ?? []).filter((x) => x.id.startsWith("moment-")).length).toBe(3);
    expect(r.edl.scenesSound).toBeUndefined();
    expect(r.fixed).toContain("3 graphics on camera where a list, a figure or the name is said");
    expect(r.fixed.join(" ")).not.toMatch(/face|sound/);
    expect(r.left.some((f) => f.id === "camera-bare")).toBe(false);
  });
  it("only where the caller places the result afterwards: the brief and rendered-review paths make none (sentinel, 2026-12-13)", () => {
    const r = repairCut(cut(), [{ id: "c1", position: 0, durationSec: 67.6, words: WORDS }]);
    expect((r.edl.scenes ?? []).some((x) => x.id.startsWith("moment-"))).toBe(false);
  });
  it("with graphic sound on, a figure ticks", () => {
    expect(sceneSound("counter", undefined).src).toBe("/editor-sfx/tick.m4a");
  });
});
