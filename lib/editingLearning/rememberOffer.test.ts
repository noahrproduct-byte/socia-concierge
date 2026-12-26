// What a save offers to remember (./rememberOffer.ts): only things the save named as changed by hand, that really
// changed, and that the route can keep (./remember.ts refuses the rest); and everything an offer says is what the
// route says once saved, without its lead. The lab's fixture (components/studio/labRememberOffers.json) is held to it.

import { describe, expect, it } from "vitest";
import type { Edl } from "@/lib/studioClips/types";
import { DEFAULT_STYLE, type EdlStyle } from "@/lib/studioClips/style";
import { FEEDBACK_KINDS, FEEDBACK_THINGS } from "@/lib/editingDna/feedback";
import { savedLevelWords } from "@/lib/editingDna/supportLevel";
import LAB from "@/components/studio/labRememberOffers.json";
import { rememberOffers } from "./rememberOffer";
import { REMEMBER_NOTES } from "./words";

const seg = (id: string, transition?: string) => ({ id, clipId: "c", in: 0, out: 3, role: "body", note: "", ...(transition ? { transition } : {}) });
const cut = (style: Partial<EdlStyle> = {}, captions: Partial<EdlStyle["captions"]> = {}, extra: Partial<Edl> = {}): Edl =>
  ({ segments: [seg("s1")], style: { ...DEFAULT_STYLE, ...style, captions: { ...DEFAULT_STYLE.captions, ...captions } }, ...extra } as unknown as Edl);
const BEFORE = cut();

describe("which hand changes are offered", () => {
  it("a thing named by hand that changed, at its value as saved", () => {
    const [o] = rememberOffers({ before: BEFORE, after: cut({}, { position: "top" }) }, ["caption_position"]);
    expect(o).toMatchObject({ kind: "caption_position", value: "top", name: "Where the captions sit: the top" });
  });

  it("nothing for a thing the save did not name by hand, or that did not change", () => {
    expect(rememberOffers({ before: BEFORE, after: cut({}, { position: "top" }) }, [])).toEqual([]);
    expect(rememberOffers({ before: BEFORE, after: cut({}, { position: "top" }) }, ["font"])).toEqual([]);
    expect(rememberOffers({ before: BEFORE, after: BEFORE }, [...FEEDBACK_KINDS])).toEqual([]);
  });

  it("nothing the route would refuse to keep: no place in the style schema, or a value it cannot keep", () => {
    const after = cut({}, { size: "l", highlight: "#00ff00", position: "lower", followFont: true }, { captions: null, captionsOff: true } as Partial<Edl>);
    expect(rememberOffers({ before: { ...BEFORE, captions: { source: "transcript" } } as Edl, after }, ["caption_size", "caption_highlight", "caption_position", "caption_font", "captions_shown"])).toEqual([]);
    // Mixed transitions: no one transition to keep.
    const mixed = { ...BEFORE, segments: [seg("a"), seg("b", "fade"), seg("c")] } as Edl;
    expect(rememberOffers({ before: { ...BEFORE, segments: [seg("a"), seg("b"), seg("c")] } as Edl, after: mixed }, ["transitions"])).toEqual([]);
  });

  it("each thing the route can keep is offered when changed by hand", () => {
    const after = { ...cut({ font: "anton", textBox: "dark", accent: "#FF0000" }, { preset: "karaoke", position: "top", animation: "pop", font: "bebas" }), segments: [seg("a"), seg("b", "fade")] } as unknown as Edl;
    const before = { ...BEFORE, segments: [seg("a"), seg("b")] } as Edl;
    const kinds = rememberOffers({ before, after }, [...FEEDBACK_KINDS]).map((o) => o.kind).sort();
    // The fade overlaps the two shots, so the video plays a little shorter, but the cut holds the same footage:
    // the person set no length, so none is offered here; it is below.
    expect(kinds).toEqual(["brand_colour", "caption_animation", "caption_font", "caption_position", "caption_style", "font", "text_background", "transitions"]);
    const longer = { ...BEFORE, segments: [{ ...seg("s1"), out: 4.5 }] } as Edl;
    expect(rememberOffers({ before: BEFORE, after: longer }, ["length"]).map((o) => o.name)).toEqual(["Length: 4.5 seconds"]);
    // A sped-up shot is offered at the length it plays, not the footage it was cut from (the 2026-12-25 fault:
    // "Length: 45.4 seconds" on a video that played for 35.6).
    const fast = { ...BEFORE, segments: [{ ...seg("s1"), out: 4.5, motion: { speed: { rate: 2, rampSec: 0 } } }] } as Edl;
    const [o] = rememberOffers({ before: BEFORE, after: fast }, ["length"]);
    expect(o.name).toBe(`Length: ${FEEDBACK_THINGS.length.read(fast)} seconds`);
    expect(FEEDBACK_THINGS.length.read(fast)).toBeLessThan(FEEDBACK_THINGS.length.read(longer) as number);
  });
});

