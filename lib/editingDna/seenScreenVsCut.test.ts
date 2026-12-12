// Phase 3 D2, property test: what My editing style says of a captions answer (and of a captions finding) against what
// a real cut does with it, over many made-up brands. The claim held: the screen never says a cut will set something
// the cut does not set, and never says "saved, changes nothing" of something a cut does set.
//
// Each brand: 0 to 5 other preferences (every kind, scope, project and status, at the three caption settings or
// elsewhere), one or two confirmed captions answers (equal or different times), sometimes a "no" to what was seen,
// and saved video settings with or without captions. The cut is a brand-wide one with no project settings, no format
// and no platform (lib/editingKnowledge/retrieve.ts through testFixtures). The screen is profileView with the
// brand's real "saved video settings speak of captions" (existingStyle.ts savedOnCaptions), as savedStyleLoad.ts
// gives it. Pure; no model call. Every preference is synthetic ("TEST").
//
// Not generated: project settings (the screen cannot know them; its sentence says "depending on the cut"), a cut
// that names a platform or a format (a scoped answer is "saved" for that reason, and no cut names one today), typed
// words for the video (the key words rule; covered in seenView.test.ts), and rows the store refuses.

import { describe, expect, it } from "vitest";
import { seenInEditorTerms } from "@/lib/editingKnowledge/conflicts";
import { readExistingStyle, savedOnCaptions } from "@/lib/editingKnowledge/existingStyle";
import { retrieveEditingContext } from "@/lib/editingKnowledge/retrieve";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import type { Preference } from "@/lib/editingKnowledge/types";
import { DECISION_SOURCE, answerFor } from "./answers";
import { profileView } from "./profileView";
import { seenFindingsFrom } from "./seenFindings";
import { SAYS } from "./supportLevel";
import { TEXT_NOTES, type TextPattern } from "./textPatterns";
import { VISUAL_NOTES } from "./visualPatterns";
import { freshProgress, type DnaProfile } from "./types";
import { stageWords } from "./words";

const NOW = "2026-12-06T15:00:00.000Z";
const profile = (): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 1, bytes: 1, runs: 1, lastRun: { seconds: 1 } }, confirmedAt: NOW, confirmedBy: "TEST", legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW,
});
const tp = (property: string, value: string): TextPattern => ({
  role: "caption", property, what: `TEST ${property}`, status: "observed", usual: true, value, seen: 4, of: 5, confidence: "medium", counts: [], agreeing: ["v0", "v1", "v2", "v3"], differing: ["v4"], recent: null, says: `TEST ${property}.`,
});

// The words the screen uses (supportLevel.ts), written out here so a change in either is seen.
const PART_WORDS = (leaf: string, v: Record<string, unknown>): string =>
  leaf === "captions.background" ? (v.kind === "none" ? "captions without a box" : "captions on a box")
  : leaf === "captions.placement" ? (v.slot === "middle" ? "captions in the middle" : `captions at the ${String(v.slot)}`)
  : v.mode === "none" ? "no key words highlighted" : v.color ? "key words highlighted in the highlight colour listed here" : "key words highlighted";
const ASIDE_NAME: Record<string, string> = { "captions.background": "the caption box", "captions.placement": "where captions sit", "captions.highlight": "how key words are highlighted" };
const ORDER = ["captions.background", "captions.placement", "captions.highlight"];
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** A small seeded generator, so a failure names its brand and can be run again. */
function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p };
}

