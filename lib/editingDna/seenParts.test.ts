// Which parts of a finding from what a look saw are the customer's style (./seenFindings.ts seenChoice,
// seenAnswerParts, seenStillGives; ./answers.ts answerTo; ./profileView.ts). Pure; no model call, no database. Every
// pattern and preference is made up ("TEST").
//
// Property test over many seeded findings, with an oracle written here from the rule itself (not from the module):
//   - seenChoice is ok exactly when the parts are at least one, each once, each kept now, every colour with its owner
//     at a value that has a colour, and the set stands (M at least 3 videos that tell every part, N at least three in
//     five of them agreeing on every part);
//   - the value holds exactly the chosen parts, each at its counted value;
//   - count and together are those M and N; the full set is the finding itself, byte for byte;
//   - the line is at most SEEN_SAYS_MAX, the evidence note at most 500;
//   - an answer matches exactly while its chosen parts keep their values and still stand.
// Then the screen against a real cut for answers with some of the captions' parts: the saved row's level and sentence
// are what retrieveEditingContext takes from it, and the notice after the answer is that row's sentence.

import { describe, expect, it } from "vitest";
import { SEEN_IN_EDITOR_TERMS, seenInEditorTerms } from "@/lib/editingKnowledge/conflicts";
import { readExistingStyle, savedOnCaptions } from "@/lib/editingKnowledge/existingStyle";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import type { Preference } from "@/lib/editingKnowledge/types";
import { FONT_CATEGORIES, HIGHLIGHTS, LETTER_CASES, OUTLINES, POSITIONS, SIZES, TEXT_BACKGROUNDS, WEIGHTS } from "@/lib/videoObservations/vocab";
import { FRAMINGS, GRAPHICS, LAYOUTS } from "@/lib/videoObservations/visual";
import { DECISION_SOURCE, answerTo } from "./answers";
import { PATTERN_RULE } from "./patterns";
import { preferenceView, profileView } from "./profileView";
import { SEEN_SAYS_MAX, seenAnswerParts, seenChoice, seenFindingsFrom, seenStillGives, type SeenFinding } from "./seenFindings";
import { SAYS } from "./supportLevel";
import { TEXT_NOTES, type TextPattern } from "./textPatterns";
import { SEEN, VISUAL_NOTES, type VisualPattern } from "./visualPatterns";
import { freshProgress, type DnaProfile } from "./types";
import { NOT_USED_YET, SEEN_CHOICE, SEEN_SET_BY_VALUE, levelSays, seenPartsSaved } from "./words";

/** A small seeded generator, so a failure names its seed and can be run again. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)) };
}
type R = ReturnType<typeof rng>;
const VIDEOS = Array.from({ length: 10 }, (_, i) => `v${i}`);

/**
 * The videos a pattern was counted over and those that agree, as the counting gives them: at least three told, and
 * a usual value only where at least three in five agree. Drawn from one pool of ten videos, so parts overlap in some
 * videos and not in others, and some sets of them stand and others do not.
 */
function counted(r: R): { agreeing: string[]; differing: string[] } {
  const told = VIDEOS.filter(() => r.chance(0.7));
  while (told.length < PATTERN_RULE.minVideos) told.push(VIDEOS.find((v) => !told.includes(v))!);
  const need = Math.ceil(told.length * PATTERN_RULE.usualShare);
  const n = r.int(need, told.length);
  const shuffled = [...told].sort(() => r.next() - 0.5);
  return { agreeing: shuffled.slice(0, n).sort(), differing: shuffled.slice(n).sort() };
}
const tp = (r: R, property: string, value: string, usual = true): TextPattern => {
  const c = counted(r);
  return { role: "caption", property, what: `TEST ${property}`, status: "observed", usual, value: usual ? value : null, seen: c.agreeing.length, of: c.agreeing.length + c.differing.length, confidence: "medium", counts: [], ...c, recent: null, says: `TEST ${property} in ${c.agreeing.length} of ${c.agreeing.length + c.differing.length} videos.` };
};
const vp = (r: R, kind: VisualPattern["kind"], property: string, value: string): VisualPattern => {
  const c = counted(r);
  return { kind, property, what: `TEST ${property}`, status: "observed", usual: true, value, seen: c.agreeing.length, of: c.agreeing.length + c.differing.length, confidence: "medium", counts: [], ...c, recent: null, says: `TEST ${property}.` };
};
const hex = (r: R) => `#${Array.from({ length: 6 }, () => "0123456789abcdef"[r.int(0, 15)]).join("")}`;

