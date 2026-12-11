// Answering SOME of the parts of what a look saw (lib/editingDna/decisions.ts decidePattern with `parts`,
// lib/editingDna/seenFindings.ts seenChoice) on the real migrations (PGlite), through the real preference store. Every
// video, observation and preference is synthetic ("TEST"): no model was called.
//
// PARTS: five videos whose captions are told part by part over different videos, so that all five kept parts stand
// together while two of them alone do not:
//   the kind of typeface  sans in videos 1 to 3, not told in 4 and 5
//   the weight            bold in 1, 2 and 4; regular in 3 and 5 (3 of 5)
//   the size              large in 1, 2 and 5; small in 3 and 4 (3 of 5)
//   the outline           thick in 1 to 3, not told in 4 and 5
//   the outline's colour  #000000 wherever the outline is thick
// All five: M = videos 1 to 3, N = 1 and 2 (2 of 3, stands). The weight and the size alone: M = 1 to 5, N = 1 and 2
// (2 of 5, does not stand).

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { createPreference, listHistory, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { DECISION_NOTES, DECISION_SOURCE, SEEN_EVIDENCE_SOURCE, decidePattern } from "@/lib/editingDna/decisions";
import { preferenceViewFor } from "@/lib/editingDna/preferenceViewLoad";
import { profileView } from "@/lib/editingDna/profileView";
import { SEEN_NAMES, seenChoice } from "@/lib/editingDna/seenFindings";
import { brandSeenFindings } from "@/lib/editingDna/seenFindingsLoad";
import { getProfile, listKept, listSetAside, listVideos, saveVideo, setVideoExcluded } from "@/lib/editingDna/store";
import { SEEN_CHOICE } from "@/lib/editingDna/words";
import { fileKey } from "@/lib/videoObservations/keys";
import { claimObservation, finishObservation } from "@/lib/videoObservations/store";
import { typographyFrom } from "@/lib/videoObservations/typography";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const T0 = new Date("2026-12-06T12:00:00.000Z");
const NOW = new Date("2026-12-06T13:00:00.000Z");
const LATER = new Date("2026-12-06T14:00:00.000Z");
const PARTS = "99999999-7777-4000-8000-000000000001", OLD = "99999999-7777-4000-8000-000000000002";
const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }];
const fp = (n: number) => (0x40 + n).toString(16).padStart(2, "0").repeat(32);
const brand = (ws: string): BrandCtx => ({ client: svc, ownerId: U.B, workspace: { id: ws }, viewerId: U.B });
const NO = "cannot_tell";
/** One caption a video shows: every part not told, except the ones given. */
const caption = (over: Record<string, unknown>) => ({
  role: "caption", frames: [1, 2], font: { category: NO, width: NO, name: null }, weight: NO, size: NO, letterCase: NO, color: NO, align: NO, position: NO, lineSpacing: NO,
  shadow: NO, outline: NO, outlineColor: NO, background: NO, backgroundColor: NO, highlight: NO, highlightColor: NO, grouping: NO, animation: NO, confidence: "high", ...over,
});
const told = (n: number) => caption({
  font: { category: n <= 3 ? "sans" : NO, width: NO, name: null },
  weight: [1, 2, 4].includes(n) ? "bold" : "regular",
  size: [1, 2, 5].includes(n) ? "large" : "small",
  outline: n <= 3 ? "thick" : NO, outlineColor: n <= 3 ? "#000000" : NO,
});
const looked = async (key: string, observations: unknown) => {
  const c = await claimObservation(svc, key, "typography", 1, T0);
  if (!c.claimed) throw new Error(`not claimed: ${key}`);
  const done = await finishObservation(svc, key, "typography", 1, c, { observations, frames: FRAMES, model: "TEST-model", costMicros: 1 }, T0);
  if (!done.ok) throw new Error(done.error);
};
const video = async (b: BrandCtx, ref: string, n: number) => {
  const v = await saveVideo(b, { origin: "connected", platform: "instagram", sourceRef: ref, fingerprint: fp(n), label: `TEST ${ref}`, isSynthetic: true, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, measurements: { durationSec: 10 }, publishedAt: `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z` } as never);
  if (!v.ok) throw new Error(v.error);
  return v.data;
};
const prefs = async (b: BrandCtx) => { const r = await listPreferences(b, { includeInactive: true }); if (!r.ok) throw new Error(r.error); return r.data; };
const active = async (b: BrandCtx) => (await prefs(b)).filter((p) => p.status === "active");
const captions = async (b: BrandCtx) => { const r = await brandSeenFindings(b, svc); if (!r.ok) throw new Error(r.error); return r.data.findings.find((x) => x.path === "captions.seen")!; };
const view = async (b: BrandCtx) => {
  const [p, v, f, m, k, s] = [await getProfile(b), await listVideos(b), await listPreferences(b), await listSetAside(b), await listKept(b), await brandSeenFindings(b, svc)];
  if (!p.ok || !v.ok || !f.ok || !m.ok || !k.ok || !s.ok) throw new Error("not loaded");
  return profileView(p.data, v.data, f.data, m.data, k.data, s.data);
};
const shown = async (b: BrandCtx) => (await view(b)).seen!.findings.find((x) => x.path === "captions.seen")!;
const snapshot = async (b: BrandCtx) => JSON.stringify((await prefs(b)).map((p) => [p.id, p.status, p.version, p.kind, p.value]));
const ids: string[] = [];
const refused = (error: string) => ({ ok: false, code: "invalid", error });

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  for (const ws of [PARTS, OLD]) await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST parts', false)`, [ws, U.B]);
  for (const n of [1, 2, 3, 4, 5]) {
    ids.push((await video(brand(PARTS), `TEST-sp-${n}`, n)).id);
    await looked(fileKey(U.B, fp(n))!, typographyFrom({ hasText: true, elements: [told(n)] }, FRAMES));
  }
  // OLD: the same five files, for an answer made before parts could be chosen.
  for (const n of [1, 2, 3, 4, 5]) await video(brand(OLD), `TEST-spo-${n}`, n);
}, 180_000);

