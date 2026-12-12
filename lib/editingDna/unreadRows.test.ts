// The lines about whether a cut reads a preference (./words.ts stageWords, removeAsk, savedWords, the "now" dialogs,
// and what is said of replacing a preference in the way: adoptDiscoveredAsk, customizeAsk, conflictSaved), for a
// preference NO cut reads: one for a kind of video while no cut names a kind (a "no" included), and one for some
// content formats or platforms that is not a rejection. Each is held against what retrieveEditingContext does with
// the row (nothing of it in a cut's knowledge), and none says it is "in use", "read" or changes the next cut. With
// cuts naming kinds, a kind row is read on its own kind's cuts and the lines say so for that kind only. The review
// items a to g of slice "kinds", step 2. Pure; every record is synthetic ("TEST").

import { describe, expect, it } from "vitest";
import { retrieveEditingContext, type RetrieveInput } from "@/lib/editingKnowledge/retrieve";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import type { EditingContextPackage, Preference } from "@/lib/editingKnowledge/types";
import { DECISION_SOURCE } from "./answers";
import { chooserKinds } from "./cutKinds";
import { profileView, readByCut } from "./profileView";
import { KIND_READ, SAYS } from "./supportLevel";
import { freshProgress, type DnaProfile, type DnaVideo, type Measurements } from "./types";
import { CHANGES_NOW, CHANGES_NO_CUT, adoptDiscoveredAsk, changeNowAsk, conflictSaved, customizeAsk, removeAsk, removeNowAsk, rowActions, savedWords, stageWords } from "./words";

const NOW = "2026-12-06T15:00:00.000Z";
const profile = (confirmed: boolean): DnaProfile => ({
  workspaceId: WS_A, userId: "TEST-owner", analysisStatus: "completed", progress: freshProgress(NOW), analysisStartedAt: NOW, analysisFinishedAt: NOW, analysisError: null,
  sampling: { considered: 30, chosenTotal: 15 }, cost: { seconds: 1, bytes: 1, runs: 1, lastRun: { seconds: 1 } }, confirmedAt: confirmed ? NOW : null, confirmedBy: confirmed ? "TEST" : null, legacyReadAt: null, version: 1, createdAt: NOW, updatedAt: NOW,
});
let n = 0;
const video = (secs: number, every: number, format: string | null): DnaVideo => {
  const cutTimes = Array.from({ length: Math.max(0, Math.ceil(secs / every) - 1) }, (_, i) => (i + 1) * every);
  n += 1;
  const measurements: Measurements = { durationSec: secs, cutTimes, cuts: cutTimes.length, avgShotSec: Math.round((secs / (cutTimes.length + 1)) * 100) / 100, openingShotSec: cutTimes[0] ?? secs };
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, userId: "TEST-owner", workspaceId: WS_A, origin: "connected", platform: "instagram", sourceRef: `TEST-${n}`, fingerprint: n.toString(16).padStart(64, "0"), permalink: null,
    publishedAt: `2026-11-${String((n % 27) + 1).padStart(2, "0")}T12:00:00.000Z`, label: `TEST video ${n}`, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audiovisual",
    sampleReasons: ["recent"], metrics: {}, metricsAt: NOW, performance: "typical", format, formatBasis: format ? "customer" : "unknown", analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW,
    measurements, characteristics: {}, observations: [], limitations: [], cost: { seconds: 1, bytes: 1 }, isSynthetic: true, excludedAt: null, excludedBy: null, version: 1,
    createdAt: `2026-11-01T00:00:${String(n % 60).padStart(2, "0")}.000Z`, updatedAt: NOW,
  } as DnaVideo;
};
const rows = [60, 62, 58, 61, 59].map((s) => video(s, 6, "TEST Recipes"));
const value = { pacing: { rhythm: "slow" } };
const row = (over: Record<string, unknown>): Preference => pref(WS_A, { ...stated, category: "pacing", name: "TEST row", value, ...over } as never);
/** Rows no cut reads: [what, the row, whether it was made on this page]. */
const UNREAD: [string, Preference, boolean][] = [
  ['a kind "no" made here', row({ kind: "rejected", formats: ["kind:test recipes"], source: DECISION_SOURCE.rejected }), true],
  ["a kind yes made here", row({ formats: ["kind:test recipes"], source: DECISION_SOURCE.confirmed }), true],
  ['a kind "no" from outside', row({ kind: "rejected", formats: ["kind:test recipes"], source: "TEST customer instruction" }), false],
  ["a kind yes from outside", row({ formats: ["kind:test recipes"], source: "TEST customer instruction" }), false],
  ["a format yes from outside", row({ formats: ["talking_head"], source: "TEST customer instruction" }), false],
  ["a platform yes from outside", row({ platforms: ["tiktok"], source: "TEST customer instruction" }), false],
];
/** What a line may not say of a row no cut reads. */
const CLAIMS = /in use|is used again|used on this|no longer read|stops being used|changes how SOCIA edits|Still used|from the next cut on, in place|use it now|Save and use/;
const cut = (prefs: Preference[], over: Partial<RetrieveInput> = {}) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, ...over } as RetrieveInput, deps({ prefs }));
const traces = (pkg: EditingContextPackage, id: string) => {
  const { filtered: _f, ...rest } = pkg;
  return JSON.stringify(rest).includes(id);
};
const viewOf = (p: Preference, confirmed: boolean, cutsNameKinds = false) => profileView(profile(confirmed), rows, [p], [], [], null, false, { cutsNameKinds, kindAnswers: true }).preferences[0];

