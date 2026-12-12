import { describe, expect, it } from "vitest";
import { moodsIn, pickByMood, trackMoods } from "@/lib/music/mood";
import { applyOps, opSchema } from "./instruct";
import { revalidateEdl } from "./edl";
import { addClip, ensureLayer, headroomAt, MIX_CEILING } from "./audioMix";
import { cutEvents } from "./audioOps";
import { captionsForEdl } from "./timeline";
import type { Edl } from "./types";

const words = (list: [string, number][]) => list.map(([text, s]) => ({ text, startMs: s * 1000, endMs: s * 1000 + 400, confidence: 0.95 }));
function cut(): Edl {
  return {
    version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 30 },
    segments: [
      { id: "s1", clipId: "c1", in: 2, out: 6, role: "opener", note: "" },
      { id: "s2", clipId: "c2", in: 0, out: 4, role: "body", note: "", motion: { speed: { rate: 2, rampSec: 0 } } } as Edl["segments"][number],
    ],
    text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
    soundtrack: { trackId: "m1", name: "Main", path: "o/music/m1.m4a", musicVolume: 0.6, originalVolume: 1 },
  };
}
const CLIPS = [
  { id: "c1", position: 0, durationSec: 10, words: words([["this", 1], ["is", 3], ["fresh", 3.5], ["dough", 4]]), moments: [{ start: 4.5, end: 5.5, label: "the dough toss" }, { start: 8, end: 9, label: "the box closing" }] },
  { id: "c2", position: 1, durationSec: 6, words: [], moments: [{ start: 2, end: 3, label: "the cheese pull" }] },
];
const ops = (list: unknown[]) => list.map((o) => opSchema.parse(o));
const PLAYLIST = [{ id: "m1", name: "Main", path: "o/music/m1.m4a" }, { id: "a1", name: "AI music: calm and warm", path: "o/music/a1.m4a" }, { id: "a2", name: "Summer party", path: "o/music/a2.m4a" }];

describe("music by mood", () => {
  it("reads the mood from the person's words and a song's name, never guesses one", () => {
    expect(moodsIn("something calmer and more chill")).toEqual(["calm"]);
    // People ask for more of a mood: comparatives and adverbs count, words that only contain one don't.
    expect(["calmer", "happier", "darker", "gentler", "funnier", "softly"].map((w) => moodsIn(w)[0])).toEqual(["calm", "upbeat", "dark", "calm", "playful", "calm"]);
    expect(moodsIn("breakfast")).toEqual([]);
    expect(pickByMood([{ id: "a", name: "Chill evening" }], "calmer")?.track.id).toBe("a");
    expect(trackMoods({ name: "AI music: upbeat and energetic" })).toEqual(["upbeat"]);
    expect(trackMoods({ name: "Track 03" })).toEqual([]);
    expect(trackMoods({ name: "Track 03", profile: { mood: "upbeat" } })).toEqual(["upbeat"]);
    expect(trackMoods({ name: "Track 03" })).toEqual([]);
    expect(pickByMood(PLAYLIST, "calm")?.track.id).toBe("a1");
    expect(pickByMood(PLAYLIST, "upbeat")?.track.id).toBe("a2");
    expect(pickByMood(PLAYLIST, "dramatic")).toBeNull();
    expect(pickByMood(PLAYLIST, "calm", new Set(["a1"]))).toBeNull();
  });

  it("Tell SOCIA picks a song by mood, or says none is known to fit and adds nothing", () => {
    const r = applyOps(cut(), ops([{ op: "music_add", mood: "calm", atSec: 2 }]), CLIPS, { playlist: PLAYLIST });
    expect(r.edl.audioMix!.clips.map((c) => c.src.kind === "track" && c.src.trackId)).toEqual(["a1"]);
    expect(r.done.join(" ")).toMatch(/picked "AI music: calm and warm" for calm from its name/);
    const none = applyOps(cut(), ops([{ op: "music_add", mood: "dramatic", atSec: 2 }]), CLIPS, { playlist: PLAYLIST });
    expect(none.edl.audioMix).toBeUndefined();
    expect(none.skipped.join(" ")).toMatch(/no song in your playlist is known to be dramatic/);
  });
});

