// The kind of video a person says a cut from a brief is (slice "kinds", step 3): POST /api/studio/projects/[id]/brief
// takes `kind` and honours it ONLY with the setting on, the confirmed profile governing, an owner or Admin, and a kind
// the brand offers at that moment (lib/editingDna/cutKinds.ts, run for real here over stand-in reads of the brand's
// preferences and video rows). Anything else is ignored without a word: the build is asked exactly as with no kind,
// the answer is the same, and nothing about the brand's kinds is read for it. Everything else the route calls is a
// stand-in, as in ./route.authority.test.ts. Every record is synthetic ("TEST").

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";
import type { Preference } from "@/lib/editingKnowledge/types";
import type { DnaVideo, Measurements } from "@/lib/editingDna/types";

const ctx = { client: {}, ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1", name: "Brand", isDefault: false }, role: "owner" as "owner" | "admin" | "member", isOwner: true };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx }), requireMutate: () => null, isMissingTable: () => false, MIGRATION_HINT: "", projectMissing: () => NextResponse.json({ error: "missing" }, { status: 404 }) }));
vi.mock("@/lib/planGuard", () => ({ requireFeature: async () => ({ denied: null }), requireUsage: async () => ({ denied: null, release: async () => {} }) }));
vi.mock("@/lib/rateLimit", () => ({ perUserLimit: async () => null }));
vi.mock("@/lib/studioClips/cutMeter", () => ({ markCutCounted: async () => {} }));
vi.mock("@/lib/context", async (orig) => ({ ...(await orig<typeof import("@/lib/context")>()), brandWorkspace: () => null, nicheScopeId: () => "scope-1" }));
const buildFromBrief = vi.fn(async (..._a: unknown[]) => ({ id: "build-1", edl: {}, title: "TEST" }));
vi.mock("@/lib/studioClips/server", () => ({
  accountContext: async () => ({ niche: "TEST", brand: null }), buildFromBrief: (...a: unknown[]) => buildFromBrief(...a), getProjectRow: async () => ({ id: "p-1" }),
  listBriefBuilds: async () => [], guideOnly: (b: unknown) => b, wholeFromBrief: async () => ({}),
}));
vi.mock("@/lib/studioClips/styleStore", () => ({ readPresets: async () => null }));
vi.mock("@/lib/videoStyleLoad", () => ({ savedVideoStyle: async () => null }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));
const personalStyleFor = vi.fn(async (..._a: unknown[]) => DNA as unknown);
vi.mock("@/lib/editingDna/cutAuthority", async (orig) => ({ ...(await orig<typeof import("@/lib/editingDna/cutAuthority")>()), personalStyleFor: (...a: unknown[]) => personalStyleFor(...a) }));
// The brand's rows, by workspace: the only reads cutKinds makes. Each read is kept, with the brand it was for.
const db = { prefs: {} as Record<string, Preference[]>, videos: {} as Record<string, DnaVideo[]>, reads: [] as string[] };
vi.mock("@/lib/editingKnowledge/store", async (orig) => ({
  ...(await orig<typeof import("@/lib/editingKnowledge/store")>()),
  listPreferences: async (c: { ownerId: string; workspace: { id: string } }) => { db.reads.push(`prefs ${c.ownerId} ${c.workspace.id}`); return { ok: true, data: db.prefs[c.workspace.id] ?? [] }; },
}));
vi.mock("@/lib/editingDna/store", async (orig) => ({
  ...(await orig<typeof import("@/lib/editingDna/store")>()),
  listKindRows: async (c: { ownerId: string; workspace: { id: string } }) => { db.reads.push(`videos ${c.ownerId} ${c.workspace.id}`); return { ok: true, data: db.videos[c.workspace.id] ?? [] }; },
}));

const { P1, pref, stated } = await import("@/lib/editingKnowledge/testFixtures");
const { DECISION_SOURCE } = await import("@/lib/editingDna/answers");
const LEGACY = { governs: "legacy", reason: "TEST" };
const DNA = { governs: "dna", reason: "TEST", setAside: [] as { preferenceId: string; replacedBy: string | null }[] };
const NOW = "2026-12-06T15:00:00.000Z";
let n = 0;
const video = (ws: string, format: string): DnaVideo => {
  n += 1;
  const cutTimes = [6, 12, 18, 24];
  const measurements: Measurements = { durationSec: 30, cutTimes, cuts: 4, avgShotSec: 6, openingShotSec: 6 };
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, userId: "owner-1", workspaceId: ws, origin: "connected", platform: "instagram", sourceRef: `TEST-${n}`, fingerprint: n.toString(16).padStart(64, "0"), permalink: null,
    publishedAt: NOW, label: `TEST video ${n}`, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audiovisual",
    sampleReasons: ["recent"], metrics: {}, metricsAt: NOW, performance: "typical", format, formatBasis: "customer", analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW,
    measurements, characteristics: {}, observations: [], limitations: [], cost: { seconds: 1, bytes: 1 }, isSynthetic: true, excludedAt: null, excludedBy: null, version: 1,
    createdAt: `2026-11-01T00:00:${String(n % 60).padStart(2, "0")}.000Z`, updatedAt: NOW,
  } as DnaVideo;
};
const kindPref = (ws: string, key: string, over: Record<string, unknown> = {}) => pref(ws, { ...stated, category: "pacing", name: `TEST ${key}`, value: { pacing: { rhythm: "slow" } }, formats: [`kind:${key}`], source: DECISION_SOURCE.confirmed, ...over } as never);

