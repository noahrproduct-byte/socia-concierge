import { describe, expect, it } from "vitest";
import { LIMITS, acceptVersions, addVersions, buildVersion, canMakeVersions, cannotVersion, freeDays, cleanZone, keepVersions, testForComposer, testLines, meantLength, mergeVersions, openDays, usableDays, openingShots, overlap, readVersions, refuseVersions, roomFor, versionsTask, versionsToWrite, wrongWay, type VersionSource } from "./planVersions";
import { sanitizePlanItems, type PlanItem } from "./planItems";
import { applyEdits, type ExperimentDimension, type GrowthStrategy } from "./strategy";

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
  const A = { key: "a" as const, label: "Question", does: "Asks" }, E = { id: "e1abc", hypothesis: "A claim stops more people", test: "t", measure: "m", dimension: "hook" as const, versions: [A, B], same: "the recipe" };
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
  it("a new opening a second or two shorter than asked is fine at any length, and a long video still fits", () => {
    for (const [total, secs] of [[20, 4], [40, 9], [60, 8], [100, 8], [178, 4]]) {
      const long = { ...source, beats: [{ ...source.beats[0], to: 3 }, { ...source.beats[1], from: 3, to: 10 }, { ...source.beats[2], from: 10, to: total }] };
      const v = buildVersion({ title: "t", hook: "I throw away one coffee in three.", beats: [{ ...opening, seconds: Math.min(secs, 180 - total + 3) }] }, long, "hook", B)!;
      expect([total, v && refuseVersions(long, "Version one", [v], "hook")]).toEqual([total, null]);
    }
    const many = { ...source, beats: Array.from({ length: 14 }, (_, i) => ({ label: `S${i}`, from: i * 4, to: i * 4 + 4, show: `Scene number ${i} on its own` })) };
    expect(buildVersion({ title: "t", hook: "x", beats: [opening, shot("A second new shot", 3)] }, many, "hook", B)!.beats).toHaveLength(14);
    expect(versionsTask(many, { ...E, dimension: "hook" }, A, [B])).toContain("one new shot (keep 0)");
  });
  it("only a hook or topic test may change the opening words, and only a topic test what it is about", () => {
    const puppy = { ...opening, say: "Meet our new puppy" }, concept = "Dogs love the sea";
    const made = [make("length", { concept, beats: [puppy, shot("", 6, 3)] }), make("story", { concept, beats: [puppy, shot("", 6, 3), shot("", 5, 2), shot("", 4, 4)] }), make("format", { concept, beats: [puppy, shot("b", 1), shot("c", 1), shot("d", 1)] })];
    for (const v of made) expect([v.hook, v.concept, v.beats[0].say]).toEqual([source.hook, source.concept, source.beats[0].say]);
    expect(make("topic", { concept, beats: [puppy, shot("Milk steamed to a paint like gloss", 15)] })).toMatchObject({ concept, hook: "I throw away one coffee in three." });
    // The line stays with its own shot when that shot is kept, so it is never said twice.
    const v = make("story", { beats: [puppy, shot("", 5, 1), shot("", 5, 2), shot("", 6, 3)] });
    expect([v.beats[0].say, v.beats[0].show, v.beats[1].say]).toEqual([undefined, `${opening.show}, with the hook on screen`, source.beats[0].say]);
  });
  it("a length test keeps the original's shots in their order and length, and needs clearly different lengths", () => {
    expect(refused("length", { beats: [opening, shot("", 99, 4)] })).toBeNull();
    const v = make("length", { beats: [opening, shot("", 1, 4), shot("", 1, 3)] });
    expect(v.beats.map((b) => [b.keep, b.to - b.from])).toEqual([[0, 5], [3, 6], [4, 4]]);
    // Leaving shot 2 out and adding a new shot is two changes, never quietly made one.
    expect(buildVersion({ title: "t", hook: "", beats: [opening, shot("", 1, 4), shot("A dog runs on the beach", 5), shot("", 1, 3)] }, source, "length", B)).toBeNull();
    expect(buildVersion({ title: "t", hook: "", beats: [opening, shot("A dog runs on the beach", 5)] }, source, "length", B)).toBeNull();
    expect(refused("length", { beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("", 4, 4)] })).toContain("almost the same length");
    expect(refused("length", { beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("The puck knocked out", 10), shot("", 4, 4)] })).toBeNull();
  });
  it("a story test is the original's shots in another order, result first included", () => {
    expect(refused("story", { beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("", 4, 4)] })).toContain("same order");
    expect(refused("story", { beats: [opening, shot("", 4, 4), shot("", 6, 3), shot("", 5, 2)] })).toBeNull();
    expect(refused("story", { beats: [shot("The finished cup, crema unbroken", 4), shot("", 5, 1), shot("", 5, 2), shot("", 6, 3)] })).toBeNull();
    expect(buildVersion({ title: "t", hook: "", beats: [opening, shot("A dog runs on the beach", 9), shot("Waves at sunset", 6)] }, source, "story", B)).toBeNull();
  });
  it("a format test has the original's words and times, shot for shot, in other pictures", () => {
    const beats = [opening, shot("Words on a plain background", 1), shot("A drawing of a dial", 1), shot("A cartoon cup", 1)], v = make("format", { beats });
    expect(v.beats.map((b) => [b.from, b.to, b.label, b.say])).toEqual(source.beats.map((b) => [b.from, b.to, b.label, b.say]));
    expect(refuseVersions(source, "Version one", [v], "format")).toBeNull();
    expect(refused("format", { beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("", 4, 4)] })).toContain("nearly the same video");
    expect(buildVersion({ title: "t", hook: "", beats: beats.slice(1) }, source, "format", B)).toBeNull();
  });
  it("a topic test stays about as long, and a range of numbers stays a range", () => {
    expect(refused("topic", { beats: [opening, shot("Milk steamed to a paint like gloss", 4)] })).toContain("also differ in length");
    expect(make("topic", { concept: "Rest it 2–3 minutes — then pour", beats: [opening, shot("x", 15)] }).concept).toBe("Rest it 2 to 3 minutes, then pour");
  });
  it("a kept shot is the original's word for word and as long, and is kept once", () => {
    const v = make("topic", { beats: [opening, shot("changed by the model", 60, 3), shot("A second look at the dial", 6, 3)] });
    expect(v.beats.map((b) => [b.keep, b.show, b.to - b.from])).toEqual([[0, opening.show, 5], [3, source.beats[2].show, 6], [0, "A second look at the dial", 6]]);
  });
  it("a version read again comes out the same, for every kind of test", () => {
    const answers: Record<ExperimentDimension, object[]> = { hook: [opening], length: [opening, shot("", 4, 4)], story: [opening, shot("", 5, 1), shot("", 5, 2), shot("", 6, 3)], format: [opening, shot("b", 1), shot("c", 1), shot("d", 1)], topic: [opening, shot("e", 15)] };
    for (const [d, beats] of Object.entries(answers) as [ExperimentDimension, object[]][]) { const v = make(d, { beats }); expect(buildVersion({ ...v, beats: v.beats.map((b) => ({ ...b, seconds: b.to - b.from })) }, source, d, B)).toEqual(v); }
  });
  it("refuses an answer it can't use", () => {
    for (const raw of [null, {}, { title: "x", hook: "y", beats: [] }, { title: "x", hook: "y", beats: [shot("", 5, 1)] }]) expect(buildVersion(raw, source, "hook", B)).toBeNull();
  });
  it("shares of words, and which experiments can be made into versions", () => {
    expect([overlap("Is your espresso sour?", "Your espresso is sour"), overlap("Is your espresso sour?", "I throw one away")]).toEqual([1, 0]);
    const e = { id: "e1abc", hypothesis: "h", test: "t", measure: "m", dimension: "hook" as const, versions: [{ ...B, key: "a" as const }, B] };
    expect([canMakeVersions(e), canMakeVersions({ ...e, status: "done" }), canMakeVersions({ ...e, versions: undefined }), canMakeVersions({ ...e, dimension: undefined })]).toEqual([true, false, false, false]);
    // One added by hand in the strategy form can, once the person says what differs.
    const typed = applyEdits({ experiments: [] } as unknown as GrowthStrategy, { experiments: [{ hypothesis: "h", test: "t", measure: "m", dimension: "hook", versions: [{ key: "a", label: "Question first", does: "" }, { key: "b", label: "Bite first", does: "" }] }] }, new Date("2026-12-23T12:00:00Z")).experiments[0];
    expect(canMakeVersions(typed)).toBe(true);
  });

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
    expect(freeDays([{ ...post, day: "Mon" }, { ...post, day: "Tuesday evening" }])).toEqual(["Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
    expect([roomFor(Array.from({ length: 28 }, () => post), ["Friday"]), roomFor(Array.from({ length: 27 }, () => post), ["Friday", "Sunday"]), roomFor([post], ["Friday"])]).toEqual([0, 1, 1]);
  });
  it("says it was made for the test, not the original's reasons, research or Reel", () => {
    const why = { ...post, rationale: "Espresso posts did well", evidence: "P3", ref: { url: "https://www.instagram.com/reel/x/" } } as PlanItem;
    const v = addVersions([why], 0, E, "a", [make("hook", { beats: [opening] })], ["Friday"])[1];
    expect([v.evidence, v.ref, v.rationale]).toEqual(["", undefined, expect.stringContaining(E.hypothesis)]);
  });
  it("accepting twice adds a version once, and keeps what changed elsewhere", () => {
    const sent = JSON.parse(JSON.stringify([make("hook", { beats: [opening] })])), elsewhere = { ...other, made: { step: "filmed" as const, at: "2026-12-20" } };
    const first = acceptVersions([post, elsewhere], "post-0001", E, A, sent, ["Friday"]);
    if ("error" in first) throw new Error(first.error);
    expect([first.added, first.plan.map((p) => p.day), first.plan[1]]).toEqual([1, ["Monday", "Wednesday", "Friday"], elsewhere]);
    expect(acceptVersions(first.plan, "post-0001", E, A, sent, ["Friday"])).toEqual({ plan: first.plan, added: 0, post: first.plan[0], items: [first.plan[2]] });
  });
  it("won't add to a day that is taken, on the plan or the Calendar, or to a post whose shots changed", () => {
    const sent = [make("hook", { beats: [opening] })], add = (plan: PlanItem[], days: string[], busy?: string[]) => { const r = acceptVersions(plan, "post-0001", E, A, sent, days, busy); return "error" in r ? r.error : r.added; };
    expect(add([post, other], ["Wednesday"])).toContain("Wednesday already has a post");
    expect(add([post, other], ["Friday"], ["Friday"])).toContain("Friday already has a post");
    expect(add([post, other], [])).toContain("its own day");
    expect(add([{ ...post, beats: post.beats!.map((b, i) => (i === 2 ? { ...b, show: "The scale under the cup" } : b)) }, other], ["Friday"])).toContain("changed after");
    expect(add([post, other], ["Friday"])).toBe(1);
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

  // Third attempt (2026-12-20): the second review's findings.
  it("counts only filmed Calendar posts against a day, and says which days are free when it refuses", () => {
    expect(openDays([post, other], ["Friday (animated)", "Thursday", null])).toEqual(["Tuesday", "Friday", "Saturday", "Sunday"]);
    const sent = [make("hook", { beats: [opening] })];
    const ok = acceptVersions([post, other], "post-0001", E, A, sent, ["Friday"], ["Friday (animated)", "Tuesday (animated)"]);
    expect("added" in ok && ok.added).toBe(1);
    expect(acceptVersions([post, other], "post-0001", E, A, sent, ["Friday"], ["Friday"])).toEqual({ error: expect.stringContaining("Friday already has a post"), days: ["Tuesday", "Thursday", "Saturday", "Sunday"] });
    const full = ["Tuesday", "Thursday", "Friday", "Saturday", "Sunday"];
    expect(acceptVersions([post, other], "post-0001", E, A, sent, ["Friday"], full)).toEqual({ error: expect.stringContaining("no longer has a free day"), days: [] });
  });
  it("text over a limit is cut the same way every time, so an accepted set is never called changed", () => {
    const long = (n: number) => Array.from({ length: n }, (_, i) => (i % 7 === 6 ? "grind" : "word")).join(" ");
    for (let n = 30; n < 70; n++) {
      const v = buildVersion({ title: long(20), hook: long(n), concept: "", direction: long(n * 3), editing: long(n * 2), beats: [{ ...opening, show: long(n), say: long(n) }] }, source, "hook", B)!;
      expect([v.title.length <= LIMITS.title, v.hook.length <= LIMITS.hook, v.beats[0].show.length <= LIMITS.show, v.hook.endsWith(" "), v.beats[0].show.endsWith(" ")]).toEqual([true, true, true, false, false]);
      const again = acceptVersions([post, other], "post-0001", E, A, JSON.parse(JSON.stringify([v])), ["Friday"]);
      expect("error" in again ? again.error : again.added).toBe(1);
    }
    expect(versionsTask(source, E, A, [B])).toContain(`${LIMITS.show} for "show"`);
  });
  it("a length version that leaves shots out and adds others is refused, and so is one that goes the wrong way", () => {
    const L = { ...E, dimension: "length" as const }, long40 = { key: "b" as const, label: "Long, 40 seconds", does: "" };
    // The review's case: new opening, shot 2, two new shots, shot 4: shot 3 dropped and new ones added.
    const mixed = { key: "b", title: "t", hook: "", concept: "", direction: "", editing: "", beats: [opening, shot("", 5, 2), shot("A new shot of the bar", 10), shot("Another new shot", 10), shot("", 4, 4)] };
    expect(readVersions({ versions: [mixed] }, source, "length", A, [long40])).toEqual({ refused: expect.stringContaining("both leaves out shots and adds new ones") });
    // Shorter when it should be longer.
    const short = { ...mixed, beats: [opening, shot("", 4, 4)] };
    expect(readVersions({ versions: [short] }, source, "length", { ...A, label: "Short, 20 seconds" }, [long40])).toEqual({ refused: expect.stringContaining(`"Long, 40 seconds" should be longer`) });
    const longer = { ...mixed, beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("", 4, 4), shot("A new shot of the bar", 10), shot("Another new shot of the milk", 12)] };
    expect("versions" in readVersions({ versions: [longer] }, source, "length", { ...A, label: "Short, 20 seconds" }, [long40])).toBe(true);
    expect(["Under 20 seconds", "30 to 45s", "30–45 seconds", "1 minute", "15-second cut", "Under a minute", "Over a minute", "Quick", "Two takes"].map((label) => meantLength({ label }))).toEqual([{ secs: 15 }, { secs: 37.5 }, { secs: 37.5 }, { secs: 60 }, { secs: 15 }, { secs: 45 }, { secs: 75 }, { way: -1 }, null]);
    // What a version "does" may describe one shot: only its name says how long it is (the third review's case).
    const over = { key: "b" as const, label: "Over a minute", does: "Adds two 10 second shots on the beans" }, all4 = { ...mixed, beats: [opening, shot("", 5, 2), shot("", 6, 3), shot("", 4, 4), shot("New shot of the beans", 10), shot("Another new shot of the grinder", 11)] };
    expect("versions" in readVersions({ versions: [all4] }, source, "length", { ...A, label: "Under 30 seconds" }, [over])).toBe(true);
    const reordered = { ...mixed, beats: [opening, shot("", 6, 3), shot("", 5, 2), shot("", 4, 4), shot("New shot of the beans", 10)] };
    expect(readVersions({ versions: [reordered] }, source, "length", A, [long40])).toEqual({ refused: expect.stringContaining("changes their order") });
    expect(wrongWay(source, { label: "Long", does: "" }, [{ spec: { label: "Short", does: "" }, beats: [{ ...source.beats[0], to: 30 }] }])).toContain("should be shorter");
    void L;
  });
  it("gives a reason the next try can act on", () => {
    const four = { key: "b", title: "t", hook: "", concept: "", direction: "", editing: "", beats: [1, 2, 3, 4, 5].map((k) => shot(`New picture ${k}`, 4)) };
    expect(readVersions({ versions: [four] }, source, "format", A, [B])).toEqual({ refused: expect.stringContaining("has 5 shots: it needs exactly 4") });
    const story = { ...four, beats: [shot("The honey coloured shot first", 4), shot("", 5, 2)] };
    expect(readVersions({ versions: [story] }, source, "story", A, [B])).toEqual({ refused: expect.stringContaining("keeps 1 of the original's shots: it needs 3") });
    const all = { ...four, beats: [shot("The honey coloured shot first", 4), shot("", 5, 1), shot("", 5, 2), shot("", 6, 3), shot("", 4, 4)] };
    expect(readVersions({ versions: [all] }, source, "story", A, [B])).toEqual({ refused: expect.stringContaining("only the opening changed") });
  });
  it("a hook opening that says the original's first line is the same words", () => {
    const same = make("hook", { hook: "Sour coffee? Here is why.", beats: [{ ...opening, say: "Is your espresso sour?" }] });
    expect(refuseVersions(source, "Version one", [same], "hook")).toContain("nearly the same words");
  });
  it("the screen keeps its own unsaved changes and adds only the test mark and the versions", () => {
    const first = acceptVersions([post, other], "post-0001", E, A, [make("hook", { beats: [opening] })], ["Friday"]);
    if ("error" in first) throw new Error(first.error);
    const screen = [{ ...post, hook: "Edited on screen, not saved yet" }, other];
    const merged = mergeVersions(screen, first.post, first.items);
    expect(merged.map((p) => [p.hook === "Edited on screen, not saved yet", p.experiment, p.version, p.day])).toEqual([[true, "e1abc", "a", "Monday"], [false, undefined, undefined, "Wednesday"], [false, "e1abc", "b", "Friday"]]);
    expect(mergeVersions(merged, first.post, first.items)).toEqual(merged);
  });
  it("a save from an older copy of the plan never drops a version or a post's test mark", () => {
    const first = acceptVersions([post, other], "post-0001", E, A, [make("hook", { beats: [opening] })], ["Friday"]);
    if ("error" in first) throw new Error(first.error);
    const stale = [{ ...post, beats: post.beats!.map((b, i) => (i === 3 ? { ...b, takes: { clips: [CLIP], chosen: CLIP, skipped: false } } : b)) }, other];
    const kept = keepVersions(stale, first.plan);
    expect(kept.map((p) => [p.id, p.experiment, p.version])).toEqual([["post-0001", "e1abc", "a"], ["post-0002", undefined, undefined], [first.items[0].id, "e1abc", "b"]]);
    expect(kept[0].beats![3].takes?.chosen).toBe(CLIP);
    expect(keepVersions(first.plan, first.plan)).toEqual(first.plan);
  });
  // Fourth attempt (2026-12-20): the third review's findings.
  it("days already over are not offered, by the same rule the server charges by", () => {
    // Made on a Monday for that week; Thursday 09:00 that week: Tuesday and Wednesday are over, Thursday is still on.
    const made = "2026-12-14T10:00:00", now = new Date(2026, 11, 17, 9).getTime();
    expect(usableDays([post, other], [], made, now)).toEqual(["Thursday", "Friday", "Saturday", "Sunday"]);
    expect(usableDays([post, other], ["Saturday"], made, now)).toEqual(["Thursday", "Friday", "Sunday"]);
    const sent = [make("hook", { beats: [opening] })];
    expect(acceptVersions([post, other], "post-0001", E, A, sent, ["Tuesday"], { madeFor: made, now })).toEqual({ error: "Tuesday is already over. Choose another day.", days: ["Thursday", "Friday", "Saturday", "Sunday"] });
  });
  it("a plan read again is held to the same checks as the first read", () => {
    const sent = [make("hook", { beats: [opening] })];
    expect(acceptVersions([{ ...post, experiment: "other1", version: "a" }, other], "post-0001", E, A, sent, ["Friday"])).toEqual({ error: "This post already belongs to another test." });
    expect(acceptVersions([{ ...post, experiment: "e1abc", version: "b" }, other], "post-0001", E, A, sent, ["Friday"])).toEqual({ error: expect.stringContaining("already another version") });
  });
  it("versions brought back into an older save go before posts that save adds, so the plan's limit never cuts them", () => {
    const first = acceptVersions([post, other], "post-0001", E, A, [make("hook", { beats: [opening] })], ["Friday"]);
    if ("error" in first) throw new Error(first.error);
    const fresh = { ...other, id: "post-0099", day: "Thursday" } as PlanItem;
    expect(keepVersions([post, other, fresh], first.plan).map((p) => p.id)).toEqual(["post-0001", "post-0002", first.items[0].id, "post-0099"]);
  });
  // Fifth attempt (2026-12-20): the fourth review's findings.
  it("reads the plan's days on the person's own clock, wherever SOCIA runs (the fourth review's cases)", () => {
    const at = (d: string) => ({ ...post, id: `p-${d}`, day: d }) as PlanItem, plan = [at("Monday"), at("Wednesday"), at("Saturday")];
    // Chicago: made Wednesday 20:00 local (Thursday 02:00 UTC), so for the week of Monday 14 December. Friday 18th, 10:00 local.
    const made = "2026-12-17T02:00:00Z", friday = Date.parse("2026-12-18T16:00:00Z");
    expect(usableDays(plan, ["Sunday"], made, friday, "America/Chicago")).toEqual(["Friday"]);
    // Read in UTC the same plan is next week's, which is what charged for days already over before.
    expect(usableDays(plan, ["Sunday"], made, friday, "UTC")).toEqual(["Tuesday", "Thursday", "Friday"]);
    // Sydney: made Thursday 09:00 local (Wednesday in UTC), so next week's there; nothing is over on Friday.
    expect(usableDays(plan, [], "2026-12-16T22:00:00Z", Date.parse("2026-12-17T23:00:00Z"), "Australia/Sydney")).toEqual(["Tuesday", "Thursday", "Friday", "Sunday"]);
    // A day is offered until noon on the person's clock: Chicago, Thursday 17th 09:00 local still offers Thursday.
    expect(usableDays(plan, [], "2026-12-14T18:00:00Z", Date.parse("2026-12-17T15:00:00Z"), "America/Chicago")).toEqual(["Thursday", "Friday", "Sunday"]);
    expect(usableDays(plan, [], "2026-12-14T18:00:00Z", Date.parse("2026-12-17T19:00:00Z"), "America/Chicago")).toEqual(["Friday", "Sunday"]);
    expect([cleanZone("America/Chicago"), cleanZone("Not/AZone"), cleanZone(5), cleanZone("")]).toEqual(["America/Chicago", null, null, null]);
    const sent = [make("hook", { beats: [opening] })];
    expect(acceptVersions(plan, "p-Monday", E, A, sent, ["Tuesday"], { calendar: ["Sunday"], madeFor: made, now: friday, zone: "America/Chicago" })).toEqual({ error: "Tuesday is already over. Choose another day.", days: ["Friday"] });
  });
  it("reads more ways of naming a length, and not 'a second' as one", () => {
    expect(["Half a minute", "1m30s cut", "1 min 30 sec", "A second look", "Wait a second", "Under half a minute"].map((label) => meantLength({ label }))).toEqual([{ secs: 30 }, { secs: 90 }, { secs: 90 }, null, null, { secs: 22.5 }]);
  });
  // Sixth attempt (2026-12-20): the fifth review's findings.
  it("ends a day 12 real hours after it starts, as the Planner does, on the days the clocks change", () => {
    const at = (d: string) => ({ ...post, id: `p-${d}`, day: d }) as PlanItem, plan = [at("Monday"), at("Wednesday"), at("Saturday")];
    // Chicago, clocks go back on Sunday 7 November 2027: Sunday started at 05:00 UTC, so it is over at 17:00 UTC (11:00 CST).
    expect(usableDays(plan, [], "2027-11-01T18:00:00Z", Date.parse("2027-11-07T16:59:00Z"), "America/Chicago")).toContain("Sunday");
    expect(usableDays(plan, [], "2027-11-01T18:00:00Z", Date.parse("2027-11-07T17:30:00Z"), "America/Chicago")).not.toContain("Sunday");
    // Clocks go forward on Sunday 14 March 2027: Sunday started at 06:00 UTC, so it is open until 18:00 UTC (13:00 CDT).
    expect(usableDays(plan, [], "2027-03-08T18:00:00Z", Date.parse("2027-03-14T17:30:00Z"), "America/Chicago")).toContain("Sunday");
    expect(usableDays(plan, [], "2027-03-08T18:00:00Z", Date.parse("2027-03-14T18:01:00Z"), "America/Chicago")).not.toContain("Sunday");
    // London, 28 March 2027 and Sydney, 3 October 2027 (clocks forward), Sydney 4 April 2027 (back).
    expect(usableDays(plan, [], "2027-03-22T12:00:00Z", Date.parse("2027-03-28T11:30:00Z"), "Europe/London")).toContain("Sunday");
    expect(usableDays(plan, [], "2027-09-27T02:00:00Z", Date.parse("2027-10-03T01:30:00Z"), "Australia/Sydney")).toContain("Sunday");
    expect(usableDays(plan, [], "2027-03-29T02:00:00Z", Date.parse("2027-04-04T01:30:00Z"), "Australia/Sydney")).not.toContain("Sunday");
    // At the exact moment, the day is still open, as on the Planner.
    expect(usableDays(plan, [], "2027-03-04T00:00:00Z", Date.parse("2027-03-09T12:00:00.000Z"), "UTC")).toContain("Tuesday");
    expect(usableDays(plan, [], "2027-03-04T00:00:00Z", Date.parse("2027-03-09T12:00:00.001Z"), "UTC")).not.toContain("Tuesday");
  });
  it("starts a day the browser's way where the clocks skip or repeat midnight (the sixth review's cases)", () => {
    const at = (d: string) => ({ ...post, id: `p-${d}`, day: d }) as PlanItem, plan = [at("Monday"), at("Wednesday"), at("Saturday")];
    // Havana skips midnight on Sunday 14 March 2027: the day starts at 01:00 local (05:00 UTC), so it is open until 17:00 UTC.
    expect(usableDays(plan, [], "2027-03-08T18:00:00Z", Date.parse("2027-03-14T16:30:00Z"), "America/Havana")).toContain("Sunday");
    expect(usableDays(plan, [], "2027-03-08T18:00:00Z", Date.parse("2027-03-14T17:01:00Z"), "America/Havana")).not.toContain("Sunday");
    expect(usableDays(plan, [], "2027-08-30T18:00:00Z", Date.parse("2027-09-05T15:30:00Z"), "America/Santiago")).toContain("Sunday");
    expect(usableDays(plan, [], "2027-03-22T12:00:00Z", Date.parse("2027-03-28T12:30:00Z"), "Atlantic/Azores")).toContain("Sunday");
  });
  it("reads a minute and a half, and m:ss", () => {
    expect(["A minute and a half", "1 and a half minutes", "Over a minute and a half", "1:30 cut", "Under 0:45", "Ten second hook"].map((label) => meantLength({ label }))).toEqual([{ secs: 90 }, { secs: 90 }, { secs: 112.5 }, { secs: 90 }, { secs: 33.75 }, null]);
    // A half is added, not multiplied in; clock times and offers are not lengths.
    expect(["2 and a half minutes", "2 minutes and a half", "7 and a half seconds", "Under 2 and a half minutes", "A second and a half", "Post at 7:30", "Ready by 7:30 pm", "30 seconds and a half-price offer"].map((label) => meantLength({ label }))).toEqual([{ secs: 150 }, { secs: 150 }, { secs: 7.5 }, { secs: 112.5 }, null, null, null, { secs: 30 }]);
    // "am" is a time of day, not "a minute"; a word count needs the unit written out.
    expect(["7:30 am", "Live at 7:30 AM", "Post at 9 am", "A min", "One minute"].map((label) => meantLength({ label }))).toEqual([null, null, null, { secs: 60 }, { secs: 60 }]);
  });
  // Stage 4 (docs/plans/growth-engine-2026-12-18.md 7b): the composer and test posts.
  it("finds a plan post's test by its day, and tells a version from the original", () => {
    const plan = [{ id: "p1", day: "Monday", experiment: "e1abc", version: "a" }, { id: "p2", day: "Friday", experiment: "e1abc", version: "b", versionOf: "p1" }, { id: "p3", day: "Sunday" }, { id: "p4", day: "Thursday", experiment: "e1abc" }];
    expect([testForComposer(plan, "Monday"), testForComposer(plan, "Friday"), testForComposer(plan, "Sunday"), testForComposer(plan, "Tuesday"), testForComposer(null, "Friday"), testForComposer(plan, null)])
      .toEqual([{ experiment: "e1abc", version: "a", isVersion: false }, { experiment: "e1abc", version: "b", isVersion: true }, null, null, null, null]);
    // A test mark without a version still counts as a test post (the review's minor 4).
    expect(testForComposer(plan, "Thursday")).toEqual({ experiment: "e1abc", version: null, isVersion: false });
    expect(testForComposer([{ day: "Friday", experiment: "not an id", version: "b", versionOf: "p1" }], "Friday")).toBeNull();
  });
  it("says what each destination really does with a test post, as it is now (the review's should-fix 3)", () => {
    const version = { experiment: "e1abc", version: "b" as const, isVersion: true };
    const ig = (format: string, trial: boolean) => ({ platform: "instagram", settings: { format, trial: trial ? { share: "manual" } : null } });
    expect(testLines(version, [ig("reel", true)])).toEqual([expect.stringContaining("Trial Reel")]);
    // Trial Reel turned off, or no longer a Reel: Instagram is a normal post, said plainly.
    for (const d of [ig("reel", false), ig("image", true), ig("carousel", true), ig("story", true)]) expect(testLines(version, [d])).toEqual(["On Instagram, this test goes out as a normal post, so your followers may see more than one version."]);
    expect(testLines(version, [ig("reel", true), { platform: "facebook" }, { platform: "tiktok" }])).toEqual([expect.stringContaining("Trial Reel"), "On Facebook and TikTok, this test goes out as a normal post, so your followers may see more than one version."]);
    expect(testLines(version, [{ platform: "youtube" }, { platform: "facebook" }, { platform: "tiktok" }])[0]).toBe("On YouTube, Facebook and TikTok, this test goes out as a normal post, so your followers may see more than one version.");
    expect([testLines(null, [{ platform: "facebook" }]), testLines(version, [])]).toEqual([[], []]);
    expect(testLines(version, [ig("reel", true), { platform: "facebook" }]).join(" ")).not.toMatch(/—/);
  });
});

