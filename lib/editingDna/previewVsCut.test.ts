// D3, property test: the caption sample on My editing style against what a real cut does with the same answer, over
// many made-up brands (the seenScreenVsCut.test.ts pattern). The claim held: the sample shows exactly what the cut's
// own rules set from the answer on the same sample line, no more and no less; it exists exactly when the cut takes a
// caption setting from the answer, and it is drawn exactly when that changes a caption field of the sample line.
//
// The real side: lib/editingKnowledge/retrieve.ts (through testFixtures) makes the package for a brand-wide cut with no
// project settings, format or platform; the decisions the answer won at a caption setting are given to the real
// personalizeEdl on the same sample cut (./previews.ts sampleCut). Only the answer's own decisions are given: the
// sample is about this answer, not about everything else the brand holds. Pure; no model call. Every preference is
// synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { readExistingStyle, savedOnCaptions } from "@/lib/editingKnowledge/existingStyle";
import { personalizeEdl } from "@/lib/editingKnowledge/personalize";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import type { Preference } from "@/lib/editingKnowledge/types";
import { DECISION_SOURCE, answerFor } from "./answers";
import { sampleCut, type CaptionPreview } from "./previews";
import { profileView } from "./profileView";
import { seenFindingsFrom } from "./seenFindings";
import { TEXT_NOTES, type TextPattern } from "./textPatterns";
import { VISUAL_NOTES } from "./visualPatterns";
import { freshProgress, type DnaProfile } from "./types";

const NOW = "2026-12-06T15:00:00.000Z";
const profile = (confirmed: boolean): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 1, bytes: 1, runs: 1, lastRun: { seconds: 1 } }, confirmedAt: confirmed ? NOW : null, confirmedBy: confirmed ? "TEST" : null, legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW,
});
const tp = (property: string, value: string): TextPattern => ({
  role: "caption", property, what: `TEST ${property}`, status: "observed", usual: true, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: ["v0", "v1", "v2", "v3"], differing: ["v4"], recent: null, says: `TEST ${property}.`,
});
const CAPTION_LEAVES = ["captions.background", "captions.placement", "captions.highlight"];

