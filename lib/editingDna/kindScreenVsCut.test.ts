// Slice "kinds", plan property test 2, the screen half: what My editing style says of a preference for one kind of
// video, against what a real cut does with it (lib/editingKnowledge/retrieve.ts), over many made-up brands. Built on
// lib/editingKnowledge/retrieveKinds.test.ts (retrieval's half) and ./seenScreenVsCut.test.ts (the captions carry).
//
// For each kind-scoped preference (every standing; measures, rule paths, what was seen, others) and each request
// kind (none, its own, another, unknown), under both values of `cutsNameKinds`:
//   - with cuts not naming kinds, its row is "saved" with the sentence that no cut names a kind, a "no" included, and
//     on the only cut any place makes (no kind) nothing of it is in the package but the record that it was left out;
//   - with cuts naming kinds, a path at "saved" decides nothing on any cut; a path at guidance, partly or applied is
//     in the package and wins its path over a brand-wide twin of the same rank on its own kind's cut, and on no
//     other cut is anything of it in the package but that record;
//   - a kind's length is never "applied" and never the length a suggested post is held to (lengthAimOf on a cut that
//     names no kind); a kind's answer about the captions as seen is never carried into the caption box, slot or key
//     words.
// The kind's key and name never appear in a package. Pure; no model call. Every record is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { lengthAimOf } from "@/lib/editingKnowledge/lengthAim";
import { retrieveEditingContext, type RetrieveInput } from "@/lib/editingKnowledge/retrieve";
import type { StyleSpec } from "@/lib/editingKnowledge/style";
import { P1, WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import type { EditingContextPackage, Preference } from "@/lib/editingKnowledge/types";
import { DECISION_SOURCE } from "./answers";
import { profileView } from "./profileView";
import { KIND_READ, SAYS } from "./supportLevel";
import { SAME_RANK_KIND } from "@/lib/editingKnowledge/conflicts";
import { freshProgress, type DnaProfile, type DnaVideo } from "./types";

const NOW = "2026-12-06T15:00:00.000Z";
const profile = (confirmed = true): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 1, bytes: 1, runs: 1, lastRun: { seconds: 1 } }, confirmedAt: confirmed ? NOW : null, confirmedBy: confirmed ? "TEST" : null, legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW,
});

function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, pick: <T,>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)], chance: (p: number) => next() < p };
}

// Keys and names that appear nowhere else a test writes, so finding one in a package can only be a leak.
const KEYS = ["zqkindrecipes", "zqkindvlogs"] as const;
const OTHER = "zqkindother", UNKNOWN = "zqkindneverused";
/** Pairs of values at the same path(s): the kind's and its brand-wide twin's. */
const PAIRS: [StyleSpec, StyleSpec][] = [
  [{ pacing: { durationSec: { min: 20, max: 30 } } } as StyleSpec, { pacing: { durationSec: { min: 40, max: 60 } } } as StyleSpec],
  [{ pacing: { cutsPerMin: { min: 20, max: 30 } } } as StyleSpec, { pacing: { cutsPerMin: { min: 8, max: 12 } } } as StyleSpec],
  [{ pacing: { rhythm: "fast" } } as StyleSpec, { pacing: { rhythm: "slow" } } as StyleSpec],
  [{ captions: { background: { kind: "box" } } }, { captions: { background: { kind: "none" } } }],
  [{ captions: { placement: { slot: "top" } } }, { captions: { placement: { slot: "bottom" } } }],
  [{ captions: { highlight: { mode: "selective", color: "#ff3366" } } }, { captions: { highlight: { mode: "none" } } }],
  [{ captions: { style: "subtitle" } }, { captions: { style: "karaoke" } } as StyleSpec],
  [{ captions: { seen: { position: "top", background: "none", highlight: "none", weight: "bold" } } } as StyleSpec, { captions: { seen: { position: "bottom", background: "box" } } } as StyleSpec],
  [{ composition: { seen: { framing: "close_up" } } } as StyleSpec, { composition: { seen: { framing: "wide" } } } as StyleSpec],
  [{ captions: { seen: { position: "middle" }, placement: { slot: "top" } } } as StyleSpec, { captions: { placement: { slot: "bottom" } } }],
  [{ typography: { font: { category: "serif", weight: 700, match: "exact", supportedFontId: "playfair" } } } as StyleSpec, { typography: { font: { category: "sans", weight: 400, match: "exact", supportedFontId: "montserrat" } } } as StyleSpec],
  [{ transitions: { preferred: ["cut"], frequency: "minimal" } } as StyleSpec, { transitions: { preferred: ["fade"], frequency: "frequent" } } as StyleSpec],
  [{ color: { pictureBrightness: { min: 40, max: 60 } } } as StyleSpec, { color: { pictureBrightness: { min: 70, max: 80 } } } as StyleSpec],
];
/**
 * One read video of each kind a preference here is for: a cut can name a kind only where a video of the profile has
 * it (the chooser, ./cutKinds.ts), and the screen says a kind's preference is read only then. A preference for a kind
 * no video has is held apart in ./kindsScreen.test.ts.
 */
