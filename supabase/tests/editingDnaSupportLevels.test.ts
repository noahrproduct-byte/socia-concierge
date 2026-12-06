// The four levels a customer is told for a preference (lib/editingDna/supportLevel.ts), on the real migrations
// (PGlite) with the real decisions, store, account switch, staging and retrieval a cut uses. A preference at each
// level is confirmed on My Editing Style like any other, kept with its history, and then a cut's knowledge is built
// and held to what the level's sentence says. No model is called. Every video and preference is synthetic ("TEST").
//
// Noah, 2026-12-05: "Allow customers to confirm discovered preferences even when the current editing engine cannot
// execute them. ... Do not falsely imply that confirming an unsupported preference will change the resulting video.
// Preserve these preferences so future editing engine improvements can use them without requiring customers to
// rebuild their profiles."

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { FIXTURE_CLIPS } from "@/lib/studioClips/opportunityEdl.fixtures";
import { validateEdl, type ClipForEdl } from "@/lib/studioClips/edl";
import { DEFAULT_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";
import { CANNOT_LEAD, compactValue } from "@/lib/editingKnowledge/contextBlock";
import { knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { LENGTH_HELD_ELSEWHERE, personalizeEdl } from "@/lib/editingKnowledge/personalize";
import { lengthAimOf } from "@/lib/editingKnowledge/lengthAim";
import { storeDeps } from "@/lib/editingKnowledge/retrieve";
import { listHistory, listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import type { StyleCategory, StyleSpec } from "@/lib/editingKnowledge/style";
import type { Preference } from "@/lib/editingKnowledge/types";
import { holdBackFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { DECISION_SOURCE, addPreference, decidePattern, keepPreference, resetPreference } from "@/lib/editingDna/decisions";
import { measurementsFrom } from "@/lib/editingDna/measure";
import { profileView } from "@/lib/editingDna/profileView";
import { clearConfirmation, confirmProfile, ensureProfile, getProfile, listKept, listSetAside, listVideos, saveVideo } from "@/lib/editingDna/store";
import { LEVEL_LABELS, SAYS, type Level } from "@/lib/editingDna/supportLevel";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const NOW = new Date("2026-12-05T18:00:00.000Z");
const O = U.B;
const WS = "dddddddd-2222-4000-8000-0000000000c1";
const b = (): BrandCtx => ({ client: svc, ownerId: O, workspace: { id: WS }, viewerId: O });
const made = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => { if (!r.ok) throw new Error(r.error); return r.data; };

/** One preference at each level, each at a real path, added on My Editing Style as a customer adds one. */
const AT: { level: Level; path: string; category: StyleCategory; value: StyleSpec }[] = [
  { level: "applied", path: "captions.style", category: "captions", value: { captions: { style: "subtitle" } } },
  { level: "partly", path: "captions.placement", category: "captions", value: { captions: { placement: { slot: "top", position: { x: 0.5, y: 0.31 } } } } },
  // Two paths at "guidance": one the editor has an operation for (editor only), one the capability map names nothing for.
  { level: "guidance", path: "transitions.preferred", category: "transitions", value: { transitions: { preferred: ["cut"] } } },
  { level: "guidance", path: "storytelling.structure", category: "storytelling", value: { storytelling: { structure: "TEST hook, demonstration, result" } } },
  { level: "saved", path: "typography.headline", category: "typography", value: { typography: { headline: { italic: true, case: "upper" } } } },
];
const ids = new Map<string, string>();

const forEdl: ClipForEdl[] = FIXTURE_CLIPS.map((c) => ({
  id: c.id, position: c.position, durationSec: c.durationSec, words: c.transcript?.words ?? null, silences: null,
  medianLuma: null, warmth: null, brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.transcript?.words.length),
}));
function edl(): Edl {
  const { edl: e } = validateEdl({ segments: [{ clipId: "clip-a", in: 0.4, out: 4.6 }], text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [] }, forEdl);
  e.captions = { source: "transcript" };
  e.style = JSON.parse(JSON.stringify(DEFAULT_STYLE));
  return e;
}
/** The knowledge a new cut for the brand is given, under whichever style system governs it, and what the rules set from it. */
async function cut() {
  const personal = await personalStyleFor(svc, { ownerId: O, wsId: WS });
  const k = await knowledgeForCut(
    { client: svc, ownerId: O, wsId: WS, brief: { prompt: "TEST a clean cut" }, industry: null, brandDetail: null, holdBack: holdBackFor(personal) },
    { ...storeDeps({ client: svc, ownerId: O, workspace: { id: WS } }, svc, { patternScope: null }), sequential: true },
    { svc, timeoutMs: 60_000 },
  );
  const done = k ? personalizeEdl(edl(), k.pkg, { keyWords: k.keyWords }) : null;
  return { governs: personal.governs, k, done };
}
const view = async () => profileView(made(await getProfile(b())), made(await listVideos(b())), made(await listPreferences(b())), made(await listSetAside(b())), made(await listKept(b())));
/** Where a preference shows up in a cut: as the winner of its path's decision, as a line the model is given, as a change a rule made. */
function inCut(c: Awaited<ReturnType<typeof cut>>, id: string, path: string) {
  const d = c.k?.pkg.decisions.find((x) => x.path === path);
  return {
    won: d?.winner.provenance.entryId === id ? d.winner.rank : d ? `${d.winner.rank} (not this one)` : null,
    toModel: Boolean(c.k?.pkg.parts.personal_dna.some((i) => i.provenance.entryId === id)),
    ruled: Boolean(c.done?.changes.some((x) => x.path === path && x.provenance.entryId === id)),
  };
}

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${O}', 'TEST account')`);
  await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST levels', false)`, [WS, O]);
  // Five videos of about 20 seconds, cut every 2: SOCIA finds a usual length, which a customer can confirm.
  let n = 0;
  for (const secs of [20, 21, 19, 20, 22]) {
    const cutTimes = Array.from({ length: Math.ceil(secs / 2) - 1 }, (_, i) => (i + 1) * 2);
    made(await saveVideo(b(), {
      origin: "connected", platform: "instagram", sourceRef: `TEST-l${++n}`, fingerprint: `l${String(n).padStart(63, "0")}`, label: `TEST l${n}`, isSynthetic: true,
      availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW.toISOString(),
      measurements: measurementsFrom({ durationSec: secs, cutTimes, pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 }).measurements,
    }));
  }
  await ensureProfile(b());
}, 240_000);
beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("a preference at every level can be confirmed, and is kept with its history", () => {
  it("nothing refuses one the editor cannot carry out: each is added, confirmed by the customer, with its history", async () => {
    for (const a of AT) {
      const p: Preference = made(await addPreference(b(), { category: a.category, name: `TEST ${a.path}`, value: a.value }, NOW));
      ids.set(a.path, p.id);
      expect([a.path, p.kind, p.confidence, p.source, p.status]).toEqual([a.path, "explicit", "confirmed", DECISION_SOURCE.added, "active"]);
      expect([a.path, made(await listHistory(svc, "preferences", p.id, b())).map((e) => e.change)]).toEqual([a.path, ["create"]]);
    }
    // A finding SOCIA made, said to be the customer's style: also kept, at its own level.
    const f = made(await decidePattern(b(), "pacing.durationSec", "confirm", NOW));
    ids.set("pacing.durationSec", f.id);
    expect(made(await listHistory(svc, "preferences", f.id, b())).map((e) => e.change)).toEqual(["create"]);
  });

  it("the view says each one's level, and the answer to a finding is told its level before and after confirmation", async () => {
    const v = await view();
    for (const a of AT) {
      const row = v.preferences.find((p) => p.id === ids.get(a.path))!;
      expect([a.path, row.level?.level, row.level?.label, row.levels.map((l) => l.path)]).toEqual([a.path, a.level, LEVEL_LABELS[a.level], [a.path]]);
      expect([a.path, row.stage]).toEqual([a.path, "held"]);
    }
    expect(v.preferences.find((p) => p.id === ids.get("typography.headline"))!.level!.says).toBe(SAYS.saved);
    const finding = v.patterns.all.find((p) => p.path === "pacing.durationSec")!;
    // The video's length is held on a cut in part (lib/editingKnowledge/lengthAim.ts): "partly", where it was "guidance".
    expect(finding.level.level).toBe("partly");
    expect(finding.level.onConfirm.notConfirmed).toBe("Saved as your style. It is in your preferences now. Once you confirm your editing style, a rule sets part of it in SOCIA's editor, and the rest is guidance for the editing model.");
    expect(v.preferences.find((p) => p.id === ids.get("pacing.durationSec"))!.level!.level).toBe("partly");
  });

  it("can be taken out and kept again whatever its level", async () => {
    // Made on this page before confirmation: removed for good, with its history, and added again.
    const id = ids.get("typography.headline")!;
    const out = made(await resetPreference(b(), id));
    expect(out.setAside).toBe(false);
    expect(made(await listHistory(svc, "preferences", id, b())).map((e) => e.change)).toEqual(["create", "remove"]);
    const again = made(await addPreference(b(), { category: "typography", name: "TEST typography.headline", value: AT[4].value }, NOW));
    ids.set("typography.headline", again.id);
    // Keeping one that was never set aside changes nothing and is not refused.
    expect(made(await keepPreference(b(), again.id)).id).toBe(again.id);
  });
});

describe("what a cut is given at each level", () => {
  it("before the editing style is confirmed, none of them reaches a cut, whatever its level", async () => {
    const c = await cut();
    expect(c.governs).toBe("legacy");
    for (const [path, id] of ids) expect([path, inCut(c, id, path)]).toEqual([path, { won: null, toModel: false, ruled: false }]);
    // Nor does the confirmed length: no cut is held to it.
    expect(lengthAimOf(c.k?.pkg)).toBeNull();
  });

  it("once it is confirmed, each reaches a cut exactly as its sentence says", async () => {
    made(await confirmProfile(b(), NOW));
    const c = await cut();
    expect(c.governs).toBe("dna");
    const block = c.k!.block;
    for (const a of AT) {
      const got = inCut(c, ids.get(a.path)!, a.path);
      // Applied and partly: a rule set the editor from it. Guidance: the model is given it, and no rule set anything.
      // Saved: nothing won its path, no rule set it, and its value is not given to the model at all.
      const expected = {
        applied: { won: "confirmed_preference", toModel: true, ruled: true },
        partly: { won: "confirmed_preference", toModel: true, ruled: true },
        guidance: { won: "confirmed_preference", toModel: true, ruled: false },
        // The preference is in the package (the record of what was weighed); what the model reads of it is checked below.
        saved: { won: "capability_or_security (not this one)", toModel: true, ruled: false },
      }[a.level];
      expect([a.path, got]).toEqual([a.path, expected]);
    }
    expect(c.done!.changes.find((x) => x.path === "captions.style")).toMatchObject({ field: "style.captions.preset", to: "subtitle" });
    // Partly: the slot is set; the exact place is not.
    expect(c.done!.changes.find((x) => x.path === "captions.placement")).toMatchObject({ field: "style.captions.position", to: "top" });
    expect(JSON.stringify(c.done!.edl)).not.toMatch(/0\.31/);
    for (const path of ["transitions.preferred", "storytelling.structure"]) expect(c.done!.skipped.filter((s) => s.path === path).map((s) => s.reason), path).toEqual(["No editor field is set for this by rule in Phase 2; the model reads it in the knowledge block."]);
    expect(block).toContain("TEST hook, demonstration, result");
    // Saved: the decision has no value, nothing is set, and the model is told it cannot be.
    const headline = c.k!.pkg.decisions.find((d) => d.path === "typography.headline")!;
    expect([headline.winner.rank, headline.winner.value]).toEqual(["capability_or_security", null]);
    expect(c.done!.skipped.filter((s) => s.path === "typography.headline").map((s) => s.reason)).toEqual(["The editor cannot do this."]);
    // The package says the editor cannot set it. The block the model reads keeps that constraint line only where
    // there is room (it is of low priority, contextBlock.ts), and with these preferences it is left out for length and
    // recorded as left out. So the preference's own line, a confirmed preference of the first priority, says it
    // itself: it names the path as one the editor cannot do, and the value is nowhere in what the model reads.
    expect(c.k!.pkg.constraints.filter((x) => x.kind === "unsupported_capability" && x.text.startsWith("typography.")).map((x) => x.text)).toEqual([expect.stringMatching(/^typography\.headline cannot be set: /)]);
    expect(block).not.toMatch(/typography\.headline cannot be set/);
    expect(c.k!.blockRecord.omitted.filter((o) => o.from.constraint === "unsupported_capability" && o.text.includes("typography.")).map((o) => o.text)).toEqual([expect.stringMatching(/typography\.headline cannot be set/)]);
    expect(block).toContain(`TEST typography.headline (explicit, confirmed): ${CANNOT_LEAD}: typography.headline [`);
    // Its name and its path, and nothing else about it.
    expect(block.split("typography.headline").length - 1).toBe(2);
    expect(block).not.toContain(compactValue({ italic: true, case: "upper" }));
    expect(block).not.toMatch(/italic/);
    expect(c.done!.changes.map((x) => x.path).sort()).toEqual(["captions.placement", "captions.style"]);
    // The finding confirmed as their style: given to the model; the rules that set the look leave it, and say where it
    // is held: where the cut is shaped, which holds the cut's length to the confirmed range (lib/editingKnowledge/lengthAim.ts).
    expect(inCut(c, ids.get("pacing.durationSec")!, "pacing.durationSec")).toEqual({ won: "confirmed_preference", toModel: true, ruled: false });
    expect(c.done!.skipped.filter((s) => s.path === "pacing.durationSec").map((s) => s.reason)).toEqual([LENGTH_HELD_ELSEWHERE]);
    const length = c.k!.pkg.decisions.find((d) => d.path === "pacing.durationSec")!;
    const confirmedRange = made(await listPreferences(b())).find((p) => p.id === ids.get("pacing.durationSec"))!.value.pacing!.durationSec as { min: number; max: number };
    expect(lengthAimOf(c.k!.pkg)).toEqual({ min: confirmedRange.min, max: confirmedRange.max, provenance: length.winner.provenance });
    expect(lengthAimOf(c.k!.pkg)!.provenance.entryId).toBe(ids.get("pacing.durationSec"));
    // Confirmed, the answer is told it is used from the next new cut on.
    expect((await view()).patterns.all.find((p) => p.path === "pacing.durationSec")!.level.onConfirm.confirmed).toBe("Saved as your style. It is in your preferences now. From the next new cut on, a rule sets part of it in SOCIA's editor, and the rest is guidance for the editing model.");
    await clearConfirmation(b());
  });
});