/** A random captions finding: some of the parts a look can tell, the colours that belong to something with or without their owner. */
function captionsFinding(r: R): SeenFinding | undefined {
  const ps: TextPattern[] = [];
  const maybe = (p: number, property: string, value: () => string) => { if (r.chance(p)) ps.push(tp(r, property, value(), r.chance(0.9))); };
  maybe(0.6, "font.category", () => r.pick(FONT_CATEGORIES));
  maybe(0.3, "font.name", () => r.pick(["Montserrat", "Playfair Display"]));
  maybe(0.8, "weight", () => r.pick(WEIGHTS));
  maybe(0.6, "size", () => r.pick(SIZES));
  maybe(0.5, "letterCase", () => r.pick(LETTER_CASES));
  maybe(0.5, "color", () => hex(r));
  maybe(0.7, "position", () => r.pick(POSITIONS));
  maybe(0.6, "outline", () => r.pick(OUTLINES));
  maybe(0.5, "outlineColor", () => hex(r));
  maybe(0.7, "background", () => r.pick(TEXT_BACKGROUNDS));
  maybe(0.5, "backgroundColor", () => hex(r));
  maybe(0.7, "highlight", () => r.pick(HIGHLIGHTS));
  maybe(0.6, "highlightColor", () => hex(r));
  const f = seenFindingsFrom({ looked: 10, withText: 10, roles: [], patterns: ps, notes: [TEXT_NOTES.basis] }, { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.basis] });
  return f.findings[0];
}
/** A random finding about the picture's treatment: a layout, and graphics seen. */
function treatmentFinding(r: R): SeenFinding | undefined {
  const ps: VisualPattern[] = [];
  if (r.chance(0.8)) ps.push(vp(r, "techniques", "layout", r.pick(LAYOUTS)));
  for (const g of GRAPHICS) if (r.chance(0.4)) ps.push(vp(r, "techniques", `graphics.${g}`, SEEN));
  if (r.chance(0.5)) ps.push(vp(r, "composition", "framing", r.pick(FRAMINGS)));
  const f = seenFindingsFrom({ looked: 0, withText: 0, roles: [], patterns: [], notes: [] }, { looked: 10, kinds: [], patterns: ps, notes: [VISUAL_NOTES.basis] });
  return f.findings.find((x) => x.of === "techniques");
}

// --- the oracle, from the rule as the docs state it --------------------------------------------------------------
const OWNER: Record<string, { parent: string; when: readonly string[] }> = {
  outlineColor: { parent: "outline", when: ["thin", "thick"] },
  backgroundColor: { parent: "background", when: ["box", "pill", "band", "per_line"] },
  highlightColor: { parent: "highlight", when: ["color", "background"] },
};
function oracle(f: SeenFinding, chosen: string[]): { ok: false; error: string } | { ok: true; M: number; N: number } {
  const kept = new Map(f.parts.filter((p) => p.kept).map((p) => [p.property, p]));
  if (!chosen.length) return { ok: false, error: SEEN_CHOICE.none };
  if (new Set(chosen).size !== chosen.length) return { ok: false, error: SEEN_CHOICE.twice };
  if (chosen.some((c) => !kept.has(c))) return { ok: false, error: SEEN_CHOICE.moved };
  for (const c of chosen) {
    const o = OWNER[c];
    if (o && !(chosen.includes(o.parent) && o.when.includes(kept.get(o.parent)!.value!))) return { ok: false, error: SEEN_CHOICE.noOwner(c) };
  }
  const sets = chosen.map((c) => kept.get(c)!);
  const told = sets.map((p) => new Set([...p.agreeing, ...p.differing])).reduce((a, b) => new Set([...a].filter((x) => b.has(x))));
  const agree = sets.map((p) => new Set(p.agreeing)).reduce((a, b) => new Set([...a].filter((x) => b.has(x))));
  if (told.size < PATTERN_RULE.minVideos || agree.size / told.size < PATTERN_RULE.usualShare) return { ok: false, error: SEEN_CHOICE.notTogether };
  return { ok: true, M: told.size, N: agree.size };
}
/** Every subset of the kept parts where there are few, a sample of them where there are many, and some that are not subsets at all. */
function choices(r: R, f: SeenFinding): string[][] {
  const kept = f.parts.filter((p) => p.kept).map((p) => p.property);
  const out: string[][] = [];
  if (kept.length <= 7) for (let m = 0; m < 1 << kept.length; m++) out.push(kept.filter((_, i) => m & (1 << i)));
  else for (let i = 0; i < 128; i++) out.push(kept.filter(() => r.chance(0.5)));
  out.push([...kept].reverse());
  const notKept = f.parts.filter((p) => !p.kept).map((p) => p.property);
  if (notKept.length) out.push([...kept.slice(0, 1), r.pick(notKept)]);
  out.push([...kept.slice(0, 1), "TEST no such part"]);
  if (kept.length) out.push([kept[0], kept[0]]);
  return out;
}