const KIND_VIDEOS = KEYS.map((key, i) => ({
  id: `00000000-0000-4000-8000-00000000900${i}`, userId: "TEST-owner", workspaceId: WS_A, origin: "connected", platform: "instagram", sourceRef: `TEST-kind-${i}`, fingerprint: `${i}`.padStart(64, "e"), permalink: null,
  publishedAt: NOW, label: `TEST ${key}`, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audited", sampleReasons: ["recent"], metrics: {}, metricsAt: NOW,
  performance: "typical", format: key, formatBasis: "customer", analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW, measurements: { durationSec: 20, cutTimes: [5, 10], cuts: 2, avgShotSec: 6.67, openingShotSec: 5 },
  characteristics: {}, observations: [], limitations: [], cost: { seconds: 1, bytes: 1 }, isSynthetic: true, excludedAt: null, excludedBy: null, version: 1, createdAt: NOW, updatedAt: NOW,
})) as unknown as DnaVideo[];

const STANDINGS = ["explicit", "rejected", "observed", "inferred", "temporary"] as const;

function input(kind: (typeof STANDINGS)[number], value: StyleSpec) {
  const category = Object.keys(value)[0];
  const source = kind === "rejected" ? DECISION_SOURCE.rejected : DECISION_SOURCE.confirmed;
  const base = kind === "observed" ? { kind, confidence: "high" as const, source: "TEST scan", observations: 9, isSynthetic: true }
    : kind === "inferred" ? { kind, confidence: "medium" as const, source: "TEST guess", isSynthetic: true }
    : kind === "temporary" ? { ...stated, kind, projectId: P1, source: "TEST project" }
    : { ...stated, kind, source };
  return { ...base, category, value } as Record<string, unknown>;
}

/** One made-up brand: one kind-scoped preference under test, its brand-wide twin of the same standing (sometimes), and other kinds' rows. */
function brand(seed: number) {
  const r = rng(seed);
  const standing = r.pick(STANDINGS);
  const [mine, theirs] = r.pick(PAIRS);
  const key = r.pick(KEYS);
  const p = pref(WS_A, { ...input(standing, mine), name: "TEST kind preference", formats: [`kind:${key}`] } as never, { updatedAt: "2026-11-29T00:00:00.000Z" });
  const all: Preference[] = [p];
  // A brand-wide twin of the same rank, newer: on its own kind's cut the kind's still comes first.
  const twin = r.chance(0.7) ? pref(WS_A, { ...input(standing, theirs), name: "TEST brand-wide twin" } as never, { updatedAt: "2026-12-01T00:00:00.000Z" }) : null;
  if (twin) all.push(twin);
  // Another kind's row at the same place: never read on this kind's cut.
  if (r.chance(0.4)) all.push(pref(WS_A, { ...input("explicit", theirs), name: "TEST other kind", formats: [`kind:${OTHER}`] } as never));
  return { p, twin, key, all };
}

