import { checkCut } from "./cutCheck";
import { describe, expect, it } from "vitest";
import { heardAs, CARD_DETAIL, cardIsCurrent, cleanEndCard, editFrames, endLineSize, ENDING_MIN_SEC, joinContinuous, QUIET_ROOM_VOLUME, siteName, teachEdit, joinReordered } from "./teach";
import { denseKeyframes } from "./facts";
import { revalidateEdl, type ClipForEdl } from "./edl";
import type { Edl, EdlSegment } from "./types";

const seg = (id: string, a: number, b: number, more: Partial<Edl["segments"][number]> = {}) => ({ id, clipId: "c", in: a, out: b, role: "body" as const, note: "", ...more });
const edl = (over: Partial<Edl> = {}): Edl => ({
  version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 10, max: 20 }, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [],
  segments: [seg("s1", 1, 5.8), seg("s2", 12.4, 13.6, { sound: true, transition: "fade" }), seg("s3", 33, 34.9, { transition: "fade" })],
  ...over,
});
const clips = [{ id: "c", durationSec: 35, words: null }];
const brand = { location: "Hermitage, TN", website: "https://www.salvopizza.com/menu" };

describe("what a clip gets looked at with", () => {
  it("keeps a frame about every 1.5 seconds of a long take, not one a scene", () => {
    const t = denseKeyframes(35, [], 1.5);
    expect(t.length).toBeGreaterThanOrEqual(20);
    expect(t.length).toBeLessThanOrEqual(24);
    const gaps = t.slice(1).map((x, i) => x - t[i]);
    expect(Math.max(...gaps)).toBeLessThan(3.2);
  });
  it("still gives a short clip a few frames, and a long one no more than the cap", () => {
    expect(denseKeyframes(2, [], 1.5).length).toBeGreaterThanOrEqual(2);
    expect(denseKeyframes(600, [10, 200], 1.5).length).toBe(24);
    expect(denseKeyframes(35, [], 1.5)).toEqual([...denseKeyframes(35, [], 1.5)].sort((a, b) => a - b));
  });
  it("shows the editor frames across a clip, and at least one of every clip", () => {
    const frames = Array.from({ length: 24 }, (_, i) => ({ t: i * 1.5 }));
    const one = editFrames([{ id: "a", frames }]);
    expect(one[0].frames.length).toBe(24);
    // Four clips share 72: 18 each, so a 35 s clip is seen about every 2 s (it was every 6 s with 24).
    const four = editFrames(Array.from({ length: 4 }, (_, i) => ({ id: `f${i}`, frames: Array.from({ length: 35 }, (_, k) => ({ t: k })) })));
    expect(four.every((c) => c.frames.length === 18)).toBe(true);
    const two = editFrames([{ id: "a", frames }, { id: "b", frames: [{ t: 1 }] }], 24);
    expect(two[0].frames.length).toBe(12);
    expect(two[0].frames[11].t).toBeGreaterThan(30);
    expect(two[1].frames.length).toBe(1);
    const many = editFrames(Array.from({ length: 80 }, (_, i) => ({ id: `c${i}`, frames }))); 
    expect(many.every((c) => c.frames.length === 1)).toBe(true);
  });
  it("reads old coarse cards again, and keeps current ones", () => {
    expect(cardIsCurrent(null)).toBe(false);
    expect(cardIsCurrent({ detail: undefined })).toBe(false);
    expect(cardIsCurrent({ detail: CARD_DETAIL })).toBe(true);
  });
});

