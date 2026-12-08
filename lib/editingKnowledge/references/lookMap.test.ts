// A competitor Reel's look put onto a brand's reference (./lookMap.ts): only the look's own words, in the "as seen"
// places, marked as a model's reading of frames with its confidence, never as measured. Every record is made up.

import { describe, expect, it } from "vitest";
import { referenceInput } from "../types";
import { SEEN_LEAVES } from "../style";
import type { Typography } from "@/lib/videoObservations/typography";
import type { Composition } from "@/lib/videoObservations/visual";
import { LOOK_MARK, LOOK_SAID, lookOntoReference } from "./lookMap";
import { referenceFromWatched } from "./map";

const NOW = new Date("2026-12-07T10:00:00.000Z");
const EDIT = { durationSec: 12, measuredSec: 12, cuts: [3, 7], cutsPer10s: 1.7, medianShotSec: 4, firstCutSec: 3 };
const base = referenceInput.parse(referenceFromWatched({
  id: "R1", url: "https://www.instagram.com/reel/TESTlook01/", platform: "instagram", account: "TEST", handle: null, thumb: null, caption: null, publishedAt: null,
  views: 10, likes: 1, comments: 0, multiplier: null, basis: "views", proven: true, format: "process", onScreenText: null, textSeen: false, hook: null,
  cta: { kind: "none", text: null }, textStyle: null, framing: null, read: "caption", editing: EDIT,
}, { niche: null, now: NOW }));

const el = (over: Partial<Typography["elements"][number]> = {}): Typography["elements"][number] => ({
  role: "caption", frames: [0, 1], font: { category: "sans", width: "cannot_tell", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff",
  align: "center", position: "lower_middle", lineSpacing: "cannot_tell", shadow: "none", outline: "thin", outlineColor: "#000000", background: "none", backgroundColor: "cannot_tell",
  highlight: "color", highlightColor: "#ffd400", grouping: "two_or_three_words", animation: "cannot_tell", confidence: "medium", seen: { firstSec: 1, lastSec: 5.5, frames: 2 }, ...over,
});
const typo = (elements = [el()]): Typography => ({ version: 1, hasText: elements.length > 0, elements, hierarchy: [], notes: [] });
const comp: Composition = { version: 1, notes: [], frames: [
  { frame: 0, atSec: 1, framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high" },
  { frame: 1, atSec: 5.5, framing: "close_up", subject: "hands_or_process", angle: "top_down", subjectPlace: "cannot_tell", people: "none", confidence: "low" },
] };
const look = (t: Typography | null, c: Composition | null = comp) => ({ key: "ig:TESTlook01", typography: t, composition: c });

describe("a look onto a reference (5d)", () => {
  it("captions and each kind of text in the schema's 'as seen' places, only what the look could tell", () => {
    const p = lookOntoReference(base, look(typo([el(), el({ role: "headline", grouping: "one_word", confidence: "high", seen: { firstSec: 0.5, lastSec: 0.5, frames: 1 }, frames: [0] })])))!;
    expect(p.characteristics.captions?.seen).toEqual({ font: { category: "sans" }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", shadow: "none", outline: "thin", outlineColor: "#000000", background: "none", highlight: "color", highlightColor: "#ffd400", grouping: "two_or_three_words" });
    // Grouping is a caption's only.
    expect(p.characteristics.typography?.headlineSeen).not.toHaveProperty("grouping");
    // Framing: what more than half the frames that said something agree on; a part they split on is left out.
    expect(p.characteristics.composition?.seen).toEqual({ framing: "close_up", angle: "top_down", subjectPlace: "center", people: "none" });
    // The measured pace is untouched.
    expect(p.characteristics.pacing).toEqual(base.characteristics.pacing);
    expect(referenceInput.safeParse({ ...base, ...p }).success).toBe(true);
  });

  it("marked as a model's reading of frames with its confidence, never as measured", () => {
    const p = lookOntoReference(base, look(typo()))!;
    const mine = p.observations.filter((o) => o.text.startsWith(LOOK_MARK));
    expect(mine.map((o) => [o.kind, o.basis, o.fromSec, o.toSec])).toEqual([["caption", "described", 1, 5.5], ["framing", "described", 1, 5.5]]);
    expect(mine[0].text).toBe(LOOK_SAID.text("Captions", 2, "medium"));
    expect(mine[1].text).toBe(LOOK_SAID.framing(2, "low"));
    expect(mine.every((o) => /a model/.test(o.text) && /Not measured/.test(o.text))).toBe(true);
    expect(p.limitations).toContain(LOOK_SAID.limitation);
    // The places it fills are the schema's "as seen" places, which retrieval takes out of a reference's lendable style
    // (retrieve.ts reachable; ../retrieveCompetitorRefs.test.ts).
    for (const path of ["captions.seen", "composition.seen"]) expect(SEEN_LEAVES).toHaveProperty([path]);
    // The shot observations stay measured, and nothing of the look is.
    expect(p.observations.filter((o) => o.basis === "measured").every((o) => o.kind === "shot")).toBe(true);
  });

  it("a second look replaces the first, never piles up; nothing to add gives nothing", () => {
    const once = lookOntoReference(base, look(typo()))!;
    const twice = lookOntoReference({ ...base, ...once }, look(typo([el({ color: "#ff0000", confidence: "high" })]), null))!;
    expect(twice.characteristics.captions?.seen?.color).toBe("#ff0000");
    expect(twice.characteristics.composition).toBeUndefined();
    expect(twice.observations.filter((o) => o.text.startsWith(LOOK_MARK))).toHaveLength(1);
    expect(twice.limitations.filter((l) => l === LOOK_SAID.limitation)).toHaveLength(1);
    expect(lookOntoReference(base, look(null, null))).toBeNull();
    expect(lookOntoReference(base, null)).toBeNull();
    expect(lookOntoReference(base, look(typo([el({ font: { category: "cannot_tell", width: "cannot_tell", name: null }, weight: "cannot_tell", size: "cannot_tell", letterCase: "cannot_tell", color: "cannot_tell", align: "cannot_tell", position: "cannot_tell", shadow: "cannot_tell", outline: "cannot_tell", outlineColor: "cannot_tell", background: "cannot_tell", highlight: "cannot_tell", highlightColor: "cannot_tell", grouping: "cannot_tell" })]), null))).toBeNull();
  });

  it("a reference SOCIA had only the link of gains footage and becomes partial", () => {
    const started = { ...base, characteristics: {}, observations: [], availability: { metadata: false, thumbnail: false, footage: false, audio: false, transcript: false }, analysisStatus: "pending" as const };
    const p = lookOntoReference(started, look(typo()))!;
    expect([p.availability.footage, p.analysisStatus]).toEqual([true, "partial"]);
    expect(referenceInput.safeParse({ ...started, ...p }).success).toBe(true);
  });
});