describe("a preference no cut reads: the lines say nothing about use", () => {
  it("the predicate is what retrieval does: nothing of the row is in a cut's knowledge, on any request any place makes today", async () => {
    for (const [what, p] of UNREAD) {
      expect([what, readByCut(p)]).toEqual([what, false]);
      for (const req of [{}, { platform: "instagram" }, { format: "documentary" }] as Partial<RetrieveInput>[]) {
        expect([what, JSON.stringify(req), traces(await cut([p], req), p.id)]).toEqual([what, JSON.stringify(req), false]);
      }
    }
    // A rejection for a fixed format is read (told to avoid it in case), and the brand's own are read.
    const formatNo = row({ kind: "rejected", formats: ["talking_head"] });
    expect([readByCut(formatNo), traces(await cut([formatNo]), formatNo.id)]).toEqual([true, true]);
    const whole = row({});
    expect([readByCut(whole), traces(await cut([whole]), whole.id)]).toEqual([true, true]);
  });

  it("a, d: how a row stands: held says nothing (it is never used); leaving and set aside say what happens in the editing style", () => {
    for (const [what, p, here] of UNREAD) for (const confirmed of [false, true]) {
      const v = viewOf(p, confirmed);
      expect([what, v.read]).toEqual([what, false]);
      if (here) expect([what, stageWords({ ...v, stage: "held" })]).toEqual([what, ""]);
      const leaving = stageWords({ ...v, stage: "leaving", setAside: { reason: "removed", by: null } });
      expect([what, leaving]).toEqual([what, "Set to be taken out of your editing style when you confirm it. No cut reads it."]);
      expect(stageWords({ ...v, stage: "leaving", setAside: { reason: "replaced", by: "TEST other" } })).toBe('When you confirm your editing style, "TEST other" takes its place in your editing style. No cut reads this one.');
      for (const s of [leaving, stageWords({ ...v, stage: "set_aside", setAside: { reason: "removed", by: null } }), stageWords({ ...v, stage: "used", replaces: "TEST old" })]) expect([what, s]).not.toEqual([what, expect.stringMatching(CLAIMS)]);
    }
  });

  it("b, c: what is asked before Remove never says it stops being read or stays in use", () => {
    for (const [what, p, here] of UNREAD) for (const confirmed of [false, true]) {
      const v = { ...viewOf(p, confirmed), stage: here ? ("held" as const) : ("used" as const) };
      const body = removeAsk(v, confirmed).body;
      expect([what, confirmed, CLAIMS.test(body)]).toEqual([what, confirmed, false]);
      if (here) expect(body).toBe("It is taken out of your editing style. Its history is kept.");
      else expect(body).toMatch(confirmed ? /^It is taken out of your editing style\. No cut reads it, so no video changes\./ : /^It is set to be taken out of your editing style when you confirm it\. No cut reads it, so no video changes\./);
    }
  });

  it("e: what is said after Remove, Keep it and a change of numbers", () => {
    for (const [what, p, here] of UNREAD) for (const confirmed of [false, true]) {
      const v = viewOf(p, confirmed);
      for (const s of [savedWords("remove", v, confirmed), savedWords("back", v, confirmed), savedWords("range", v, confirmed), savedWords("remove", v, confirmed, true)]) expect([what, s, CLAIMS.test(s) || /used/.test(s)]).toEqual([what, s, false]);
      if (!here) expect(savedWords("remove", v, confirmed)).toBe(confirmed ? "Taken out of your editing style." : "Set to be taken out of your editing style when you confirm it.");
    }
  });

  it("g: the 'now' dialogs say no video changes, and 'Save and use now' is not offered", () => {
    for (const [what, p] of UNREAD) {
      const v = viewOf(p, false);
      expect([what, removeNowAsk(v).body]).toEqual([what, `${CHANGES_NO_CUT} Its history is kept.`]);
      expect([what, changeNowAsk(v).body, changeNowAsk(v).label]).toEqual([what, CHANGES_NO_CUT, "Save now"]);
      expect([what, rowActions({ ...v, range: {} }, false).changeNow]).toEqual([what, false]);
    }
    // A preference a cut reads keeps the sentence.
    expect(removeNowAsk({ name: "TEST", read: true }).body).toBe(`${CHANGES_NOW} Its history is kept.`);
  });

  it("f: replacing a kind 'no' from outside that stands in the way of a brand finding never says it stays in use", () => {
    const length = profileView(profile(false), rows, []).patterns.all.find((p) => p.path === "pacing.durationSec")!;
    const no = pref(WS_A, { ...stated, kind: "rejected", category: "pacing", name: "TEST no for recipes", value: length.value!, formats: ["kind:test recipes"], source: "TEST customer instruction" } as never);
    for (const confirmed of [false, true]) {
      const own = profileView(profile(confirmed), rows, [no], [], [], null, false, {}).patterns.all.find((p) => p.path === "pacing.durationSec")!.own!;
      expect([own.name, own.read, own.outside, own.kind]).toEqual(["TEST no for recipes", false, true, { name: "TEST Recipes" }]);
      for (const s of [adoptDiscoveredAsk(own, confirmed).body, customizeAsk(own, confirmed, "20 to 30 seconds").body, conflictSaved("use", own, confirmed), conflictSaved("customize", own, confirmed)]) {
        expect([confirmed, s, /stays in use|in place of "TEST no/.test(s)]).toEqual([confirmed, s, false]);
      }
      expect(adoptDiscoveredAsk(own, confirmed).body).toMatch(confirmed ? /"TEST no for recipes" is set aside, not deleted; no cut reads it\./ : /No cut reads "TEST no for recipes" today\./);
    }
  });
});

describe("with cuts naming kinds (step 3): a kind row is read on its own kind's cuts, once the brand's profile is confirmed, and the lines say so for that kind only", () => {
  // The chooser (./cutKinds.ts) offers a kind only where the brand's confirmed profile governs its cuts, so before the
  // confirmation no cut of the brand names a kind. Step 2's version of this test had a row from outside My editing
  // style "still used on this brand's videos of the kind ... today" before the confirmation, which no cut does.
  const outside = row({ formats: ["kind:test recipes"], source: "TEST customer instruction" });
  const here = row({ formats: ["kind:test recipes"], source: DECISION_SOURCE.confirmed });

  it("what retrieval does: read on a cut that names its kind, and on no cut that names another or none", async () => {
    for (const p of [outside, here]) {
      expect(traces(await cut([p], { kind: "test recipes" }), p.id)).toBe(true);
      for (const other of [{}, { kind: "test vlogs" }, { kind: "TEST Recipes" }] as Partial<RetrieveInput>[]) expect([JSON.stringify(other), traces(await cut([p], other), p.id)]).toEqual([JSON.stringify(other), false]);
    }
    // Its kind is offered by its shown name; the key is what a cut is given (the route passes kindKey of the choice).
    expect(chooserKinds([outside], [], rows)).toEqual([{ key: "test recipes", name: "TEST Recipes" }]);
  });

  it("one from outside My editing style, before the confirmation: no cut reads it, and no line says it is used", () => {
    const v = viewOf(outside, false, true);
    expect(v.read).toBe(false);
    expect(v.levels.every((l) => l.level === "saved" && l.says === SAYS.savedKind)).toBe(true);
    expect(stageWords({ ...v, stage: "leaving", setAside: { reason: "removed", by: null } })).toBe("Set to be taken out of your editing style when you confirm it. No cut reads it.");
    expect(removeAsk({ ...v, stage: "used" }, false).body).toMatch(/^It is set to be taken out of your editing style when you confirm it\. No cut reads it, so no video changes\./);
    expect(removeNowAsk(v).body).toBe(`${CHANGES_NO_CUT} Its history is kept.`);
    expect(changeNowAsk(v).label).toBe("Save now");
  });

  it("one from outside, after the confirmation: read on its kind's cuts, said with the kind's name", () => {
    const v = viewOf(outside, true, true);
    expect(v.read).toBe(true);
    expect(v.levels.every((l) => l.level !== "saved" && l.says.endsWith(KIND_READ))).toBe(true);
    expect(removeAsk({ ...v, stage: "used" }, true).body).toMatch(/^It is no longer read when SOCIA makes a new cut for this brand's videos of the kind "TEST Recipes"\./);
  });

  it("one made on My editing style: held until the confirmation, and said for then", () => {
    const v = viewOf(here, false, true);
    expect(v.read).toBe(true);
    expect(stageWords({ ...v, stage: "held" })).toBe("Not used until you confirm your editing style.");
    expect(v.levels.every((l) => l.says.endsWith(KIND_READ))).toBe(true);
  });
});
