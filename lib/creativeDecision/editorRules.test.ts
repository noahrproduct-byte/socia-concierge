// The editor rules on a cut's decision record (./editorRules.ts): which applied to a cut by its genre, its editing
// style and its speech; each with its library provenance and the finished cut's check, in checkTechnique's words and
// never "met" without a measured line; nothing but ids and counts kept; and the record reads back.

import { describe, expect, it } from "vitest";
import { SEED_TECHNIQUES } from "@/lib/editingKnowledge/seed/techniques";
import type { EditorRuleEntry } from "@/lib/editingKnowledge/types";
import type { ClipForEdl } from "@/lib/studioClips/edl";
import type { Edl, EdlSegment, EdlText } from "@/lib/studioClips/types";
import { decisionRecordFrom, readDecision } from "./record";
import { RULE_SCOPES, cutSpeech, editorRulesFor, ruleApplies } from "./editorRules";
import { cutDecisionSchema, type CutDecision } from "./types";

const RULES: EditorRuleEntry[] = SEED_TECHNIQUES.filter((s) => s.technique.reach === "editor_rule").map(({ seedVersion, technique: t }) => ({
  id: t.id, name: t.name, category: t.category, evaluation: [...(t.evaluation ?? [])],
  provenance: { library: "techniques", entryId: t.id, version: seedVersion, source: t.evidence[0].source, evidence: t.evidenceClass, confidence: t.confidence },
}));

const clip = (over: Partial<ClipForEdl> & { id: string; position: number }): ClipForEdl => ({ durationSec: 60, words: null, silences: null, medianLuma: 0.5, warmth: 0, brightness: "ok", contrastLevel: "ok", rmsDb: -20, audioLevel: "ok", hasSpeech: false, ...over });
const seg = (id: string, clipId: string, a: number, b: number): EdlSegment => ({ id, clipId, in: a, out: b, role: "body", note: "" });
const line = (id: string, text: string, at: number, end: number): EdlText => ({ id, text, at, end, role: "mid" });
const edl = (segments: EdlSegment[], text: EdlText[] = [], extra: Partial<Edl> = {}): Edl => ({ version: 1, fps: 30, width: 1080, height: 1920, targetSec: { min: 7, max: 60 }, segments, text, captions: null, enhance: [], audio: [], cta: null, music: null, caption: "", notes: [], ...extra });
const words = (n: number) => Array.from({ length: n }, (_, i) => ({ text: `word${i}`, startMs: i * 400, endMs: i * 400 + 300, confidence: 1 }));

describe("RULE_SCOPES", () => {
  it("has a scope for every editor rule in the seed, and none for anything else", () => {
    expect(Object.keys(RULE_SCOPES).sort()).toEqual(RULES.map((r) => r.id).sort());
  });
});

describe("ruleApplies", () => {
  it("by genre: the sports montage's rule only on a sports montage; the rules for every genre but some are unknown on a cut with no genre (the house style did not run)", () => {
    expect(ruleApplies("sports-montage-build", { genre: "sports_montage", style: "energetic", speech: false })).toEqual({ applies: "yes", by: "genre", on: { genre: "sports_montage" } });
    expect(ruleApplies("sports-montage-build", { genre: null, style: "energetic", speech: false })).toBeNull();
    expect(ruleApplies("fewer-segments-hold-longer", { genre: "sports_montage", style: "energetic", speech: false })).toBeNull();
    expect(ruleApplies("fewer-segments-hold-longer", { genre: null, style: "process", speech: false })).toEqual({ applies: "unknown", by: "genre", on: {} });
    expect(ruleApplies("fewer-segments-hold-longer", { genre: "food_reel", style: "process", speech: false })).toEqual({ applies: "yes", by: "genre", on: { genre: "food_reel" } });
    expect(ruleApplies("ask-in-post-caption", { genre: "saas_demo", style: "demo", speech: true })).toBeNull();
  });

  it("by style: the calm rules in the calm style only; cutting on action in every style but talking to camera", () => {
    expect(ruleApplies("calm-premium-long-shots", { genre: null, style: "calm", speech: false })).toEqual({ applies: "yes", by: "style", on: { style: "calm" } });
    expect(ruleApplies("calm-premium-long-shots", { genre: null, style: "process", speech: false })).toBeNull();
    expect(ruleApplies("cut-on-action", { genre: null, style: "talking", speech: true })).toBeNull();
    expect(ruleApplies("dissolve-only-without-speech", { genre: null, style: "process", speech: true })).toMatchObject({ applies: "yes", by: "style" });
  });

  it("by speech: the speech edit only with speech, unknown where the speech was not read yet", () => {
    expect(ruleApplies("speech-pauses-tightened", { genre: null, style: "talking", speech: true })).toEqual({ applies: "yes", by: "speech", on: { speech: true } });
    expect(ruleApplies("speech-pauses-tightened", { genre: null, style: "process", speech: false })).toBeNull();
    expect(ruleApplies("speech-pauses-tightened", { genre: null, style: "process", speech: null })).toEqual({ applies: "unknown", by: "speech", on: { speech: null } });
  });

  it("every cut: the pacing rules and the cut check; a rule with no scope here is unknown, never applied", () => {
    expect(ruleApplies("clean-cut-no-glitches", { genre: "one_take_skit", style: "talking", speech: true })).toEqual({ applies: "yes", by: "every_cut", on: {} });
    expect(ruleApplies("an-admin-added-rule", { genre: null, style: "process", speech: false })).toEqual({ applies: "unknown", by: "unknown", on: {} });
  });
});

