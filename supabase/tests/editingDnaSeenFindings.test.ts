// Answering what a look at a brand's own videos SAW (lib/editingDna/decisions.ts with lib/editingDna/seenFindingsLoad.ts)
// on the real migrations (PGlite), through the real preference store. Every video, observation and preference is
// synthetic ("TEST"): no model was called.
//   B    a customer with brands made here (SEEN: five videos looked at; MIXED: five whose framing agrees on nothing)
//   A    another customer, who looked at the same files and saw something else

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { seenInEditorTerms } from "@/lib/editingKnowledge/conflicts";
import { createPreference, listHistory, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { CONFLICT_NOTES, DECISION_NOTES, DECISION_SOURCE, SEEN_EVIDENCE_SOURCE, addPreference, adoptDiscovered, changePreference, customizeOver, decidePattern, keepMine } from "@/lib/editingDna/decisions";
import { profileView } from "@/lib/editingDna/profileView";
import { SEEN_NAMES } from "@/lib/editingDna/seenFindings";
import { brandSeenFindings } from "@/lib/editingDna/seenFindingsLoad";
import { getProfile, listKept, listSetAside, listVideos, saveVideo, setVideoExcluded } from "@/lib/editingDna/store";
import { fileKey, type ObservationKind } from "@/lib/videoObservations/keys";
import { claimObservation, finishObservation } from "@/lib/videoObservations/store";
import { typographyFrom } from "@/lib/videoObservations/typography";
import { compositionFrom } from "@/lib/videoObservations/visual";
import { ANGLES, FRAMINGS, PEOPLE, PLACES, SUBJECTS } from "@/lib/videoObservations/visual";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-06T12:00:00.000Z");
const NOW = new Date("2026-12-06T13:00:00.000Z");
const SEEN = "99999999-6666-4000-8000-000000000001", MIXED = "99999999-6666-4000-8000-000000000002", THEIRS = "99999999-6666-4000-8000-000000000003";
const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }];
const fp = (n: number) => (0x80 + n).toString(16).padStart(2, "0").repeat(32);
const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
const seenBrand = () => brand(U.B, SEEN);
const caption = (over: Record<string, unknown> = {}) => ({
  role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "bold", size: "large", letterCase: "upper", color: "#ffffff",
  align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell",
  highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: "high", ...over,
});
const comp = (f: Record<string, unknown>) => compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing: "close_up", subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high", ...f })) }, FRAMES);
const looked = async (key: string, kind: ObservationKind, observations: unknown) => {
  const c = await claimObservation(svc, key, kind, 1, T0);
  if (!c.claimed) throw new Error(`not claimed: ${key} ${kind}`);
  const done = await finishObservation(svc, key, kind, 1, c, { observations, frames: FRAMES, model: "TEST-model", costMicros: 1 }, T0);
  if (!done.ok) throw new Error(done.error);
};
const video = async (b: BrandCtx, ref: string, n: number) => {
  const v = await saveVideo(b, { origin: "connected", platform: "instagram", sourceRef: ref, fingerprint: fp(n), label: `TEST ${ref}`, isSynthetic: true, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, measurements: { durationSec: 10 }, publishedAt: `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z` } as never);
  if (!v.ok) throw new Error(v.error);
  return v.data;
};
const prefs = async (b: BrandCtx) => { const r = await listPreferences(b, { includeInactive: true }); if (!r.ok) throw new Error(r.error); return r.data; };
const findings = async (b: BrandCtx) => { const r = await brandSeenFindings(b, svc); if (!r.ok) throw new Error(r.error); return r.data; };
const view = async (b: BrandCtx) => {
  const [p, v, f, m, k] = [await getProfile(b), await listVideos(b), await listPreferences(b), await listSetAside(b), await listKept(b)];
  if (!p.ok || !v.ok || !f.ok || !m.ok || !k.ok) throw new Error("not loaded");
  return profileView(p.data, v.data, f.data, m.data, k.data, await findings(b));
};
/** Every row of the brand's preferences, with what can change: so "nothing was written" is checked whole. */
const snapshot = async (b: BrandCtx) => JSON.stringify((await prefs(b)).map((p) => [p.id, p.status, p.version, p.kind, p.value]));
const ids: string[] = [];

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  for (const ws of [SEEN, MIXED]) await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST seen', false)`, [ws, U.B]);
  await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST theirs', false)`, [THEIRS, U.A]);
  // SEEN: five videos. Captions bold in three of five (the other two regular), white, large; close ups in all five.
  for (const n of [1, 2, 3, 4, 5]) {
    ids.push((await video(seenBrand(), `TEST-sf-${n}`, n)).id);
    await looked(fileKey(U.B, fp(n))!, "typography", typographyFrom({ hasText: true, elements: [caption({ weight: n <= 3 ? "bold" : "regular" })] }, FRAMES));
    await looked(fileKey(U.B, fp(n))!, "composition", comp({}));
  }
  // MIXED: five other files whose framing agrees on nothing (no value in three of five, for any part).
  for (const i of [0, 1, 2, 3, 4]) {
    await video(brand(U.B, MIXED), `TEST-sfm-${i}`, 20 + i);
    await looked(fileKey(U.B, fp(20 + i))!, "composition", comp({ framing: FRAMINGS[i], subject: SUBJECTS[i], angle: ANGLES[i % 4], subjectPlace: PLACES[i], people: PEOPLE[i % 4] }));
  }
  // The other customer looked at the SAME files, under their own key, and saw heavy pink captions and wide shots.
  for (const n of [1, 2, 3, 4, 5]) {
    await looked(fileKey(U.A, fp(n))!, "typography", typographyFrom({ hasText: true, elements: [caption({ weight: "heavy", color: "#ff00aa" })] }, FRAMES));
    await looked(fileKey(U.A, fp(n))!, "composition", comp({ framing: "wide" }));
  }
}, 180_000);

