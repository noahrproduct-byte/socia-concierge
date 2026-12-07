// The rule for proposals from a person's own edits (./fromEdits.ts header), held case by case. Pure.

import { describe, expect, it } from "vitest";
import type { FeedbackRow } from "@/lib/editingDna/feedbackStore";
import { FEEDBACK_KINDS, FEEDBACK_THINGS, type FeedbackKind, type FeedbackValue } from "@/lib/editingDna/feedback";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { EDIT_RULE, editedCuts, meetsRule, proposalKey, proposalsFromEdits } from "./fromEdits";
import { HAD_WORDS, proposalFrom, proposalName, proposalSays } from "./words";

const at = (n: number) => new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString();
let seq = 0;
function row(build: number, kind: FeedbackKind, from: FeedbackValue, to: FeedbackValue, when = build, over: Partial<FeedbackRow> = {}): FeedbackRow {
  seq += 1;
  return { id: `r${seq}`, buildId: `b${build}`, cutRound: 0, cutBy: "socia", kind, path: null, from, to, firstAt: at(when), lastAt: at(when), changes: 1, createdAt: at(when), updatedAt: at(when), ...over };
}
/** A cut that has a style (and so a caption position), as stored. */
const styled = (): Edl => ({ segments: [{ clipId: "c", in: 0, out: 3 }], text: [], enhance: [], cta: null, music: null, caption: "", notes: [], captions: { source: "transcript" }, style: JSON.parse(JSON.stringify(DEFAULT_STYLE)) } as unknown as Edl);
const noStyle = (): Edl => ({ segments: [{ clipId: "c", in: 0, out: 3 }], text: [], enhance: [], cta: null, music: null, caption: "", notes: [] } as unknown as Edl);
const stored = (ids: number[], make = styled) => new Map(ids.map((i) => [`b${i}`, make()]));
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

describe("the rule's numbers", () => {
  it("at least three cuts, and at least three in five of the cuts counted", () => {
    expect(EDIT_RULE).toEqual({ minCuts: 3, share: { atLeast: 3, of: 5 }, window: 10 });
    expect(meetsRule(2, 2)).toBe(false);
    expect(meetsRule(3, 3)).toBe(true);
    expect(meetsRule(3, 5)).toBe(true);
    expect(meetsRule(3, 6)).toBe(false);
    expect(meetsRule(6, 10)).toBe(true);
    expect(meetsRule(5, 10)).toBe(false);
    expect(meetsRule(0, 0)).toBe(false);
  });
});

