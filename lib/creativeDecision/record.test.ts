// The decision record (docs/editor/CREATIVE_DECISIONS.md section 17): its schema, what it never holds, its bounds,
// and that today's package decisions and personalizeEdl changes map into it without losing a source, a rank or a
// loser. Built from a real package (retrieveEditingContext over the test fixtures), real resolveConflicts output, a
// real knowledge block and a real personalizeEdl run. Pure; no model call, no database.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl, TranscriptWord } from "@/lib/studioClips/types";
import { decidedByRejection as realByRejection, resolveConflicts, type Candidate, type Rejection } from "@/lib/editingKnowledge/conflicts";
import { contextBlock } from "@/lib/editingKnowledge/contextBlock";
import * as P from "@/lib/editingKnowledge/personalize";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { styleSpec, type StyleSpec } from "@/lib/editingKnowledge/style";
import { CONFLICT_PRIORITY, type EditingContextPackage, type Provenance } from "@/lib/editingKnowledge/types";
import { WS_A, WS_B, brandAPrefs, brandBPrefs, deps, pref, ref, seen, stated } from "@/lib/editingKnowledge/testFixtures";
import { DECISION_SOURCE } from "@/lib/editingDna/answers";
import {
  APPLIED_RANKS, decidedByRejection, decisionRecordFrom, FIXED_SOURCES, keptSource, lostBecause, RANK_WORDS, readDecision, scrubValue,
  SKIP_SENTENCES, skipExecution, SOURCE_NOT_KEPT, UNCHANGED,
} from "./record";
import { cutDecisionSchema, DECISION_INPUTS, jsonChars, RANKS, RECORD_MAX_CHARS, type CutDecision } from "./types";

const { CAPTION_EDGE_STEP, KEY_WORDS_STATED, LENGTH_HELD_ELSEWHERE, REJECTION_SETS_NOTHING, keyWordsRule, personalizeEdl } = P;

// Marker strings that appear nowhere but in what a person said or what was said in the footage: finding one in a
// record can only be a leak.
const M = { prompt: "ZQPROMPTMARK", expanded: "ZQEXPANDEDMARK", chosen: "ZQCHOSENMARK", guide: "ZQGUIDEMARK", transcript: "zqtranscriptmark", footage: "ZQFOOTAGEMARK", objective: "ZQOBJECTIVEMARK", reference: "ZQREFERENCEMARK" };
const BRIEF = { prompt: `Make it punchy ${M.prompt}`, expanded: `SOCIA's longer version ${M.expanded}`, chosen: `Fast pace ${M.chosen}`, guide: `Open on the dish ${M.guide}` };

const spoken = `this is ${M.transcript} the one dish we make every single morning`.split(" ");
const words: TranscriptWord[] = spoken.map((text, i) => ({ text, startMs: 500 + i * 350, endMs: 800 + i * 350, confidence: 0.9 }));
const forEdl: ClipForEdl[] = [{ id: "clip-a", position: 1, durationSec: 8, words, silences: null, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: true }];

/** A cut whose key words came from the speech, one of them the transcript's marker. */
function cut(style = DEFAULT_STYLE): Edl {
  const { edl } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(style));
  edl.emphasis = [M.transcript, "morning"];
  return edl;
}

async function pkgFor(ws: string, prefs = ws === WS_A ? brandAPrefs() : brandBPrefs(), more: Partial<Parameters<typeof deps>[0]> = {}, referenceIds: string[] = []): Promise<EditingContextPackage> {
  return retrieveEditingContext({
    brandId: ws, brief: BRIEF, transcript: spoken.join(" "), footageSummary: `A counter ${M.footage}`, objective: `More bookings ${M.objective}`,
    platform: "instagram", industry: "TEST cafe", referenceIds,
  }, deps({ prefs, ...more }));
}

async function recordFor(ws: string) {
  const pkg = await pkgFor(ws);
  const p = personalizeEdl(cut(), pkg, { words: { "clip-a": words }, keyWords: keyWordsRule(BRIEF) });
  const rec = decisionRecordFrom({ brief: BRIEF, pkg, personalized: p, style: { id: "talking", basis: "footage" }, genre: "talking_head_reel", footageClips: 1 });
  return { pkg, p, rec };
}

const keptProv = (p: Provenance): Provenance => ({ ...p, source: keptSource(p.source) });

