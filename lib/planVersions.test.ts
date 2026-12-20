import { describe, expect, it } from "vitest";
import { addVersions, buildVersion, canMakeVersions, cannotVersion, freeDays, openingShots, overlap, readVersions, refuseVersions, versionsTask, versionsToWrite, type VersionSource } from "./planVersions";
import { sanitizePlanItems, type PlanItem } from "./planItems";
import type { ExperimentDimension } from "./strategy";

const source: VersionSource = {
  title: "Why your espresso is sour", hook: "Is your espresso sour?", concept: "The grind decides how long water stays in the coffee, and that decides the taste.",
  direction: "At the bar, phone on a stand.", editing: "Hard cuts.",
  beats: [
    { label: "The problem", from: 0, to: 5, show: "You sip an espresso and wince", say: "Is your espresso sour?" },
    { label: "The cause", from: 5, to: 10, show: "Coarse grounds poured next to fine ones", say: "The grind is too coarse." },
    { label: "The fix", from: 10, to: 16, show: "The grinder dial turned two clicks", say: "Two clicks finer." },
    { label: "The result", from: 16, to: 20, show: "A slow honey coloured shot running", say: "Taste it now." },
  ],
};
const B = { key: "b" as const, label: "Version two", does: "The other way" };
const shot = (show: string, secs: number, keep = 0) => ({ label: "Shot", seconds: secs, show, say: "", keep });
const opening = shot("A full cup emptied into the sink, close up", 5);
const make = (d: ExperimentDimension, o: object) => buildVersion({ title: "One coffee in three", hook: "I throw away one coffee in three.", concept: "Three milks poured in one cup", direction: "Film the sink from above.", editing: "", ...o }, source, d, B)!;
const refused = (d: ExperimentDimension, o: object) => refuseVersions(source, "Version one", [make(d, o)], d);

