// Which style system governs a cut (lib/editingDna/cutAuthority.ts), and what a cut reads of the brand's
// preferences under each (lib/editingKnowledge/cut.ts holdBack), on the real migrations (PGlite) with the real
// account switch and the real stores. No model is called. Every preference and video is synthetic ("TEST").
//   O    an owner on the account list, with brands W1 and W2
//   A    a customer who is not listed (WA)

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { storeDeps } from "@/lib/editingKnowledge/retrieve";
import { createPreference, type BrandCtx } from "@/lib/editingKnowledge/store";
import { AUTHORITY_UNREADABLE, HELD_UNTIL_CONFIRMED, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { DECISION_SOURCE, addPreference, changePreference, decidePattern } from "@/lib/editingDna/decisions";
import { measurementsFrom } from "@/lib/editingDna/measure";
import { lengthAimOf } from "@/lib/editingKnowledge/lengthAim";
import { clearConfirmation, confirmProfile, ensureProfile, saveVideo } from "@/lib/editingDna/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const NOW = new Date("2026-12-03T12:00:00.000Z");
const brand = (owner: string, ws: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
const w1 = () => brand(U.O, W.W1);
const O1 = { ownerId: U.O, wsId: W.W1 };
/** The service client, refusing any touch of the two Personal Editing DNA tables. */
const noDna = () => ({ rpc: svc.rpc.bind(svc), from: (table: string) => { if (table.startsWith("editing_dna_")) throw new Error(`TEST ${table} must not be read`); return svc.from(table); } });
/** A cut's knowledge for the brand, through the store, holding back what `personal` says. */
const cut = async (owner: string, ws: string, governs: "legacy" | "dna") =>
  knowledgeForCut(
    { client: svc, ownerId: owner, wsId: ws, brief: { prompt: "TEST a clean cut" }, industry: null, brandDetail: null, holdBack: governs === "dna" ? null : HELD_UNTIL_CONFIRMED },
    { ...storeDeps({ client: svc, ownerId: owner, workspace: { id: ws } }, svc, { patternScope: null }), sequential: true },
    { svc, timeoutMs: 60_000 },
  );
const held = (k: Awaited<ReturnType<typeof cut>>) => k!.pkg.filtered.counts.filter((c) => c.inventory === "D62");

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`);
  // W1: five videos read whole (a usual length), a preference stated elsewhere, and two made in My Editing Style.
  let n = 0;
  for (const secs of [20, 21, 19, 20, 22]) {
    const cutTimes = Array.from({ length: Math.ceil(secs / 2) - 1 }, (_, i) => (i + 1) * 2);
    const v = await saveVideo(w1(), {
      origin: "connected", platform: "instagram", sourceRef: `TEST-c${++n}`, fingerprint: `c${String(n).padStart(63, "0")}`, label: `TEST c${n}`, isSynthetic: true,
      availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW.toISOString(),
      measurements: measurementsFrom({ durationSec: secs, cutTimes, pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 }).measurements,
    });
    if (!v.ok) throw new Error(v.error);
  }
  const elsewhere = await createPreference(w1(), { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction in the editor", category: "captions", name: "TEST W1 captions at the top", value: { captions: { placement: { slot: "top" } } }, isSynthetic: true }, "TEST");
  if (!elsewhere.ok) throw new Error(elsewhere.error);
  const added = await addPreference(w1(), { category: "transitions", name: "TEST W1 cuts only", value: { transitions: { preferred: ["cut"] } } }, NOW);
  const confirmed = await decidePattern(w1(), "pacing.durationSec", "confirm", NOW);
  if (!added.ok || !confirmed.ok) throw new Error("setup");
}, 180_000);
beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

describe("which style system governs a cut", () => {
  it("the existing behaviour while the server's switch is off, and nothing of Personal Editing DNA is read to find that out", async () => {
    for (const value of ["", "0", "true"]) {
      vi.stubEnv("EDITING_KNOWLEDGE", value);
      expect(await personalStyleFor(noDna(), O1)).toEqual({ governs: "legacy", reason: "Personal Editing DNA is not switched on for this account." });
    }
  });

  it("the existing behaviour for an account that is not listed, also read without touching Personal Editing DNA", async () => {
    expect(await personalStyleFor(noDna(), { ownerId: U.A, wsId: W.WA })).toMatchObject({ governs: "legacy", reason: "Personal Editing DNA is not switched on for this account." });
    // The listed owner named with someone else's brand, and the other way round.
    expect((await personalStyleFor(noDna(), { ownerId: U.O, wsId: W.WA })).governs).toBe("legacy");
    expect((await personalStyleFor(noDna(), { ownerId: U.A, wsId: W.W1 })).governs).toBe("legacy");
  });

  it("the existing behaviour until the customer confirms the profile; Personal Editing DNA once they have; the existing behaviour again when they take it back", async () => {
    expect(await personalStyleFor(svc, { ownerId: U.O, wsId: W.W2 })).toEqual({ governs: "legacy", reason: "This brand has no editing profile yet." });
    await ensureProfile(w1());
    expect(await personalStyleFor(svc, O1)).toEqual({ governs: "legacy", reason: "The customer has not confirmed this brand's editing profile." });
    expect((await confirmProfile(w1(), NOW)).ok).toBe(true);
    // With the profile governing, the cut is also told what the customer set aside on the screen: nothing, here.
    expect(await personalStyleFor(svc, O1)).toEqual({ governs: "dna", reason: "The customer confirmed this brand's editing profile.", setAside: [] });
    // The owner's other brand is not moved by it.
    expect((await personalStyleFor(svc, { ownerId: U.O, wsId: W.W2 })).governs).toBe("legacy");
    // Taken off the account list, the confirmed brand is back on the existing behaviour at the next cut.
    await db.exec(`delete from public.editing_knowledge_accounts where user_id = '${U.O}'`);
    try { expect((await personalStyleFor(svc, O1)).governs).toBe("legacy"); }
    finally { await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${U.O}', 'TEST account')`); }
    await clearConfirmation(w1());
    expect((await personalStyleFor(svc, O1)).governs).toBe("legacy");
  });

  it("anything that cannot be read is the existing behaviour", async () => {
    expect((await personalStyleFor(null, O1)).governs).toBe("legacy");
    // With no brand or no owner there is nothing to ask about: the answer is given without touching the database,
    // and it is the plain "not switched on", not "could not be read".
    const untouched = { rpc: () => { throw new Error("TEST nothing may be read"); }, from: () => { throw new Error("TEST nothing may be read"); } };
    const off = await personalStyleFor(null, O1);
    expect(off.governs).toBe("legacy");
    expect(off.reason).not.toBe(AUTHORITY_UNREADABLE);
    expect(await personalStyleFor(untouched, { ownerId: U.O, wsId: null })).toEqual(off);
    expect(await personalStyleFor(untouched, { ownerId: U.O, wsId: undefined })).toEqual(off);
    expect(await personalStyleFor(untouched, { ownerId: "", wsId: W.W1 })).toEqual(off);
    await confirmProfile(w1(), NOW);
    try {
      // The switch is on and the profile cannot be read: not Personal Editing DNA.
      const refusing = { rpc: svc.rpc.bind(svc), from: (table: string) => {
        if (table !== "editing_dna_profiles") return svc.from(table);
        const gone = { data: null, error: { message: "TEST permission denied" } };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const q: any = new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve(gone).then(ok) : () => q) });
        return q;
      } };
      expect(await personalStyleFor(refusing, O1)).toEqual({ governs: "legacy", reason: AUTHORITY_UNREADABLE });
      expect(await personalStyleFor(noDna(), O1)).toEqual({ governs: "legacy", reason: AUTHORITY_UNREADABLE });
    } finally { await clearConfirmation(w1()); }
  });
});

