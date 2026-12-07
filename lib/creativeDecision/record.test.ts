// The decision record (docs/editor/CREATIVE_DECISIONS.md, "The decision record"): its schema, what it never holds,
// and that today's package decisions and personalizeEdl changes map into it without losing a source, a rank or a
// loser. Built from a real package (retrieveEditingContext over the test fixtures) and a real personalizeEdl run.
// Pure; no model call, no database.

import { describe, expect, it } from "vitest";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl, TranscriptWord } from "@/lib/studioClips/types";
import { decidedByRejection as realByRejection, resolveConflicts, type Candidate, type Rejection } from "@/lib/editingKnowledge/conflicts";
import { CAPTION_EDGE_STEP, KEY_WORDS_STATED, LENGTH_HELD_ELSEWHERE, REJECTION_SETS_NOTHING, keyWordsRule, personalizeEdl } from "@/lib/editingKnowledge/personalize";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import { CONFLICT_PRIORITY, type EditingContextPackage, type Provenance } from "@/lib/editingKnowledge/types";
import { WS_A, WS_B, brandAPrefs, brandBPrefs, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import { decidedByRejection, decisionRecordFrom, lostBecause, RANK_WORDS, readDecision, skipExecution } from "./record";
import { cutDecisionSchema, DECISION_INPUTS, RANKS, type CutDecision } from "./types";

// Marker strings that appear nowhere but in what a person said or what was said in the footage: finding one in a
// record can only be a leak.
const M = { prompt: "ZQPROMPTMARK", expanded: "ZQEXPANDEDMARK", chosen: "ZQCHOSENMARK", guide: "ZQGUIDEMARK", transcript: "zqtranscriptmark", footage: "ZQFOOTAGEMARK", objective: "ZQOBJECTIVEMARK", reference: "ZQREFERENCEMARK" };
const BRIEF = { prompt: `Make it punchy ${M.prompt}`, expanded: `SOCIA's longer version ${M.expanded}`, chosen: `Fast pace ${M.chosen}`, guide: `Open on the dish ${M.guide}` };

const spoken = `this is ${M.transcript} the one dish we make every single morning`.split(" ");
const words: TranscriptWord[] = spoken.map((text, i) => ({ text, startMs: 500 + i * 350, endMs: 800 + i * 350, confidence: 0.9 }));
const forEdl: ClipForEdl[] = [{ id: "clip-a", position: 1, durationSec: 8, words, silences: null, medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: true }];

/** A cut whose key words came from the speech, one of them the transcript's marker. */
function cut(): Edl {
  const { edl } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  edl.captions = { source: "transcript" };
  edl.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  edl.emphasis = [M.transcript, "morning"];
  return edl;
}

async function pkgFor(ws: string, prefs = ws === WS_A ? brandAPrefs() : brandBPrefs()): Promise<EditingContextPackage> {
  return retrieveEditingContext({
    brandId: ws, brief: BRIEF, transcript: spoken.join(" "), footageSummary: `A counter ${M.footage}`, objective: `More bookings ${M.objective}`,
    platform: "instagram", industry: "TEST cafe",
  }, deps({ prefs }));
}

async function recordFor(ws: string) {
  const pkg = await pkgFor(ws);
  const p = personalizeEdl(cut(), pkg, { words: { "clip-a": words }, keyWords: keyWordsRule(BRIEF) });
  const rec = decisionRecordFrom({ brief: BRIEF, pkg, personalized: p, style: { id: "talking", basis: "footage" }, genre: "talking_head_reel", footageClips: 1 });
  return { pkg, p, rec };
}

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
    expect(readDecision({ ...rec, inputs: { ...rec.inputs, instruction: { status: "absent", count: null, unit: null } } })).toBeNull();
    expect(readDecision({ ...rec, cost: { modelCalls: -1 } })).toBeNull();
  });

  it("never holds the person's words, SOCIA's words for them, a transcript, the footage description or the objective", async () => {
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

  it("says nothing of an input it did not read: not read is not zero", () => {
    const rec = decisionRecordFrom({});
    for (const k of DECISION_INPUTS) expect(rec.inputs[k].count, k).toBeNull();
    expect(rec).toMatchObject({ madeBy: "separate_readers", classification: null, direction: null, properties: [], unsupported: [], cost: {} });
    expect(readDecision(JSON.parse(JSON.stringify(rec)))).toEqual(rec);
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
      expect(e.source).toEqual({ rank: d.winner.rank, provenance: d.winner.provenance });
      expect(e.value).toEqual(d.winner.value);
      expect(e.rule).toBe(d.rule);
      expect(e.losers.map(({ lost: _l, ...l }) => l)).toEqual(d.losers);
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
        expect(e.source).toEqual({ rank: c.rank, provenance: c.provenance });
        expect(e.applied).toMatchObject({ field: c.field, changed: true, capability: c.capability });
        if (!/emphasis/.test(c.field)) expect([e.applied!.from, e.applied!.to]).toEqual([c.from, c.to]);
      }
    }
    // Brand B highlights key words: the record says how many, the cut keeps which.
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
      // Pacing and transitions are never set by rule: the model reads them.
      for (const e of rec.properties.filter((x) => x.path.startsWith("pacing.") || x.path.startsWith("transitions."))) expect(["guidance", "unsupported"]).toContain(e.execution);
    }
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
    const none = decisionRecordFrom({ brief: null });
    expect(none.inputs.instruction).toEqual({ status: "absent", count: 0, unit: "parts" });
  });

  it("a look the person chose: the package's decisions are guidance, with the reason", async () => {
    const pkg = await pkgFor(WS_A);
    const rec = decisionRecordFrom({ brief: BRIEF, pkg, personalized: null, lookKept: true });
    const font = rec.properties.find((x) => x.path === "typography.font")!;
    expect(font.execution).toBe("guidance");
    expect(font.notes[0]).toMatch(/chose this cut's look/);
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
    expect(lostBecause(slot)).toEqual(["rejected", "lower_rank", "rejected"]);
    const pos = r.decisions.find((d) => d.path === "typography.position")!;
    expect(pos.winner.rank).toBe("capability_or_security");
    expect(lostBecause(pos)).toEqual(["editor_cannot"]);
    const rec = decisionRecordFrom({ pkg: { decisions: r.decisions, constraints: r.constraints, parts: {}, budget: { omitted: [] } } as unknown as EditingContextPackage });
    expect(rec.unsupported).toEqual([{ path: "typography.position", capability: "text_free_position", reason: "editor_cannot", by: [{ rank: "confirmed_preference", provenance: prov("pos") }] }]);
    expect(rec.properties.find((x) => x.path === "typography.position")!.execution).toBe("unsupported");
  });

  it("same rank, not rejected; a decision decided by a rejection; a stronger loser can only have been rejected", () => {
    const r = resolveConflicts([cand("a", "confirmed_preference", { captions: { style: "subtitle" } }, 0), cand("b", "confirmed_preference", { captions: { style: "highlight" } }, 1)]);
    expect(lostBecause(r.decisions[0])).toEqual(["same_rank_order"]);
    const byRej = resolveConflicts([cand("a", "professional_principle", { captions: { style: "karaoke" } })], [{ rank: "confirmed_preference", provenance: prov("rej"), style: { captions: { style: "karaoke" } }, label: "TEST no karaoke" }]);
    expect(lostBecause(byRej.decisions[0])).toEqual(["rejected"]);
    const strongerStruck = resolveConflicts([cand("s", "confirmed_preference", { captions: { style: "karaoke" } }), cand("w", "professional_principle", { captions: { style: "subtitle" } })], [{ rank: "confirmed_preference", provenance: prov("rej"), style: { captions: { style: "karaoke" } }, label: "TEST no karaoke" }]);
    expect(lostBecause(strongerStruck.decisions[0])).toEqual(["rejected"]);
  });

  it("words that do not line up with the ranks give unknown, never a guess", () => {
    const r = resolveConflicts([cand("a", "confirmed_preference", { captions: { style: "subtitle" } }), cand("b", "professional_principle", { captions: { style: "highlight" } })]);
    expect(lostBecause({ ...r.decisions[0], why: "rewritten" })).toEqual(["unknown"]);
  });

  it("has a word for every rank, and the ladder is the knowledge library's", () => {
    expect(Object.keys(RANK_WORDS).sort()).toEqual([...CONFLICT_PRIORITY].sort());
    expect([...RANKS]).toEqual([...CONFLICT_PRIORITY]);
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

  it("a skip's reason, as personalizeEdl writes it, sorted into what the editor did", () => {
    expect(skipExecution("Not confirmed by the person; the model reads it as knowledge only.", "observed_preference")).toBe("guidance");
    expect(skipExecution("The editor cannot do this.", "capability_or_security")).toBe("unsupported");
    expect(skipExecution("Not one of the editor's caption styles.", "confirmed_preference")).toBe("unsupported");
    expect(skipExecution("No slot given.", "confirmed_preference")).toBe("not_applied");
    expect(skipExecution(KEY_WORDS_STATED, "confirmed_preference")).toBe("guidance");
    expect(skipExecution(REJECTION_SETS_NOTHING, "confirmed_preference")).toBe("guidance");
    expect(skipExecution(LENGTH_HELD_ELSEWHERE, "confirmed_preference")).toBe("elsewhere");
  });
});

// The type itself, for the workstreams that import it: a record is assignable from its schema's output.
const _typed: CutDecision = decisionRecordFrom({});
void _typed;
