// Personal Editing DNA, slice "kinds", step 3, on the real migrations (PGlite): a cut that knows its kind of video
// because the person said it. The path the brief route takes, with the real store, staging, chooser and retrieval:
// an answer for a kind made on My editing style (decidePattern with `kind`), the kinds the chooser offers
// (lib/editingDna/cutKinds.ts cutKinds), the request's choice matched against them (chosenKind), and the cut's
// knowledge (knowledgeForCut with that kind and the cut's hold-back). Every record is synthetic ("TEST"); no model is
// called. No SQL here runs anywhere but PGlite.
//
// Brand A (owner B, WS_A): six "TEST Recipes" videos on the customer's word and four "TEST Vlogs" on SOCIA's. Brand B
// (same owner, WS_B): three "test recipes" videos of its own.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U } from "./seed";
import { knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { storeDeps } from "@/lib/editingKnowledge/retrieve";
import { listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { holdBackFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { chosenKind, cutKinds } from "@/lib/editingDna/cutKinds";
import { decidePattern } from "@/lib/editingDna/decisions";
import { measurementsFrom } from "@/lib/editingDna/measure";
import { confirmProfile, ensureProfile, saveVideo, setVideoKind } from "@/lib/editingDna/store";

const NOW = new Date("2026-12-06T13:00:00.000Z");
const O = U.B;
const WS_A = "eeeeeeee-4444-4000-8000-0000000000f1";
const WS_B = "eeeeeeee-4444-4000-8000-0000000000f2";
const fp = (n: number) => (0x40 + n).toString(16).padStart(2, "0").repeat(32);
const made = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => { if (!r.ok) throw new Error(r.error); return r.data; };

describe("a cut that names its kind of video, on the real store", () => {
  let db: Db;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let svc: any;
  const ctx = (ws: string): BrandCtx => ({ client: svc, ownerId: O, workspace: { id: ws }, viewerId: O });
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
    svc = pgClient(db, { role: "service_role" });
    await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${O}', 'TEST account') on conflict do nothing`);
    for (const ws of [WS_A, WS_B]) await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST kinds brief', false)`, [ws, O]);
    const video = async (ws: string, n: number, secs: number, every: number, format: string, basis: "customer" | "observed") => {
      const v = made(await saveVideo(ctx(ws), {
        origin: "connected", platform: "instagram", sourceRef: `TEST-kb-${n}`, fingerprint: fp(n), label: `TEST kb ${n}`, isSynthetic: true,
        availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW.toISOString(),
        measurements: measurementsFrom({ durationSec: secs, cutTimes: Array.from({ length: Math.ceil(secs / every) - 1 }, (_, i) => (i + 1) * every), pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 }).measurements,
        publishedAt: `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z`, ...(basis === "observed" ? { format, formatBasis: basis } : {}),
      } as never));
      return basis === "customer" ? made(await setVideoKind(ctx(ws), v.id, format)) : v;
    };
    for (const n of [1, 2, 3, 4, 5, 6]) await video(WS_A, n, 60, 6, "TEST Recipes", "customer");
    for (const n of [7, 8, 9, 10]) await video(WS_A, n, 20, 2, "TEST Vlogs", "observed");
    for (const n of [11, 12, 13]) await video(WS_B, n, 40, 4, "test recipes", "customer");
    for (const ws of [WS_A, WS_B]) await ensureProfile(ctx(ws));
  }, 240_000);
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); vi.stubEnv("EDITING_DNA_KINDS", "1"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  /** What the brief route does for one request: decide who governs, offer, match, and get the cut's knowledge. */
  async function briefCut(ws: string, sent: unknown) {
    const personal = await personalStyleFor(svc, { ownerId: O, wsId: ws });
    const offered = await cutKinds(svc, { ownerId: O, wsId: ws }, personal, { timeoutMs: 60_000 });
    const kind = typeof sent === "string" && personal.governs === "dna" ? chosenKind(sent, offered) : null;
    const k = await knowledgeForCut(
      { client: svc, ownerId: O, wsId: ws, brief: { prompt: "TEST a video", expanded: null, chosen: null, guide: null }, industry: null, brandDetail: null, holdBack: holdBackFor(personal), ...(kind ? { kind } : {}) },
      { ...storeDeps({ client: svc, ownerId: O, workspace: { id: ws } }, svc, { patternScope: null }), sequential: true },
      { svc, timeoutMs: 60_000 },
    );
    return { personal, offered, kind, k: k! };
  }
  /** A cut forced to name the kind, whatever the chooser says (what retrieval alone does with it). */
  async function forced(ws: string, kind: string | null) {
    const personal = await personalStyleFor(svc, { ownerId: O, wsId: ws });
    return (await knowledgeForCut(
      { client: svc, ownerId: O, wsId: ws, brief: { prompt: "TEST a video", expanded: null, chosen: null, guide: null }, industry: null, brandDetail: null, holdBack: holdBackFor(personal), kind },
      { ...storeDeps({ client: svc, ownerId: O, workspace: { id: ws } }, svc, { patternScope: null }), sequential: true },
      { svc, timeoutMs: 60_000 },
    ))!;
  }
  const wins = (k: { pkg: { decisions: { path: string; winner: { provenance: { entryId?: string } } }[] } }, id: string) => k.pkg.decisions.some((d) => d.winner.provenance.entryId === id);

  it("end to end: made on My editing style, held before the confirmation even on a cut that names the kind, read after it on a cut that names it, absent on another kind or none", async () => {
    const answer = made(await decidePattern(ctx(WS_A), "pacing.durationSec", "confirm", NOW, svc, { kind: "TEST Recipes" }));
    expect(answer.formats).toEqual(["kind:test recipes"]);

    // Before the confirmation: the existing behaviour governs, so nothing is offered and a sent kind is not taken.
    const before = await briefCut(WS_A, "TEST Recipes");
    expect([before.personal.governs, before.offered, before.kind]).toEqual(["legacy", [], null]);
    expect(wins(before.k, answer.id)).toBe(false);
    // Even a cut made to name the kind does not read it: what was made in My editing style is held back.
    const held = await forced(WS_A, "test recipes");
    expect(wins(held, answer.id)).toBe(false);
    expect(held.pkg.filtered.counts.some((c) => c.inventory === "D62")).toBe(true);

    made(await confirmProfile(ctx(WS_A), NOW));
    // After it: the kind with a preference in use is offered by its shown name; a kind with none is not.
    const own = await briefCut(WS_A, "  test   RECIPES ");
    expect([own.personal.governs, own.offered, own.kind]).toEqual(["dna", [{ key: "test recipes", name: "TEST Recipes" }], "test recipes"]);
    expect(own.k.pkg.decisions.find((d) => d.path === "pacing.durationSec")?.winner.provenance.entryId).toBe(answer.id);
    for (const sent of [null, "TEST Vlogs", "TEST Tours", 7]) {
      const other = await briefCut(WS_A, sent);
      expect([String(sent), other.kind, wins(other.k, answer.id)]).toEqual([String(sent), null, false]);
      expect(JSON.stringify(other.k.pkg)).not.toMatch(/recipes/i);
      expect(other.k.block).not.toMatch(/recipes/i);
    }
    // The kind's key and name are nowhere in the package or the block of its own cut either.
    expect(JSON.stringify(own.k.pkg)).not.toMatch(/recipes/i);
    expect(own.k.block).not.toMatch(/recipes/i);
  });

  it("isolation: a brand with a kind of the same name is offered nothing of the other's, and its cut never reads it", async () => {
    made(await confirmProfile(ctx(WS_B), NOW));
    const a = made(await listPreferences(ctx(WS_A))).find((p) => p.formats[0] === "kind:test recipes")!;
    const b0 = await briefCut(WS_B, "TEST Recipes");
    expect([b0.offered, b0.kind, wins(b0.k, a.id)]).toEqual([[], null, false]);
    const mine = made(await decidePattern(ctx(WS_B), "pacing.durationSec", "confirm", NOW, svc, { kind: "test recipes" }));
    const b1 = await briefCut(WS_B, "TEST Recipes");
    expect([b1.offered, b1.kind]).toEqual([[{ key: "test recipes", name: "test recipes" }], "test recipes"]);
    expect([wins(b1.k, mine.id), wins(b1.k, a.id)]).toEqual([true, false]);
    expect(JSON.stringify(b1.k.pkg)).not.toContain(a.id);
    // And brand A still reads only its own.
    const a1 = await briefCut(WS_A, "TEST Recipes");
    expect([wins(a1.k, a.id), JSON.stringify(a1.k.pkg).includes(mine.id)]).toEqual([true, false]);
  });

  it("with the setting off nothing is offered and nothing is taken, whatever is sent", async () => {
    for (const v of ["0", "", "true"]) {
      vi.stubEnv("EDITING_DNA_KINDS", v);
      const off = await briefCut(WS_A, "TEST Recipes");
      expect([v, off.personal.governs, off.offered, off.kind]).toEqual([v, "dna", [], null]);
    }
  });
});