const { POST } = await import("./route");
const post = (body: object) => POST(new Request("https://sociaos.com/api/studio/projects/p-1/brief", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id: "p-1" }) });
const PROMPT = { prompt: "TEST a calm video of the morning bake" };
/** What the build was asked to do, and the route's answer. */
async function make(body: object) {
  buildFromBrief.mockClear();
  const res = await post(body);
  return { status: res.status, answer: await res.json(), sent: buildFromBrief.mock.calls[0]?.[1] as { knowledge: Record<string, unknown> } & Record<string, unknown> };
}

beforeEach(() => {
  ctx.role = "owner";
  ctx.workspace = { id: "ws-1", name: "Brand", isDefault: false };
  personalStyleFor.mockResolvedValue(DNA);
  DNA.setAside = [];
  db.reads.length = 0;
  // Brand ws-1: "TEST Recipes" with a preference in use, "TEST Vlogs" videos with none. Brand ws-2 (same owner):
  // "TEST Vlogs" with a preference, "TEST Recipes" videos with none.
  db.videos = { "ws-1": [video("ws-1", "TEST Recipes"), video("ws-1", "TEST Vlogs")], "ws-2": [video("ws-2", "TEST Vlogs"), video("ws-2", "TEST Recipes")] };
  db.prefs = { "ws-1": [kindPref("ws-1", "test recipes")], "ws-2": [kindPref("ws-2", "test vlogs")] };
  vi.stubEnv("EDITING_DNA_KINDS", "1");
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("a kind sent with a brief", () => {
  it("honoured: the setting on, the confirmed profile governing, the owner or an Admin, a kind the brand offers; by its name in any capitals and spacing, or by its key", async () => {
    for (const role of ["owner", "admin"] as const) for (const sent of ["TEST Recipes", "  test   RECIPES ", "test recipes"]) {
      ctx.role = role;
      const m = await make({ ...PROMPT, kind: sent });
      expect([role, sent, m.status, m.sent.knowledge.kind]).toEqual([role, sent, 200, "test recipes"]);
    }
    // Read for the brand the server resolved, and nothing of another.
    expect(new Set(db.reads)).toEqual(new Set(["prefs owner-1 ws-1", "videos owner-1 ws-1"]));
  });

  const ignored: [string, () => void, unknown][] = [
    ["the setting off", () => vi.stubEnv("EDITING_DNA_KINDS", "0"), "TEST Recipes"],
    ["the setting unset", () => vi.unstubAllEnvs(), "TEST Recipes"],
    ["the profile not confirmed", () => personalStyleFor.mockResolvedValue(LEGACY), "TEST Recipes"],
    ["a Member", () => { ctx.role = "member"; }, "TEST Recipes"],
    ["an unknown kind", () => {}, "TEST Tours"],
    ["a kind this brand's videos have, with no preference for it", () => {}, "TEST Vlogs"],
    ["another brand's kind of the same name (ws-2 has a preference for TEST Vlogs)", () => {}, "test vlogs"],
    ["a look-alike letter", () => {}, "TEST Recipes​"],
    ["an over-long value that normalises to the kind", () => {}, `TEST Recipes${" ".repeat(400)}`],
    ["a key longer than any kind", () => {}, "x".repeat(161)],
    ["an empty string", () => {}, ""],
    ["spaces only", () => {}, "   "],
    ["a number", () => {}, 5],
    ["an array", () => {}, ["TEST Recipes"]],
    ["an object", () => {}, { key: "test recipes", name: "TEST Recipes" }],
    ["null", () => {}, null],
    ["true", () => {}, true],
    ["its kind entry", () => {}, "kind:test recipes"],
    ["its preference set aside", () => { DNA.setAside = [{ preferenceId: db.prefs["ws-1"][0].id, replacedBy: null }]; }, "TEST Recipes"],
    ["its preference holds only what a look saw", () => { db.prefs["ws-1"] = [kindPref("ws-1", "test recipes", { category: "captions", value: { captions: { seen: { position: "top" } } } })]; }, "TEST Recipes"],
    ["its preference is one project's", () => { db.prefs["ws-1"] = [kindPref("ws-1", "test recipes", { kind: "temporary", projectId: P1 })]; }, "TEST Recipes"],
    ["no video has the kind now", () => { db.videos["ws-1"] = [video("ws-1", "TEST Vlogs")]; }, "TEST Recipes"],
  ];
  it.each(ignored)("ignored without a word where it is %s: the build is asked exactly as with no kind, and the answer is the same", async (_what, set, sent) => {
    const without = await make(PROMPT);
    db.reads.length = 0;
    set();
    const withIt = await make({ ...PROMPT, kind: sent });
    // Set again for the comparison where a setting was changed (the first call was made before it).
    const plain = await make(PROMPT);
    expect(withIt.status).toBe(200);
    expect("kind" in withIt.sent.knowledge).toBe(false);
    expect(withIt.sent).toEqual(plain.sent);
    expect(withIt.answer).toEqual(plain.answer);
    expect(withIt.answer).toEqual(without.answer);
  });

  it("nothing about kinds is read where it cannot be honoured, nor where no kind was sent", async () => {
    for (const [set, body] of [
      [() => vi.stubEnv("EDITING_DNA_KINDS", "0"), { ...PROMPT, kind: "TEST Recipes" }],
      [() => personalStyleFor.mockResolvedValue(LEGACY), { ...PROMPT, kind: "TEST Recipes" }],
      [() => { ctx.role = "member"; }, { ...PROMPT, kind: "TEST Recipes" }],
      [() => {}, PROMPT],
      [() => {}, { ...PROMPT, kind: 5 }],
    ] as [() => void, object][]) {
      vi.stubEnv("EDITING_DNA_KINDS", "1"); personalStyleFor.mockResolvedValue(DNA); ctx.role = "owner"; db.reads.length = 0;
      set();
      await make(body);
      expect([JSON.stringify(body), db.reads]).toEqual([JSON.stringify(body), []]);
    }
  });

  it("isolation: on brand ws-2 the same owner's ws-1 kind is not offered, and its own is", async () => {
    ctx.workspace = { id: "ws-2", name: "Brand 2", isDefault: false };
    expect("kind" in (await make({ ...PROMPT, kind: "TEST Recipes" })).sent.knowledge).toBe(false);
    expect((await make({ ...PROMPT, kind: "TEST Vlogs" })).sent.knowledge.kind).toBe("test vlogs");
    expect(db.reads.every((r) => r.endsWith(" ws-2"))).toBe(true);
  });

  it("a finishing-only prompt keeps the whole video as before: no cut is made, so no kind is read or passed", async () => {
    const m = await make({ prompt: "add captions", kind: "TEST Recipes" });
    expect(m.answer).toMatchObject({ whole: true });
    expect(buildFromBrief).not.toHaveBeenCalled();
    expect(db.reads).toEqual([]);
  });
});