const SEEDS = 600;

describe("which parts: seenChoice against the rule, over made-up findings", () => {
  it(`for ${SEEDS} findings of each kind, every choice is refused or kept exactly as the rule says`, () => {
    const bad: string[] = [];
    const seenOutcome = { ok: 0, notTogether: 0, noOwner: 0, moved: 0, twice: 0, none: 0, fullStands: 0 };
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = rng(seed);
      for (const f of [captionsFinding(r), treatmentFinding(r)]) {
        if (!f?.usual || !f.value) continue;
        const kept = f.parts.filter((p) => p.kept).map((p) => p.property);
        for (const chosen of choices(r, f)) {
          const got = seenChoice(f, chosen);
          const want = oracle(f, chosen);
          const tag = `seed ${seed} ${f.path} ${JSON.stringify(chosen)}`;
          if (got.ok !== want.ok) { bad.push(`${tag}: ok ${got.ok}, rule says ${want.ok}${want.ok ? "" : ` (${want.error})`}`); continue; }
          if (!got.ok || !want.ok) {
            if (!got.ok && !want.ok && got.error !== want.error) bad.push(`${tag}: refused with "${got.error}", rule says "${want.error}"`);
            if (!want.ok) for (const k of Object.keys(SEEN_CHOICE) as (keyof typeof SEEN_CHOICE)[]) if (k !== "noOwner" && SEEN_CHOICE[k] === want.error) (seenOutcome as Record<string, number>)[k]++;
            if (!want.ok && want.error.includes("can only be kept with")) seenOutcome.noOwner++;
            continue;
          }
          seenOutcome.ok++;
          // Counted as the rule counts.
          if (got.count !== want.M || got.together !== want.N) bad.push(`${tag}: ${got.together} of ${got.count}, rule says ${want.N} of ${want.M}`);
          // The value holds exactly the chosen parts, each at its counted value.
          const back = seenAnswerParts(f, got.value);
          if (JSON.stringify([...(back ?? [])].sort()) !== JSON.stringify([...chosen].sort())) bad.push(`${tag}: value holds ${JSON.stringify(back)}`);
          const inner = (got.value as Record<string, Record<string, Record<string, unknown>>>)[f.path.split(".")[0]][f.path.split(".")[1]];
          for (const c of chosen) {
            const part = f.parts.find((p) => p.property === c)!;
            const v = c.startsWith("font.") ? (inner.font as Record<string, unknown>)[c.slice(5)] : c.startsWith("graphics.") ? ((inner.graphics as string[]).includes(c.slice(9)) ? SEEN : null) : c === "palette.main" ? inner.mainColor : inner[c];
            if (v !== part.value) bad.push(`${tag}: ${c} is ${JSON.stringify(v)}, counted ${part.value}`);
          }
          if (got.parts.map((p) => p.property).join() !== kept.filter((k) => chosen.includes(k)).join()) bad.push(`${tag}: parts not in the finding's order`);
          if (got.says.length > SEEN_SAYS_MAX) bad.push(`${tag}: line of ${got.says.length}`);
          if (`${got.says} That was the count when this was confirmed.`.length > 500) bad.push(`${tag}: evidence note too long`);
          // An answer holding these parts matches the finding as it stands, and the view says which parts.
          if (!seenStillGives(f, got.value)) bad.push(`${tag}: its own value does not match`);
          // The full set is the finding itself, byte for byte.
          if (chosen.length === kept.length) {
            seenOutcome.fullStands++;
            const whole = { value: f.value, count: f.count, together: f.together, confidence: f.confidence, rule: f.rule, says: f.says };
            const mine = { value: got.value, count: got.count, together: got.together, confidence: got.confidence, rule: got.rule, says: got.says };
            if (JSON.stringify(mine) !== JSON.stringify(whole)) bad.push(`${tag}: all parts give ${JSON.stringify(mine)}, the finding is ${JSON.stringify(whole)}`);
          }
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    // The findings reach every outcome, and a subset of a standing set that does not stand is a real case.
    expect(seenOutcome.ok).toBeGreaterThan(1000);
    expect(seenOutcome.notTogether).toBeGreaterThan(100);
    expect(seenOutcome.noOwner).toBeGreaterThan(50);
    expect([seenOutcome.moved > 0, seenOutcome.twice > 0, seenOutcome.none > 0, seenOutcome.fullStands > 300]).toEqual([true, true, true, true]);
  });

  it(`an answer matches exactly while its chosen parts keep their values and still stand, over ${SEEDS} findings`, () => {
    const bad: string[] = [];
    let changedChosen = 0, changedOther = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = rng(seed * 7919);
      const f = captionsFinding(r);
      if (!f?.usual || !f.value) continue;
      const kept = f.parts.filter((p) => p.kept);
      const chosen = kept.filter(() => r.chance(0.6)).map((p) => p.property);
      const c = seenChoice(f, chosen);
      if (!c.ok) continue;
      const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST answer", value: c.value, source: DECISION_SOURCE.confirmed });
      const no = pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: "TEST no", value: c.value, source: DECISION_SOURCE.rejected });
      const view = (g: SeenFinding, p: Preference) => profileView(null, [], [p], [], [], { looked: { text: 10, visual: 0 }, findings: [g], notes: [] }).seen!.findings[0].answer;
      const partial = chosen.length < kept.length;
      // As it stands: a match, carrying the parts where they are not all of them.
      const a = view(f, answer);
      const want = partial ? { preferenceId: answer.id, standing: "stated", matches: true, parts: kept.map((p) => p.property).filter((p) => chosen.includes(p)) } : { preferenceId: answer.id, standing: "stated", matches: true };
      if (JSON.stringify(a) !== JSON.stringify(want)) bad.push(`seed ${seed}: ${JSON.stringify(a)}`);
      // A "no" to some of the parts is not a "no" to the finding: it matches the whole value only.
      if (view(f, no)!.matches !== !partial) bad.push(`seed ${seed}: a no to ${chosen.length} of ${kept.length} parts matches ${view(f, no)!.matches}`);
      // One chosen part's value changes: no longer about the finding.
      const target = r.pick(chosen);
      const moved = { ...f, parts: f.parts.map((p) => (p.property === target ? { ...p, value: `${p.value}x` } : p)) };
      if (answerTo(moved, [answer], (v) => seenStillGives(moved, v))!.matches) bad.push(`seed ${seed}: still matches after ${target} changed`);
      changedChosen++;
      // A part that is not chosen changes: still about the finding.
      const other = kept.find((p) => !chosen.includes(p.property) && !p.owner);
      if (other) {
        const moved2 = { ...f, parts: f.parts.map((p) => (p.property === other.property ? { ...p, value: `${p.value}x` } : p)) };
        if (!answerTo(moved2, [answer], (v) => seenStillGives(moved2, v))!.matches) bad.push(`seed ${seed}: no longer matches after ${other.property}, not chosen, changed`);
        changedOther++;
      }
      // A chosen part no longer kept: no longer about the finding.
      const gone = { ...f, parts: f.parts.map((p) => (p.property === target ? { ...p, kept: false } : p)) };
      if (seenStillGives(gone, c.value)) bad.push(`seed ${seed}: still matches with ${target} no longer kept`);
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect([changedChosen > 200, changedOther > 50]).toEqual([true, true]);
  });

  it("an answer saved before parts could be chosen (all the kept parts) still reads as an answer to the whole finding, with no parts", () => {
    for (let seed = 1; seed <= 100; seed++) {
      const f = captionsFinding(rng(seed));
      if (!f?.usual || !f.value) continue;
      const old = pref(WS_A, { ...stated, category: "captions", name: "TEST old answer", value: f.value, source: DECISION_SOURCE.confirmed });
      const v = profileView(null, [], [old], [], [], { looked: { text: 10, visual: 0 }, findings: [f], notes: [] }).seen!.findings[0];
      expect(v.answer).toEqual({ preferenceId: old.id, standing: "stated", matches: true });
      expect("parts" in v.answer!).toBe(false);
    }
  });

  it("seenAnswerParts reads a value's parts back, and nothing from a value at another place", () => {
    const f = { path: "captions.seen" };
    expect(seenAnswerParts(f, { captions: { seen: { weight: "bold", font: { category: "sans", name: "Montserrat" }, outline: "thin", outlineColor: "#000000" } } } as StyleSpec)).toEqual(["weight", "font.category", "font.name", "outline", "outlineColor"]);
    expect(seenAnswerParts({ path: "composition.treatmentSeen" }, { composition: { treatmentSeen: { layout: "full_frame", graphics: ["logo_or_watermark", "progress_bar"] } } } as StyleSpec)).toEqual(["layout", "graphics.logo_or_watermark", "graphics.progress_bar"]);
    expect(seenAnswerParts({ path: "color.seen" }, { color: { seen: { grade: "pastel", mainColor: "#ffffff" } } } as StyleSpec)).toEqual(["grade", "palette.main"]);
    expect(seenAnswerParts(f, { composition: { seen: { framing: "wide" } } } as StyleSpec)).toBeNull();
    expect(seenAnswerParts(f, null)).toBeNull();
  });

  it("the screen's list of places where the parts kept change what the editor sets is the cut's own", () => {
    expect([...SEEN_SET_BY_VALUE].sort()).toEqual(Object.keys(SEEN_IN_EDITOR_TERMS).sort());
  });
});