/** A small seeded generator, so a failure names its brand and can be run again. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p };
}

const OTHER_VALUES: StyleSpec[] = [
  { captions: { placement: { slot: "bottom" } } }, { captions: { background: { kind: "box" } } }, { captions: { highlight: { mode: "selective" } } },
  { captions: { placement: { slot: "middle" }, highlight: { mode: "none" } } }, { captions: { style: "subtitle" } }, { pacing: { rhythm: "fast" } } as StyleSpec,
];
const SAVED: unknown[] = [
  null, null,
  { video: { brand: { style: { font: "anton", accent: "#5b4bd6", textBox: "dark" }, width: 1080, height: 1920 } } },
  { video: { brand: { style: { font: "montserrat", textBox: "none", captions: { position: "lower" } }, width: 1080, height: 1920 } } },
  { video: { sheet: { direction: { pace: "calm" }, notes: [], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } },
];
const SEEN_PARTS = { position: ["top", "middle", "bottom", "lower_middle", undefined], background: ["none", "box", "pill", "band", undefined], highlight: ["none", "color", "weight", undefined] } as const;
const TIMES = ["2026-11-29T00:00:00.000Z", "2026-11-30T00:00:00.000Z"];

function brand(seed: number) {
  const r = rng(seed);
  const prefs: Preference[] = [];
  for (let i = 0, n = Math.floor(r.next() * 5); i < n; i++) {
    const kind = r.pick(["explicit", "rejected", "observed", "inferred"] as const);
    const value = r.pick(OTHER_VALUES);
    const category = Object.keys(value)[0] as never;
    const input = kind === "observed" ? { kind, confidence: "high" as const, source: "TEST scan", observations: 9, isSynthetic: true }
      : kind === "inferred" ? { kind, confidence: "medium" as const, source: "TEST guess", isSynthetic: true }
      : { ...stated, kind };
    const scope = r.pick([{}, {}, { platforms: ["tiktok" as const] }]);
    prefs.push(pref(WS_A, { ...input, category, name: `TEST other ${i}`, value, ...scope } as never, { updatedAt: r.pick(TIMES) }));
  }
  const seenValue = () => {
    const v: Record<string, unknown> = { weight: "bold" };
    const position = r.pick(SEEN_PARTS.position); if (position) v.position = position;
    const background = r.pick(SEEN_PARTS.background); if (background) v.background = background;
    const highlight = r.pick(SEEN_PARTS.highlight); if (highlight) v.highlight = highlight;
    if (highlight === "color" && r.chance(0.5)) v.highlightColor = "#33cc66";
    return { captions: { seen: v } } as StyleSpec;
  };
  const answers: Preference[] = [];
  for (let i = 0, n = r.chance(0.3) ? 2 : 1; i < n; i++) answers.push(pref(WS_A, { ...stated, category: "captions", name: `TEST answer ${i}`, value: seenValue(), source: DECISION_SOURCE.confirmed }, { updatedAt: r.pick(TIMES) }));
  return { prefs: [...prefs, ...answers], answers, detail: r.pick(SAVED), finding: seenValue().captions!.seen as Record<string, string | undefined>, confirmed: r.chance(0.5) };
}

const cut = (prefs: Preference[], detail: unknown) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs, ...(detail ? { detail } : {}) }));

/** What the real cut makes of one answer on the sample line: whether it took a caption setting from it, and what was set. */
async function real(prefs: Preference[], detail: unknown, id: string) {
  const pkg = await cut(prefs, detail);
  const decisions = pkg.decisions.filter((d) => d.winner.provenance.entryId === id && CAPTION_LEAVES.includes(d.path));
  const line = sampleCut();
  const done = personalizeEdl(line, { decisions, filtered: { items: [], counts: [] } });
  const changes = done.changes.filter((c) => c.path.startsWith("captions."));
  return { took: decisions.length > 0, changes, style: done.edl.style, emphasis: done.edl.emphasis ?? [] };
}

/** The sample against the real cut: a list of what differs, empty where they agree. */
function compare(sample: CaptionPreview | undefined, r: Awaited<ReturnType<typeof real>>): string[] {
  if (!r.took) return sample ? [`a sample where the cut takes nothing: ${JSON.stringify(sample)}`] : [];
  if (!sample) return [`no sample where the cut takes ${r.changes.length} change(s)`];
  if (!r.changes.length) return sample.drawn ? [`a drawn sample where the cut changes nothing: ${JSON.stringify(sample.sets)}`] : [];
  if (!sample.drawn) return [`nothing drawn where the cut changes ${JSON.stringify(r.changes.map((c) => c.what))}`];
  const bad: string[] = [];
  if (JSON.stringify(sample.sets) !== JSON.stringify(r.changes.map((c) => c.what))) bad.push(`sets ${JSON.stringify(sample.sets)} vs ${JSON.stringify(r.changes.map((c) => c.what))}`);
  if (JSON.stringify(sample.after) !== JSON.stringify(r.style)) bad.push(`after ${JSON.stringify(sample.after)} vs ${JSON.stringify(r.style)}`);
  if (JSON.stringify(sample.emphasis.after) !== JSON.stringify(r.emphasis)) bad.push(`emphasis ${JSON.stringify(sample.emphasis.after)} vs ${JSON.stringify(r.emphasis)}`);
  return bad;
}