describe("the decision record's schema", () => {
  it("round-trips through JSON unchanged", async () => {
    for (const ws of [WS_A, WS_B]) {
      const { rec } = await recordFor(ws);
      const stored = JSON.parse(JSON.stringify(rec));
      expect(readDecision(stored)).toEqual(rec);
      expect(cutDecisionSchema.safeParse(stored).success).toBe(true);
    }
  });

  it("a cut made before the record existed reads as null, and reads exactly as before", () => {
    const old = cut();
    expect("decision" in old).toBe(false);
    expect(readDecision(old.decision)).toBeNull();
    for (const raw of [undefined, null, 0, "", "v1", [], {}, { version: "1" }]) expect(readDecision(raw)).toBeNull();
  });

  it("an unknown version reads as null, and so does a malformed version 1; neither throws", async () => {
    const { rec } = await recordFor(WS_A);
    expect(readDecision({ ...rec, version: 2 })).toBeNull();
    expect(readDecision({ ...rec, version: 0 })).toBeNull();
    expect(readDecision({ ...rec, properties: "nope" })).toBeNull();
    expect(readDecision({ ...rec, cost: { modelCalls: -1 } })).toBeNull();
    const cyclic: Record<string, unknown> = { ...rec };
    cyclic.self = cyclic;
    expect(readDecision(cyclic)).toBeNull();
  });

  it("an unknown word in an open list reads as unknown, and the record is still read", async () => {
    const { rec } = await recordFor(WS_A);
    const raw = JSON.parse(JSON.stringify(rec));
    raw.madeBy = "a_later_writer";
    raw.properties[0].execution = "partly_applied";
    raw.properties[0].losers = [{ ...raw.properties[0].source, value: null, lost: "a_new_reason" }];
    raw.classification.by = "a_new_reader";
    raw.inputs.footage = { status: "skimmed", count: 3, unit: "frames", notRead: "asleep" };
    raw.inputs.instruction = { status: "absent", count: null, unit: null };
    const r = readDecision(raw)!;
    expect(r).not.toBeNull();
    expect([r.madeBy, r.properties[0].execution, r.properties[0].losers[0].lost, r.classification!.by]).toEqual(["unknown", "unknown", "unknown", "unknown"]);
    // A count that does not fit its status is never read as a number it does not mean.
    expect(r.inputs.footage).toEqual({ status: "unknown", count: null, unit: null });
    expect(r.inputs.instruction).toEqual({ status: "unknown", count: null, unit: null });
  });

  it("says nothing of an input it did not read: not read is not zero, and why where it is known", () => {
    const rec = decisionRecordFrom({});
    for (const k of DECISION_INPUTS) expect(rec.inputs[k].count, k).toBeNull();
    expect(rec).toMatchObject({ madeBy: "separate_readers", classification: null, direction: null, properties: [], unsupported: [], cost: {} });
    expect(readDecision(JSON.parse(JSON.stringify(rec)))).toEqual(rec);
    const late = decisionRecordFrom({ brief: BRIEF, knowledgeNotRead: "timed_out" });
    expect(late.inputs.personal_dna).toEqual({ status: "not_read", count: null, unit: null, notRead: "timed_out" });
    expect(decisionRecordFrom({ knowledgeNotRead: "off" }).inputs.competitive.notRead).toBe("off");
  });
});

