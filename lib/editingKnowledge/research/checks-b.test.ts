// Research B's three measured lines (./checks-b.ts): each is met only with the data it reads, not met on a cut made
// deliberately wrong, and not checkable when what it reads is missing.

import { describe, expect, it } from "vitest";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { Edl, EdlSegment } from "@/lib/studioClips/types";
import type { Soundtrack } from "@/lib/music/taste";
import type { Cut, Result, Rule } from "../techniqueChecks";
import { researchChecksB, type ToolsB } from "./checks-b";

const nc = (why: string): Rule => () => ({ status: "not_checkable", why });
const tools: ToolsB = {
  measure: (_spec, rule) => rule,
  nc,
  nope: (why) => ({ status: "not_checkable", why }),
  judge: (yes, why, measured, expected) => ({ status: yes ? "met" : "not_met", why, measured, expected }),
  PICTURE: nc("picture"), SOUND: nc("sound"), MEANING: nc("meaning"),
};
const checks = researchChecksB(tools);

const clip = (over: Partial<ClipForEdl> & { id: string }): ClipForEdl => ({ position: 0, durationSec: 60, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false, ...over });
const w = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs, confidence: 1 });
const seg = (id: string, clipId: string, a: number, b: number, extra: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "", ...extra });
const edl = (segments: EdlSegment[], extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 7, max: 60 }, segments, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra } as Edl);
const cut = (e: Edl, clips: ClipForEdl[] | null): Cut => ({ edl: e, clips, beat: null, pacing: () => { throw new Error("not read"); }, check: () => { throw new Error("not read"); }, durationSec: () => 0 });
const run = (id: string, line: string, c: Cut): Result => checks[id][line](c);

// A talking clip: "We open at seven. Coffee is fresh every morning." Then a silent B-roll clip.
const talk = clip({ id: "t", hasSpeech: true, words: [w("We", 0, 200), w("open", 250, 500), w("at", 550, 650), w("seven.", 700, 1200), w("Coffee", 1600, 2000), w("is", 2050, 2200), w("fresh", 2250, 2600), w("every", 2650, 2900), w("morning.", 2950, 3500)] });
const broll = clip({ id: "b", words: [] });
const music: Soundtrack = { trackId: "x", name: "x", path: "x", musicVolume: 0.35, originalVolume: 1 };

describe("l-cut-voice-carries-over: every voice tail ends at its sentence's end or a pause", () => {
  const L = "Every voice tail ends where the sentence it carries ends, or at a pause";
  it("met: the picture cuts at 2.2 s and the voice carries on to the end of the sentence", () => {
    const r = run("l-cut-voice-carries-over", L, cut(edl([seg("s1", "t", 0, 2.2, { voiceTail: 1.4 }), seg("s2", "b", 0, 3)]), [talk, broll]));
    expect(r.status).toBe("met");
  });
  it("not met: the tail stops inside the sentence", () => {
    const r = run("l-cut-voice-carries-over", L, cut(edl([seg("s1", "t", 0, 2.2, { voiceTail: 0.3 }), seg("s2", "b", 0, 3)]), [talk, broll]));
    expect(r.status).toBe("not_met");
  });
  it("not checkable: no tail, no clips, or a transcript without punctuation", () => {
    expect(run("l-cut-voice-carries-over", L, cut(edl([seg("s1", "t", 0, 2.2), seg("s2", "b", 0, 3)]), [talk, broll])).status).toBe("not_checkable");
    expect(run("l-cut-voice-carries-over", L, cut(edl([seg("s1", "t", 0, 2.2, { voiceTail: 1.4 }), seg("s2", "b", 0, 3)]), null)).status).toBe("not_checkable");
    const bare = clip({ id: "t", hasSpeech: true, words: talk.words!.map((x) => ({ ...x, text: x.text.replace(".", "") })) });
    expect(run("l-cut-voice-carries-over", L, cut(edl([seg("s1", "t", 0, 2.2, { voiceTail: 1.4 }), seg("s2", "b", 0, 3)]), [bare, broll])).status).toBe("not_checkable");
  });
  it("the split-edit flow reads the same line the same way", () => {
    const c = cut(edl([seg("s1", "t", 0, 2.2, { voiceTail: 0.3 }), seg("s2", "b", 0, 3)]), [talk, broll]);
    expect(run("split-edit-flow", L, c).status).toBe("not_met");
  });
});

describe("cut-to-beat-vs-action-vs-sentence: no cut inside a spoken word", () => {
  const L = "Where someone speaks, no cut falls inside a spoken word";
  const id = "cut-to-beat-vs-action-vs-sentence";
  it("met: the cuts fall in the pause between sentences", () => {
    const r = run(id, L, cut(edl([seg("s1", "t", 0, 1.4), seg("s2", "b", 0, 2), seg("s3", "t", 1.5, 3.6)]), [talk, broll]));
    expect(r.status).toBe("met");
  });
  it("not met: a cut moved onto a beat splits \"fresh\"", () => {
    const r = run(id, L, cut(edl([seg("s1", "t", 0, 2.4), seg("s2", "b", 0, 2)]), [talk, broll]));
    expect(r.status).toBe("not_met");
    expect(r.why).toContain("fresh");
  });
  it("a voice tail moves where the sound leaves the shot: the picture cut inside a word is fine when the voice runs on", () => {
    const r = run(id, L, cut(edl([seg("s1", "t", 0, 2.4, { voiceTail: 1.2 }), seg("s2", "b", 0, 2)]), [talk, broll]));
    expect(r.status).toBe("met");
  });
  it("not checkable: no clips, or no words at any join", () => {
    expect(run(id, L, cut(edl([seg("s1", "t", 0, 2.4), seg("s2", "b", 0, 2)]), null)).status).toBe("not_checkable");
    expect(run(id, L, cut(edl([seg("s1", "b", 0, 2), seg("s2", "b", 3, 5)]), [broll])).status).toBe("not_checkable");
    // A muted talking shot is not heard, so its words do not count.
    expect(run(id, L, cut(edl([seg("s1", "t", 0, 2.4, { volume: 0 }), seg("s2", "b", 0, 2)]), [talk, broll])).status).toBe("not_checkable");
  });
});

describe("mix-priority-one-lead-sound: the music sits under a voice", () => {
  const L = "Where someone is heard over music, the music is set below the clips' own level or ducks under the speech";
  const id = "mix-priority-one-lead-sound";
  const segs = [seg("s1", "t", 0, 3.6)];
  it("met: the music below the clips, or ducking on", () => {
    expect(run(id, L, cut(edl(segs, { soundtrack: music }), [talk])).status).toBe("met");
    expect(run(id, L, cut(edl(segs, { soundtrack: { ...music, musicVolume: 1, duck: true } }), [talk])).status).toBe("met");
  });
  it("not met: the music as loud as the voice, with no ducking", () => {
    expect(run(id, L, cut(edl(segs, { soundtrack: { ...music, musicVolume: 0.85, originalVolume: 0.2 } }), [talk])).status).toBe("not_met");
  });
  it("not checkable: no music, no clips, or nobody heard", () => {
    expect(run(id, L, cut(edl(segs), [talk])).status).toBe("not_checkable");
    expect(run(id, L, cut(edl(segs, { soundtrack: music }), null)).status).toBe("not_checkable");
    expect(run(id, L, cut(edl([seg("s1", "b", 0, 3)], { soundtrack: music }), [broll])).status).toBe("not_checkable");
  });
});
