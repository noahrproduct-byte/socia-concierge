import { describe, expect, it } from "vitest";
import { KIND_NOTES, kindKey, kindName, patternsByKind } from "./kindPatterns";
import { PATTERN_NOTES, patternsOf } from "./patterns";
import { measurementsFrom } from "./measure";

type Row = Parameters<typeof patternsByKind>[0][number];
let n = 0;
const DAY = 86_400_000;
/** A read video of the brand's own, `secs` long, cut every `every` seconds, of a kind or of none. Synthetic ("TEST"). */
const video = (secs: number, every: number, format: string | null, formatBasis: Row["formatBasis"] = format ? "observed" : "unknown", over: Partial<Row> = {}): Row => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => Math.round((i + 1) * every * 100) / 100);
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  // What a file reading keeps of such a video (./measure.ts).
  const { measurements } = measurementsFrom({ durationSec: secs, cutTimes, pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 });
  return { id, origin: "connected", fingerprint: `TEST${String(n).padStart(60, "0")}`, excludedAt: null, createdAt: new Date(Date.UTC(2026, 10, 1) + n * 1000).toISOString(), analysisStatus: "completed", measurements, publishedAt: new Date(Date.UTC(2026, 9, 1) + n * DAY).toISOString(), format, formatBasis, ...over };
};
const kind = (found: ReturnType<typeof patternsByKind>, name: string) => found.kinds.find((k) => k.kind === name)!;
const at = (k: { patterns: { path: string }[] }, path: string) => k.patterns.find((p) => p.path === path) as ReturnType<typeof patternsOf>["patterns"][number] | undefined;

