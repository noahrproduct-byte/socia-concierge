// Personal Editing DNA, slice "kinds", step 2, on the real migrations (PGlite): answering a brand's finding for one of
// its own kinds of video (lib/editingDna/decisions.ts decidePattern with `kind`), through the real store, staging and
// retrieval. Every video, observation and preference is synthetic ("TEST"); no model is called. No SQL here runs
// anywhere but PGlite.
//
// Brand A (owner B, workspace WS_A): six "TEST Recipes" videos on the customer's word (60 s, a cut every 6 s, captions
// seen regular and at the top; four looked at) and four "TEST Vlogs" ones on SOCIA's (20 s, a cut every 2 s). So the
// brand as a whole has the recipes' length and pace as its usual values, six in ten. Brand B (same owner,
// workspace WS_B): three "test recipes" videos of its own (40 s). Owner A's brand W.WA has a "TEST Recipes" video too.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import { knowledgeForCut } from "@/lib/editingKnowledge/cut";
import { storeDeps } from "@/lib/editingKnowledge/retrieve";
import { listPreferences, type BrandCtx } from "@/lib/editingKnowledge/store";
import { holdBackFor, personalStyleFor } from "@/lib/editingDna/cutAuthority";
import { DECISION_NOTES, DECISION_SOURCE, KIND_EVIDENCE_SOURCE, SEEN_EVIDENCE_SOURCE, changeRange, decidePattern } from "@/lib/editingDna/decisions";
import { patternsByKind } from "@/lib/editingDna/kindPatterns";
import { KINDS_OFF } from "@/lib/editingDna/kindsFlag";
import { measurementsFrom } from "@/lib/editingDna/measure";
import { profileView } from "@/lib/editingDna/profileView";
import { seenChoice } from "@/lib/editingDna/seenFindings";
import { brandSeenByKind } from "@/lib/editingDna/seenFindingsLoad";
import { confirmProfile, ensureProfile, getProfile, listKept, listSetAside, listVideos, saveVideo, setVideoKind } from "@/lib/editingDna/store";
import { fileKey } from "@/lib/videoObservations/keys";
import { claimObservation, finishObservation } from "@/lib/videoObservations/store";
import { typographyFrom } from "@/lib/videoObservations/typography";

const T0 = new Date("2026-12-06T12:00:00.000Z");
const NOW = new Date("2026-12-06T13:00:00.000Z");
const LATER = new Date("2026-12-06T14:00:00.000Z");
const O = U.B;
const WS_A = "eeeeeeee-3333-4000-8000-0000000000e1";
const WS_B = "eeeeeeee-3333-4000-8000-0000000000e2";
const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }];
const fp = (n: number) => (0x80 + n).toString(16).padStart(2, "0").repeat(32);
const made = <T,>(r: { ok: true; data: T } | { ok: false; error: string }): T => { if (!r.ok) throw new Error(r.error); return r.data; };
const caption = (over: Record<string, unknown> = {}) => ({
  role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight: "regular", size: "large", letterCase: "upper", color: "#ffffff",
  align: "center", position: "top", lineSpacing: "tight", shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell",
  highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: "high", ...over,
});

async function setUp(db: Db, svc: unknown) {
  const ctx = (ws: string, owner: string = O): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: owner });
  await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${O}', 'TEST account') on conflict do nothing`);
  for (const ws of [WS_A, WS_B]) await db.query(`insert into public.workspaces (id, owner_id, name, is_default) values ($1, $2, 'TEST kinds', false)`, [ws, O]);
  const video = async (b: BrandCtx, n: number, secs: number, every: number, format: string, basis: "customer" | "observed") => {
    const v = made(await saveVideo(b, {
    origin: "connected", platform: "instagram", sourceRef: `TEST-k-${n}`, fingerprint: fp(n), label: `TEST k ${n}`, isSynthetic: true,
    availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW.toISOString(),
    measurements: measurementsFrom({ durationSec: secs, cutTimes: Array.from({ length: Math.ceil(secs / every) - 1 }, (_, i) => (i + 1) * every), pictureSec: secs, scanSec: secs, hasAudio: true, silenceShare: 0.1 }).measurements,
    publishedAt: `2026-11-${String(n).padStart(2, "0")}T12:00:00.000Z`, ...(basis === "observed" ? { format, formatBasis: basis } : {}),
    } as never));
    // The customer's word is the customer's own act (store.ts setVideoKind), as on the screen.
    return basis === "customer" ? made(await setVideoKind(b, v.id, format)) : v;
  };
  for (const n of [1, 2, 3, 4, 5, 6]) {
    await video(ctx(WS_A), n, 60, 6, "TEST Recipes", "customer");
    if (n > 4) continue;
    const key = fileKey(O, fp(n))!;
    const c = await claimObservation(svc as never, key, "typography", 1, T0);
    if (!c.claimed) throw new Error("not claimed");
    made(await finishObservation(svc as never, key, "typography", 1, c, { observations: typographyFrom({ hasText: true, elements: [caption()] }, FRAMES), frames: FRAMES, model: "TEST-model", costMicros: 1 }, T0));
  }
  for (const n of [7, 8, 9, 10]) await video(ctx(WS_A), n, 20, 2, "TEST Vlogs", "observed");
  for (const n of [11, 12, 13]) await video(ctx(WS_B), n, 40, 4, "test recipes", "customer");
  await video(ctx(W.WA, U.A), 21, 30, 3, "TEST Recipes", "customer");
  await ensureProfile(ctx(WS_A));
  return ctx;
}