describe("the ending card", () => {
  it("takes the website from the brand settings, never the model", () => {
    const out = teachEdit(edl(), brand, clips, { location: "Nashville, Tennessee", cta: "ORDER NOW", site: "evil.example" } as never);
    expect(out.endCard).toEqual({ location: "Nashville, Tennessee", cta: "ORDER NOW", site: "salvopizza.com" });
  });
  it("names no place when the brand has none", () => {
    const out = teachEdit(edl(), { location: null, website: null }, clips, { location: "Nashville, Tennessee", cta: "ORDER NOW" });
    expect(out.endCard).toEqual({ location: "", cta: "ORDER NOW", site: "" });
  });
  it("has no card when there's no place and no ask, even with a website", () => {
    expect(teachEdit(edl(), { location: null, website: "salvopizza.com" }, clips, { location: "", cta: "" }).endCard).toBeUndefined();
    expect(teachEdit(edl(), brand, clips, null).endCard).toBeUndefined();
  });
  it("gives the last shot room, drops a typed ask and stops other text before the card", () => {
    const out = teachEdit(edl({
      segments: [seg("s1", 1, 5), seg("s2", 33, 34, { transition: "fade" })],
      text: [{ id: "t1", at: 0, end: 40, text: "when it comes out", role: "opening" }, { id: "t2", at: 4, end: 6, text: "order now", role: "cta" }],
    }), brand, clips, { location: "Nashville, Tennessee", cta: "ORDER NOW" });
    const last = out.segments[out.segments.length - 1];
    // The last shot starts earlier rather than running past where it was chosen to end (2026-11-12).
    expect(last.out).toBe(34);
    expect(last.out - last.in).toBeCloseTo(ENDING_MIN_SEC, 1);
    expect(out.text.map((t) => t.text)).toEqual(["when it comes out"]);
    expect(out.text[0].end).toBeLessThan(5);
  });
  it("is bounded, and survives the person's edits, and empty means none", () => {
    expect(cleanEndCard({ location: "  x  ", cta: "y".repeat(90), site: "" })).toEqual({ location: "x", cta: "y".repeat(24), site: "" });
    expect(cleanEndCard({ location: " ", cta: "", site: "" })).toBeNull();
    const clip: ClipForEdl = { id: "c", position: 0, durationSec: 35, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false };
    const kept = revalidateEdl(edl({ endCard: { location: "Nashville", cta: "ORDER NOW", site: "a.com" }, actionSound: true }), [clip]).edl;
    expect(kept.endCard?.cta).toBe("ORDER NOW");
    expect(kept.actionSound).toBe(true);
    expect(kept.segments[1].sound).toBe(true);
    expect(revalidateEdl(edl(), [clip]).edl.endCard).toBeUndefined();
  });
  it("reads a website the way people say it", () => {
    expect(siteName("https://www.salvopizza.com/menu?x=1")).toBe("salvopizza.com");
    expect(siteName("salvopizza.com")).toBe("salvopizza.com");
    expect(siteName("not a site")).toBe("");
    expect(siteName(null)).toBe("");
  });
  it("sizes long lines to fit the frame", () => {
    expect(endLineSize("ORDER NOW", 330, 1080)).toBeLessThanOrEqual(330);
    const long = endLineSize("NASHVILLE, TENNESSEE", 168, 1080);
    expect(long * 20 * 0.46).toBeLessThanOrEqual(1080 * 0.83);
    expect(endLineSize("ORDER NOW", 330, 540)).toBeLessThanOrEqual(165);
  });
});

describe("the action's own sound", () => {
  it("goes up front with the room low everywhere else when no one is talking", () => {
    const out = teachEdit(edl(), brand, clips, null);
    expect(out.actionSound).toBe(true);
    expect(out.segments.map((s) => s.volume)).toEqual([QUIET_ROOM_VOLUME, undefined, QUIET_ROOM_VOLUME]);
  });
  it("stays off when someone is really talking, or nothing was marked", () => {
    const words = Array.from({ length: 20 }, (_, i) => ({ startMs: 1000 + i * 200 }));
    const out = teachEdit(edl(), brand, [{ id: "c", durationSec: 35, words }], null);
    expect(out.actionSound).toBeUndefined();
    expect(out.segments.every((s) => s.sound === undefined && s.volume === undefined)).toBe(true);
    expect(teachEdit(edl({ segments: [seg("s1", 1, 5)] }), brand, clips, null).actionSound).toBeUndefined();
  });
  it("never gives a shot marked silent its sound back, where the kind of video was read", () => {
    const shots = [{ ...seg("s1", 1, 5), sound: true }, { ...seg("s2", 6, 9), volume: 0 }];
    const read = { kind: "day", carrier: "action", aim: "", why: "" } as const;
    expect(teachEdit(edl({ read, segments: shots }), brand, clips, null).segments.map((x) => x.volume)).toEqual([undefined, 0]);
    expect(teachEdit(edl({ segments: shots }), brand, clips, null).segments[1].volume).toBeGreaterThan(0);
  });
  it("stays on the shots it was marked on where the kind of video was read: the thud of a fall, in a cut where somebody also talks", () => {
    const words = Array.from({ length: 20 }, (_, i) => ({ startMs: 1000 + i * 200 }));
    const out = teachEdit(edl({ read: { kind: "day", carrier: "action", aim: "", why: "" } }), brand, [{ id: "c", durationSec: 35, words }], null);
    expect(out.actionSound).toBeUndefined();
    expect(out.segments.map((s) => [s.sound, s.volume])).toEqual([[undefined, undefined], [true, undefined], [undefined, undefined]]);
  });
});