describe("a brand's patterns by kind of video", () => {
  it("each kind is aggregated by itself, and the brand as a whole is every video", () => {
    // Slow food videos of about a minute, fast talking videos of about 20 seconds.
    const rows = [...[60, 62, 58, 61].map((s) => video(s, 6, "TEST food")), ...[20, 21, 19, 20, 22].map((s) => video(s, 2, "TEST talking")), video(40, 4, null)];
    const found = patternsByKind(rows);
    expect(found.all).toEqual(patternsOf(rows));
    expect(found.all.videos).toBe(10);
    expect(found.kinds.map((k) => [k.kind, k.videos])).toEqual([["TEST food", 4], ["TEST talking", 5]]);
    expect(at(kind(found, "TEST food"), "pacing.durationSec")!.says).toBe("Videos run 45.38 to 75.62 seconds in 4 of 4 videos.");
    expect(at(kind(found, "TEST talking"), "pacing.avgShotSec")!.range).toEqual({ min: 1.5, max: 2.5 });
    expect(found.notes).toEqual([KIND_NOTES.noKind(1)]);
    expect(KIND_NOTES.noKind(1)).toBe("1 video has no kind and is counted only in the brand as a whole.");
    expect(KIND_NOTES.noKind(2)).toBe("2 videos have no kind and are counted only in the brand as a whole.");
  });

  it("the evidence is the brand's own: a file is one video, and an excluded file is out of its kind too", () => {
    const a = video(20, 2, "TEST talking");
    const rows = [
      a, { ...video(20, 2, "TEST talking"), fingerprint: a.fingerprint },
      video(20, 2, "TEST talking"), video(20, 2, "TEST talking"),
      video(20, 2, "TEST talking", "observed", { excludedAt: "2026-12-01T00:00:00.000Z" }),
      video(20, 2, "TEST talking", "observed", { origin: "selected_reference" }),
      video(20, 2, "TEST talking", "observed", { analysisStatus: "pending", measurements: {} }),
    ];
    expect(kind(patternsByKind(rows), "TEST talking").videos).toBe(3);
    // A file excluded under a post that names no kind is out of the kind its other post names.
    const b = video(20, 2, "TEST talking");
    const out = { ...video(20, 2, null), fingerprint: b.fingerprint, excludedAt: "2026-12-01T00:00:00.000Z" };
    expect(patternsByKind([b, out]).kinds).toEqual([]);
  });

  it("says on whose word each kind's videos are in it, and never shows SOCIA's grouping as the customer's", () => {
    const rows = [
      ...[20, 20, 20].map((s) => video(s, 2, "TEST talking", "observed")),
      ...[60, 60, 60].map((s) => video(s, 6, "TEST food", "customer")),
      video(30, 3, "TEST tour", "customer"), video(30, 3, "TEST tour", "observed"), video(30, 3, "TEST tour", "observed"),
    ];
    const found = patternsByKind(rows);
    expect(found.kinds.map((k) => [k.kind, k.byCustomer, k.bySocia])).toEqual([["TEST food", 3, 0], ["TEST talking", 0, 3], ["TEST tour", 1, 2]]);
    expect(kind(found, "TEST talking").notes[0]).toBe(KIND_NOTES.suggested);
    expect(kind(found, "TEST tour").notes[0]).toBe("1 of the 3 videos of this kind was put there by you; SOCIA's read grouped the others, as a suggestion.");
    expect(KIND_NOTES.mixed(2, 3)).toBe("2 of the 3 videos of this kind were put there by you; SOCIA's read grouped the other, as a suggestion.");
    expect(KIND_NOTES.mixed(2, 5)).toBe("2 of the 5 videos of this kind were put there by you; SOCIA's read grouped the others, as a suggestion.");
    // The customer's own kind: no word about whose it is. What is left is what could not be found in these three
    // videos (their picture and sound were not measured) and what patterns are found in at all.
    const food = kind(found, "TEST food").notes;
    expect(food.at(-1)).toBe(PATTERN_NOTES.onlyPace);
    expect(food.slice(0, -1)).toEqual([PATTERN_NOTES.tooFew(PATTERN_NOTES.picture, 0), PATTERN_NOTES.tooFew("the sound's loudness in LUFS, the standard measure of loudness (nearer 0 is louder)", 0)]);
  });

  it("names that differ only in capitals or spacing are one kind, under the customer's own spelling when they used one", () => {
    const rows = [video(20, 2, "test  talking", "observed"), video(20, 2, "TEST Talking", "customer"), video(20, 2, " Test talking ", "observed"), video(20, 2, "TEST talking head", "observed")];
    const found = patternsByKind(rows);
    expect(found.kinds.map((k) => [k.kind, k.videos])).toEqual([["TEST Talking", 3], ["TEST talking head", 1]]);
    expect(kindKey("  TEST   Talking ")).toBe("test talking");
    // The name shown is single-spaced, whatever was stored.
    expect(patternsByKind([video(20, 2, "TEST  two   words", "customer")]).kinds[0].kind).toBe("TEST two words");
    // With no customer spelling, the spelling on the video stored first is shown, whatever order the rows come in.
    const [early, late] = [video(20, 2, "test b", "observed"), video(20, 2, " TEST B ", "observed")];
    for (const rows of [[early, late], [late, early]]) expect(patternsByKind(rows).kinds.map((k) => [k.kind, k.videos])).toEqual([["test b", 2]]);
    // Two customer spellings: the one on the video stored first, whatever order the rows come in.
    const [c1, c2, o] = [video(20, 2, "Test C", "customer"), video(20, 2, "TEST c", "customer"), video(20, 2, "test c", "observed")];
    for (const rows of [[c1, c2, o], [o, c2, c1], [c2, o, c1]]) expect(patternsByKind(rows).kinds.map((k) => [k.kind, k.byCustomer])).toEqual([["Test C", 2]]);
    // "Stored first" is the post that carries the name. File X was stored first with no kind and got "Food" on a later
    // post; file Y, stored between the two, says "FOOD": the spelling shown is Y's, because its post is the earlier one.
    const x1 = video(20, 2, null);
    const y = video(20, 2, "FOOD", "observed");
    const x2 = { ...video(20, 2, "Food", "observed"), fingerprint: x1.fingerprint };
    for (const rows of [[x1, y, x2], [x2, y, x1], [y, x2, x1]]) expect(patternsByKind(rows).kinds.map((k) => [k.kind, k.videos])).toEqual([["FOOD", 2]]);
    // Posts stored at the same moment: the id settles it, the same way in any order, for the name and for a file's kind.
    const same = "2026-11-01T00:00:00.000Z";
    const [p, q] = [video(20, 2, "Tie A", "observed", { createdAt: same }), video(20, 2, "TIE a", "observed", { createdAt: same })];
    const lower = p.id < q.id ? p : q;
    for (const rows of [[p, q], [q, p]]) expect(patternsByKind(rows).kinds.map((k) => k.kind)).toEqual([lower.format]);
    const f1 = video(20, 2, "Kind one", "observed", { createdAt: same });
    const f2 = { ...video(20, 2, "Kind two", "observed", { createdAt: same }), fingerprint: f1.fingerprint };
    const firstById = f1.id < f2.id ? f1 : f2;
    for (const rows of [[f1, f2], [f2, f1]]) expect(patternsByKind(rows).kinds.map((k) => k.kind)).toEqual([firstById.format]);
    // An accent written as one character or as a letter and a mark is the same name; a name of spaces is no name.
    expect(patternsByKind([video(20, 2, "TEST caf\u00e9"), video(20, 2, "TEST cafe\u0301")]).kinds.map((k) => k.videos)).toEqual([2]);
    expect(patternsByKind([video(20, 2, "   ", "observed")]).kinds).toEqual([]);
    expect([kindName("  TEST   Talking "), kindKey("TEST cafe\u0301")]).toEqual(["TEST Talking", kindKey("TEST caf\u00e9")]);
  });

  it("a file stored under several posts has one kind: the customer's word on any of them first, then the post stored first", () => {
    // The post stored first names no kind; the customer said "TEST food" on a later post of the same file.
    const a = video(20, 2, null);
    const b = { ...video(20, 2, "TEST food", "customer"), fingerprint: a.fingerprint };
    for (const rows of [[a, b], [b, a]]) {
      const found = patternsByKind(rows);
      expect(found.kinds.map((k) => [k.kind, k.videos, k.byCustomer, k.bySocia])).toEqual([["TEST food", 1, 1, 0]]);
      expect(found.notes).toEqual([]);
    }
    // SOCIA suggested "TEST talk" on the first post and the customer said "TEST food" on a later one: the customer's.
    const c = video(20, 2, "TEST talk", "observed");
    const d = { ...video(20, 2, "TEST food", "customer"), fingerprint: c.fingerprint };
    for (const rows of [[c, d], [d, c]]) expect(patternsByKind(rows).kinds.map((k) => [k.kind, k.byCustomer])).toEqual([["TEST food", 1]]);
    // Two suggestions: the one on the post stored first. Two words of the customer's: the one on the post stored first.
    const e = video(20, 2, "TEST one", "observed");
    const f = { ...video(20, 2, "TEST two", "observed"), fingerprint: e.fingerprint };
    for (const rows of [[e, f], [f, e]]) expect(patternsByKind(rows).kinds.map((k) => k.kind)).toEqual(["TEST one"]);
    const g = video(20, 2, "TEST one", "customer");
    const h = { ...video(20, 2, "TEST two", "customer"), fingerprint: g.fingerprint };
    for (const rows of [[g, h], [h, g]]) expect(patternsByKind(rows).kinds.map((k) => k.kind)).toEqual(["TEST one"]);
    // A reference the customer picked that holds the same file does not give the brand's video its kind.
    const own = video(20, 2, null);
    const ref = { ...video(20, 2, "TEST reference kind", "customer"), fingerprint: own.fingerprint, origin: "selected_reference" as const };
    expect(patternsByKind([own, ref]).kinds).toEqual([]);
    // A post with no fingerprint is its own video with its own kind.
    expect(patternsByKind([video(20, 2, "TEST loose", "observed", { fingerprint: null, analysisStatus: "completed" })]).kinds.map((k) => k.kind)).toEqual(["TEST loose"]);
  });

  it("the brand as a whole is exactly the brand's own patterns, also when everything read was taken out", () => {
    const out = { excludedAt: "2026-12-01T00:00:00.000Z" };
    const rows = [video(20, 2, "TEST talking", "observed", out), video(21, 2, "TEST talking", "customer", out)];
    const found = patternsByKind(rows);
    expect(found.all).toEqual(patternsOf(rows));
    expect(found.all.notes[0]).toBe(PATTERN_NOTES.allTakenOut);
    expect([found.kinds, found.notes]).toEqual([[], []]);
    // For every mix of rows, in any order.
    const mix = [video(20, 2, "TEST a"), video(60, 6, "TEST b", "customer"), video(30, 3, null), video(20, 2, "TEST a", "observed", out), video(20, 2, null, "unknown", { analysisStatus: "pending", measurements: {} })];
    for (const order of [mix, [...mix].reverse()]) expect(patternsByKind(order).all).toEqual(patternsOf(order));
  });

  it("a kind with too few videos has no patterns of its own and says the brand as a whole is what there is", () => {
    const rows = [...[20, 20, 20, 20].map((s) => video(s, 2, "TEST talking")), video(60, 6, "TEST food"), video(62, 6, "TEST food")];
    const food = kind(patternsByKind(rows), "TEST food");
    expect([food.videos, food.patterns, food.differs]).toEqual([2, [], []]);
    // One sentence about it, not a line for each measure.
    expect(food.notes).toEqual([KIND_NOTES.suggested, KIND_NOTES.tooFew]);
  });

  it("says where a kind differs from the brand as a whole: only where both have a usual value and the ranges do not meet", () => {
    // Nine talking videos of 20 seconds and three food videos of 60: the brand's usual length is 20.
    const rows = [...Array.from({ length: 9 }, () => video(20, 2, "TEST talking")), ...[60, 60, 60].map((s) => video(s, 2, "TEST food"))];
    const found = patternsByKind(rows);
    expect(at(found.all, "pacing.durationSec")!.range).toEqual({ min: 15, max: 25 });
    expect(kind(found, "TEST food").differs).toEqual(["pacing.durationSec"]);
    expect(kind(found, "TEST talking").differs).toEqual([]);
    // Ranges that touch do not differ: 20 (15 to 25) and 33.33 (25 to 41.66).
    const touching = [...Array.from({ length: 9 }, () => video(20, 2, "TEST a")), ...[33.33, 33.33, 33.33].map((s) => video(s, 2, "TEST b"))];
    expect(kind(patternsByKind(touching), "TEST b").differs).not.toContain("pacing.durationSec");
    // A kind whose own videos do not agree has no usual value, so it is not said to differ either.
    const loose = [...Array.from({ length: 9 }, () => video(20, 2, "TEST a")), ...[60, 120, 240].map((s) => video(s, 2, "TEST b"))];
    const b = kind(patternsByKind(loose), "TEST b");
    expect([at(b, "pacing.durationSec")!.usual, b.differs.includes("pacing.durationSec")]).toEqual([false, false]);
    // Where the brand as a whole has no usual value, nothing is said to differ from it.
    const mixed = [...[20, 20, 20].map((s) => video(s, 2, "TEST a")), ...[60, 60, 60].map((s) => video(s, 2, "TEST b")), ...[150, 150, 150].map((s) => video(s, 2, "TEST c"))];
    const none = patternsByKind(mixed);
    expect(at(none.all, "pacing.durationSec")!.usual).toBe(false);
    expect(none.kinds.every((k) => !k.differs.includes("pacing.durationSec"))).toBe(true);
  });

  it("no kind anywhere: the brand as a whole, and it says there is nothing to tell apart", () => {
    const rows = [20, 20, 20].map((s) => video(s, 2, null));
    expect(patternsByKind(rows)).toEqual({ all: patternsOf(rows), kinds: [], notes: [KIND_NOTES.noKinds] });
    expect(patternsByKind([])).toEqual({ all: patternsOf([]), kinds: [], notes: [] });
    // A name with nobody's word behind it is not a kind.
    expect(patternsByKind([video(20, 2, "TEST stray", "unknown")]).kinds).toEqual([]);
  });

  it("the same rows give the same answer in any order, and every note is a whole sentence", () => {
    const rows = [...[20, 21, 19].map((s) => video(s, 2, "TEST talking", "customer")), ...[60, 62, 58].map((s) => video(s, 6, "TEST food")), video(40, 4, null)];
    const a = patternsByKind(rows), b = patternsByKind([...rows].reverse());
    expect(b.kinds.map((k) => [k.kind, k.videos, k.byCustomer, k.differs])).toEqual(a.kinds.map((k) => [k.kind, k.videos, k.byCustomer, k.differs]));
    for (const text of [...a.notes, ...a.kinds.flatMap((k) => k.notes), KIND_NOTES.mixed(2, 5)]) {
      expect(text).toMatch(/^[A-Z0-9].*\.$/);
      expect(text).not.toMatch(/—|–|undefined/);
    }
  });
});