describe("the length is offered only when the footage in the cut changed", () => {
  const shots = (...segs: object[]) => ({ ...BEFORE, segments: segs }) as unknown as Edl;
  const length = (e: Edl) => FEEDBACK_THINGS.length.read(e);

  it("not when shots are moved: a fade that changes place can shift the playing time", () => {
    const before = shots(seg("a"), seg("b", "fade"), seg("c"));
    const after = shots(seg("b", "fade"), seg("a"), seg("c"));
    expect(length(after)).not.toBe(length(before));
    expect(rememberOffers({ before, after }, [...FEEDBACK_KINDS]).map((o) => o.kind)).not.toContain("length");
  });

  it("not when a shot with a fade is split in two", () => {
    const before = shots(seg("a"), seg("b", "fade"));
    const after = shots(seg("a"), { ...seg("b1", "fade"), out: 1.5 }, { ...seg("b2", "fade"), in: 1.5 });
    expect(length(after)).not.toBe(length(before));
    expect(rememberOffers({ before, after }, [...FEEDBACK_KINDS]).map((o) => o.kind)).not.toContain("length");
  });

  it("when a shot is trimmed, added or taken out, at the length the video then plays", () => {
    const before = shots(seg("a"), seg("b", "fade"), seg("c"));
    const trimmed = shots(seg("a"), seg("b", "fade"), { ...seg("c"), out: 2 });
    expect(rememberOffers({ before, after: trimmed }, ["length"]).map((o) => o.name)).toEqual([`Length: ${length(trimmed)} seconds`]);
    const fewer = shots(seg("a"), seg("b", "fade"));
    expect(rememberOffers({ before, after: fewer }, ["length"]).map((o) => o.name)).toEqual([`Length: ${length(fewer)} seconds`]);
    const more = shots(seg("a"), seg("b", "fade"), seg("c"), seg("d"));
    expect(rememberOffers({ before, after: more }, ["length"]).map((o) => o.name)).toEqual([`Length: ${length(more)} seconds`]);
  });
});

describe("what an offer says is what the route says once saved", () => {
  it("for each scope, the route's sentence without its lead, at the value's level, confirmed or not", () => {
    const [o] = rememberOffers({ before: BEFORE, after: cut({}, { position: "top" }) }, ["caption_position"]);
    for (const c of ["confirmed", "notConfirmed"] as const) {
      const brand = savedLevelWords(o.scopes.brand.level as never, REMEMBER_NOTES.savedBrand)[c];
      expect(`${REMEMBER_NOTES.savedBrand} ${o.scopes.brand.does[c]}`).toBe(brand);
      const project = `${savedLevelWords(o.scopes.project.level as never, REMEMBER_NOTES.savedProject)[c]} ${REMEMBER_NOTES.projectOnly}`;
      expect(`${REMEMBER_NOTES.savedProject} ${o.scopes.project.does[c]}`).toBe(project);
    }
    expect(o.scopes.brand.label).toBe("Partially supported");
  });

  it("the lab's fixture is exactly what the server offers for where the captions sit", () => {
    const made = (["top", "middle", "bottom"] as const).flatMap((position) => rememberOffers({ before: BEFORE, after: cut({}, { position }) }, ["caption_position"]));
    expect(made).toEqual(LAB);
  });
});