const OTHER_VALUES: StyleSpec[] = [
  { captions: { placement: { slot: "bottom" } } }, { captions: { background: { kind: "box" } } }, { captions: { highlight: { mode: "selective" } } },
  { captions: { placement: { slot: "middle" }, highlight: { mode: "none" } } }, { captions: { style: "subtitle" } }, { pacing: { rhythm: "fast" } } as StyleSpec,
  { typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } } as StyleSpec,
];
const SAVED: unknown[] = [
  null,
  { video: { brand: { style: { font: "anton", accent: "#5b4bd6", textBox: "dark" }, width: 1080, height: 1920 } } },
  { video: { brand: { style: { font: "montserrat", textBox: "none", captions: { position: "lower" } }, width: 1080, height: 1920 } } },
  { video: { brand: { style: { font: "montserrat", textBox: "none", captions: { highlight: "#ff0000" } }, width: 1080, height: 1920 } } },
  { video: { brand: { style: { font: "montserrat", textBox: "none", captions: { box: true, preset: "classic" } }, width: 1080, height: 1920 } } },
  { video: { sheet: { direction: { captions: "clean" }, notes: [], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } },
  { video: { sheet: { direction: { pace: "calm" }, notes: [], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } },
  // A note that is about nothing to do with captions still stops the carry: nothing reads what a note is about.
  { video: { sheet: { direction: { pace: "calm" }, notes: ["Keep the energy upbeat and friendly"], cutPauses: false, sources: ["TEST"], at: "2026-11-28T00:00:00.000Z" } } },
];
const SEEN_PARTS = { position: ["top", "middle", "bottom", "lower_middle", undefined], background: ["none", "box", "pill", "band", undefined], highlight: ["none", "color", "weight", undefined] } as const;
const TIMES = ["2026-11-29T00:00:00.000Z", "2026-11-30T00:00:00.000Z"];

function brand(seed: number) {
  const r = rng(seed);
  const prefs: Preference[] = [];
  for (let i = 0, n = Math.floor(r.next() * 6); i < n; i++) {
    const kind = r.pick(["explicit", "rejected", "observed", "inferred", "temporary"] as const);
    const value = r.pick(OTHER_VALUES);
    const category = Object.keys(value)[0] as never;
    const input = kind === "observed" ? { kind, confidence: "high" as const, source: "TEST scan", observations: 9, isSynthetic: true }
      : kind === "inferred" ? { kind, confidence: "medium" as const, source: "TEST guess", isSynthetic: true }
      : kind === "temporary" ? { ...stated, kind, projectId: "11111111-5555-4000-8000-000000000001" }
      : { ...stated, kind };
    const scope = r.pick([{}, {}, { platforms: ["tiktok" as const] }, { formats: ["talking_head" as const] }]);
    prefs.push(pref(WS_A, { ...input, category, name: `TEST other ${i}`, value, ...scope } as never, { status: r.chance(0.15) ? "deprecated" : "active", updatedAt: r.pick(TIMES) }));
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
  for (let i = 0, n = r.chance(0.4) ? 2 : 1; i < n; i++) answers.push(pref(WS_A, { ...stated, category: "captions", name: `TEST answer ${i}`, value: seenValue(), source: DECISION_SOURCE.confirmed }, { updatedAt: r.pick(TIMES) }));
  if (r.chance(0.2)) prefs.push(pref(WS_A, { ...stated, kind: "rejected", category: "captions", name: "TEST no to what was seen", value: seenValue(), source: DECISION_SOURCE.rejected }, { updatedAt: r.pick(TIMES) }));
  const detail = r.pick(SAVED);
  const finding = seenValue().captions!.seen as Record<string, string | undefined>;
  return { prefs: [...prefs, ...answers], answers, detail, finding };
}

const cut = (prefs: Preference[], detail: unknown) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" } }, deps({ prefs, ...(detail ? { detail } : {}) }));
/** What the screen must say of a captions value, given the leaves the cut took from it and the truth about the saved settings. */
function expected(value: StyleSpec, won: { path: string; value: unknown }[], savedCaptions: boolean): { level: string; says: string } {
  const named = Object.keys(seenInEditorTerms(value));
  if (!named.length) return { level: "saved", says: SAYS.saved };
  if (!won.length) return { level: "saved", says: savedCaptions ? SAYS.savedByStyle : SAYS.savedAside };
  const wonPaths = new Set(won.map((w) => w.path));
  const sorted = [...won].sort((a, b) => ORDER.indexOf(a.path) - ORDER.indexOf(b.path));
  return { level: "partly", says: SAYS.partlySeen(list(sorted.map((w) => PART_WORDS(w.path, w.value as Record<string, unknown>))), named.filter((l) => !wonPaths.has(l)).sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((l) => ASIDE_NAME[l])) };
}
const lowerFirst = (s: string) => (s.startsWith("SOCIA") ? s : s.charAt(0).toLowerCase() + s.slice(1));

// 300 made-up brands run in about 5 s alone; the full suite runs files in parallel, which slows them past the 5 s default.
// The assertions are unchanged; only the time they may take.
describe("the screen against the cut, over made-up brands", { timeout: 60_000 }, () => {
  const BRANDS = 300;

  it(`answers: for ${BRANDS} brands, every active captions answer's row says what the cut takes from it, no more and no less`, async () => {
    const bad: string[] = [];
    let partly = 0, aside = 0, byStyle = 0;
    for (let seed = 1; seed <= BRANDS; seed++) {
      const { prefs, answers, detail } = brand(seed);
      const truth = detail ? savedOnCaptions(readExistingStyle(detail, WS_A)) : false;
      const pkg = await cut(prefs, detail);
      const view = profileView(profile(), [], prefs, [], [], null, truth);
      for (const a of answers) {
        const won = pkg.decisions.filter((d) => d.winner.provenance.entryId === a.id && ORDER.includes(d.path)).map((d) => ({ path: d.path, value: d.winner.value }));
        const want = expected(a.value, won, truth);
        const row = view.preferences.find((p) => p.id === a.id)!;
        const got = { level: row.level!.level, says: row.level!.says };
        if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`brand ${seed}, ${a.name} ${JSON.stringify(a.value)}: screen ${JSON.stringify(got)}, cut ${JSON.stringify(won)}`);
        // The staging line promises a use only where the cut makes one.
        const line = stageWords({ ...row, stage: "held" });
        if ((line !== "") !== (won.length > 0)) bad.push(`brand ${seed}, ${a.name}: staging line "${line}" with ${won.length} settings taken`);
        if (want.level === "partly") partly++; else if (want.says === SAYS.savedAside) aside++; else if (want.says === SAYS.savedByStyle) byStyle++;
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
    // The brands reach every outcome.
    expect([partly > 20, aside > 10, byStyle > 10]).toEqual([true, true, true]);
  });

  it(`findings: for ${BRANDS} brands, the finding's "if you say this is your style" says what the cut takes once it is answered`, async () => {
    const bad: string[] = [];
    let partly = 0;
    for (let seed = 1; seed <= BRANDS; seed++) {
      const { prefs, detail, finding } = brand(seed);
      const truth = detail ? savedOnCaptions(readExistingStyle(detail, WS_A)) : false;
      const patterns = Object.entries(finding).filter(([, v]) => v !== undefined).map(([k, v]) => tp(k, v!));
      const seen = seenFindingsFrom({ looked: 5, withText: 5, roles: [], patterns, notes: [TEXT_NOTES.basis] }, { looked: 0, kinds: [], patterns: [], notes: [VISUAL_NOTES.basis] });
      const f = profileView(profile(), [], prefs, [], [], seen, truth).seen?.findings.find((x) => x.path === "captions.seen");
      if (!f?.value) continue;
      // Answered: the answer changed last at this place is replaced (decisions.ts), and the new one is the newest of all.
      const replaced = answerFor("captions.seen", prefs);
      const answer = pref(WS_A, { ...stated, category: "captions", name: "TEST new answer", value: f.value, source: DECISION_SOURCE.confirmed }, { updatedAt: "2026-12-31T00:00:00.000Z" });
      const after = [...prefs.filter((p) => p !== replaced), answer];
      const pkg = await cut(after, detail);
      const won = pkg.decisions.filter((d) => d.winner.provenance.entryId === answer.id && ORDER.includes(d.path)).map((d) => ({ path: d.path, value: d.winner.value }));
      const want = expected(f.value, won, truth);
      const lead = "If you say this is your style:";
      const wantSays = `${lead} ${lowerFirst(want.says)}`;
      if (f.level.level !== want.level || f.level.says !== wantSays) bad.push(`brand ${seed}, finding ${JSON.stringify(f.value)}: screen ${JSON.stringify([f.level.level, f.level.says])}, cut ${JSON.stringify(won)}`);
      if (want.level === "partly") partly++;
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(partly).toBeGreaterThan(20);
  });
});
