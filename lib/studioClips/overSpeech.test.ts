import { describe, expect, it } from "vitest";
import { cleanOver, layOver, ownWhatMoved, type OverClip } from "./overSpeech";
import { revalidateEdl } from "./edl";
import type { Edl, EdlSegment } from "./types";

const say = (text: string, from = 0, each = 0.4) => text.split(" ").map((w, i) => ({ text: w, startMs: (from + i * each) * 1000, endMs: (from + i * each + each - 0.05) * 1000, confidence: 1 }));
const TALK = "this is our kitchen and we make the dough by hand every single morning before we open the doors to everyone outside and then we bake it";
const CLIPS: OverClip[] = [{ id: "talk", durationSec: 14, words: say(TALK) }, { id: "dough", durationSec: 8, words: null }, { id: "door", durationSec: 5, words: null }];
const seg = (id: string, clipId: string, a: number, b: number, x: Partial<EdlSegment> = {}): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "", ...x });
const cut = (segments: EdlSegment[], x: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 5, max: 30 }, segments, text: [], captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...x }) as unknown as Edl;
const whole = cut([seg("s1", "talk", 0, 11.2)]);
const ask = (over: object[], e = whole) => layOver({ ...e, broll: cleanOver(over, CLIPS) }, CLIPS);

describe("footage over someone talking", () => {
  it("comes on with the words it goes with, and the talk is not cut", () => {
    const r = ask([{ clipId: "dough", in: 1, out: 4, said: "we make the dough by hand" }]);
    expect(r.broll).toHaveLength(1);
    expect(r.broll![0]).toMatchObject({ clipId: "dough", in: 1, at: 2 });
    expect(r.segments).toEqual(whole.segments);
  });
  it("goes with its words when the cut under it changes", () => {
    const r = ask([{ clipId: "dough", in: 1, out: 3, said: "we make the dough by hand" }]);
    const moved = layOver({ ...r, segments: [seg("s1", "talk", 0.5, 11.2)] }, CLIPS);
    expect(moved.broll![0].at).toBeCloseTo(1.5, 1);
  });
  it("is left out when its words are gone, when it would play over itself, over a silent shot or over the opening", () => {
    const over = (said: string, clipId = "dough") => [{ clipId, in: 0, out: 2, said }];
    expect(ask(over("words nobody ever said here")).broll).toBeUndefined();
    expect(ask(over("we make the dough", "talk")).broll).toBeUndefined();
    expect(ask(over("this is our kitchen")).broll).toBeUndefined();
    expect(ask(over("we make the dough"), cut([seg("s1", "talk", 0, 2.6), seg("s2", "door", 0, 3), seg("s3", "talk", 2.6, 11)])).broll).toBeUndefined();
  });
  it("never shows footage the person said must not be seen", () => {
    const r = layOver({ ...whole, broll: cleanOver([{ clipId: "dough", in: 1, out: 4, said: "we make the dough" }], CLIPS) }, CLIPS, (id) => id === "dough");
    expect(r.broll).toBeUndefined();
  });
  it("never overlaps, and runs on over a flash of the face between two", () => {
    const r = ask([{ clipId: "dough", in: 0, out: 2.2, said: "we make the dough by hand" }, { clipId: "door", in: 0, out: 2, said: "every single morning before" }]);
    const [a, b] = r.broll!;
    expect(a.at + a.out - a.in).toBeCloseTo(b.at, 1);
  });
  it("leaves the end to the person talking, and is bounded", () => {
    const r = ask([{ clipId: "dough", in: 0, out: 5, said: "and then we bake it" }]);
    for (const b of r.broll ?? []) expect(b.at + b.out - b.in).toBeLessThanOrEqual(11.2 - 0.79);
    expect(cleanOver([{ clipId: "dough", in: 0, out: 99, said: "x" }, { clipId: "gone", in: 0, out: 2, said: "x" }, { clipId: "dough", in: 0, out: 0.4, said: "x" }, { clipId: "dough", in: 0, out: 2, said: " " }, null, 4], CLIPS)).toMatchObject([{ out: 5 }]);
    expect(cleanOver("no", CLIPS)).toEqual([]);
  });
  it("keeps a person's own footage as it is, and its words with the rest", () => {
    const own = { id: "b1", clipId: "door", in: 0, out: 2, at: 8 };
    const r = layOver({ ...whole, broll: [own, ...cleanOver([{ clipId: "dough", in: 1, out: 3, said: "we make the dough by hand" }], CLIPS)] }, CLIPS);
    expect(r.broll).toHaveLength(2);
    expect(r.broll!.map((b) => Boolean(b.said))).toEqual([false, true]);
    expect(layOver({ ...whole, broll: [own] }, CLIPS).broll).toEqual([own]);
    expect(layOver(whole, CLIPS)).toBe(whole);
  });
  it("is the person's once they move it, and follows its words again only if they left it alone", () => {
    const stored = ask([{ clipId: "dough", in: 1, out: 3, said: "we make the dough by hand" }]), b = stored.broll![0];
    expect(ownWhatMoved({ ...stored, broll: [{ ...b }] }, stored).broll![0].said).toBeTruthy();
    expect(ownWhatMoved({ ...stored, broll: [{ ...b, at: b.at + 1 }] }, stored).broll![0]).not.toHaveProperty("said");
  });
  it("keeps its words through a save's checks, bounded", () => {
    const stored = ask([{ clipId: "dough", in: 1, out: 3, said: "we make the dough by hand" }]);
    const sent = { ...stored, broll: [{ ...stored.broll![0], said: "x".repeat(900) }] };
    const clips = CLIPS.map((c, i) => ({ ...c, position: i, silences: null, hasSpeech: Boolean(c.words) })) as unknown as Parameters<typeof revalidateEdl>[1];
    expect(revalidateEdl(sent, clips).edl.broll![0].said).toHaveLength(160);
  });
});