describe("proposals from a brand's rows", () => {
  it("a change made on 3 of the last 5 cuts is proposed, with its counts, sample and the value it would set", () => {
    // Five cuts the person changed by hand; on three the captions were moved to the top, on the others the font.
    const rows = [
      row(1, "caption_position", "bottom", "top"), row(2, "caption_position", "lower", "top"), row(3, "caption_position", "bottom", "top"),
      row(4, "font", "montserrat", "anton"), row(5, "font", "montserrat", "poppins"),
    ];
    const { proposals, counts } = proposalsFromEdits(rows, stored(range(1, 5)));
    expect(counts.editedCuts).toBe(5);
    expect(proposals).toHaveLength(1);
    const p = proposals[0];
    expect(p).toMatchObject({ kind: "caption_position", path: "captions.placement", cuts: 3, of: 5, value: { captions: { placement: { slot: "top" } } }, category: "captions" });
    expect(p.buildIds.sort()).toEqual(["b1", "b2", "b3"]);
    expect(proposalSays(p)).toBe("You changed where the captions sit to the top in 3 of the last 5 cuts you changed by hand.");
    expect(proposalFrom(p.from)).toBe("SOCIA had set it to the bottom on 2 cuts and lower down on 1 cut.");
    expect(p.key).toBe(proposalKey("caption_position", "top"));
  });

  it("two cuts are not enough, and three in six is less than three in five", () => {
    const two = [row(1, "caption_position", "bottom", "top"), row(2, "caption_position", "bottom", "top")];
    expect(proposalsFromEdits(two, stored([1, 2])).proposals).toEqual([]);
    const six = [...range(1, 3).map((i) => row(i, "caption_position", "bottom", "top")), ...range(4, 6).map((i) => row(i, "font", "montserrat", "anton"))];
    expect(proposalsFromEdits(six, stored(range(1, 6))).proposals.filter((p) => p.kind === "caption_position")).toEqual([]);
    // Anton on three of six as well: neither is proposed.
    expect(proposalsFromEdits(six, stored(range(1, 6))).proposals).toEqual([]);
  });

  it("a cut that does not have the thing is not counted against it: captions on 3 cuts of 6, where only those 3 have a style", () => {
    const rows = [...range(1, 3).map((i) => row(i, "caption_position", "bottom", "top")), ...range(4, 6).map((i) => row(i, "length", 12, 10))];
    const cuts = new Map([...stored([1, 2, 3]), ...stored([4, 5, 6], noStyle)]);
    const p = proposalsFromEdits(rows, cuts).proposals.find((x) => x.kind === "caption_position");
    expect(p).toMatchObject({ cuts: 3, of: 3, everyCut: false });
  });

  it("the review's case: 8 cuts changed by hand, captions moved to the top on the 3 oldest, the 5 newest have no style: the sentence and the name say which cuts were counted", () => {
    const rows = [...range(1, 3).map((i) => row(i, "caption_position", "bottom", "top")), ...range(4, 8).map((i) => row(i, "length", 12, 10))];
    const cuts = new Map([...stored([1, 2, 3]), ...stored(range(4, 8), noStyle)]);
    const p = proposalsFromEdits(rows, cuts).proposals.find((x) => x.kind === "caption_position")!;
    expect(p).toMatchObject({ cuts: 3, of: 3, everyCut: false });
    expect(proposalSays(p)).toBe("You changed where the captions sit to the top in 3 of the last 3 cuts you changed by hand that had a style set.");
    expect(proposalName(p)).toBe("Where the captions sit: the top (3 of the last 3 cuts you changed by hand that had a style set)");
  });

  it("each form is true of the count it carries: plain only where the counted cuts are the last ones changed by hand", () => {
    // Plain: every one of the last 5 cuts changed by hand has a style.
    const plain = [...range(1, 3).map((i) => row(i, "caption_position", "bottom", "top")), ...range(4, 5).map((i) => row(i, "length", 12, 10))];
    const all = editedCuts(plain);
    const p = proposalsFromEdits(plain, stored(range(1, 5))).proposals.find((x) => x.kind === "caption_position")!;
    expect(p.everyCut).toBe(true);
    expect(all.slice(0, p.of).length).toBe(p.of);
    expect(proposalSays(p)).toBe("You changed where the captions sit to the top in 3 of the last 5 cuts you changed by hand.");
    // An older cut without a style, outside the newest counted ones, does not make the plain form false: it is never "last".
    const older = [row(0, "length", 12, 10, 0), ...plain];
    const q = proposalsFromEdits(older, new Map([...stored(range(1, 5)), ...stored([0], noStyle)])).proposals.find((x) => x.kind === "caption_position")!;
    expect(q).toMatchObject({ of: 5, everyCut: false });
    // (It was passed over while looking for a sixth, so the qualified form is used: still true, every counted cut had a style.)
    expect(proposalSays(q)).toMatch(/that had a style set\.$/);
    // Every thing with a style path has words for what a cut must have, and they hold against what is read from a cut.
    const bare = noStyle();
    const withStyle = styled();
    for (const [kind, words] of Object.entries(HAD_WORDS)) {
      const read = FEEDBACK_THINGS[kind as FeedbackKind].read;
      if (words === "a style set") { expect(read(bare), kind).toBeNull(); expect(read(withStyle), kind).not.toBeNull(); }
    }
    for (const k of FEEDBACK_KINDS) if (FEEDBACK_THINGS[k].path) expect(HAD_WORDS[k], k).toBeTruthy();
  });

  it("a cut whose stored version cannot be read cannot be checked: where one stands among the cuts counted, nothing is proposed for that thing", () => {
    const rows = [...range(1, 3).map((i) => row(i, "caption_position", "bottom", "top")), ...range(4, 6).map((i) => row(i, "length", 12, 10))];
    const out = proposalsFromEdits(rows, stored([1, 2, 3]));
    expect(out.proposals.find((x) => x.kind === "caption_position")).toBeUndefined();
    // Older than the ten cuts counted, it is never reached; while fewer than ten are counted it is, and blocks.
    const newer = [...range(2, 7).map((i) => row(i, "caption_position", "bottom", "top")), ...range(8, 11).map((i) => row(i, "font", "inter", "anton")), row(1, "length", 12, 10)];
    expect(proposalsFromEdits(newer, stored(range(2, 11))).proposals.find((x) => x.kind === "caption_position")).toMatchObject({ cuts: 6, of: 10, everyCut: true });
    expect(proposalsFromEdits(newer.filter((r) => !["b8", "b9"].includes(r.buildId)), stored(range(2, 11))).notProposed).toContainEqual(expect.objectContaining({ kind: "caption_position", why: "unchecked" }));
  });

  it("only the last ten cuts count, each once: the newest weigh no more than the old, however many saves changed them", () => {
    // Twelve cuts. The newest ten: top on six of them (one changed by twenty saves). The two oldest also top, outside the window.
    const rows = [
      ...range(1, 2).map((i) => row(i, "caption_position", "bottom", "top")),
      ...range(3, 8).map((i) => row(i, "caption_position", "bottom", "top", i, i === 8 ? { changes: 20 } : {})),
      ...range(9, 12).map((i) => row(i, "font", "montserrat", "anton")),
    ];
    const p = proposalsFromEdits(rows, stored(range(1, 12))).proposals.find((x) => x.kind === "caption_position")!;
    expect(p).toMatchObject({ cuts: 6, of: 10 });
    // Six cuts with top in all, but one is the eleventh newest: five of the last ten is not enough.
    const old = [...range(1, 6).map((i) => row(i, "caption_position", "bottom", "top")), ...range(7, 11).map((i) => row(i, "font", "montserrat", "anton"))];
    expect(proposalsFromEdits(old, stored(range(1, 11))).proposals.find((x) => x.kind === "caption_position")).toBeUndefined();
  });

  it("the same change means the same value: top three times is proposed, top twice and middle twice is not", () => {
    const mixed = [row(1, "caption_position", "bottom", "top"), row(2, "caption_position", "bottom", "top"), row(3, "caption_position", "bottom", "middle"), row(4, "caption_position", "bottom", "middle")];
    expect(proposalsFromEdits(mixed, stored(range(1, 4))).proposals).toEqual([]);
  });

  it("only cuts SOCIA made count: changes to the person's own edits are not changes to what SOCIA made", () => {
    const rows = range(1, 4).map((i) => row(i, "caption_position", "bottom", "top", i, { cutBy: "person" }));
    const out = proposalsFromEdits(rows, stored(range(1, 4)));
    expect(out.proposals).toEqual([]);
    expect(out.counts).toEqual({ editedCuts: 0, rows: 0, ownEditRows: 4 });
  });

  it("a repeated change with no style value is counted and not proposed; a dismissed one is not offered again for the same value", () => {
    const sizes = range(1, 3).map((i) => row(i, "caption_size", "m", "l"));
    expect(proposalsFromEdits(sizes, stored(range(1, 3)))).toMatchObject({ proposals: [], notProposed: [{ kind: "caption_size", cuts: 3, of: 3, why: "no_style_value" }] });
    const shown = range(1, 3).map((i) => row(i, "captions_shown", true, false));
    expect(proposalsFromEdits(shown, stored(range(1, 3))).proposals).toEqual([]);
    const tops = range(1, 3).map((i) => row(i, "caption_position", "bottom", "top"));
    const gone = new Set([proposalKey("caption_position", "top")]);
    expect(proposalsFromEdits(tops, stored(range(1, 3)), gone)).toMatchObject({ proposals: [], notProposed: [{ kind: "caption_position", why: "dismissed" }] });
    // Dismissing top does not hide middle.
    const middles = range(1, 3).map((i) => row(i, "caption_position", "bottom", "middle"));
    expect(proposalsFromEdits(middles, stored(range(1, 3)), gone).proposals).toHaveLength(1);
  });

  it("a cut is one cut however many times it was made again: read in its latest making only, and ordered by the person's latest change on it", () => {
    const rows = [row(1, "font", "inter", "anton", 1), row(1, "font", "inter", "anton", 9, { cutRound: 1 }), row(1, "caption_position", "bottom", "top", 2), row(2, "caption_position", "bottom", "top", 5)];
    const cuts = editedCuts(rows);
    expect(cuts.map((c) => [c.key, c.cutRound, Array.from(c.rows.keys())])).toEqual([["b1", 1, ["font"]], ["b2", 0, ["caption_position"]]]);
  });

  it("the review's case: one cut made three times with the captions moved to the top each time is one cut, not offered", () => {
    const rows = [0, 1, 2].map((round) => row(1, "caption_position", "bottom", "top", 1 + round, { cutRound: round }));
    const out = proposalsFromEdits(rows, stored([1]));
    expect(out.counts.editedCuts).toBe(1);
    expect(out.proposals).toEqual([]);
  });
});