describe("one continuous stretch stays one shot", () => {
  it("joins the near-touching pieces of a single take Noah called not smooth", () => {
    const made = [[2, 4.5], [4.7, 6.1], [6.2, 8.4], [8.8, 12.4], [12.7, 14.5], [15, 16.8], [19.8, 21], [21.2, 22.4], [22.6, 25]]
      .map(([a, b], i) => seg(`s${i + 1}`, a, b, i ? { transition: "fade" } : {}));
    const out = joinContinuous(made);
    expect(out.map((s) => [s.in, s.out])).toEqual([[2, 16.8], [19.8, 25]]);
  });
  it("keeps shots that are really apart, and dissolves only there", () => {
    const out = teachEdit(edl({ segments: [seg("s1", 1, 5.8), seg("s2", 12.4, 13.6, { transition: "fade" }), seg("s3", 14.5, 15.7, { transition: "fade" }), seg("s4", 16, 17, { transition: "fade" })] }), brand, clips, null);
    expect(out.segments.map((s) => [s.in, s.out, s.transition])).toEqual([[1, 5.8, undefined], [12.4, 13.6, "fade"], [14.5, 17, "fade"]]);
    expect(out.segments.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
  });
  it("never lets the footage run backwards between two shots", () => {
    expect(joinContinuous([seg("a", 3, 6), seg("b", 5.5, 8)]).map((s) => [s.in, s.out])).toEqual([[3, 8]]);
  });
  it("keeps the action's sound up for the whole joined shot, without a flip in the middle", () => {
    const out = joinContinuous([seg("a", 1, 3, { volume: 0.08 }), seg("b", 3.2, 5, { sound: true })]);
    expect(out).toHaveLength(1);
    expect(out[0].sound).toBe(true);
    expect(out[0].volume).toBeUndefined();
  });
  it("leaves different clips alone, however close their times", () => {
    const out = joinContinuous([seg("a", 1, 3), { ...seg("b", 3.1, 5), clipId: "other" }]);
    expect(out).toHaveLength(2);
  });
  it("keeps a shot chosen to play silent apart from the one that is heard beside it, only where the kind was read", () => {
    const two = (a?: number, b?: number) => [{ clipId: "c", in: 0, out: 4, ...(a === 0 ? { volume: 0 } : {}) }, { clipId: "c", in: 4.2, out: 9, ...(b === 0 ? { volume: 0 } : {}) }];
    expect(joinContinuous(two(0), undefined, true)).toEqual([{ clipId: "c", in: 0, out: 4.2, volume: 0 }, { clipId: "c", in: 4.2, out: 9 }]);
    expect(joinContinuous(two(undefined, 0), undefined, true)).toHaveLength(2);
    expect(joinContinuous([{ clipId: "c", in: 0, out: 4, sound: true }, { clipId: "c", in: 4.2, out: 9 }], undefined, true).map((x) => Boolean(x.sound))).toEqual([true, false]);
    expect(joinContinuous([{ clipId: "c", in: 5, out: 9, volume: 0 }, { clipId: "c", in: 3, out: 6 }], undefined, true)).toEqual([{ clipId: "c", in: 6, out: 9, volume: 0 }, { clipId: "c", in: 3, out: 6 }]);
    // The same the other way round: the silent one shows only what is new, or goes.
    expect(joinContinuous([{ clipId: "c", in: 5, out: 8 }, { clipId: "c", in: 4, out: 10, volume: 0 }], undefined, true)).toEqual([{ clipId: "c", in: 5, out: 8 }, { clipId: "c", in: 8, out: 10, volume: 0 }]);
    expect(joinContinuous([{ clipId: "c", in: 5, out: 8 }, { clipId: "c", in: 4, out: 8.3, volume: 0 }], undefined, true)).toEqual([{ clipId: "c", in: 5, out: 8 }]);
    // A word said before a pause is a short piece: it keeps its own sound, whatever the shot before it plays (eighth review).
    const piece = (b: object, to = 4.57) => [{ clipId: "c", in: 0.2, out: 4, volume: 0 }, { clipId: "c", in: 4, out: to, ...b }, { clipId: "c", in: 5.38, out: 11, ...b }];
    const heard = (x: { in: number; out: number; volume?: number; sound?: boolean }[]) => x.map((s) => [s.in, s.out, heardAs(s)]);
    expect(heard(joinContinuous(piece({}), undefined, true))).toEqual([[0.2, 4, "off"], [4, 4.57, "normal"], [5.38, 11, "normal"]]);
    expect(heard(joinContinuous(piece({ sound: true }), undefined, true))).toEqual([[0.2, 4, "off"], [4, 4.57, "action"], [5.38, 11, "action"]]);
    // Too short to stand alone: it goes with the rest of its own shot. With nothing like it after, it starts a moment sooner:
    // what is said in it is heard, never lost in the silent part (tenth review). The same after a silent sliver.
    expect(heard(joinContinuous(piece({}, 4.3), undefined, true))).toEqual([[0.2, 4, "off"], [4, 11, "normal"]]);
    expect(heard(joinContinuous(piece({ sound: true }, 4.3).slice(0, 2), undefined, true))).toEqual([[0.2, 3.8, "off"], [3.8, 4.3, "action"]]);
    expect(heard(joinContinuous([{ clipId: "c", in: 0, out: 0.49, volume: 0 }, { clipId: "c", in: 0.49, out: 0.92 }], undefined, true))).toEqual([[0.42, 0.92, "normal"]]);
    // Whatever the decimals, the piece is long enough to be a shot (eleventh review: 8.37 - 7.87 is a hair under half a second).
    const last = joinContinuous([{ clipId: "c", in: 2.37, out: 7.97, volume: 0 }, { clipId: "c", in: 7.97, out: 8.37 }], undefined, true)[1];
    expect(last.out - last.in).toBeGreaterThanOrEqual(0.5);
    // What it was given is left as it was, so whoever asked can see what changed.
    const given = [{ clipId: "c", in: 2, out: 6, volume: 0 }, { clipId: "c", in: 4.5, out: 12 }], kept = structuredClone(given);
    expect(heard(joinContinuous(given, undefined, true))).toEqual([[2, 4.5, "off"], [4.5, 12, "normal"]]);
    expect(given).toEqual(kept);
    // A cut inside a word, moved off it on both sides (ninth review): the word stays with the shot that is heard, either way round.
    const pair = (a: object, b: object, to: number) => [{ clipId: "c", in: 0.1, out: 3.5, ...a }, { clipId: "c", in: 3, out: to, ...b }], off = { volume: 0 };
    expect(heard(joinContinuous(pair({}, off, 3.9), undefined, true))).toEqual([[0.1, 3.5, "normal"]]);
    expect(heard(joinContinuous(pair({}, off, 6), undefined, true))).toEqual([[0.1, 3.5, "normal"], [3.5, 6, "off"]]);
    expect(heard(joinContinuous(pair(off, {}, 6), undefined, true))).toEqual([[0.1, 3, "off"], [3, 6, "normal"]]);
    // Two that overlap: the first ends where the second starts.
    expect(heard(joinContinuous([{ clipId: "c", in: 0, out: 4, volume: 0 }, { clipId: "c", in: 3, out: 4.2 }], undefined, true))).toEqual([[0, 3, "off"], [3, 4.2, "normal"]]);
    expect(heard(joinContinuous([{ clipId: "c", in: 0.64, out: 1.95, sound: true }, { clipId: "c", in: 1.24, out: 2.33 }], undefined, true))).toEqual([[0.64, 1.24, "action"], [1.24, 2.33, "normal"]]);
    // Kept apart on purpose, so the check of the cut never calls it a stutter.
    const e = (read: object | undefined) => ({ ...edl({ read } as never), segments: [{ id: "s1", clipId: "c", in: 0, out: 4.2, role: "opener", note: "", volume: 0 }, { id: "s2", clipId: "c", in: 4.2, out: 9, role: "ending", note: "" }] }) as never;
    const stutters = (x: never) => checkCut(x, [{ id: "c", position: 0, durationSec: 20, words: null }] as never).findings.filter((f) => f.id === "stutter").length;
    expect([stutters(e({ kind: "day", carrier: "action", aim: "", why: "" })), stutters(e(undefined))]).toEqual([0, 1]);
    // Nor two that play straight on with the same sound, as when a person mutes the second one.
    const muted = (read?: object) => ({ ...(e(read) as Edl), segments: (e(read) as Edl).segments.map((x) => ({ ...x, volume: 0 })) }) as never;
    expect([stutters(muted({ kind: "day", carrier: "action", aim: "", why: "" })), stutters(muted())]).toEqual([0, 1]);
    expect([joinContinuous(two(0, 0), undefined, true).length, joinContinuous(two(), undefined, true).length, joinContinuous(two(0)).length]).toEqual([1, 1, 1]);
  });
});

describe("shots put in another order (joinReordered)", () => {
  const seg = (id: string, clipId: string, a: number, b: number, more: object = {}) => ({ id, clipId, in: a, out: b, role: "body" as const, note: "", ...more });
  const clips = new Map(["a", "b"].map((id, position) => [id, { id, position, durationSec: 20, words: null, silences: null, hasSpeech: false, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, sceneCuts: null } as never]));
  const spans = (list: ReturnType<typeof seg>[]) => joinReordered(list, clips).map((s) => `${s.clipId}${s.in}-${s.out}`);
  it("plays two that now sit side by side in one take through as one shot", () => {
    expect(spans([seg("1", "b", 0, 2), seg("2", "a", 1, 4.1), seg("3", "a", 4, 8)])).toEqual(["b0-2", "a1-8"]);
    expect(spans([seg("1", "a", 1, 4), seg("2", "a", 5, 8)])).toEqual(["a1-8"]);
  });
  it("leaves apart what is apart on purpose", () => {
    // A silent one beside one that is heard, two far apart, an earlier moment after a later one, and the opening tease.
    for (const list of [[seg("1", "a", 1, 4, { volume: 0 }), seg("2", "a", 4, 8)], [seg("1", "a", 1, 4), seg("2", "a", 9, 12)], [seg("1", "a", 5, 8), seg("2", "a", 1, 5)], [seg("9-tease", "a", 1, 2.5), seg("2", "a", 2.5, 6)]]) expect(joinReordered(list, clips)).toEqual(list);
  });
  it("never turns a spoken part down to the level of the quiet one beside it", () => {
    const at = (list: ReturnType<typeof seg>[]) => joinReordered(list, clips).map((s) => `${s.in}-${s.out}@${s.volume ?? 1}`);
    expect(at([seg("1", "a", 1, 4.5, { volume: 0.08 }), seg("2", "a", 5.8, 9.8)])).toEqual(["1-5.8@0.08", "5.8-9.8@1"]);
    expect(at([seg("1", "a", 1, 4.5), seg("2", "a", 5.8, 9.8, { volume: 0.3 })])).toEqual(["1-5.8@1", "5.8-9.8@0.3"]);
    // Where they overlap the louder one has it, and one too short to stand alone is joined at the louder level.
    expect(at([seg("1", "a", 1, 5), seg("2", "a", 4, 8, { volume: 0.3 })])).toEqual(["1-5@1", "5-8@0.3"]);
    expect(at([seg("1", "a", 1, 5, { volume: 0.3 }), seg("2", "a", 4, 8)])).toEqual(["1-4@0.3", "4-8@1"]);
    expect(at([seg("1", "a", 1, 1.4, { volume: 0.08 }), seg("2", "a", 1.4, 8)])).toEqual(["1-8@1"]);
    // The same in the repairs of a cut whose kind was read; without that nothing changes.
    const two: EdlSegment[] = [seg("1", "a", 1, 4.5, { volume: 0.08 }), seg("2", "a", 4.6, 9.8)];
    expect(joinContinuous(two.map((s) => ({ ...s })), undefined, true).map((s) => `${s.in}-${s.out}@${s.volume ?? 1}`)).toEqual(["1-4.6@0.08", "4.6-9.8@1"]);
    expect(joinContinuous(two.map((s) => ({ ...s }))).map((s) => `${s.in}-${s.out}@${s.volume ?? 1}`)).toEqual(["1-9.8@0.08"]);
    // Two silent parts, one of them for its action sound, stay silent once joined.
    const mute: EdlSegment[] = [seg("1", "a", 1, 4, { volume: 0 }), seg("2", "a", 4, 8, { volume: 0, sound: true })];
    expect(joinContinuous(mute.map((s) => ({ ...s })), undefined, true).map((s) => `${s.in}-${s.out}@${s.volume ?? 1}`)).toEqual(["1-8@0"]);
  });
});