// 300 made-up brands run in about 5 s alone; the full suite runs files in parallel, which slows them past the 5 s default.
// The assertions are unchanged; only the time they may take.
describe("the caption sample against the cut, over made-up brands", { timeout: 60_000 }, () => {
  const BRANDS = 300;

  it(`answers: for ${BRANDS} brands, each answer's sample is what the cut sets from it on the same line`, async () => {
    const bad: string[] = [];
    let drawn = 0, nothing = 0, none = 0, sets = 0, wouldSet = 0;
    for (let seed = 1; seed <= BRANDS; seed++) {
      const { prefs, answers, detail, confirmed } = brand(seed);
      const truth = detail ? savedOnCaptions(readExistingStyle(detail, WS_A)) : false;
      const view = profileView(profile(confirmed), [], prefs, [], [], null, truth);
      for (const a of answers) {
        const p = view.previews?.[`pref:${a.id}`];
        if (p && p.kind !== "caption") { bad.push(`brand ${seed}: ${p.kind} under a captions answer`); continue; }
        const r = await real(prefs, detail, a.id);
        bad.push(...compare(p, r).map((x) => `brand ${seed}, ${a.name} ${JSON.stringify(a.value)}: ${x}`));
        // The sample's level agrees with the row's: a sample only where the row says a rule sets part of it.
        const row = view.preferences.find((x) => x.id === a.id)!;
        if (Boolean(p) !== (row.levels.find((l) => l.path === "captions.seen")?.level === "partly")) bad.push(`brand ${seed}, ${a.name}: sample ${Boolean(p)} at level ${row.level?.level}`);
        if (p?.drawn) {
          // Made on the screen: a cut reads it once the profile is confirmed, and not before.
          if (confirmed !== /what a rule sets from this answer/.test(p.says)) bad.push(`brand ${seed}, ${a.name}: "${p.says}" on a profile ${confirmed ? "confirmed" : "not confirmed"}`);
          if (confirmed) sets++; else wouldSet++;
        }
        if (!p) none++; else if (p.drawn) drawn++; else nothing++;
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    // The brands reach every outcome.
    expect([drawn > 30, nothing > 5, none > 30, sets > 10, wouldSet > 10]).toEqual([true, true, true, true, true]);
  });

  it(`findings: for ${BRANDS} brands, the finding's sample is what the cut sets once it is answered`, async () => {
    const bad: string[] = [];
    let drawn = 0, none = 0;
    for (let seed = 1; seed <= BRANDS; seed++) {
      const { prefs, detail, finding, confirmed } = brand(seed);
      const truth = detail ? savedOnCaptions(readExistingStyle(detail, WS_A)) : false;
      const patterns = Object.entries(finding).filter(([, v]) => v !== undefined).map(([k, v]) => tp(k, v!));
      const seen = seenFindingsFrom({ looked: 5, withText: 5, roles: [], patterns, notes: [TEXT_NOTES.basis] }, { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.basis] });
      const view = profileView(profile(confirmed), [], prefs, [], [], seen, truth);
      const f = view.seen?.findings.find((x) => x.path === "captions.seen");
      const p = view.previews?.["seen:captions.seen"];
      if (!f?.value) { if (p) bad.push(`brand ${seed}: a sample for a finding with no value`); continue; }
      if (p && p.kind !== "caption") { bad.push(`brand ${seed}: ${p.kind} under the finding`); continue; }
      // Answered: the answer changed last at this place is replaced (decisions.ts), and the new one is the newest of all.
      const replaced = answerFor("captions.seen", prefs);
      const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST new answer", value: f.value, source: DECISION_SOURCE.confirmed }, { updatedAt: "2026-12-31T00:00:00.000Z" });
      const r = await real([...prefs.filter((x) => x !== replaced), answer], detail, answer.id);
      bad.push(...compare(p, r).map((x) => `brand ${seed}, finding ${JSON.stringify(f.value)}: ${x}`));
      if ((f.level.level === "partly") !== Boolean(p)) bad.push(`brand ${seed}: sample ${Boolean(p)} at level ${f.level.level}`);
      if (p?.drawn && !/would set if you say this is your style/.test(p.says)) bad.push(`brand ${seed}: "${p.says}"`);
      if (p?.drawn) drawn++; else if (!p) none++;
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect([drawn > 30, none > 30]).toEqual([true, true]);
  });
});
