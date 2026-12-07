// GET /api/studio/style and the kinds of video a cut may name (slice "kinds", step 3): `kinds` (name and key) is in
// the answer ONLY with the setting on, the confirmed profile governing, an owner or Admin, and a kind with a
// preference in use (lib/editingDna/cutKinds.ts, run for real over stand-in reads). For every other account the
// answer is byte for byte what it was before (its shape is held by a snapshot of the base commit's answer: the keys
// and values the route sent on ba1c977b for the same stand-ins, written out below). Every record is synthetic.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Preference } from "@/lib/editingKnowledge/types";
import type { DnaVideo, Measurements } from "@/lib/editingDna/types";

const ctx = { client: {}, ownerId: "owner-1", viewerId: "viewer-1", workspace: { id: "ws-1" } as { id: string } | null, role: "owner" as "owner" | "admin" | "member", isOwner: true };
vi.mock("@/lib/studioClips/auth", () => ({ studioRequest: async () => ({ ok: true, ctx }), requireMutate: () => null }));
const presets = { value: { brand: null, templates: [] } as { sheet?: unknown; brand: unknown; templates: unknown[] } };
vi.mock("@/lib/studioClips/styleStore", () => ({ readPresets: async () => presets.value, changePresets: async () => presets.value }));
vi.mock("@/lib/videoStyleLoad", () => ({ savedVideoStyle: async () => null }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({ tag: "service" }) }));
const personalStyleFor = vi.fn(async (..._a: unknown[]) => DNA as unknown);
vi.mock("@/lib/editingDna/cutAuthority", async (orig) => ({ ...(await orig<typeof import("@/lib/editingDna/cutAuthority")>()), personalStyleFor: (...a: unknown[]) => personalStyleFor(...a) }));
const db = { prefs: [] as Preference[], videos: [] as DnaVideo[], reads: 0 };
vi.mock("@/lib/editingKnowledge/store", async (orig) => ({ ...(await orig<typeof import("@/lib/editingKnowledge/store")>()), listPreferences: async () => { db.reads++; return { ok: true, data: db.prefs }; } }));
vi.mock("@/lib/editingDna/store", async (orig) => ({ ...(await orig<typeof import("@/lib/editingDna/store")>()), listKindRows: async () => { db.reads++; return { ok: true, data: db.videos }; } }));

const { pref, stated } = await import("@/lib/editingKnowledge/testFixtures");
const LEGACY = { governs: "legacy", reason: "TEST" };
const DNA = { governs: "dna", reason: "TEST" };
const NOW = "2026-12-06T15:00:00.000Z";
let n = 0;
const video = (format: string): DnaVideo => {
  n += 1;
  const measurements: Measurements = { durationSec: 30, cutTimes: [6, 12, 18, 24], cuts: 4, avgShotSec: 6, openingShotSec: 6 };
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, userId: "owner-1", workspaceId: "ws-1", origin: "connected", platform: "instagram", sourceRef: `TEST-${n}`, fingerprint: n.toString(16).padStart(64, "0"), permalink: null,
    publishedAt: NOW, label: `TEST video ${n}`, availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, access: "audiovisual",
    sampleReasons: ["recent"], metrics: {}, metricsAt: NOW, performance: "typical", format, formatBasis: "customer", analysisStatus: "completed", analysisVersion: 1, analyzedAt: NOW,
    measurements, characteristics: {}, observations: [], limitations: [], cost: { seconds: 1, bytes: 1 }, isSynthetic: true, excludedAt: null, excludedBy: null, version: 1,
    createdAt: `2026-11-01T00:00:${String(n % 60).padStart(2, "0")}.000Z`, updatedAt: NOW,
  } as DnaVideo;
};
const kindPref = (key: string) => pref("ws-1", { ...stated, category: "pacing", name: `TEST ${key}`, value: { pacing: { rhythm: "slow" } }, formats: [`kind:${key}`] } as never);

const { GET } = await import("./route");
const body = async () => (await (await GET()).text());

beforeEach(() => {
  ctx.role = "owner";
  personalStyleFor.mockResolvedValue(DNA);
  presets.value = { brand: null, templates: [] };
  db.prefs = [kindPref("test recipes"), kindPref("test vlogs")];
  db.videos = [video("TEST Recipes"), video("TEST Vlogs"), video("TEST Tours")];
  db.reads = 0;
  vi.stubEnv("EDITING_DNA_KINDS", "1");
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("the kinds of video in the style the editor is told is in force", () => {
  it("offered: each kind with a preference in use, by its shown name and its key, sorted by name; a kind with none is not", async () => {
    for (const role of ["owner", "admin"] as const) {
      ctx.role = role;
      expect(JSON.parse(await body())).toEqual({ brand: null, templates: [], auto: null, profileGoverns: true, kinds: [{ name: "TEST Recipes", key: "test recipes" }, { name: "TEST Vlogs", key: "test vlogs" }] });
    }
  });

  // The base commit's (ba1c977b) answers for the same stand-ins, byte for byte: no `kinds` key anywhere.
  const BASE_LEGACY = '{"brand":null,"templates":[],"auto":null}';
  const BASE_DNA = '{"brand":null,"templates":[],"auto":null,"profileGoverns":true}';
  const cases: [string, () => void, string][] = [
    ["the setting unset", () => vi.unstubAllEnvs(), BASE_DNA],
    ["the setting not exactly 1", () => vi.stubEnv("EDITING_DNA_KINDS", "true"), BASE_DNA],
    ["the existing behaviour governs (profile not confirmed, or Personal Editing DNA off)", () => personalStyleFor.mockResolvedValue(LEGACY), BASE_LEGACY],
    ["a Member", () => { ctx.role = "member"; }, BASE_DNA],
    ["no preference for any kind", () => { db.prefs = [pref("ws-1", { ...stated, category: "pacing", name: "TEST brand", value: { pacing: { rhythm: "slow" } } } as never)]; }, BASE_DNA],
    ["kind preferences, but no video has those kinds now", () => { db.videos = [video("TEST Tours")]; }, BASE_DNA],
  ];
  it.each(cases)("not offered where %s: the answer is exactly the base commit's", async (_what, set, base) => {
    set();
    expect(await body()).toBe(base);
  });

  it("nothing is read for kinds where they cannot be offered", async () => {
    for (const set of [() => vi.unstubAllEnvs(), () => personalStyleFor.mockResolvedValue(LEGACY), () => { ctx.role = "member"; }]) {
      vi.stubEnv("EDITING_DNA_KINDS", "1"); personalStyleFor.mockResolvedValue(DNA); ctx.role = "owner"; db.reads = 0;
      set();
      await body();
      expect(db.reads).toBe(0);
    }
    // With no preference for any kind, the video rows are not read either.
    vi.stubEnv("EDITING_DNA_KINDS", "1"); personalStyleFor.mockResolvedValue(DNA); ctx.role = "owner";
    db.prefs = []; db.reads = 0;
    await body();
    expect(db.reads).toBe(1);
  });

  it("a read that fails offers nothing, and the answer is as before", async () => {
    db.prefs = null as never;
    expect(await body()).toBe('{"brand":null,"templates":[],"auto":null,"profileGoverns":true}');
  });
});
