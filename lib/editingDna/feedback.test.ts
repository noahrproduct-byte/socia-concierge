import { describe, expect, it } from "vitest";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { FEEDBACK_KINDS, FEEDBACK_THINGS, netChanges, sameValue, stepsBetween, type NetChange } from "./feedback";
import { schemaPaths } from "./support";

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
/** A cut of two shots with captions and the default look. */
function cut(): Edl {
  const { edl } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }, { clipId: "clip-b", in: 1, out: 4.5 }], text: [], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  return edl;
}
const changed = (f: (e: Edl) => void): Edl => { const e = cut(); f(e); return e; };
const kinds = (a: Edl, b: Edl) => stepsBetween(a, b).map((s) => s.kind);

describe("what a save changed on a cut", () => {
  it("nothing, when the cut is the same or only things outside the list moved", () => {
    expect(stepsBetween(cut(), cut())).toEqual([]);
    expect(stepsBetween(cut(), changed((e) => { e.caption = "TEST another caption"; e.notes = ["TEST"]; e.cta = "TEST ask"; }))).toEqual([]);
  });

  it("each listed thing, alone, with the state it had and the state it has, as the editor holds them", () => {
    const one = (f: (e: Edl) => void) => stepsBetween(cut(), changed(f));
    expect(one((e) => { e.style!.font = "anton"; })).toEqual([{ kind: "font", path: "typography.font", from: DEFAULT_STYLE.font, to: "anton" }]);
    expect(one((e) => { e.style!.captions.font = "anton"; })).toEqual([{ kind: "caption_font", path: "captions.font", from: DEFAULT_STYLE.captions.font, to: "anton" }]);
    expect(one((e) => { delete e.style!.captions.font; e.style!.captions.followFont = true; })).toEqual([{ kind: "caption_font", path: "captions.font", from: DEFAULT_STYLE.captions.font, to: "same_as_text" }]);
    expect(one((e) => { delete e.style!.captions.font; })).toEqual([{ kind: "caption_font", path: "captions.font", from: DEFAULT_STYLE.captions.font, to: null }]);
    expect(one((e) => { e.style!.textBox = "dark"; })).toEqual([{ kind: "text_background", path: "typography.background", from: DEFAULT_STYLE.textBox, to: "dark" }]);
    expect(one((e) => { e.style!.accent = "#FF3366"; })).toEqual([{ kind: "brand_colour", path: "color.brandColors", from: DEFAULT_STYLE.accent.toLowerCase(), to: "#ff3366" }]);
    expect(one((e) => { e.style!.captions.preset = "highlight"; })).toMatchObject([{ kind: "caption_style", path: "captions.style", to: "highlight" }]);
    expect(one((e) => { e.style!.captions.position = "top"; })).toMatchObject([{ kind: "caption_position", path: "captions.placement", from: DEFAULT_STYLE.captions.position, to: "top" }]);
    expect(one((e) => { e.style!.captions.size = "l"; })).toMatchObject([{ kind: "caption_size", path: "captions.sizeFrac", to: "l" }]);
    expect(one((e) => { e.style!.captions.highlight = "#00FF00"; })).toMatchObject([{ kind: "caption_highlight", path: "captions.highlight", to: "#00ff00" }]);
    expect(one((e) => { e.style!.captions.animation = "none"; })).toEqual([{ kind: "caption_animation", path: "captions.animation", from: null, to: "none" }]);
    expect(one((e) => { e.captionsOff = true; })).toEqual([{ kind: "captions_shown", path: null, from: true, to: false }]);
    expect(one((e) => { e.segments[1].transition = "fade"; })).toEqual([{ kind: "transitions", path: "transitions.preferred", from: { cut: 1 }, to: { fade: 1 } }]);
  });

  it("the opening shot, the length and the number of shots", () => {
    const base = cut();
    const swapped = changed((e) => { e.segments.reverse(); });
    expect(stepsBetween(base, swapped)).toEqual([{ kind: "opening_shot", path: null, from: { clip: "clip-a", from: base.segments[0].in }, to: { clip: "clip-b", from: base.segments[1].in } }]);
    const trimmed = changed((e) => { e.segments[1].out -= 1; });
    const length = (e: Edl) => Math.round(e.segments.reduce((t, s) => t + (s.out - s.in), 0) * 10) / 10;
    expect(stepsBetween(base, trimmed)).toEqual([{ kind: "length", path: "pacing.durationSec", from: length(base), to: length(trimmed) }]);
    const oneShot = changed((e) => { e.segments.pop(); });
    expect(kinds(base, oneShot).sort()).toEqual(["length", "shots", "transitions"]);
    expect(stepsBetween(base, oneShot).find((s) => s.kind === "transitions")).toMatchObject({ from: { cut: 1 }, to: null });
    // Moving the first shot's start by less than a tenth of a second is not a new opening shot.
    expect(kinds(base, changed((e) => { e.segments[0].in += 0.01; e.segments[0].out += 0.01; }))).toEqual([]);
  });

  it("a cut with no style of its own, or no words to caption, has no state for those things: gaining one is a change from nothing", () => {
    const bare = changed((e) => { delete e.style; e.captions = null; });
    expect(FEEDBACK_KINDS.filter((k) => FEEDBACK_THINGS[k].read(bare) === null).sort()).toEqual(["brand_colour", "caption_animation", "caption_font", "caption_highlight", "caption_position", "caption_size", "caption_style", "captions_shown", "font", "text_background"]);
    const steps = stepsBetween(bare, cut());
    expect(steps.find((s) => s.kind === "font")).toEqual({ kind: "font", path: "typography.font", from: null, to: DEFAULT_STYLE.font });
    expect(steps.find((s) => s.kind === "captions_shown")).toMatchObject({ from: null, to: true });
  });

  it("every thing names a path the shared schema has, or none; and a cut that cannot be read gives nothing", () => {
    const paths = schemaPaths();
    for (const k of FEEDBACK_KINDS) { const p = FEEDBACK_THINGS[k].path; if (p !== null) expect(paths, k).toContain(p); }
    expect(Object.keys(FEEDBACK_THINGS).sort()).toEqual([...FEEDBACK_KINDS].sort());
    for (const odd of [null, undefined, {} as never, { segments: "x" } as never]) { expect(stepsBetween(odd, cut())).toEqual([]); expect(stepsBetween(cut(), odd)).toEqual([]); }
    // A cut with a broken part skips that thing and still reports the rest.
    const broken = changed((e) => { (e.style as unknown as { captions: null }).captions = null; e.style!.font = "anton"; });
    expect(kinds(cut(), broken)).toEqual(["font", "text_background"].filter((k) => k === "font"));
  });

  it("two states are the same state whatever the order of their keys", () => {
    expect(sameValue({ cut: 1, fade: 2 }, { fade: 2, cut: 1 })).toBe(true);
    expect([sameValue({ cut: 1 }, { cut: 2 }), sameValue({ cut: 1 }, { cut: 1, fade: 1 }), sameValue(null, { cut: 1 }), sameValue("a", "b"), sameValue(null, null), sameValue(1, 1)]).toEqual([false, false, false, false, true, true]);
  });
});