describe("what a cut reads of the brand's preferences", () => {
  it("under the existing behaviour: not what was made in My Editing Style, and the package says how many were held back and why", async () => {
    const k = await cut(U.O, W.W1, "legacy");
    expect(k!.block).toContain("TEST W1 captions at the top");
    expect(k!.block).not.toContain("TEST W1 cuts only");
    expect(k!.block).not.toContain("The length in seconds");
    expect(JSON.stringify(k!.pkg.decisions)).not.toMatch(/transitions\.preferred|pacing\.durationSec/);
    // So the confirmed length holds no cut (lib/editingKnowledge/lengthAim.ts).
    expect(lengthAimOf(k!.pkg)).toBeNull();
    expect(held(k)).toEqual([{ inventory: "D62", stage: "load", library: "preferences", what: "preferences made in My Editing Style", reason: HELD_UNTIL_CONFIRMED.reason, count: 2 }]);
  });

  it("once Personal Editing DNA governs: all of them, and nothing is held back", async () => {
    const k = await cut(U.O, W.W1, "dna");
    for (const name of ["TEST W1 captions at the top", "TEST W1 cuts only", "The length in seconds"]) expect(k!.block, name).toContain(name);
    expect(k!.pkg.decisions.map((d) => d.path).sort()).toEqual(["captions.placement", "pacing.durationSec", "transitions.preferred"]);
    // The length the customer confirmed from SOCIA's finding is the one a new cut is held to, with its provenance.
    const length = k!.pkg.decisions.find((d) => d.path === "pacing.durationSec")!;
    expect(lengthAimOf(k!.pkg)).toEqual({ ...(length.winner.value as { min: number; max: number }), provenance: length.winner.provenance });
    expect([length.winner.rank, length.winner.provenance.confidence]).toEqual(["confirmed_preference", "confirmed"]);
    expect(held(k)).toEqual([]);
  });

  it("changing a preference a cut already reads, in My Editing Style, changes nothing the cut reads: SOCIA's and the customer's own both stay, and the changed copies are held back", async () => {
    const observed = await createPreference(w1(), { kind: "observed", confidence: "low", category: "audio", name: "TEST W1 music low", value: { audio: { musicVolume: 0.2 } }, source: "TEST scan", observations: 1, isSynthetic: true });
    const theirs = await createPreference(w1(), { kind: "explicit", confidence: "confirmed", category: "color", name: "TEST W1 warm", value: { color: { grade: "TEST warm" } }, source: "TEST customer instruction in the editor", isSynthetic: true });
    if (!observed.ok || !theirs.ok) throw new Error("setup");
    const before = (await cut(U.O, W.W1, "legacy"))!.block;
    const a = await changePreference(w1(), observed.data.id, { value: { audio: { musicVolume: 0.4 } } }, NOW);
    const b = await changePreference(w1(), theirs.data.id, { name: "TEST W1 warmer" }, NOW);
    // Each change is a copy made in My Editing Style; neither original was written to.
    expect(a.ok && [a.data.id !== observed.data.id, a.data.source]).toEqual([true, DECISION_SOURCE.changed]);
    expect(b.ok && [b.data.id !== theirs.data.id, b.data.source]).toEqual([true, DECISION_SOURCE.changed]);
    const k = await cut(U.O, W.W1, "legacy");
    expect(k!.block).toBe(before);
    expect(k!.block).toContain("TEST W1 music low");
    expect(k!.block).toContain("TEST W1 warm");
    expect(k!.block).not.toContain("TEST W1 warmer");
    expect(held(k)[0].count).toBe(4);
  });

  it("a brand with nothing from My Editing Style reads the same either way, with nothing recorded as held back", async () => {
    const mk = await createPreference(brand(U.O, W.W2), { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction in the editor", category: "pacing", name: "TEST W2 fast", value: { pacing: { rhythm: "fast" } }, isSynthetic: true }, "TEST");
    if (!mk.ok) throw new Error(mk.error);
    const [legacy, dna] = [await cut(U.O, W.W2, "legacy"), await cut(U.O, W.W2, "dna")];
    expect(legacy!.block).toBe(dna!.block);
    expect([held(legacy), held(dna)]).toEqual([[], []]);
    expect(legacy!.pkg.decisions).toEqual(dna!.pkg.decisions);
  });

  it("preferences that cannot be read are reported as that, not as none held back", async () => {
    const failing = { ...storeDeps({ client: svc, ownerId: U.O, workspace: { id: W.W1 } }, svc, { patternScope: null }), sequential: true, loadPreferences: async () => { throw new Error("TEST the preferences could not be read"); } };
    const k = await knowledgeForCut({ client: svc, ownerId: U.O, wsId: W.W1, brief: { prompt: "TEST a clean cut" }, industry: null, brandDetail: null, holdBack: HELD_UNTIL_CONFIRMED }, failing, { svc, timeoutMs: 60_000 });
    const without = await knowledgeForCut({ client: svc, ownerId: U.O, wsId: W.W1, brief: { prompt: "TEST a clean cut" }, industry: null, brandDetail: null }, failing, { svc, timeoutMs: 60_000 });
    expect(JSON.stringify(k?.pkg.constraints ?? null)).toBe(JSON.stringify(without?.pkg.constraints ?? null));
    expect(k ? held(k) : []).toEqual([]);
  });

  it("a rejection is held back or kept by where it was made, like the rest: one made in My Editing Style is not an avoid on a cut until the profile is confirmed; one the customer made elsewhere always is", async () => {
    const w2 = brand(U.O, W.W2);
    const mine = await createPreference(w2, { kind: "rejected", confidence: "confirmed", category: "transitions", name: "TEST W2 no fades (My Editing Style)", value: { transitions: { preferred: ["fade"] } }, source: DECISION_SOURCE.rejected, isSynthetic: true });
    const elsewhere = await createPreference(w2, { kind: "rejected", confidence: "confirmed", category: "animation", name: "TEST W2 no glitch (editor)", value: { animation: { avoidEffects: ["glitch"] } }, source: "TEST customer instruction in the editor", isSynthetic: true });
    if (!mine.ok || !elsewhere.ok) throw new Error("setup");
    const avoids = (k: Awaited<ReturnType<typeof cut>>) => k!.pkg.constraints.filter((c) => c.kind === "avoid").map((c) => c.text).join(" | ");
    const [legacy, dna] = [await cut(U.O, W.W2, "legacy"), await cut(U.O, W.W2, "dna")];
    expect(avoids(legacy)).toContain("TEST W2 no glitch (editor)");
    expect(avoids(legacy)).not.toContain("TEST W2 no fades");
    expect(legacy!.block).not.toContain("TEST W2 no fades");
    expect(held(legacy)).toMatchObject([{ inventory: "D62", count: 1 }]);
    expect(avoids(dna)).toContain("TEST W2 no glitch (editor)");
    expect(avoids(dna)).toContain("TEST W2 no fades (My Editing Style)");
    expect(held(dna)).toEqual([]);
  });
});
