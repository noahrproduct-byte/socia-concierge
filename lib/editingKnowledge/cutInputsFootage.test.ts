// A cut the decision step makes: the format from the clips' own cards where nothing else gives one, and the videos the
// person added on My editing style as chosen references that lend as a started Reel does. Synthetic records only.

import { describe, expect, it } from "vitest";
import { requestFor, type CutKnowledgeArgs } from "./cut";
import { MY_STYLE_REFS, filledInputs, footageFormat, requestRecordOf, sourcesOf } from "./cutInputs";
import { retrieveEditingContext } from "./retrieve";
import { REQUEST_SOURCES } from "@/lib/creativeDecision/types";
import { P1, WS_A, WS_B, deps, pref, ref, seen, stated } from "./testFixtures";

const link = (n: number) => `https://www.instagram.com/reel/TESTmine0${n}/`;
const row = (n: number, over: Record<string, unknown> = {}, ws = WS_A) => ref(ws, {
  platform: "instagram", contentUrl: link(n), accountHandle: null, accountName: null, industry: "cafe",
  source: "competitor", isSynthetic: true, availability: seen, analysisStatus: "completed", analyzedAt: "2026-11-20T00:00:00.000Z",
  characteristics: { captions: { seen: { position: "top", letterCase: "upper" } } },
  observations: [{ fromSec: 0, toSec: 3, kind: "caption", text: "Look: Captions as a model saw them in 2 still frames; the model's confidence: high. Not measured.", basis: "described" }],
  ...over,
} as never, { id: `eeeeeeee-6f00-4000-8000-0000000000${ws === WS_A ? "a" : "b"}${n}` });
const STARTED = "https://www.instagram.com/reel/TESTstart01/";

describe("footageFormat", () => {
  it("the format a strict majority of the cut's clips are read as; a clip with no card or no format counts as none", () => {
    expect(footageFormat([{ format: "restaurant" }, { format: "restaurant" }, { format: "pov" }], true)).toBe("restaurant");
    expect(footageFormat([{ format: "restaurant" }, { format: "pov" }], true)).toBeNull();
    expect(footageFormat([{ format: "restaurant" }, null, {}], true)).toBeNull();
    expect(footageFormat([{ format: "restaurant" }, { format: "restaurant" }, null], true)).toBe("restaurant");
    expect(footageFormat([], true)).toBeNull();
    // Only a format of the list.
    expect(footageFormat([{ format: "unclear" }, { format: "vlog" }], true)).toBeNull();
  });
  it("never talking_head for footage with no speech", () => {
    expect(footageFormat([{ format: "talking_head" }], false)).toBeNull();
    expect(footageFormat([{ format: "talking_head" }], null)).toBe("talking_head");
  });
});

describe("filledInputs: the format from footage", () => {
  it("only where no kind is chosen and the brand's videos give none, recorded as footage", () => {
    expect(filledInputs({ footage: "restaurant" })).toMatchObject({ format: "restaurant", sources: { format: "footage" } });
    expect(filledInputs({ kind: "talking head", footage: "restaurant" })).toMatchObject({ format: "talking_head", sources: { format: "kind" } });
    // A chosen kind that is no format still fills nothing: the footage does not step in for the person's choice.
    expect(filledInputs({ kind: "test recipes", footage: "restaurant" })).toMatchObject({ format: null, sources: { format: "none" } });
    expect(filledInputs({ dna: { format: "pov", from: "dna_dominant" }, footage: "restaurant" })).toMatchObject({ format: "pov", sources: { format: "dna_dominant" } });
    expect(filledInputs({ footage: "vlog" as never })).toMatchObject({ format: null, sources: { format: "none" } });
    expect(sourcesOf("talking head", null, null, null, { footage: "pov" })).toEqual({ kind: "talking head" });
    expect(sourcesOf(null, null, null, { format: "pov", from: "dna_dominant" }, { footage: "restaurant" })).not.toHaveProperty("footage");
    const rec = requestRecordOf(filledInputs({ footage: "restaurant" }));
    expect(rec?.format).toEqual({ value: "restaurant", from: "footage" });
  });
});