describe("answering what a look saw", () => {
  it("the findings are this customer's own: another customer's looks at the same files never reach them", async () => {
    const f = await findings(seenBrand());
    expect(f.looked).toEqual({ text: 5, visual: 5 });
    const cap = f.findings.find((x) => x.path === "captions.seen")!;
    expect(cap.value).toMatchObject({ captions: { seen: { weight: "bold", color: "#ffffff", size: "large" } } });
    expect(f.findings.find((x) => x.path === "composition.seen")!.value).toMatchObject({ composition: { seen: { framing: "close_up" } } });
    expect(JSON.stringify(f)).not.toMatch(/heavy|ff00aa|"wide"/);
    // The other customer's brand holding the same files sees only what was seen for them.
    for (const n of [1, 2, 3, 4, 5]) await video(brand(U.A, THEIRS), `TEST-sfa-${n}`, n);
    const theirs = await findings(brand(U.A, THEIRS));
    expect(theirs.findings.find((x) => x.path === "captions.seen")!.value).toMatchObject({ captions: { seen: { weight: "heavy", color: "#ff00aa" } } });
    expect(JSON.stringify(theirs)).not.toMatch(/"bold"|"close_up"/);
  });

  it("without the server's reader a seen place is refused, and nothing is written", async () => {
    const before = await snapshot(seenBrand());
    expect(await decidePattern(seenBrand(), "captions.seen", "confirm", NOW)).toEqual({ ok: false, code: "db", error: DECISION_NOTES.seenNotRead });
    expect(await decidePattern(seenBrand(), "captions.seen", "reject", NOW, null)).toEqual({ ok: false, code: "db", error: DECISION_NOTES.seenNotRead });
    expect(await snapshot(seenBrand())).toBe(before);
  });

  it("confirming makes one stated preference at that one place: the finding's value, name and count, and evidence that is not a measurement", async () => {
    const f = (await findings(seenBrand())).findings.find((x) => x.path === "captions.seen")!;
    const done = await decidePattern(seenBrand(), "captions.seen", "confirm", NOW, svc);
    if (!done.ok) throw new Error(done.error);
    expect(done.data).toMatchObject({
      category: "captions", name: SEEN_NAMES.caption, kind: "explicit", confidence: "confirmed", status: "active", source: DECISION_SOURCE.confirmed,
      value: f.value, formats: [], platforms: [], projectId: null, observations: f.count, confirmedAt: NOW.toISOString(), userId: U.B, workspaceId: SEEN,
    });
    expect(Object.keys(done.data.value)).toEqual(["captions"]);
    expect(Object.keys(done.data.value.captions!)).toEqual(["seen"]);
    expect(done.data.evidence).toEqual([{ kind: "inferred", source: SEEN_EVIDENCE_SOURCE, note: `${f.says} That was the count when this was confirmed.`, observedAt: NOW.toISOString() }]);
    expect(done.data.evidence[0].note!.length).toBeLessThanOrEqual(500);
    expect((await prefs(seenBrand())).filter((p) => p.status === "active")).toHaveLength(1);
    const h = await listHistory(svc, "preferences", done.data.id, seenBrand());
    expect(h.ok && h.data.map((e) => [e.change, e.reason, e.changedBy])).toEqual([["create", DECISION_SOURCE.confirmed, U.B]]);
    // On the screen: answered, and about the value the finding has now.
    const v = await view(seenBrand());
    expect(v.seen!.findings.find((x) => x.path === "captions.seen")!.answer).toEqual({ preferenceId: done.data.id, standing: "stated", matches: true });
    expect(v.seen!.findings.find((x) => x.path === "composition.seen")!.answer).toBeNull();
    // The captions here were seen with no background and no key words highlighted, which name two of the editor's own
    // choices (lib/editingKnowledge/conflicts.ts seenInEditorTerms; Phase 3 D2), so the answer is partly supported.
    expect(seenInEditorTerms(done.data.value)).toEqual({ "captions.background": { kind: "none" }, "captions.highlight": { mode: "none" } });
    expect(v.preferences.find((p) => p.id === done.data.id)!.level).toMatchObject({ level: "partly", mixed: false });
  });

  it("rejecting replaces the first answer: one answer at the place, now a rejection", async () => {
    const done = await decidePattern(seenBrand(), "captions.seen", "reject", NOW, svc);
    if (!done.ok) throw new Error(done.error);
    expect(done.data).toMatchObject({ kind: "rejected", source: DECISION_SOURCE.rejected, evidence: [{ kind: "inferred", source: SEEN_EVIDENCE_SOURCE }] });
    expect(done.data.evidence[0].note).toMatch(/That was the count when this was rejected\.$/);
    const active = (await prefs(seenBrand())).filter((p) => p.status === "active");
    expect(active.map((p) => [p.id, p.kind])).toEqual([[done.data.id, "rejected"]]);
    expect((await view(seenBrand())).seen!.findings.find((x) => x.path === "captions.seen")!.answer).toEqual({ preferenceId: done.data.id, standing: "rejected", matches: true });
    // Answered again with yes: still one.
    const yes = await decidePattern(seenBrand(), "captions.seen", "confirm", NOW, svc);
    expect(yes.ok).toBe(true);
    expect((await prefs(seenBrand())).filter((p) => p.status === "active").map((p) => p.kind)).toEqual(["explicit"]);
  });

  it("when the looks change (a bold video taken out), the answer no longer matches; put back, it matches again", async () => {
    expect((await setVideoExcluded(seenBrand(), ids[0], true)).ok).toBe(true);
    const f = (await findings(seenBrand())).findings.find((x) => x.path === "captions.seen")!;
    // Bold in two of four now: no usual weight, so the value has changed.
    expect(f.parts.find((p) => p.property === "weight")).toMatchObject({ usual: false, kept: false });
    expect((f.value!.captions!.seen as Record<string, unknown>).weight).toBeUndefined();
    expect((await view(seenBrand())).seen!.findings.find((x) => x.path === "captions.seen")!.answer).toMatchObject({ standing: "stated", matches: false });
    expect((await setVideoExcluded(seenBrand(), ids[0], false)).ok).toBe(true);
    expect((await view(seenBrand())).seen!.findings.find((x) => x.path === "captions.seen")!.answer).toMatchObject({ matches: true });
  });

  it("a seen place with nothing usual, and one with no finding, are refused, and nothing is written", async () => {
    const mixed = brand(U.B, MIXED);
    const f = (await findings(mixed)).findings.find((x) => x.path === "composition.seen")!;
    expect([f.usual, f.value, f.parts.length]).toEqual([false, null, 5]);
    const before = await snapshot(mixed);
    expect(await decidePattern(mixed, "composition.seen", "confirm", NOW, svc)).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.seenNothingKept });
    expect(await decidePattern(mixed, "typography.headlineSeen", "confirm", NOW, svc)).toEqual({ ok: false, code: "not_found", error: DECISION_NOTES.noPattern });
    expect(await decidePattern(seenBrand(), "color.seen", "reject", NOW, svc)).toEqual({ ok: false, code: "not_found", error: DECISION_NOTES.noPattern });
    expect(await snapshot(mixed)).toBe(before);
  });

  it("a preference of the customer's own at the place blocks a yes, and the screen says so by the same test", async () => {
    const mine = await createPreference(seenBrand(), { kind: "explicit", confidence: "confirmed", category: "composition", name: "TEST my framing", value: { composition: { seen: { framing: "wide" } } }, source: "TEST customer", isSynthetic: true });
    if (!mine.ok) throw new Error(mine.error);
    const before = await snapshot(seenBrand());
    const refused = await decidePattern(seenBrand(), "composition.seen", "confirm", NOW, svc);
    expect(refused).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.yoursBlocksYes("TEST my framing") });
    expect(await snapshot(seenBrand())).toBe(before);
    expect((await view(seenBrand())).seen!.findings.find((x) => x.path === "composition.seen")!.own).toEqual({ name: "TEST my framing", blocksYes: true, blocksNo: false, standing: "stated", agrees: false });
    // A no is not blocked by it, as the view says.
    const no = await decidePattern(seenBrand(), "composition.seen", "reject", NOW, svc);
    expect(no.ok).toBe(true);
  });

  it("the three-way choice is refused at a seen place, and nothing is written", async () => {
    const theirs = (await prefs(seenBrand())).find((p) => p.name === "TEST my framing")!;
    const before = await snapshot(seenBrand());
    const shown = { found: null, version: theirs.version };
    expect(await keepMine(seenBrand(), "composition.seen", theirs.id, shown as never)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.seenNoChoice });
    expect(await adoptDiscovered(seenBrand(), "composition.seen", theirs.id, NOW, shown as never)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.seenNoChoice });
    const custom = await customizeOver(seenBrand(), "composition.seen", theirs.id, { min: 1, max: 2 }, NOW, shown as never);
    expect(custom.ok).toBe(false);
    expect(await snapshot(seenBrand())).toBe(before);
    const kept = await listKept(seenBrand());
    expect(kept.ok && kept.data).toEqual([]);
  });

  it("customizeOver at a seen place is refused with the reason that is true of it, before any number is checked", async () => {
    const theirs = (await prefs(seenBrand())).find((p) => p.name === "TEST my framing")!;
    expect(await customizeOver(seenBrand(), "composition.seen", theirs.id, { min: 1, max: 2 }, NOW)).toEqual({ ok: false, code: "invalid", error: CONFLICT_NOTES.seenNoChoice });
  });

  it("a value at a seen place is written only by answering a finding: adding one by hand, or changing an answer's value, is refused and nothing is written", async () => {
    const before = JSON.stringify(await prefs(seenBrand()));
    const refused = { ok: false, code: "invalid", error: DECISION_NOTES.seenByAnswer };
    expect(await addPreference(seenBrand(), { category: "captions", name: "TEST typed by hand", value: { captions: { seen: { weight: "bold" } } } }, NOW)).toEqual(refused);
    // Beside an ordinary place in the same value too.
    expect(await addPreference(seenBrand(), { category: "captions", name: "TEST typed by hand", value: { captions: { style: "subtitle", seen: { weight: "bold" } } } }, NOW)).toEqual(refused);
    const any = (await prefs(seenBrand())).find((p) => p.status === "active")!;
    expect(await changePreference(seenBrand(), any.id, { value: { captions: { seen: { weight: "thin" } } } }, NOW)).toEqual(refused);
    expect(await changePreference(seenBrand(), any.id, { value: { color: { seen: { grade: "pastel" } } } }, NOW, { applyNow: true })).toEqual(refused);
    expect(JSON.stringify(await prefs(seenBrand()))).toBe(before);
    // An ordinary preference is added as before.
    const ok = await addPreference(seenBrand(), { category: "captions", name: "TEST ordinary", value: { captions: { wordsPerPage: 3 } } }, NOW);
    expect(ok.ok).toBe(true);
  });
});