describe("sounds on what is said and what happens", () => {
  it("a word places the sound where it is said in the cut, through the shot's trim", () => {
    // "fresh" is said at 3.5 s of clip 1; the first shot starts at clip time 2, so 1.5 s into the video.
    const r = applyOps(cut(), ops([{ op: "sfx_add", sound: "ding", at: { kind: "word", text: "fresh" } }]), CLIPS);
    const c = r.edl.audioMix!.clips[0];
    expect(c.at + 0).toBeGreaterThanOrEqual(1.3);
    expect(c.at).toBeLessThanOrEqual(1.5);
    expect(r.done[0]).toMatch(/when "fresh" is said/);
  });

  it("a footage moment places the sound on the action, through the shot's speed; a moment cut out is refused", () => {
    // The cheese pull is at 2 s of clip 2; that shot starts at 4 s and plays at double speed: 4 + 2 / 2 = 5 s.
    const r = applyOps(cut(), ops([{ op: "sfx_add", sound: "whoosh", at: { kind: "moment", text: "cheese pull" } }]), CLIPS);
    const c = r.edl.audioMix!.clips[0];
    expect(c.at + 0.2).toBeGreaterThan(4.7);
    expect(c.at).toBeLessThanOrEqual(5);
    // The box closing (8 to 9 s of clip 1) is not in the cut.
    const gone = applyOps(cut(), ops([{ op: "sfx_add", sound: "pop", at: { kind: "moment", text: "box closing" } }]), CLIPS);
    expect(gone.edl.audioMix).toBeUndefined();
    expect(gone.skipped[0]).toMatch(/didn't see "box closing" in the shots this cut uses/);
    const unsaid = applyOps(cut(), ops([{ op: "sfx_add", sound: "ding", at: { kind: "word", text: "pizza" } }]), CLIPS);
    expect(unsaid.skipped[0]).toMatch(/"pizza" isn't said in this cut/);
  });

  it("an audio request never remakes the video, even if a remake comes with it", () => {
    const before = cut();
    // Sound requests usually name a moment ("at the logo"), so no reading of the words can tell them from a remake.
    for (const r of [{ op: "regenerate", directive: "asked", ask: "add a whoosh at the logo" }, { op: "regenerate", directive: "asked", ask: "make it punchier" }, { op: "regenerate", directive: "shorter" }].map((rg) => applyOps(before, ops([{ op: "sfx_add", sound: "whoosh", atSec: 1 }, rg]), CLIPS))) {
      expect(r.regenerate ?? null).toBeNull();
      expect(r.edl.segments).toEqual(before.segments);
      expect(r.edl.audioMix?.clips.length).toBe(1);
      expect(r.skipped.join(" ")).toMatch(/wasn't made again in the same step as a sound change; (ask for "shorter"|if you also wanted the shots or text changed)/);
    }
  });

  it("anchors follow where a cut really plays: soft joins overlap, so later words come earlier than the sum of lengths", () => {
    // Five 3 s shots joined by fades, a word 1 s into each: the same times the captions use.
    const clips = [{ id: "c1", position: 1, durationSec: 4, words: [{ text: "fresh", startMs: 1000, endMs: 1300, confidence: 0.99 }], moments: [] }];
    const e = { ...cut(), segments: Array.from({ length: 5 }, (_, i) => ({ id: `s${i}`, clipId: "c1", in: 0, out: 3, role: "body" as const, note: "", ...(i ? { transition: "fade" as const } : {}) })) } as Edl;
    const ev = cutEvents(e, clips);
    const caps = captionsForEdl(e, { c1: clips[0].words }).map((c) => Math.round(c.startMs / 100) / 10);
    expect(ev.spoken!.map((w) => w.t)).toEqual(caps);
    expect(ev.spoken!.at(-1)!.t).toBeLessThan(12.5);
  });
});

describe("audio edits survive saving and reopening", () => {
  it("the mix comes back from the server's check of a saved cut as it was sent", () => {
    const e = applyOps(cut(), ops([{ op: "sfx_add", sound: "whoosh", atSec: 1 }, { op: "music_add", atSec: 2, track: "Summer party" }, { op: "original_audio", level: 0.4 }]), CLIPS, { playlist: PLAYLIST }).edl;
    const reopened = revalidateEdl(JSON.parse(JSON.stringify(e)), CLIPS.map((c) => ({ id: c.id, position: c.position, durationSec: c.durationSec, words: c.words }) as unknown as import("./edl").ClipForEdl)).edl;
    expect(reopened.audioMix).toEqual(e.audioMix);
  });
});

describe("headroom follows the moment", () => {
  it("a sound is turned down only where the soundtrack and a voiceover line fill the mix", () => {
    const { mix: m0, layer } = ensureLayer(undefined, "sfx");
    let mix = addClip(m0, { layer: layer!.id, src: { kind: "sfx", id: "boom" }, at: 0.95, volume: 1 }, 10).mix;
    mix = addClip(mix, { layer: layer!.id, src: { kind: "sfx", id: "boom" }, at: 4.95, volume: 1 }, 10).mix;
    const base = (t: number) => 0.6 + (t >= 4 && t < 6 ? 1 : 0);
    expect(headroomAt(mix, 1, base(1))).toBe(1);
    expect(headroomAt(mix, 5, base(5))).toBeCloseTo(MIX_CEILING / 2.6);
  });
});