const cut = (req: Partial<RetrieveInput>, prefs: Preference[]) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, projectId: P1, ...req }, { ...deps({ prefs, techniques: [] }), clock: () => 0 });
/** Everything of the preference in the package, but the record of what was left out. */
const traces = (pkg: EditingContextPackage, id: string): string[] => {
  const { filtered: _f, ...rest } = pkg;
  const out: string[] = [];
  for (const d of rest.decisions) { if (d.winner.provenance.entryId === id) out.push(`decision ${d.path}`); if (d.losers.some((l) => l.provenance.entryId === id)) out.push(`loser ${d.path}`); }
  for (const c of rest.constraints) if (c.provenance.entryId === id) out.push(`constraint ${c.kind}`);
  for (const [part, items] of Object.entries(rest.parts)) for (const i of items) if (i.provenance.entryId === id) out.push(`item ${part}`);
  return out;
};
const leak = (pkg: EditingContextPackage) => [...KEYS, OTHER, UNKNOWN].some((k) => JSON.stringify(pkg).includes(k));

describe("a kind's preference: the screen against the cut, over made-up brands", () => {
  const BRANDS = 400;

  it(`for ${BRANDS} brands, under both values of cutsNameKinds, every path's level says what a cut does with it, on every request kind`, async () => {
    const bad: string[] = [];
    const reached = { unread: 0, saved: 0, guidance: 0, partly: 0, applied: 0, rejectedRead: 0, length: 0, kindRule: 0, heldHere: 0, outsideBefore: 0 };
    for (let seed = 1; seed <= BRANDS; seed++) {
      const { p, twin, key, all } = brand(seed);
      const pkgs = { none: await cut({}, all), own: await cut({ kind: key }, all), other: await cut({ kind: KEYS.find((k) => k !== key)! }, all), unknown: await cut({ kind: UNKNOWN }, all) };
      for (const [name, pkg] of Object.entries(pkgs)) if (leak(pkg)) bad.push(`brand ${seed}: a kind's key is in the package on the ${name} cut`);
      // On every cut but its own kind's, nothing of it is in the package but the record of what was left out.
      for (const name of ["none", "other", "unknown"] as const) {
        const t = traces(pkgs[name], p.id);
        if (t.length) bad.push(`brand ${seed}: ${name} cut holds ${t.join(", ")}`);
        // The length a suggested post is held to is read on a cut that names no kind: never the kind's.
        if (lengthAimOf(pkgs[name])?.provenance.entryId === p.id) bad.push(`brand ${seed}: ${name} cut is held to the kind's length`);
      }
      // The words of the same-rank rule name this cut's kind only where a kind's own entry won, on its own kind's cut.
      for (const [name, pkg] of Object.entries(pkgs)) for (const d of pkg.decisions) {
        const kindWon = name === "own" && d.winner.provenance.entryId === p.id;
        if (d.rule.includes(SAME_RANK_KIND) && !kindWon) bad.push(`brand ${seed}: ${name} cut says the kind's entry came first at ${d.path}`);
        if (kindWon && twin && d.losers.some((l) => l.provenance.entryId === twin.id && l.rank === d.winner.rank) && !d.rule.includes(SAME_RANK_KIND)) bad.push(`brand ${seed}: the kind's win at ${d.path} is not said as the kind's`);
        if (kindWon && d.rule.includes(SAME_RANK_KIND)) reached.kindRule++;
      }
      // Before the confirmation (step 3): no cut of the brand names a kind (the chooser offers none), so a row from
      // outside My editing style is read by none and said so; one made there is held anyway and is said for then.
      {
        const row = profileView(profile(false), KIND_VIDEOS, all, [], [], null, false, { cutsNameKinds: true, kindAnswers: true }).preferences.find((x) => x.id === p.id)!;
        const here = Object.values(DECISION_SOURCE).includes(p.source as never);
        if (row.read !== here) bad.push(`brand ${seed}: unconfirmed ${here ? "made here" : "outside"} row read ${row.read}`);
        if (!here && row.levels.some((l) => l.level !== "saved" || l.says !== SAYS.savedKind)) bad.push(`brand ${seed}: unconfirmed outside row says a cut reads it`);
        if (here && row.levels.some((l) => l.level !== "saved" && !l.says.endsWith(KIND_READ))) bad.push(`brand ${seed}: unconfirmed made-here row is not said for once confirmed`);
        reached[here ? "heldHere" : "outsideBefore"]++;
      }
      for (const cutsNameKinds of [false, true]) {
        const row = profileView(profile(), KIND_VIDEOS, all, [], [], null, false, { cutsNameKinds, kindAnswers: true }).preferences.find((x) => x.id === p.id)!;
        if (!row.kind || row.kind.key !== key) bad.push(`brand ${seed}: row kind ${JSON.stringify(row.kind)}`);
        for (const l of row.levels) {
          const here = traces(pkgs.own, p.id).filter((x) => x === `decision ${l.path}`);
          if (!cutsNameKinds) {
            // No cut names a kind: saved, said so, whoever holds it. (The only cut made names no kind: checked above.)
            if (l.level !== "saved" || l.says !== SAYS.savedKind) bad.push(`brand ${seed}: unread ${p.kind} ${l.path} is ${l.level}: ${l.says}`);
            reached.unread++;
            continue;
          }
          if (l.path === "pacing.durationSec" && (l.level === "applied" || l.level === "partly")) bad.push(`brand ${seed}: a kind's length is ${l.level}`);
          if (l.path === "pacing.durationSec") reached.length++;
          if (l.level === "saved") {
            // Saved: on its own kind's cut nothing wins at this path from it (a "no" at a place the editor cannot do is
            // told as "avoid" and changes nothing; its sentence says that), and what was seen is not in it at all.
            if (p.kind !== "rejected" && here.length) bad.push(`brand ${seed}: saved ${p.kind} ${l.path} decides on its own cut`);
            if (l.path.endsWith("eenSeen") || /\.seen$/.test(l.path)) { if (here.length) bad.push(`brand ${seed}: seen ${l.path} decides`); }
            reached.saved++;
          } else {
            // Guidance, partly, applied: on its own kind's cut it is in the package and wins its path over the twin.
            const decided = pkgs.own.decisions.find((d) => d.path === l.path);
            const wins = decided?.winner.provenance.entryId === p.id || (p.kind === "rejected" && pkgs.own.constraints.some((c) => c.provenance.entryId === p.id));
            if (!wins) bad.push(`brand ${seed}: ${l.level} ${p.kind} ${l.path} does not win on its own cut (winner ${decided?.winner.provenance.entryId ?? "none"}, twin ${twin?.id ?? "none"})`);
            if (!l.says.endsWith(KIND_READ)) bad.push(`brand ${seed}: ${l.path} sentence does not say it is for one kind: ${l.says}`);
            reached[l.level]++;
            if (p.kind === "rejected") reached.rejectedRead++;
          }
        }
      }
      // A kind's answer about the captions as seen is never carried into the caption box, slot or key words: the kind's
      // preference decides those only where its value names them itself.
      const own = (p.value as { captions?: Record<string, unknown> }).captions ?? {};
      if ("seen" in own) for (const pkg of Object.values(pkgs)) for (const d of pkg.decisions) {
        const leaf = d.path.split(".")[1];
        if (["captions.background", "captions.placement", "captions.highlight"].includes(d.path) && d.winner.provenance.entryId === p.id && !(leaf in own)) bad.push(`brand ${seed}: carried ${d.path}`);
      }
    }
    expect(bad.slice(0, 12)).toEqual([]);
    // The made-up brands reach every level and the cases the claims are about.
    expect(Object.values(reached).every((n) => n > 5), JSON.stringify(reached)).toBe(true);
  }, 240_000);
});