describe("filledInputs: My editing style's references", () => {
  it("the brand's rows for the links, in order, after a started Reel, each once, at most MY_STYLE_REFS", () => {
    const rows = [1, 2, 3, 4, 5].map((n) => row(n));
    const st = row(9, { contentUrl: STARTED, source: "user_selected" });
    const f = filledInputs({ myStyle: [link(2), link(1), link(2), link(3), link(4)] }, { brandId: WS_A, references: rows });
    expect(f.referenceIds).toEqual([rows[1].id, rows[0].id, rows[2].id]);
    expect(f.referenceIds).toHaveLength(MY_STYLE_REFS);
    expect(f.sources.references).toBe("my_style");
    const g = filledInputs({ startedReel: "TESTstart01", myStyle: [STARTED, link(1)] }, { brandId: WS_A, references: [...rows, st] });
    expect(g.referenceIds).toEqual([st.id, rows[0].id]);
    expect(g.sources.references).toBe("started_reel_and_my_style");
    expect(requestRecordOf(g)?.references).toEqual({ count: 2, from: "started_reel_and_my_style" });
    expect(REQUEST_SOURCES.references).toContain("started_reel_and_my_style");
    // Only My editing style's own rows are marked as chosen: the started Reel's row lends only when it is user_selected.
    expect(g.myStyleIds).toEqual([rows[0].id]);
    const scanned = row(8, { contentUrl: STARTED, source: "competitor" });
    const h = filledInputs({ startedReel: "TESTstart01", myStyle: [link(1)] }, { brandId: WS_A, references: [...rows, scanned] });
    expect(h.referenceIds).toEqual([scanned.id, rows[0].id]);
    expect(h.myStyleIds).toEqual([rows[0].id]);
  });
  it("another brand's row, a link the library holds no row for, or no brand: nothing", () => {
    expect(filledInputs({ myStyle: [link(1)] }, { brandId: WS_A, references: [row(1, {}, WS_B)] }).referenceIds).toBeNull();
    expect(filledInputs({ myStyle: [link(6)] }, { brandId: WS_A, references: [row(1)] }).referenceIds).toBeNull();
    expect(filledInputs({ myStyle: [link(1)] }, { brandId: null, references: [row(1)] }).referenceIds).toBeNull();
    expect(sourcesOf(null, null, null, null, { myStyle: [] })).toEqual({});
  });
});

const ARGS: CutKnowledgeArgs = { client: null, ownerId: "u-test", wsId: WS_A, brief: { prompt: "TEST a short video about our morning dish", expanded: null, chosen: null, guide: null }, industry: "TEST cafe", projectId: P1, decisionStep: true };

describe("requestFor: My editing style's references lend as a started Reel does", () => {
  it("reads the references once, names them in the request and lends what a look saw on them, whatever their row's source", async () => {
    let reads = 0;
    const r = row(1);
    const base = deps({ refs: [r], techniques: [] });
    const counting = { ...base, loadReferences: async () => { reads++; return base.loadReferences(); } };
    const { req, deps: d, filled } = await requestFor({ ...ARGS, sources: { myStyle: [link(1)] } }, counting);
    expect(req).toMatchObject({ referenceIds: [r.id] });
    expect(d.lendChosen).toBe(true);
    expect([...(d.chosenIds ?? [])]).toEqual([r.id]);
    expect(filled?.sources.references).toBe("my_style");
    const pkg = await retrieveEditingContext(req!, d);
    expect(reads).toBe(1);
    expect(pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)?.style).toEqual({ captions: { placement: { slot: "top" }, case: "upper" } });
  });

  it("never a place a preference holds", async () => {
    const r = row(1);
    const p = pref(WS_A, { ...stated, category: "captions", name: "TEST captions at the bottom", value: { captions: { placement: { slot: "bottom" } } } });
    const { req, deps: d } = await requestFor({ ...ARGS, sources: { myStyle: [link(1)] } }, deps({ refs: [r], prefs: [p], techniques: [] }));
    const pkg = await retrieveEditingContext(req!, d);
    expect(pkg.decisions.find((x) => x.path === "captions.placement")?.winner).toMatchObject({ rank: "confirmed_preference", value: { slot: "bottom" } });
    expect(pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)?.style?.captions?.placement).toBeUndefined();
  });

  it("the same competitor row not added on My editing style lends nothing new", async () => {
    const r = row(1);
    const { req, deps: d } = await requestFor({ ...ARGS, sources: { kind: "talking head" } }, deps({ refs: [r], techniques: [] }));
    const pkg = await retrieveEditingContext({ ...req!, referenceIds: [r.id] }, d);
    expect(d.chosenIds).toBeUndefined();
    expect(pkg.parts.competitive.find((i) => i.provenance.entryId === r.id)?.style).toBeUndefined();
  });
});