describe("before supabase/editing-dna-kinds.sql has run", () => {
  let db: Db;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let svc: any;
  let ctx: (ws: string, owner?: string) => BrandCtx;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed }, stopBefore: "editing-dna-kinds.sql" }));
    svc = pgClient(db, { role: "service_role" });
    ctx = await setUp(db, svc);
  }, 240_000);
  afterEach(() => { vi.unstubAllEnvs(); });

  it("switched on, the database refuses the row: the fixed sentence, nothing written, and the brand is free for its next decision", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const before = made(await listPreferences(ctx(WS_A)));
    expect(await decidePattern(ctx(WS_A), "pacing.durationSec", "confirm", NOW, svc, { kind: "TEST Recipes" })).toEqual({ ok: false, code: "invalid", error: KINDS_OFF });
    expect(made(await listPreferences(ctx(WS_A)))).toEqual(before);
    // The lock was given back: a brand-wide answer goes through.
    expect((await decidePattern(ctx(WS_A), "pacing.durationSec", "confirm", NOW, svc)).ok).toBe(true);
  });
});

describe("answering for one kind of video, after the file has run", () => {
  let db: Db;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let svc: any;
  let ctx: (ws: string, owner?: string) => BrandCtx;
  beforeAll(async () => {
    ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
    svc = pgClient(db, { role: "service_role" });
    ctx = await setUp(db, svc);
  }, 240_000);
  beforeEach(() => { vi.stubEnv("EDITING_KNOWLEDGE", "1"); });
  afterEach(() => { vi.unstubAllEnvs(); });
  const a = () => ctx(WS_A);
  const active = async (b: BrandCtx) => made(await listPreferences(b));

  it("switched off: nothing for a kind is read, locked or written, whatever is sent", async () => {
    for (const value of ["0", "", "true"]) {
      vi.stubEnv("EDITING_DNA_KINDS", value);
      expect(await decidePattern(a(), "pacing.durationSec", "confirm", NOW, svc, { kind: "TEST Recipes" })).toEqual({ ok: false, code: "invalid", error: KINDS_OFF });
      expect(await decidePattern(a(), "captions.seen", "confirm", NOW, svc, { kind: "TEST Recipes", parts: ["weight"] })).toEqual({ ok: false, code: "invalid", error: KINDS_OFF });
    }
    expect(await active(a())).toEqual([]);
  });

  it("switched on: an ordinary preference scoped to the kind's entry, from the kind's own finding, with the two answer sources; the kind's name is nowhere in it", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const kinds = patternsByKind(made(await listVideos(a()))).kinds;
    expect(kinds.map((k) => [k.key, k.kind])).toEqual([["test recipes", "TEST Recipes"], ["test vlogs", "TEST Vlogs"]]);
    const length = kinds[0].patterns.find((p) => p.path === "pacing.durationSec")!;
    // Sent in other capitals and spacing: the same kind, worked out by the server.
    const yes = made(await decidePattern(a(), "pacing.durationSec", "confirm", NOW, svc, { kind: "  test   RECIPES " }));
    expect(yes).toMatchObject({ formats: ["kind:test recipes"], platforms: [], projectId: null, kind: "explicit", confidence: "confirmed", source: DECISION_SOURCE.confirmed, value: length.value, observations: 6 });
    expect(yes.evidence.map((e) => e.source)).toEqual(["Personal Editing DNA: the brand's own videos", KIND_EVIDENCE_SOURCE]);
    expect(yes.evidence[1].note).toBe("You put every video of this kind there.");
    const outside = JSON.stringify({ name: yes.name, evidence: yes.evidence, value: yes.value, source: yes.source });
    expect(outside).not.toMatch(/recipes/i);
    // A kind on SOCIA's word: the answer keeps that it rests on a suggestion.
    const vlogs = made(await decidePattern(a(), "pacing.cutsPerMin", "reject", NOW, svc, { kind: "TEST Vlogs" }));
    expect([vlogs.formats, vlogs.kind, vlogs.source, vlogs.evidence[1].note]).toEqual([["kind:test vlogs"], "rejected", DECISION_SOURCE.rejected, "Every video of this kind was put there by SOCIA's read, not by you. The grouping is a suggestion."]);
  });

  it("a second answer for the same kind replaces the first; the brand-wide answer and another kind's are not touched; a kind's no to the brand's own yes is refused", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    // A brand-wide yes beside the kind's yes of the same value: two scopes, no collision.
    const brandWide = made(await decidePattern(a(), "pacing.durationSec", "confirm", NOW, svc));
    expect(brandWide.formats).toEqual([]);
    // A kind's no to the very value the brand says yes to: the two meet on the kind's videos, so it is refused and named.
    expect(await decidePattern(a(), "pacing.durationSec", "reject", LATER, svc, { kind: "TEST Recipes" })).toEqual({ ok: false, code: "invalid", error: DECISION_NOTES.alreadyYours(brandWide.name) });
    const first = made(await decidePattern(a(), "pacing.cutsPerMin", "confirm", NOW, svc, { kind: "TEST Recipes" }));
    const again = made(await decidePattern(a(), "pacing.cutsPerMin", "reject", LATER, svc, { kind: "TEST Recipes" }));
    expect([again.id, again.kind, again.formats]).toEqual([first.id, "rejected", ["kind:test recipes"]]);
    const now = await active(a());
    expect(now.filter((p) => p.formats[0] === "kind:test recipes" && leavesOf(p.value).includes("pacing.cutsPerMin"))).toHaveLength(1);
    expect(now.find((p) => p.id === brandWide.id)).toMatchObject({ kind: "explicit", formats: [], version: brandWide.version });
    expect(now.find((p) => p.formats[0] === "kind:test vlogs")).toMatchObject({ kind: "rejected" });
    // The view: each kind's answer is its own, the brand's is the brand's.
    const v = await view(a());
    const recipes = v.patterns.kinds.find((k) => k.key === "test recipes")!;
    expect(recipes.patterns.find((p) => p.path === "pacing.cutsPerMin")!.answer).toEqual({ preferenceId: first.id, standing: "rejected", matches: true });
    expect(recipes.patterns.find((p) => p.path === "pacing.durationSec")!.answer?.standing).toBe("stated");
    expect(v.patterns.all.find((p) => p.path === "pacing.durationSec")!.answer?.preferenceId).toBe(brandWide.id);
    const row = v.preferences.find((p) => p.id === first.id)!;
    expect(row.kind).toEqual({ key: "test recipes", name: "TEST Recipes", known: true, read: false });
  });

  it("a kind the rows do not name is never made: refused, and nothing is written", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const before = await active(a());
    for (const kind of ["TEST Tours", "", "   ", "TEST Recipes​", "x".repeat(161)]) {
      expect(await decidePattern(a(), "pacing.durationSec", "confirm", NOW, svc, { kind })).toEqual({ ok: false, code: "not_found", error: DECISION_NOTES.noKind });
    }
    expect(await active(a())).toEqual(before);
  });

  it("what was seen, for a kind, with some of its parts: the value holds exactly those, worked out from the kind's own finding", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const k = made(await brandSeenByKind(a(), svc)).kinds.find((x) => x.key === "test recipes")!;
    const f = k.findings.find((x) => x.path === "captions.seen")!;
    const kept = f.parts.filter((p) => p.kept).map((p) => p.property);
    expect(kept).toEqual(expect.arrayContaining(["weight", "position"]));
    const chosen = seenChoice(f, ["weight", "position"]);
    if (!chosen.ok) throw new Error(chosen.error);
    const done = made(await decidePattern(a(), "captions.seen", "confirm", NOW, svc, { kind: "TEST Recipes", parts: ["weight", "position"] }));
    expect([done.value, done.formats, done.evidence[0].source]).toEqual([chosen.value, ["kind:test recipes"], SEEN_EVIDENCE_SOURCE]);
    // Its row: saved, with the sentence that no cut names a kind.
    const v = await view(a());
    expect(v.preferences.find((p) => p.id === done.id)!.level).toMatchObject({ level: "saved" });
    expect(v.patterns.kinds.find((x) => x.key === "test recipes")!.seen!.findings.find((x) => x.path === "captions.seen")!.answer).toMatchObject({ preferenceId: done.id, standing: "stated", matches: true, parts: ["weight", "position"] });
    // Brand B, with a kind of the same name, sees nothing of it.
    expect((await view(ctx(WS_B))).patterns.kinds.map((x) => [x.key, x.patterns.map((p) => p.answer)])).toEqual([["test recipes", expect.arrayContaining([null])]]);
    expect((await view(ctx(WS_B))).patterns.kinds[0].patterns.every((p) => p.answer === null)).toBe(true);
  });

  it("two brands with the same kind name: each answers and reads only its own", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const b = ctx(WS_B);
    expect(await active(b)).toEqual([]);
    const mine = made(await decidePattern(b, "pacing.durationSec", "confirm", NOW, svc, { kind: "TEST Recipes" }));
    expect(mine.workspaceId).toBe(WS_B);
    // B's own videos' length, not A's.
    const aLength = (await active(a())).find((p) => p.formats[0] === "kind:test recipes" && leavesOf(p.value).includes("pacing.durationSec"))!;
    expect(mine.value).not.toEqual(aLength.value);
    expect((await active(b)).map((p) => p.id)).toEqual([mine.id]);
    expect((await active(a())).some((p) => p.id === mine.id)).toBe(false);
    // Another owner's brand with the same kind name: its own rows only (too few videos for a pattern there).
    const other = await decidePattern(ctx(W.WA, U.A), "pacing.durationSec", "confirm", NOW, svc, { kind: "TEST Recipes" });
    expect(other.ok).toBe(false);
    expect(JSON.stringify(made(await listPreferences(ctx(W.WA, U.A))))).not.toMatch(/kind:test recipes/);
  });

  it("the numbers of a kind's answer are kept while answers for a kind are off", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const b = ctx(WS_B);
    const mine = (await active(b)).find((p) => p.formats[0] === "kind:test recipes")!;
    vi.stubEnv("EDITING_DNA_KINDS", "0");
    expect(await changeRange(b, mine.id, { min: 30, max: 45 })).toEqual({ ok: false, code: "invalid", error: KINDS_OFF });
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const changed = made(await changeRange(b, mine.id, { min: 30, max: 45 }));
    expect(changed.formats).toEqual(["kind:test recipes"]);
  });

  it("through staging and retrieval: held before the editing style is confirmed, read after it on a cut that names the kind and on no other; the kind is never in the package", async () => {
    vi.stubEnv("EDITING_DNA_KINDS", "1");
    const b = ctx(WS_B);
    const answer = (await active(b)).find((p) => p.formats[0] === "kind:test recipes")!;
    const cut = async (kind: string | null) => {
      const personal = await personalStyleFor(svc, { ownerId: O, wsId: WS_B });
      return (await knowledgeForCut(
        { client: svc, ownerId: O, wsId: WS_B, brief: { prompt: "TEST a video", expanded: null, chosen: null, guide: null }, industry: null, brandDetail: null, holdBack: holdBackFor(personal), kind },
        { ...storeDeps({ client: svc, ownerId: O, workspace: { id: WS_B } }, svc, { patternScope: null }), sequential: true },
        { svc, timeoutMs: 60_000 },
      ))!;
    };
    await ensureProfile(b);
    const held = await cut("test recipes");
    expect(held.pkg.decisions.some((d) => d.winner.provenance.entryId === answer.id)).toBe(false);
    made(await confirmProfile(b, NOW));
    const own = await cut("test recipes");
    expect(own.pkg.decisions.find((d) => d.path === "pacing.durationSec")?.winner.provenance.entryId).toBe(answer.id);
    for (const k of [null, "test vlogs"]) {
      const other = await cut(k);
      expect(other.pkg.decisions.some((d) => d.winner.provenance.entryId === answer.id)).toBe(false);
      expect(JSON.stringify(other.pkg)).not.toMatch(/recipes/i);
    }
    expect(JSON.stringify(own.pkg)).not.toMatch(/recipes/i);
    expect(own.block).not.toMatch(/recipes/i);
  });

  async function view(b: BrandCtx) {
    const [p, v, f, m, k, s] = [await getProfile(b), await listVideos(b), await listPreferences(b), await listSetAside(b), await listKept(b), await brandSeenByKind(b, svc)];
    const seen = made(s);
    return profileView(made(p), made(v), made(f), made(m), made(k), seen.all, false, { seenKinds: seen.kinds, kindAnswers: true });
  }
});

function leavesOf(value: unknown): string[] {
  const out: string[] = [];
  for (const [section, leaves] of Object.entries((value ?? {}) as Record<string, Record<string, unknown>>)) for (const leaf of Object.keys(leaves ?? {})) out.push(`${section}.${leaf}`);
  return out;
}