describe("what is kept for a cut after a save: the net change", () => {
  const step = (kind: "font" | "length", from: string | number, to: string | number) => ({ kind, path: null, from, to });
  it("a first change is kept with where the thing started", () => {
    expect(netChanges([], [step("font", "montserrat", "anton")])).toEqual([{ op: "insert", kind: "font", path: null, from: "montserrat", to: "anton" }]);
  });
  it("a later change moves only where it is now, and counts", () => {
    const kept: NetChange[] = [{ kind: "font", from: "montserrat", to: "anton", changes: 1 }];
    expect(netChanges(kept, [step("font", "anton", "playfair")])).toEqual([{ op: "update", kind: "font", to: "playfair", changes: 2 }]);
  });
  it("back where it started: the record goes, because in the end nothing was changed", () => {
    const kept: NetChange[] = [{ kind: "font", from: "montserrat", to: "playfair", changes: 2 }];
    expect(netChanges(kept, [step("font", "playfair", "montserrat")])).toEqual([{ op: "delete", kind: "font" }]);
  });
  it("where it started is the first state ever seen, even when a save in between went unrecorded; other things are untouched", () => {
    const kept: NetChange[] = [{ kind: "font", from: "montserrat", to: "anton", changes: 1 }, { kind: "length", from: 20, to: 18, changes: 3 }];
    // The step says it came from "inter" (a save nobody recorded): what is kept still starts at "montserrat".
    expect(netChanges(kept, [step("font", "inter", "playfair")])).toEqual([{ op: "update", kind: "font", to: "playfair", changes: 2 }]);
    // A step that lands where the record already is writes nothing.
    expect(netChanges(kept, [step("font", "inter", "anton")])).toEqual([]);
    expect(netChanges(kept, [])).toEqual([]);
  });
});