describe("creative versions of one post", () => {
  it("a hook version has its own opening, and every later shot is the original's, whatever the model said", () => {
    expect(openingShots(source.beats)).toBe(1);
    const v = make("hook", { beats: [opening, shot("ignored", 9, 3)] });
    expect(v.beats.map((b) => [b.keep, b.from, b.to])).toEqual([[0, 0, 5], [2, 5, 10], [3, 10, 16], [4, 16, 20]]);
    expect(v.beats.slice(1).map((b) => [b.show, b.say])).toEqual(source.beats.slice(1).map((b) => [b.show, b.say]));
    expect([v.concept, v.editing]).toEqual([source.concept, source.editing]);
    // The filming notes are the version's own, never the original's, which describe the opening it replaced.
    expect([v.direction, make("hook", { direction: "", beats: [opening] }).direction]).toEqual(["Film the sink from above.", undefined]);
    expect(refuseVersions(source, "Version one", [v], "hook")).toBeNull();
  });
  it("a short opening shot is the only one replaced, so the rest still follows; one new line on a long video is refused", () => {
    const quick = { ...source, beats: [{ ...source.beats[0], to: 3 }, { ...source.beats[1], from: 3, to: 8 }, { ...source.beats[2], from: 8, to: 13 }, { ...source.beats[3], from: 13, to: 18 }] };
    const open = (secs: number) => buildVersion({ title: "t", hook: "I throw away one coffee in three.", beats: [{ ...opening, seconds: secs }] }, quick, "hook", B)!;
    expect(open(5).beats.map((b) => b.keep)).toEqual([0, 2, 3, 4]);
    expect(refuseVersions(quick, "Version one", [open(5)], "hook")).toBeNull();
    expect(refuseVersions(quick, "Version one", [open(2)], "hook")).toContain("nearly the same video");
  });
  it("refuses the same video with another first line, and the same line on another shot", () => {
    expect(refused("hook", { beats: [shot("You sip an espresso and wince", 5)] })).toContain("same shot");
    expect(refused("hook", { hook: "Is your espresso too sour?", beats: [opening] })).toContain("same words");
  });
  it("only a hook or topic test may change the opening line", () => {
    for (const d of ["length", "format", "story"] as const) expect(make(d, { beats: [opening, shot("", 6, 3)] }).hook).toBe(source.hook);
    expect(make("topic", { beats: [opening, shot("Milk steamed to a paint like gloss", 15)] }).hook).not.toBe(source.hook);
  });
  it("a length test needs clearly different lengths; every other test needs about the same", () => {
    expect(refused("length", { beats: [opening, shot("", 4, 4)] })).toBeNull();
    expect(refused("length", { beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("", 4, 4)] })).toContain("almost the same length");
    expect(refused("format", { beats: [opening, shot("Words on a plain background", 4)] })).toContain("also differ in length");
  });
  it("a story test needs another order, a format test another picture", () => {
    expect(refused("story", { beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("", 4, 4)] })).toContain("same order");
    expect(refused("story", { beats: [opening, shot("", 4, 4), shot("", 6, 3), shot("", 5, 2)] })).toBeNull();
    expect(refused("format", { beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("", 4, 4)] })).toContain("nearly the same video");
  });
  it("a kept shot is the original's word for word, and is kept once", () => {
    const v = make("story", { beats: [opening, shot("changed by the model", 6, 3), shot("A second look at the dial", 6, 3)] });
    expect(v.beats.map((b) => [b.keep, b.show])).toEqual([[0, opening.show], [3, source.beats[2].show], [0, "A second look at the dial"]]);
  });
  it("refuses an answer it can't use", () => {
    for (const raw of [null, {}, { title: "x", hook: "y", beats: [] }, { title: "x", hook: "y", beats: [shot("", 5, 1)] }]) expect(buildVersion(raw, source, "hook", B)).toBeNull();
  });
  it("shares of words, and which experiments can be made into versions", () => {
    expect([overlap("Is your espresso sour?", "Your espresso is sour"), overlap("Is your espresso sour?", "I throw one away")]).toEqual([1, 0]);
    const e = { id: "e1abc", hypothesis: "h", test: "t", measure: "m", dimension: "hook" as const, versions: [{ ...B, key: "a" as const }, B] };
    expect([canMakeVersions(e), canMakeVersions({ ...e, status: "done" }), canMakeVersions({ ...e, versions: undefined }), canMakeVersions({ ...e, dimension: undefined })]).toEqual([true, false, false, false]);
  });

  const A = { key: "a" as const, label: "Question", does: "Asks" }, E = { id: "e1abc", hypothesis: "A claim stops more people", test: "t", measure: "m", dimension: "hook" as const, versions: [A, B], same: "the recipe" };
  const CLIP = "11111111-1111-1111-1111-111111111111";
  const post = { id: "post-0001", day: "Monday", title: source.title, hook: source.hook, concept: source.concept, format: "Reel", rationale: "", evidence: "", predictedPerformance: "", footage: CLIP, beats: source.beats.map((b, i) => (i === 1 ? { ...b, takes: { clips: [CLIP], chosen: CLIP, skipped: false } } : b)) } as PlanItem;
  const other = { ...post, id: "post-0002", day: "Wednesday", beats: undefined, footage: undefined } as PlanItem;

  it("adds each version on its own day, keeps the original as it was, and shares footage already filmed", () => {
    const v = make("hook", { beats: [opening] });
    const next = sanitizePlanItems(addVersions([post, other], 0, E, "a", [v], ["Tuesday"], () => "new-id-01"));
    expect(next.map((p) => [p.day, p.experiment, p.version, p.versionOf])).toEqual([["Monday", "e1abc", "a", undefined], ["Wednesday", undefined, undefined, undefined], ["Tuesday", "e1abc", "b", "post-0001"]]);
    expect([next[0].hook, next[0].beats]).toEqual([post.hook, post.beats]);
    expect(next[2].beats!.map((b) => b.takes?.chosen ?? null)).toEqual([null, CLIP, null, null]);
    expect(next[2].footage).toBe(CLIP);
    expect(versionsToWrite(next, next[0], E, "a")).toEqual([]);
    // From a version, the post it came from is already there; a third version joins the same set.
    expect(versionsToWrite(next, next[2], E, "b")).toEqual([]);
    const C = { key: "c" as const, label: "Version three", does: "" }, three = { ...E, versions: [A, B, C] };
    expect(versionsToWrite(next, next[2], three, "b")).toEqual([C]);
    expect(addVersions(next, 2, three, "b", [{ ...v, key: "c" }], ["Friday"], () => "new-id-02")[3].versionOf).toBe("post-0001");
    expect(versionsToWrite([{ ...next[2], decision: { status: "rejected", at: "2026-12-20" } }], next[0], E, "a")).toEqual([B]);
  });
  it("a version never shares a day with a filmed post, and a full plan has no room", () => {
    expect(freeDays([post, other, { ...post, day: "Friday (animated)" }])).toEqual(["Tuesday", "Thursday", "Friday", "Saturday", "Sunday"]);
    expect(freeDays(Array.from({ length: 28 }, () => post))).toEqual([]);
  });
  it("says why a post can't be made into versions", () => {
    expect([cannotVersion(post), cannotVersion({ ...post, animated: true }), cannotVersion({ ...post, beats: undefined })].map((x) => x?.slice(0, 12) ?? null)).toEqual([null, "Versions are", "This post ha"]);
  });
  it("reads an answer only when every version is there and can be compared, and asks again with the reason", () => {
    const answer = { key: "b", title: "One in three", hook: "I throw away one coffee in three.", concept: "", direction: "", editing: "", beats: [opening] };
    expect("versions" in readVersions({ versions: [answer] }, source, "hook", A, [B])).toBe(true);
    expect(readVersions({ versions: [] }, source, "hook", A, [B])).toEqual({ refused: expect.stringContaining("missing") });
    expect(versionsTask(source, E, A, [B], "They open on the same shot.")).toContain("They open on the same shot.");
  });
});