describe("what a record never holds", () => {
  it("the person's words, SOCIA's words for them, a transcript, the footage description or the objective", async () => {
    for (const ws of [WS_A, WS_B]) {
      const { pkg, p, rec } = await recordFor(ws);
      // The inputs did carry every marker, so their absence below is the record's doing.
      const given = JSON.stringify(pkg) + JSON.stringify(p.edl);
      for (const m of [M.prompt, M.chosen, M.transcript, M.footage, M.objective]) expect(given, m).toContain(m);
      const stored = JSON.stringify(rec);
      for (const m of Object.values(M)) expect(stored, m).not.toContain(m);
      expect(stored.toLowerCase()).not.toContain(M.transcript);
    }
  });

  /** Every place in the style schema a string can be free text, found by walking the schema here, apart from record.ts. */
  function freeTextLeaves(): string[] {
    const out: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const walk = (s: any, path: string) => {
      const d = s._zod.def;
      if (["optional", "nullable", "default", "prefault", "readonly", "catch", "nonoptional"].includes(d.type)) return walk(d.innerType, path);
      if (d.type === "pipe") return walk(d.in, path);
      if (d.type === "object") { for (const [k, v] of Object.entries(d.shape)) walk(v, path ? `${path}.${k}` : k); return; }
      if (d.type === "array") return walk(d.element, `${path}[]`);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (d.type === "union") { d.options.forEach((o: any) => walk(o, path)); return; }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (d.type === "string" && !(d.checks ?? []).some((c: any) => c._zod.def.format === "regex")) out.push(path);
    };
    walk(styleSpec, "");
    return Array.from(new Set(out));
  }
  /** A value for the decision path of `leaf` (its first two parts) with `text` at the leaf. */
  function valueAt(leaf: string, text: string): { path: string; value: unknown } {
    const parts = leaf.split(".");
    const path = parts.slice(0, 2).join(".").replace(/\[\]$/, "");
    const build = (segs: string[], first: string): unknown => {
      const arr = first.endsWith("[]");
      const inner = segs.length ? { [segs[0].replace(/\[\]$/, "")]: build(segs.slice(1), segs[0]) } : text;
      return arr ? [inner] : inner;
    };
    return { path, value: build(parts.slice(2), parts[1]) };
  }
  const LEAVES = freeTextLeaves();

  it("finds every free-text leaf from the schema, the reviewer's list among them", () => {
    for (const l of ["shots.opening", "composition.consistency", "color.grade", "storytelling.opening", "storytelling.structure", "storytelling.productPresentation", "storytelling.ending", "typography.font.family", "typography.font.traits[]", "audio.musicGenres[]", "animation.effects[]", "animation.avoidEffects[]"]) expect(LEAVES).toContain(l);
    expect(LEAVES.length).toBeGreaterThan(20);
  });

  it("a marker at every free-text leaf is absent from the record: as the winner's value, a loser's, a rejection's, and as a source", () => {
    const prov = (lib: Provenance["library"], source: string): Provenance => ({ library: lib, entryId: `e-${lib}`, source, evidence: "confirmed_preference", confidence: "confirmed" });
    for (const [n, leaf] of LEAVES.entries()) {
      const mark = `ZQLEAF${n}MARK said by a person`;
      const { path, value } = valueAt(leaf, mark);
      // The real ladder over each library's source: a preference wins, a technique and a reference lose to it.
      const r = resolveConflicts([
        { rank: "confirmed_preference", provenance: prov("preferences", `${mark} source`), style: { [path.split(".")[0]]: { [path.split(".")[1]]: value } } as StyleSpec, label: "TEST p", order: 0 },
        { rank: "professional_principle", provenance: prov("techniques", `${mark} technique source`), style: { [path.split(".")[0]]: { [path.split(".")[1]]: valueAt(leaf, `${mark} technique`).value } } as StyleSpec, label: "TEST t", order: 0 },
        { rank: "competitive_pattern", provenance: prov("references", `${mark} @handle`), style: { [path.split(".")[0]]: { [path.split(".")[1]]: valueAt(leaf, `${mark} reference`).value } } as StyleSpec, label: "TEST r", order: 0 },
      ]);
      const rejected = resolveConflicts(
        [{ rank: "professional_principle", provenance: prov("techniques", "SOCIA editing knowledge"), style: { [path.split(".")[0]]: { [path.split(".")[1]]: value } } as StyleSpec, label: "TEST t", order: 0 }],
        [{ rank: "confirmed_preference", provenance: prov("preferences", `${mark} rejection`), style: { [path.split(".")[0]]: { [path.split(".")[1]]: value } } as StyleSpec, label: "TEST no" }],
      );
      const decisions = [...r.decisions, ...rejected.decisions];
      expect(JSON.stringify(decisions), leaf).toContain(mark);
      const rec = decisionRecordFrom({ pkg: { decisions, constraints: [], parts: {}, budget: { omitted: [] } } as unknown as EditingContextPackage });
      expect(rec.properties.length, leaf).toBeGreaterThan(0);
      expect(JSON.stringify(rec), leaf).not.toContain("ZQLEAF");
      expect(readDecision(JSON.parse(JSON.stringify(rec))), leaf).toEqual(rec);
    }
  });

  it("through real retrieval: a preference's sentence, a rejected value, a competitor's characteristics and a technique's value", async () => {
    const mine = pref(WS_A, { ...stated, source: "ZQSRC1 typed in a box", category: "storytelling", name: "TEST story", value: { storytelling: { opening: "Open on my mum Rosa ZQREAL1" } } });
    const grade = pref(WS_A, { ...stated, category: "color", name: "TEST grade", value: { color: { grade: "like Rosa's kitchen ZQREAL2" } } });
    const no = pref(WS_A, { ...stated, kind: "rejected", category: "shots", name: "TEST no", value: { shots: { opening: "a close-up of Rosa ZQREAL3" } } });
    const comp = ref(WS_A, {
      platform: "instagram", contentUrl: "https://www.instagram.com/reel/TEST_rosa/", accountHandle: "TEST_rosa", accountName: "TEST competitor", industry: "cafe",
      source: "competitor", isSynthetic: true, availability: seen, analysisStatus: "completed", analyzedAt: "2026-11-20T00:00:00.000Z",
      characteristics: { storytelling: { opening: "@handle holds the croissant ZQREAL4", ending: "@handle waves ZQREAL5" }, shots: { opening: "a close-up of Rosa ZQREAL3" } },
    });
    const pkg = await pkgFor(WS_A, [mine, grade, no], { refs: [comp] }, [comp.id]);
    const given = JSON.stringify(pkg.decisions);
    for (const m of ["ZQREAL1", "ZQREAL2", "ZQREAL3", "ZQREAL4", "ZQREAL5", "ZQSRC1"]) expect(given, m).toContain(m);
    const rec = decisionRecordFrom({ brief: BRIEF, pkg, personalized: personalizeEdl(cut(), pkg, { keyWords: "stated" }) });
    const stored = JSON.stringify(rec);
    expect(stored).not.toMatch(/ZQREAL|ZQSRC|Rosa|@handle|croissant/);
    const opening = rec.properties.find((x) => x.path === "storytelling.opening")!;
    expect(opening.value).toEqual({ text: true, chars: "Open on my mum Rosa ZQREAL1".length });
    expect(opening.losers[0].value).toEqual({ text: true, chars: "@handle holds the croissant ZQREAL4".length });
    expect(opening.source!.provenance.source).toBe(SOURCE_NOT_KEPT);
    expect(rec.properties.find((x) => x.path === "shots.opening")!.value).toEqual({ avoid: { text: true, chars: "a close-up of Rosa ZQREAL3".length } });
  });

  it("keeps enumerated words, numbers, booleans, hex colours and the editor's ids", async () => {
    const pkg = await pkgFor(WS_B);
    for (const d of pkg.decisions) expect(scrubValue(d.path, d.winner.value), d.path).toEqual(d.winner.value);
  });

  it("keeps a source only where it is SOCIA's own", () => {
    expect(Object.values(DECISION_SOURCE).every((s) => FIXED_SOURCES.has(s))).toBe(true);
    // Every fixed source in words the knowledge code writes is kept.
    const files = ["lib/editingKnowledge/retrieve.ts", "lib/editingKnowledge/existingStyle.ts", "lib/editingKnowledge/personalize.ts"];
    const literal = files.flatMap((f) => Array.from(readFileSync(join(process.cwd(), f), "utf8").matchAll(/\bsource: "([^"]+)"/g), (m) => m[1]));
    expect(literal.length).toBeGreaterThan(10);
    for (const s of literal) expect(keptSource(s), s).toBe(s);
    for (const s of ["capability map: caption_style (lib/studioClips/style.ts:40)", "competitor reference", "test_fixture reference (synthetic test record)", "scan pattern opening.text_first", "brand_detail.video.sheet.direction.pace (approved 2026-11-01)", "brand_detail.videoStyle.identity.palette"]) expect(keptSource(s), s).toBe(s);
    for (const s of ["TEST customer instruction", "my mum said so", "competitor reference by @rosa", "brand_detail.video.sheet.notes (approved by Rosa)"]) expect(keptSource(s), s).toBe(SOURCE_NOT_KEPT);
  });
});

describe("a cut made today maps into the record", () => {
  it("every package decision: its path, value, winning source with provenance and rank, rule, and every loser", async () => {
    const extra = pref(WS_A, { ...stated, category: "captions", name: "TEST older caption slot", value: { captions: { placement: { slot: "bottom" } } } }, { updatedAt: "2020-01-01T00:00:00.000Z" });
    const pkg = await pkgFor(WS_A, [...brandAPrefs(), extra]);
    const p = personalizeEdl(cut(), pkg, { words: { "clip-a": words } });
    const rec = decisionRecordFrom({ brief: BRIEF, pkg, personalized: p });
    expect(pkg.decisions.length).toBeGreaterThan(3);
    expect(pkg.decisions.some((d) => d.losers.length)).toBe(true);
    for (const d of pkg.decisions) {
      const e = rec.properties.find((x) => x.path === d.path)!;
      expect(e, d.path).toBeDefined();
      expect(e.kind).toBe("style");
      expect(e.source).toEqual({ rank: d.winner.rank, provenance: keptProv(d.winner.provenance) });
      expect(e.value).toEqual(d.winner.value);
      expect(e.rule).toBe(d.rule);
      expect(e.losers.map(({ lost: _l, ...l }) => l)).toEqual(d.losers.map((l) => ({ ...l, provenance: keptProv(l.provenance) })));
      expect(e.losers.every((l) => l.lost !== "unknown")).toBe(true);
    }
    const slot = rec.properties.find((x) => x.path === "captions.placement")!;
    expect(slot.losers).toEqual([expect.objectContaining({ value: { slot: "bottom" }, rank: "confirmed_preference", lost: "same_rank_order" })]);
  });

  it("every personalizeEdl change is an applied entry with its field, before and after, and capability; key words only as a count", async () => {
    for (const ws of [WS_A, WS_B]) {
      const { p, rec } = await recordFor(ws);
      expect(p.changes.length).toBeGreaterThan(0);
      for (const c of p.changes) {
        const e = rec.properties.find((x) => x.path === c.path)!;
        expect(e.execution, c.path).toBe("applied");
        expect(e.source).toEqual({ rank: c.rank, provenance: keptProv(c.provenance) });
        expect(e.applied).toMatchObject({ field: c.field, changed: true, capability: c.capability });
        if (!/emphasis/.test(c.field)) expect([e.applied!.from, e.applied!.to]).toEqual([c.from, c.to]);
      }
    }
    const { p, rec } = await recordFor(WS_B);
    const hl = rec.properties.find((x) => x.path === "captions.highlight")!;
    expect(p.edl.emphasis).toContain(M.transcript);
    expect(hl.applied!.to).toEqual({ emphasis: { keyWords: p.edl.emphasis!.length }, highlight: "#ff3366" });
    // Brand A turns key words off: the person typed words for this video, so the model decides (KEY_WORDS_STATED).
    const a = await recordFor(WS_A);
    expect(a.rec.properties.find((x) => x.path === "captions.highlight")!.execution).toBe("guidance");
  });

  it("every skip is kept as a note on its entry, and what the model only reads is guidance", async () => {
    for (const ws of [WS_A, WS_B]) {
      const { p, rec } = await recordFor(ws);
      for (const s of p.skipped) expect(rec.properties.find((x) => x.path === s.path)!.notes, s.path).toContain(s.reason);
      for (const e of rec.properties.filter((x) => x.path.startsWith("pacing.") || x.path.startsWith("transitions."))) expect(["guidance", "unsupported"]).toContain(e.execution);
    }
  });

  it("applied only where personalizeEdl says so: an outline it passes over is not_recorded, never applied", async () => {
    for (const style of [DEFAULT_STYLE, { ...DEFAULT_STYLE, textBox: "dark" as const }]) {
      const outline = pref(WS_A, { ...stated, category: "typography", name: "TEST outline", value: { typography: { outline: { color: "#000000", widthFrac: 0.1 } } } });
      const pkg = await pkgFor(WS_A, [outline]);
      const p = personalizeEdl(cut(style), pkg, { keyWords: "stated" });
      expect(p.changes.some((c) => c.path === "typography.outline")).toBe(false);
      expect(p.skipped.some((s) => s.path === "typography.outline")).toBe(false);
      const rec = decisionRecordFrom({ pkg, personalized: p });
      expect(rec.properties.find((x) => x.path === "typography.outline")!.execution).toBe("not_recorded");
      // Applied without a change only where personalizeEdl reports the cut already had it, and only at its ranks.
      const said = decisionRecordFrom({ pkg, personalized: p, unchanged: ["typography.outline"] }).properties.find((x) => x.path === "typography.outline")!;
      expect([said.execution, said.notes]).toEqual(["applied", [UNCHANGED]]);
    }
    expect([...APPLIED_RANKS]).toEqual([...P.APPLIED_RANKS]);
  });

  it("omitted where the knowledge block left a decision out for its size, guidance where the model read it", async () => {
    const pkg = await pkgFor(WS_A);
    const look = { brief: BRIEF, pkg, personalized: null, lookKept: true };
    const roomy = contextBlock(pkg, { maxChars: 20_000, keyWords: "stated" });
    const tight = contextBlock(pkg, { maxChars: 400, keyWords: "stated" });
    expect(roomy.omitted).toEqual([]);
    expect(tight.omitted.length).toBeGreaterThan(0);
    const wide = decisionRecordFrom({ ...look, block: roomy });
    const small = decisionRecordFrom({ ...look, block: tight });
    const rhythm = (r: CutDecision) => r.properties.find((x) => x.path === "pacing.rhythm")!.execution;
    expect(rhythm(wide)).toBe("guidance");
    expect(rhythm(small)).toBe("omitted");
    // A decision whose own line or decided line the block kept stays guidance.
    for (const d of pkg.decisions) {
      const out = tight.omitted.some((o) => o.from.entryId === d.winner.provenance.entryId && !o.from.path) && (!d.losers.length || tight.omitted.some((o) => o.from.path === d.path));
      if (!out) expect(small.properties.find((x) => x.path === d.path)!.execution, d.path).not.toBe("omitted");
    }
    // With personalizeEdl run, guidance from a skip is omitted the same way.
    const p = personalizeEdl(cut(), pkg, { keyWords: "stated" });
    expect(decisionRecordFrom({ pkg, personalized: p, block: tight }).properties.find((x) => x.path === "pacing.rhythm")!.execution).toBe("omitted");
  });

  it("the saved caption edge, a step with no path on the ladder, is an execution entry", () => {
    const prov: Provenance = { library: "brand", entryId: "x", source: "brand video style", evidence: "confirmed_preference", confidence: "confirmed" };
    const rec = decisionRecordFrom({ personalized: { changes: [{ path: CAPTION_EDGE_STEP, field: "style.captions.textBox", from: null, to: "outline", capability: "text_background_video_wide", rank: "confirmed_preference", provenance: prov, what: "caption edge Outline" }], skipped: [] }, pkg: { decisions: [], constraints: [], parts: {}, budget: { omitted: [] } } as unknown as EditingContextPackage });
    expect(rec.properties).toEqual([expect.objectContaining({ path: CAPTION_EDGE_STEP, kind: "execution", execution: "applied", value: "outline", losers: [] })]);
  });

  it("counts what was read, by part, and the classification by its reader", async () => {
    const { pkg, rec } = await recordFor(WS_A);
    expect(rec.inputs.instruction).toEqual({ status: "present", count: pkg.parts.customer_instructions.length, unit: "items" });
    expect(rec.inputs.personal_dna).toEqual({ status: "present", count: pkg.parts.personal_dna.length, unit: "items" });
    expect(rec.inputs.objective.status).toBe("present");
    expect(rec.inputs.platform.status).toBe("present");
    expect(rec.inputs.footage).toEqual({ status: "present", count: 1, unit: "clips" });
    expect(rec.classification).toEqual({ scheme: "edit_style", value: "talking", by: "pick_style", basis: "footage" });
    expect(rec.otherClassifications).toEqual([{ scheme: "house_genre", value: "talking_head_reel", by: "model_genre" }]);
  });

  it("a cut with editing knowledge off: the brief's parts are counted, the libraries were not read", () => {
    const rec = decisionRecordFrom({ brief: { prompt: BRIEF.prompt, guide: BRIEF.guide }, style: { id: "process", basis: "default" } });
    expect(rec.inputs.instruction).toEqual({ status: "present", count: 1, unit: "parts" });
    expect(rec.inputs.guidance).toEqual({ status: "present", count: 1, unit: "parts" });
    for (const k of ["personal_dna", "professional", "competitive", "capabilities"] as const) expect(rec.inputs[k].status).toBe("not_read");
    expect(rec.inputs.footage.status).toBe("unknown");
    expect(decisionRecordFrom({ brief: null }).inputs.instruction).toEqual({ status: "absent", count: 0, unit: "parts" });
  });

  it("a look the person chose: the package's decisions are guidance, with the reason", async () => {
    const pkg = await pkgFor(WS_A);
    const rec = decisionRecordFrom({ brief: BRIEF, pkg, personalized: null, lookKept: true });
    const font = rec.properties.find((x) => x.path === "typography.font")!;
    expect(font.execution).toBe("guidance");
    expect(font.notes[0]).toMatch(/chose this cut's look/);
  });
});

describe("bounds", () => {
  it("refuses a stored record over the size limit before parsing it, quickly", async () => {
    const { rec } = await recordFor(WS_A);
    const huge = { ...rec, properties: [{ ...rec.properties[0], value: "x".repeat(10_000_000) }] };
    let t = performance.now();
    expect(readDecision(huge)).toBeNull();
    expect(performance.now() - t).toBeLessThan(250);
    const many = { ...rec, properties: Array.from({ length: 200 }, (_, i) => ({ ...rec.properties[0], path: `p.${i}`, value: { v: "y".repeat(100_000) } })) };
    t = performance.now();
    expect(readDecision(many)).toBeNull();
    expect(performance.now() - t).toBeLessThan(250);
    // One value over its own limit is refused too.
    expect(readDecision({ ...rec, properties: [{ ...rec.properties[0], value: { v: "z".repeat(3_000) } }] })).toBeNull();
  });

  it("a record built from a package with huge and many values stays within the limit, and says when it was cut down", () => {
    const prov = (i: number): Provenance => ({ library: "techniques", entryId: `t-${i}`, source: "SOCIA editing knowledge", evidence: "professional_principle", confidence: "medium" });
    const decisions = Array.from({ length: 300 }, (_, i) => ({
      path: `pacing.p${i}`, winner: { rank: "professional_principle" as const, provenance: prov(i), value: { a: Array.from({ length: 40 }, (_, j) => j) } },
      losers: Array.from({ length: 60 }, (_, j) => ({ rank: "hypothesis" as const, provenance: prov(j), value: { b: Array.from({ length: 40 }, (_, k) => k) } })), rule: "r", why: "w",
    }));
    const rec = decisionRecordFrom({ pkg: { decisions, constraints: [], parts: {}, budget: { omitted: [] } } as unknown as EditingContextPackage });
    expect(jsonChars(rec, RECORD_MAX_CHARS)).toBeLessThanOrEqual(RECORD_MAX_CHARS);
    expect(rec.truncated).toBe(true);
    expect(readDecision(JSON.parse(JSON.stringify(rec)))).toEqual(rec);
  });
});

describe("why a loser lost, from the ladder itself", () => {
  const prov = (id: string): Provenance => ({ library: "preferences", entryId: id, source: "TEST", evidence: "confirmed_preference", confidence: "confirmed" });
  const cand = (id: string, rank: Candidate["rank"], style: Candidate["style"], order = 0): Candidate => ({ rank, provenance: prov(id), style, label: `TEST ${id} (with brackets)`, order });

  it("reads resolveConflicts' own output: lower rank, same rank, rejected, editor cannot", () => {
    const r = resolveConflicts([
      cand("win", "confirmed_preference", { captions: { placement: { slot: "top" } } }, 0),
      cand("same", "confirmed_preference", { captions: { placement: { slot: "middle" } } }, 1),
      cand("lower", "professional_principle", { captions: { placement: { slot: "bottom" } } }),
      cand("struck", "observed_preference", { captions: { placement: { slot: "middle" } } }),
      cand("agree", "hypothesis", { captions: { placement: { slot: "top" } } }),
      cand("pos", "confirmed_preference", { typography: { position: { x: 0.5 } } } as never),
    ], [{ rank: "confirmed_preference", provenance: prov("rej"), style: { captions: { placement: { slot: "middle" } } }, label: "TEST rejection" }]);
    const slot = r.decisions.find((d) => d.path === "captions.placement")!;
    expect(slot.losers.map((l) => l.provenance.entryId)).toEqual(["same", "lower", "struck"]);
    // "struck" was also rejected, but it is weaker than the winner: rank alone decides it, and that is what is said.
    expect(lostBecause(slot)).toEqual(["rejected", "lower_rank", "lower_rank"]);
    const pos = r.decisions.find((d) => d.path === "typography.position")!;
    expect(pos.winner.rank).toBe("capability_or_security");
    expect(lostBecause(pos)).toEqual(["editor_cannot"]);
    const rec = decisionRecordFrom({ pkg: { decisions: r.decisions, constraints: r.constraints, parts: {}, budget: { omitted: [] } } as unknown as EditingContextPackage });
    expect(rec.unsupported).toEqual([{ path: "typography.position", capability: "text_free_position", reason: "editor_cannot", by: [{ rank: "confirmed_preference", provenance: { ...prov("pos"), source: SOURCE_NOT_KEPT } }] }]);
    expect(rec.properties.find((x) => x.path === "typography.position")!.execution).toBe("unsupported");
  });

  it("same rank, not rejected; a decision decided by a rejection; a stronger loser can only have been rejected", () => {
    const r = resolveConflicts([cand("a", "confirmed_preference", { captions: { style: "subtitle" } }, 0), cand("b", "confirmed_preference", { captions: { style: "highlight" } }, 1)]);
    expect(lostBecause(r.decisions[0])).toEqual(["same_rank_order"]);
    const rej: Rejection = { rank: "confirmed_preference", provenance: prov("rej"), style: { captions: { style: "karaoke" } }, label: "TEST no karaoke" };
    expect(lostBecause(resolveConflicts([cand("a", "professional_principle", { captions: { style: "karaoke" } })], [rej]).decisions[0])).toEqual(["rejected"]);
    expect(lostBecause(resolveConflicts([cand("s", "confirmed_preference", { captions: { style: "karaoke" } }), cand("w", "professional_principle", { captions: { style: "subtitle" } })], [rej]).decisions[0])).toEqual(["rejected"]);
  });

  it("reads the ranks, not the sentence: brackets in a name or a source change nothing", () => {
    const odd = (id: string, rank: Candidate["rank"], style: Candidate["style"], order = 0): Candidate => ({ ...cand(id, rank, style, order), label: `TEST ${id} (confirmed preference) (professional principle)`, provenance: { ...prov(id), source: "a (source) with (brackets)" } });
    const r = resolveConflicts([
      odd("a", "confirmed_preference", { captions: { style: "subtitle" } }, 0), odd("b", "confirmed_preference", { captions: { style: "highlight" } }, 1),
      odd("c", "professional_principle", { captions: { style: "karaoke" } }),
    ]);
    expect(lostBecause(r.decisions[0])).toEqual(["same_rank_order", "lower_rank"]);
    expect(lostBecause({ ...r.decisions[0], why: "rewritten" })).toEqual(["same_rank_order", "lower_rank"]);
  });

  it("a loser at the winner's rank with a rejection in the decision: read where the sentence lines up, unknown where it does not", () => {
    const rej: Rejection = { rank: "confirmed_preference", provenance: prov("rej"), style: { captions: { style: "karaoke" } }, label: "TEST no karaoke" };
    const r = resolveConflicts([cand("s", "confirmed_preference", { captions: { style: "karaoke" } }, 0), cand("w", "confirmed_preference", { captions: { style: "subtitle" } }, 1), cand("o", "confirmed_preference", { captions: { style: "highlight" } }, 2)], [rej]);
    expect(lostBecause(r.decisions[0])).toEqual(["rejected", "same_rank_order"]);
    const named = resolveConflicts([{ ...cand("s", "confirmed_preference", { captions: { style: "karaoke" } }, 0), label: "TEST (observed preference)" }, cand("w", "confirmed_preference", { captions: { style: "subtitle" } }, 1)], [rej]);
    expect(lostBecause(named.decisions[0])).toEqual(["unknown"]);
  });

  it("has resolveConflicts' word for every rank, and the ladder is the knowledge library's", () => {
    expect([...RANKS]).toEqual([...CONFLICT_PRIORITY]);
    for (const rank of CONFLICT_PRIORITY) {
      const loser = rank === "hypothesis" ? cand("l", "hypothesis", { captions: { style: "highlight" } }, 1) : cand("l", "hypothesis", { captions: { style: "highlight" } });
      const d = resolveConflicts([cand("w", rank, { captions: { style: "subtitle" } }, 0), loser]).decisions[0];
      expect(d.why, rank).toContain(`(${RANK_WORDS[rank]})`);
      // A winner at rule 1's rank is read from the rank itself, not the words.
      expect(lostBecause(d), rank).toEqual([rank === "capability_or_security" ? "editor_cannot" : rank === "hypothesis" ? "same_rank_order" : "lower_rank"]);
    }
  });

  it("knows a decision decided by a rejection exactly as conflicts.ts does", () => {
    const rej: Rejection = { rank: "confirmed_preference", provenance: prov("rej"), style: { captions: { style: "karaoke" } }, label: "TEST no karaoke" };
    const all = [
      ...resolveConflicts([cand("a", "professional_principle", { captions: { style: "karaoke" } })], [rej]).decisions,
      ...resolveConflicts([cand("a", "professional_principle", { captions: { style: "karaoke" } }), cand("b", "hypothesis", { captions: { style: "subtitle" } })], [rej]).decisions,
      ...resolveConflicts([cand("a", "confirmed_preference", { captions: { style: "subtitle" } })]).decisions,
    ];
    expect(all.map(decidedByRejection)).toEqual(all.map(realByRejection));
    expect(all.map(decidedByRejection)).toEqual([true, false, false]);
  });
});

describe("every skip sentence personalize.ts can write is sorted on purpose", () => {
  /** The sentences after `skip:` and `reason:` in personalize.ts: quoted, templated (each ${} as X) or a named constant. */
  function skipSentences(): string[] {
    const src = readFileSync(join(process.cwd(), "lib/editingKnowledge/personalize.ts"), "utf8");
    const out: string[] = [];
    for (const line of src.split("\n")) {
      if (/^\s*(\/\/|\*)/.test(line)) continue;
      for (const m of line.matchAll(/\b(skip|reason): /g)) {
        let expr = line.slice(m.index! + m[0].length);
        const end = expr.indexOf(", provenance");
        if (end >= 0) expr = expr.slice(0, end);
        expr = expr.replace(/`((?:[^`\\$]|\\.|\$\{[^}]*\}|\$(?!\{))*)`/g, (_, t: string) => { out.push(t.replace(/\$\{[^}]*\}/g, "X")); return ""; });
        for (const q of expr.matchAll(/"((?:[^"\\]|\\.)*)"/g)) out.push(q[1]);
        for (const id of expr.matchAll(/\b([A-Z][A-Z_]{3,})\b/g)) { const v = (P as Record<string, unknown>)[id[1]]; if (typeof v === "string") out.push(v); }
      }
    }
    return Array.from(new Set(out.filter((s) => /^[A-Z]/.test(s) && /\s/.test(s))));
  }
  const SENTENCES = skipSentences();

  it("each matches exactly one entry, and every entry is used", () => {
    expect(SENTENCES.length).toBeGreaterThanOrEqual(18);
    for (const s of [KEY_WORDS_STATED, REJECTION_SETS_NOTHING, LENGTH_HELD_ELSEWHERE]) expect(SENTENCES).toContain(s);
    for (const s of SENTENCES) expect(SKIP_SENTENCES.filter((k) => k.pattern.test(s)).length, s).toBe(1);
    for (const k of SKIP_SENTENCES) expect(SENTENCES.some((s) => k.pattern.test(s)), String(k.pattern)).toBe(true);
  });

  it("a sentence nobody sorted is not_recorded, never a guess", () => {
    expect(skipExecution("A sentence written after this test.", "confirmed_preference")).toBe("not_recorded");
    expect(skipExecution(KEY_WORDS_STATED, "confirmed_preference")).toBe("guidance");
    expect(skipExecution(REJECTION_SETS_NOTHING, "confirmed_preference")).toBe("guidance");
    expect(skipExecution("The editor cannot do this.", "capability_or_security")).toBe("unsupported");
  });

  it("the brand's length is held only on a post SOCIA suggested; on a cut from a brief the model reads it", async () => {
    expect(skipExecution(LENGTH_HELD_ELSEWHERE, "confirmed_preference", "suggested")).toBe("elsewhere");
    expect(skipExecution(LENGTH_HELD_ELSEWHERE, "confirmed_preference", "brief")).toBe("guidance");
    expect(skipExecution(LENGTH_HELD_ELSEWHERE, "confirmed_preference")).toBe("not_recorded");
    const length = pref(WS_A, { ...stated, category: "pacing", name: "TEST length", value: { pacing: { durationSec: { min: 15, max: 25 } } } });
    const pkg = await pkgFor(WS_A, [length]);
    const p = personalizeEdl(cut(), pkg, { keyWords: "stated" });
    expect(p.skipped.find((s) => s.path === "pacing.durationSec")!.reason).toBe(LENGTH_HELD_ELSEWHERE);
    const at = (a: Parameters<typeof decisionRecordFrom>[0]) => decisionRecordFrom({ pkg, personalized: p, ...a }).properties.find((x) => x.path === "pacing.durationSec")!.execution;
    expect([at({ brief: null }), at({ brief: BRIEF }), at({}), at({ brief: BRIEF, madeFrom: "suggested" })]).toEqual(["elsewhere", "guidance", "not_recorded", "elsewhere"]);
  });
});

// The type itself, for the workstreams that import it: a record is assignable from its schema's output.
const _typed: CutDecision = decisionRecordFrom({});
void _typed;
