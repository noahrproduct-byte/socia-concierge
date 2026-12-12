// existingStyle.ts savedOnCaptions against every way readExistingStyle can describe captions: true exactly where what
// a brand saved for its videos says something about captions (the one condition under which nothing of the captions
// as seen is carried, conflicts.ts carriedFrom). Pure. Every value is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { readExistingStyle, savedOnCaptions } from "./existingStyle";
import { retrieveEditingContext } from "./retrieve";
import { styleSpec } from "./style";
import { WS_A, deps, pref, stated } from "./testFixtures";

const brandStyle = (style: Record<string, unknown>) => ({ video: { brand: { style, width: 1080, height: 1920 } } });
const BASE = { font: "montserrat", accent: "#5b4bd6", textBox: "none" };
const on = (detail: unknown) => savedOnCaptions(readExistingStyle(detail, WS_A));
const videoStyle = (confirmed_at: string | null) => ({
  version: 1, read_at: "2026-11-20T00:00:00.000Z", confirmed_at, limitations: [],
  sources: [{ id: "1", from: "own", account: "TEST", permalink: null, thumb: null, views: null, multiple: null, seconds: 20 }],
  measured: { own: { seconds: 22, cutsPer10s: 2.5, palette: [] }, competitors: { seconds: 30, cutsPer10s: 4 } },
  identity: { background: "#111111", text: "#FFFFFF", accent: "#FFD400", palette: ["#111111"], font: "condensed", type: "Bold condensed capitals, centred", logo: { spot: "top-right", what: "TEST logo" }, characters: "", stage: "", formats: [] },
  structure: { hooks: [], pacing: "fast", spines: [], endings: [] },
});
const SHEET = (direction: Record<string, string>) => ({ video: { sheet: { direction, notes: [], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } });

describe("savedOnCaptions", () => {
  it("nothing saved, or saved settings with no caption in them: false", () => {
    for (const d of [null, undefined, {}, { video: {} }, brandStyle(BASE), brandStyle({ font: "anton" }), brandStyle({ textBox: "dark" }), brandStyle({ accent: "#ff0000" }), SHEET({ pace: "calm", transitions: "cuts" }), { videoStyle: videoStyle(null) }, { videoStyle: videoStyle("2026-11-28T10:00:00.000Z") }]) {
      expect([d, on(d)]).toEqual([d, false]);
    }
  });

  it("each caption field of the brand video style alone, with a value the editor accepts: true", () => {
    const fields: Record<string, unknown[]> = {
      position: ["top", "middle", "bottom", "lower"], size: ["s", "m", "l"], box: [true, false], uppercase: [true, false], preset: ["classic", "subtitle", "highlight"],
      highlight: ["#ff0000"], animation: ["none", "pop"], font: ["anton"], followFont: [true], textBox: ["none", "outline", "plain"],
    };
    let checked = 0;
    for (const [k, vs] of Object.entries(fields)) for (const v of vs) {
      const read = readExistingStyle(brandStyle({ ...BASE, captions: { [k]: v } }), WS_A);
      // Only where the reader took it as the person's (a value sanitizeStyle refuses is recorded as theirs too, below).
      expect([k, v, savedOnCaptions(read)]).toEqual([k, v, true]);
      checked++;
    }
    expect(checked).toBeGreaterThan(15);
  });

  it("a caption value the editor refuses, a caption field it does not know, captions that are not an object: true (each is the person's, recorded by name)", () => {
    for (const captions of [{ position: "sideways" }, { box: "yes" }, { highlight: "red" }, { size: 9 }, { TESTjunk: 1 }, "TEST not captions", 7, ["top"]]) {
      expect([captions, on(brandStyle({ ...BASE, captions }))]).toEqual([captions, true]);
    }
  });

  it("an empty captions object, or captions: null: nothing said about captions, so false", () => {
    for (const captions of [{}, null]) expect([captions, on(brandStyle({ ...BASE, captions }))]).toEqual([captions, false]);
  });

  it("the style sheet's captions choice (clean, bold, word) is a caption setting; a choice the editor does not have is recorded and counts too", () => {
    for (const c of ["clean", "bold", "word"]) expect([c, on(SHEET({ captions: c }))]).toEqual([c, true]);
    expect(on(SHEET({ captions: "zzz" }))).toBe(true);
  });

  it("defaults the reader filled in (B3, not confirmed) do not count: a style with no captions has them, and is false", () => {
    const read = readExistingStyle(brandStyle(BASE), WS_A);
    expect(read.dropped.some((d) => !d.confirmed && d.field.includes(".captions."))).toBe(true);
    expect(savedOnCaptions(read)).toBe(false);
    // The rule itself: an unconfirmed caption record does not count, a confirmed one does.
    expect(savedOnCaptions({ preferences: [], dropped: [{ confirmed: false, field: "x.captions.position", fields: [] }] })).toBe(false);
    expect(savedOnCaptions({ preferences: [], dropped: [{ confirmed: true, field: "x", fields: ["x.captions.size"] }] })).toBe(true);
    expect(savedOnCaptions({ preferences: [], dropped: [{ confirmed: true, field: "x", fields: ["x.captionsize", "x.subcaptions.y"] }] })).toBe(false);
    expect(savedOnCaptions({ preferences: [{ value: styleSpec.parse({ captions: { style: "subtitle" } }) }], dropped: [] })).toBe(true);
    expect(savedOnCaptions({ preferences: [{ value: { captions: {} } as never }, { value: null as never }], dropped: [] })).toBe(false);
  });

  it("whatever the reader returns for a field, retrieval and the screen ask the same function: a cut carries nothing exactly when it is true", async () => {
    const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST answer", value: styleSpec.parse({ captions: { seen: { position: "top", background: "box", highlight: "none" } } }) });
    const details = [null, brandStyle(BASE), brandStyle({ ...BASE, captions: { position: "lower" } }), brandStyle({ ...BASE, captions: { highlight: "#ff0000" } }), brandStyle({ ...BASE, captions: { TESTjunk: 1 } }), brandStyle({ ...BASE, captions: {} }), SHEET({ captions: "word" }), SHEET({ pace: "calm" }), { videoStyle: videoStyle(null) }];
    for (const d of details) {
      const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs: [answer], ...(d ? { detail: d } : {}) }));
      const carried = pkg.decisions.some((x) => x.winner.provenance.entryId === answer.id);
      expect([d, carried]).toEqual([d, !(d ? on(d) : false)]);
    }
  });
});