describe("cutSpeech", () => {
  const cut = edl([seg("s1", "a", 0, 4), seg("s2", "b", 0, 4)]);
  it("reads only the clips the cut uses: words make speech, sound never transcribed makes it unknown", () => {
    expect(cutSpeech(cut, [clip({ id: "a", position: 0, words: words(5), hasSpeech: true }), clip({ id: "b", position: 1 })])).toBe(true);
    expect(cutSpeech(cut, [clip({ id: "a", position: 0, hasSpeech: true }), clip({ id: "b", position: 1 })])).toBeNull();
    expect(cutSpeech(cut, [clip({ id: "a", position: 0 }), clip({ id: "b", position: 1 }), clip({ id: "c", position: 2, words: words(3) })])).toBe(false);
  });
});

describe("editorRulesFor", () => {
  const clips = [clip({ id: "a", position: 0 }), clip({ id: "b", position: 1 })];
  // A calm cut of three silent shots of 3 s, one text line up 2 s: no genre.
  const calm = edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 3), seg("s3", "a", 10, 13)], [line("t1", "Slow morning light", 0, 2)], { editStyle: "calm" });

  it("lists the rules that applied by the cut's classification, each with its provenance and check", () => {
    const out = editorRulesFor(RULES, calm, clips)!;
    const ids = out.map((r) => r.provenance.entryId);
    expect(ids).toContain("calm-premium-long-shots");
    expect(ids).toContain("dissolve-only-without-speech");
    expect(ids).toContain("clean-cut-no-glitches");
    // Not this cut's: another style's, another genre's, the speech edit on a silent cut.
    for (const id of ["energetic-quick-cuts", "sports-montage-build", "speech-pauses-tightened"]) expect(ids).not.toContain(id);
    const r = out.find((x) => x.provenance.entryId === "calm-premium-long-shots")!;
    // Seed version 2 since the Phase 4 integration step gave it conflicts with five research entries (seed/techniques.ts).
    expect(r).toMatchObject({ applies: "yes", by: "style", on: { style: "calm" }, provenance: { library: "techniques", version: 2, evidence: "professional_principle" } });
    // 3 s shots average 3 s (met), one text line (met), the last shot runs 3 s (met).
    expect(r.check).toBe("met");
    expect(r.lines).toEqual({ met: 3, notMet: 0, notCheckable: 0 });
  });

  it("uses the existing vocabulary: met only with a line measured and met; not met; not checkable with no line measured", () => {
    const out = editorRulesFor(RULES, calm, clips)!;
    for (const r of out) {
      if (r.check === "met") expect(r.lines.met, r.provenance.entryId).toBeGreaterThan(0);
      if (r.check === "met") expect(r.lines.notMet, r.provenance.entryId).toBe(0);
      if (r.check === "not_met") expect(r.lines.notMet, r.provenance.entryId).toBeGreaterThan(0);
      if (r.check === "not_checkable") expect(r.lines.met + r.lines.notMet, r.provenance.entryId).toBe(0);
    }
    // A rule about the picture alone: never met on the cut's data.
    expect(out.find((r) => r.provenance.entryId === "cut-on-action")).toMatchObject({ check: "not_checkable", lines: { met: 0, notMet: 0, notCheckable: 1 } });
    // Too many segments for the house style: measured, not met.
    const long = edl(Array.from({ length: 11 }, (_, i) => seg(`s${i}`, "a", i * 3, i * 3 + 2)), [], { editStyle: "process" });
    expect(editorRulesFor(RULES, long, clips)!.find((r) => r.provenance.entryId === "fewer-segments-hold-longer")).toMatchObject({ check: "not_met", lines: { met: 0, notMet: 1, notCheckable: 0 } });
  });

  it("is null where the package held no editor rules, so the record leaves the field out", () => {
    expect(editorRulesFor(undefined, calm, clips)).toBeNull();
    expect(editorRulesFor([], calm, clips)).toBeNull();
  });

  it("keeps ids, counts and fixed words only: no evaluation line's text, no measured value", () => {
    const json = JSON.stringify(editorRulesFor(RULES, calm, clips));
    for (const r of RULES) for (const l of r.evaluation) expect(json).not.toContain(l);
    expect(json).not.toContain("Slow morning light");
    expect(json).not.toMatch(/"measured"|"expected"|"why"/);
  });
});

describe("the record with editor rules", () => {
  const clips = [clip({ id: "a", position: 0 }), clip({ id: "b", position: 1 })];
  const cut = edl([seg("s1", "a", 0, 3), seg("s2", "b", 0, 3)], [], { editStyle: "process" });
  const base = decisionRecordFrom({ brief: null, pkg: null, personalized: null })!;

  it("reads back through the schema and readDecision, within the record's bounds", () => {
    const rec: CutDecision = { ...base, madeBy: "decision_step", editorRules: editorRulesFor(RULES, cut, clips)! };
    expect(rec.editorRules!.length).toBeGreaterThan(5);
    expect(readDecision(JSON.parse(JSON.stringify(rec)))).toEqual(rec);
  });

  it("a check its own line counts do not back reads as unknown, never as met; the record is not refused for it", () => {
    const [one] = editorRulesFor(RULES, cut, clips)!;
    const forged = { ...base, editorRules: [{ ...one, check: "met", lines: { met: 0, notMet: 0, notCheckable: 2 } }] };
    expect(cutDecisionSchema.parse(forged).editorRules![0].check).toBe("unknown");
    const word = { ...base, editorRules: [{ ...one, check: "perfect" }] };
    expect(cutDecisionSchema.parse(word).editorRules![0].check).toBe("unknown");
  });

  it("a record made by the separate readers (the switch off) has no editorRules field", () => {
    expect("editorRules" in base).toBe(false);
  });
});