describe("answering some of the parts of what a look saw", () => {
  it("the finding is as built: five parts kept, all of them standing together over three videos", async () => {
    const f = await captions(brand(PARTS));
    expect(f.parts.filter((p) => p.kept).map((p) => p.property)).toEqual(["font.category", "weight", "size", "outline", "outlineColor"]);
    expect([f.count, f.together]).toEqual([3, 2]);
    expect(f.parts.find((p) => p.property === "outlineColor")!.owner).toBe("outline");
    // The weight and the size alone are not a look SOCIA found.
    expect(seenChoice(f, ["weight", "size"])).toEqual({ ok: false, error: SEEN_CHOICE.notTogether });
  });

  it("some parts: one stated preference holding exactly those parts, their own count and line, the evidence a look's, the view says which parts", async () => {
    const b = brand(PARTS);
    const f = await captions(b);
    const done = await decidePattern(b, "captions.seen", "confirm", NOW, svc, { parts: ["weight", "font.category"] });
    if (!done.ok) throw new Error(done.error);
    const chosen = seenChoice(f, ["weight", "font.category"]);
    if (!chosen.ok) throw new Error(chosen.error);
    expect(done.data).toMatchObject({
      category: "captions", name: SEEN_NAMES.caption, kind: "explicit", confidence: "confirmed", status: "active", source: DECISION_SOURCE.confirmed,
      value: { captions: { seen: { weight: "bold", font: { category: "sans" } } } }, formats: [], platforms: [], projectId: null, observations: 3, confirmedAt: NOW.toISOString(),
    });
    expect(done.data.value).toEqual(chosen.value);
    expect(done.data.evidence).toEqual([{ kind: "inferred", source: SEEN_EVIDENCE_SOURCE, note: `${chosen.says} That was the count when this was confirmed.`, observedAt: NOW.toISOString() }]);
    expect(chosen.says).toMatch(/^Captions, as seen in this brand's videos: the kind of typeface is sans serif \(3 of 3 videos\); the weight is bold \(3 of 5 videos\)\. 2 of the 3 videos that tell all of these agree on all of them\.$/);
    expect(chosen.says).not.toMatch(/size|outline/);
    const v = await shown(b);
    expect(v.answer).toEqual({ preferenceId: done.data.id, standing: "stated", matches: true, parts: ["font.category", "weight"] });
    // The route's answer (preferenceViewFor): the saved row's own level. Nothing in it names a choice the editor has.
    const row = await preferenceViewFor(b, done.data);
    const page = (await view(b)).preferences.find((p) => p.id === done.data.id)!;
    expect(row.level).toEqual(page.level);
    expect(row.level).toMatchObject({ level: "saved" });
  });

  it("a second answer with other parts replaces the first: one answer at the place, its history kept", async () => {
    const b = brand(PARTS);
    const first = (await active(b))[0];
    const done = await decidePattern(b, "captions.seen", "confirm", LATER, svc, { parts: ["outline", "outlineColor"] });
    if (!done.ok) throw new Error(done.error);
    expect(done.data.id).toBe(first.id);
    expect(done.data.value).toEqual({ captions: { seen: { outline: "thick", outlineColor: "#000000" } } });
    expect(done.data.observations).toBe(3);
    expect((await active(b)).map((p) => p.id)).toEqual([first.id]);
    const h = await listHistory(svc, "preferences", first.id, b);
    expect(h.ok && h.data.map((e) => e.change)).toEqual(["create", "update"]);
    expect((await shown(b)).answer).toEqual({ preferenceId: first.id, standing: "stated", matches: true, parts: ["outline", "outlineColor"] });
  });

  it("refused, and nothing written: a set too few videos share, a colour without its owner, a part not kept, none, the same twice, a no to some parts, parts of a measured finding", async () => {
    const b = brand(PARTS);
    const before = await snapshot(b);
    const cases: [string[] | undefined, "confirm" | "reject", string, string][] = [
      [["weight", "size"], "confirm", "captions.seen", SEEN_CHOICE.notTogether],
      [["outlineColor"], "confirm", "captions.seen", SEEN_CHOICE.noOwner("outlineColor")],
      [["outlineColor", "weight"], "confirm", "captions.seen", SEEN_CHOICE.noOwner("outlineColor")],
      [["letterCase"], "confirm", "captions.seen", SEEN_CHOICE.moved],
      [["weight", "TEST not a part"], "confirm", "captions.seen", SEEN_CHOICE.moved],
      [[], "confirm", "captions.seen", SEEN_CHOICE.none],
      [["weight", "weight"], "confirm", "captions.seen", SEEN_CHOICE.twice],
      [["weight"], "reject", "captions.seen", DECISION_NOTES.noIsWhole],
      [["weight"], "confirm", "pacing.cutsPerMin", DECISION_NOTES.partsOnlySeen],
    ];
    for (const [parts, answer, path, error] of cases) expect([parts, await decidePattern(b, path, answer, NOW, svc, { parts })]).toEqual([parts, refused(error)]);
    expect(SEEN_CHOICE.noOwner("outlineColor")).toBe("The outline's colour can only be kept with the outline.");
    expect(await snapshot(b)).toBe(before);
  });

  it("a choice made before the finding changed is refused once a part of it is no longer kept, and the answer no longer matches; put back, both come back", async () => {
    const b = brand(PARTS);
    const yes = await decidePattern(b, "captions.seen", "confirm", NOW, svc, { parts: ["weight", "font.category"] });
    expect(yes.ok).toBe(true);
    // Video 4 out: bold in two of four now (1 and 2 of 1, 2, 3, 5), so the weight has no usual value.
    expect((await setVideoExcluded(b, ids[3], true)).ok).toBe(true);
    const f = await captions(b);
    expect(f.parts.find((p) => p.property === "weight")).toMatchObject({ usual: false, kept: false });
    expect((await shown(b)).answer).toMatchObject({ standing: "stated", matches: false });
    expect((await shown(b)).answer!.parts).toBeUndefined();
    const before = await snapshot(b);
    expect(await decidePattern(b, "captions.seen", "confirm", NOW, svc, { parts: ["weight", "font.category"] })).toEqual(refused(SEEN_CHOICE.moved));
    expect(await snapshot(b)).toBe(before);
    expect((await setVideoExcluded(b, ids[3], false)).ok).toBe(true);
    expect((await shown(b)).answer).toMatchObject({ matches: true, parts: ["font.category", "weight"] });
  });

  it("a no is to the whole finding, as before: it replaces a yes to some parts, and holds every kept part", async () => {
    const b = brand(PARTS);
    const f = await captions(b);
    const no = await decidePattern(b, "captions.seen", "reject", NOW, svc);
    if (!no.ok) throw new Error(no.error);
    expect(no.data).toMatchObject({ kind: "rejected", source: DECISION_SOURCE.rejected, value: f.value, observations: f.count });
    expect((await active(b)).map((p) => [p.id, p.kind])).toEqual([[no.data.id, "rejected"]]);
    expect((await shown(b)).answer).toEqual({ preferenceId: no.data.id, standing: "rejected", matches: true });
  });

  it("every kept part named is the whole answer, byte for byte the same as answering without parts", async () => {
    const b = brand(PARTS);
    const f = await captions(b);
    const all = await decidePattern(b, "captions.seen", "confirm", NOW, svc, { parts: ["outlineColor", "outline", "size", "weight", "font.category"] });
    if (!all.ok) throw new Error(all.error);
    const whole = await decidePattern(b, "captions.seen", "confirm", NOW, svc);
    if (!whole.ok) throw new Error(whole.error);
    expect(JSON.stringify(all.data.value)).toBe(JSON.stringify(whole.data.value));
    expect(all.data.value).toEqual(f.value);
    expect([all.data.evidence[0].note, all.data.observations]).toEqual([whole.data.evidence[0].note, whole.data.observations]);
    expect(all.data.evidence[0].note).toBe(`${f.says} That was the count when this was confirmed.`);
    expect((await shown(b)).answer).toEqual({ preferenceId: whole.data.id, standing: "stated", matches: true });
  });

  it("an answer saved before parts could be chosen (the whole value, as the store holds it) still reads as an answer to the whole finding", async () => {
    const b = brand(OLD);
    const f = await captions(b);
    const old = await createPreference(b, {
      kind: "explicit", confidence: "confirmed", category: "captions", name: SEEN_NAMES.caption, value: f.value!, source: DECISION_SOURCE.confirmed,
      evidence: [{ kind: "inferred", source: SEEN_EVIDENCE_SOURCE, note: `${f.says} That was the count when this was confirmed.` }], observations: f.count,
    }, DECISION_SOURCE.confirmed);
    if (!old.ok) throw new Error(old.error);
    const v = await shown(b);
    expect(v.answer).toEqual({ preferenceId: old.data.id, standing: "stated", matches: true });
    expect("parts" in v.answer!).toBe(false);
  });
});