// --- the screen against the cut, for answers with some of the captions' parts ----------------------------------------

const NOW = "2026-12-06T15:00:00.000Z";
const profile = (confirmed: boolean): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 1, bytes: 1, runs: 1, lastRun: { seconds: 1 } }, confirmedAt: confirmed ? NOW : null, confirmedBy: confirmed ? "TEST" : null, legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW,
});
const ORDER = ["captions.background", "captions.placement", "captions.highlight"];
const PART_WORDS = (leaf: string, v: Record<string, unknown>): string =>
  leaf === "captions.background" ? (v.kind === "none" ? "captions without a box" : "captions on a box")
  : leaf === "captions.placement" ? (v.slot === "middle" ? "captions in the middle" : `captions at the ${String(v.slot)}`)
  : v.mode === "none" ? "no key words highlighted" : v.color ? "key words highlighted in the highlight colour listed here" : "key words highlighted";
const ASIDE_NAME: Record<string, string> = { "captions.background": "the caption box", "captions.placement": "where captions sit", "captions.highlight": "how key words are highlighted" };
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
function expected(value: StyleSpec, won: { path: string; value: unknown }[], savedCaptions: boolean): { level: string; says: string } {
  const named = Object.keys(seenInEditorTerms(value));
  if (!named.length) return { level: "saved", says: SAYS.saved };
  if (!won.length) return { level: "saved", says: savedCaptions ? SAYS.savedByStyle : SAYS.savedAside };
  const wonPaths = new Set(won.map((w) => w.path));
  const sorted = [...won].sort((a, b) => ORDER.indexOf(a.path) - ORDER.indexOf(b.path));
  return { level: "partly", says: SAYS.partlySeen(list(sorted.map((w) => PART_WORDS(w.path, w.value as Record<string, unknown>))), named.filter((l) => !wonPaths.has(l)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((l) => ASIDE_NAME[l])) };
}
const OTHER_VALUES: StyleSpec[] = [
  { captions: { placement: { slot: "bottom" } } }, { captions: { background: { kind: "box" } } }, { captions: { highlight: { mode: "selective" } } }, { captions: { style: "subtitle" } },
];
const SAVED: unknown[] = [
  null, null,
  { video: { brand: { style: { font: "montserrat", textBox: "none", captions: { position: "lower" } }, width: 1080, height: 1920 } } },
  { video: { sheet: { direction: { pace: "calm" }, notes: ["TEST keep it calm"], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } },
];
/** A captions finding whose parts the editor has choices for, all agreeing in the same four of five videos, so every set of them stands. */
const carriedPattern = (property: string, value: string): TextPattern => ({
  role: "caption", property, what: `TEST ${property}`, status: "observed", usual: true, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: ["v0", "v1", "v2", "v3"], differing: ["v4"], recent: null, says: `TEST ${property}.`,
});

// 300 made-up brands run in about 5 s alone; the full suite runs files in parallel, which slows them past the 5 s default.
// The assertions are unchanged; only the time they may take.
describe("an answer with some of the captions' parts: the screen against the cut", { timeout: 60_000 }, () => {
  const BRANDS = 300;
  it(`for ${BRANDS} brands, the saved row's level and sentence are what the cut takes from that very value, and the notice says the row's sentence`, async () => {
    const bad: string[] = [];
    let partly = 0, savedNothing = 0, fewer = 0;
    for (let seed = 1; seed <= BRANDS; seed++) {
      const r = rng(seed * 104729);
      const ps = [carriedPattern("weight", "bold")];
      ps.push(carriedPattern("position", r.pick(["top", "middle", "bottom", "lower_middle"])));
      ps.push(carriedPattern("background", r.pick(["none", "box", "pill", "band"])));
      const hl = r.pick(["none", "color", "weight"]);
      ps.push(carriedPattern("highlight", hl));
      if (hl === "color" && r.chance(0.6)) ps.push(carriedPattern("highlightColor", "#33cc66"));
      const f = seenFindingsFrom({ looked: 5, withText: 5, roles: [], patterns: ps, notes: [] }, { looked: 0, kinds: [], patterns: [], notes: [] }).findings[0];
      const kept = f.parts.filter((p) => p.kept).map((p) => p.property);
      const chosen = kept.filter(() => r.chance(0.5));
      const c = seenChoice(f, chosen);
      if (!c.ok) continue;
      const others = Array.from({ length: r.int(0, 2) }, (_, i) => pref(WS_A, { ...stated, category: "captions", name: `TEST other ${i}`, value: r.pick(OTHER_VALUES) }, { updatedAt: "2026-11-29T00:00:00.000Z" }));
      const detail = r.pick(SAVED);
      const truth = detail ? savedOnCaptions(readExistingStyle(detail, WS_A)) : false;
      const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST some parts", value: c.value, source: DECISION_SOURCE.confirmed }, { updatedAt: "2026-12-01T00:00:00.000Z" });
      const prefs = [...others, answer];
      const pkg = await retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs, ...(detail ? { detail } : {}) }));
      const won = pkg.decisions.filter((d) => d.winner.provenance.entryId === answer.id && ORDER.includes(d.path)).map((d) => ({ path: d.path, value: d.winner.value }));
      const want = expected(c.value, won, truth);
      // The route's answer: the saved preference's view, read beside the brand's standing preferences (preferenceViewLoad.ts).
      const row = preferenceView(answer, prefs, truth);
      const got = { level: row.level!.level, says: row.level!.says };
      if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`brand ${seed}, ${JSON.stringify(c.value)}: screen ${JSON.stringify(got)}, cut ${JSON.stringify(won)}`);
      // The same row on the whole profile.
      const onPage = profileView(profile(true), [], prefs, [], [], null, truth).preferences.find((p) => p.id === answer.id)!;
      if (JSON.stringify(onPage.level) !== JSON.stringify(row.level)) bad.push(`brand ${seed}: the page's row and the route's differ`);
      // The notice after the answer is that row's own sentence, behind the staging lead before the style is confirmed.
      for (const confirmed of [true, false]) {
        const notice = seenPartsSaved(row.level, confirmed);
        const tail = levelSays(row.level!, { notUsedYet: !confirmed });
        if (!notice.endsWith(tail)) bad.push(`brand ${seed}: notice "${notice}"`);
        if (!confirmed && want.level !== "saved" && !notice.includes(NOT_USED_YET)) bad.push(`brand ${seed}: notice without the staging lead`);
      }
      if (want.level === "partly") partly++; else savedNothing++;
      if (Object.keys(seenInEditorTerms(c.value)).length < Object.keys(seenInEditorTerms(f.value)).length) fewer++;
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect([partly > 30, savedNothing > 30, fewer > 30]).toEqual([true, true, true]);
  });

  it("the notice where the saved row's level could not be worked out points to the row, and promises nothing", () => {
    expect(seenPartsSaved(null, true)).toBe("Saved as your style, with the parts you kept. It is in your preferences now. What SOCIA's editor does with it is said on it under Your preferences.");
    expect(seenPartsSaved({ level: "saved", says: SAYS.saved }, false)).toBe(`Saved as your style, with the parts you kept. It is in your preferences now. ${SAYS.saved}`);
  });
});
