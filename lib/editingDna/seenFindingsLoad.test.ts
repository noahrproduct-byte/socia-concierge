// Which files what was seen is asked for (./textPatternsLoad.ts lookKeys), and that the video rows are read once
// (./seenFindingsLoad.ts). The store of what was seen and the video store are stand-ins here; the real reading is
// tested on the real migrations (supabase/tests/editingDnaTextPatterns.test.ts, editingDnaVisualPatterns.test.ts,
// editingDnaSeenFindings.test.ts). Every row and observation is synthetic ("TEST").

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fileKey } from "@/lib/videoObservations/keys";
import { typographyFrom } from "@/lib/videoObservations/typography";
import { colorFrom, compositionFrom, techniquesFrom } from "@/lib/videoObservations/visual";
import { ANALYSIS_STATUSES } from "@/lib/editingKnowledge/types";
import type { DnaVideo } from "./types";

const asked: { keys: string[]; kind: string }[] = [];
/** What the stand-in store holds, by key and kind: everything ever looked at, for any row. */
const held = new Map<string, unknown>();
vi.mock("@/lib/videoObservations/store", () => ({
  readObservations: async (_svc: unknown, keys: string[], kind: string) => {
    asked.push({ keys: [...keys], kind });
    const out = new Map<string, { observations: unknown }>();
    for (const k of keys) if (held.has(`${k}|${kind}`)) out.set(k, { observations: held.get(`${k}|${kind}`) });
    return { ok: true, data: out };
  },
}));
const listVideos = vi.fn(async (..._a: unknown[]) => ({ ok: true, data: [] as DnaVideo[] }) as unknown);
vi.mock("./store", () => ({ listVideos: (...a: unknown[]) => listVideos(...a) }));

const { lookKeys, brandTextPatterns } = await import("./textPatternsLoad");
const { brandVisualPatterns } = await import("./visualPatternsLoad");
const { brandSeenByKind, brandSeenFindings, seenFor } = await import("./seenFindingsLoad");
const { textPatternsOf } = await import("./textPatterns");
const { visualPatternsOf } = await import("./visualPatterns");

const OWNER = "cccccccc-0000-4000-8000-000000000003";
const fp = (n: number) => n.toString(16).padStart(2, "0").repeat(32);
const ctx = { client: { tag: "service" }, ownerId: OWNER, workspace: { id: "ws-1" }, viewerId: OWNER } as never;
let id = 0;
const row = (over: Partial<DnaVideo> = {}): DnaVideo => ({
  id: `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`, origin: "connected", fingerprint: fp(1), excludedAt: null, createdAt: `2026-11-01T00:00:${String(id % 60).padStart(2, "0")}.000Z`,
  analysisStatus: "completed", measurements: { durationSec: 10 }, publishedAt: `2026-11-${String((id % 27) + 1).padStart(2, "0")}T12:00:00.000Z`, ...over,
}) as DnaVideo;

const FRAMES = [{ atSec: 0.2 }, { atSec: 2 }, { atSec: 4 }, { atSec: 6 }];
const typo = (weight: string) => typographyFrom({ hasText: true, elements: [{ role: "caption", frames: [1, 2], font: { category: "sans", width: "normal", name: null }, weight, size: "large", letterCase: "upper", color: "#ffffff", align: "center", position: "lower_middle", lineSpacing: "tight", shadow: "none", outline: "none", outlineColor: "cannot_tell", background: "none", backgroundColor: "cannot_tell", highlight: "none", highlightColor: "cannot_tell", grouping: "one_word", animation: "cannot_tell", confidence: "high" }] }, FRAMES);
const comp = (framing: string) => compositionFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, framing, subject: "food_or_drink", angle: "top_down", subjectPlace: "center", people: "none", confidence: "high" })) }, FRAMES);
const tech = (layout: string) => techniquesFrom({ frames: [0, 1, 2, 3].map((frame) => ({ frame, layout, graphics: [], background: "as_filmed", effect: "none", confidence: "high" })) }, FRAMES);
const col = (temperature: string) => colorFrom({ palette: ["#ffffff"], temperature, saturation: "natural", contrast: "medium", brightness: "bright", grade: "none_apparent", consistent: "yes", confidence: "high" }, FRAMES);
const lookAt = (n: number, v: number) => {
  const k = fileKey(OWNER, fp(n))!;
  held.set(`${k}|typography`, typo(["bold", "regular", "light"][v % 3]));
  held.set(`${k}|composition`, comp(["close_up", "wide"][v % 2]));
  held.set(`${k}|techniques`, tech(["full_frame", "collage"][v % 2]));
  held.set(`${k}|color`, col(["warm", "cool"][v % 2]));
};

beforeEach(() => { asked.length = 0; held.clear(); listVideos.mockClear(); });

describe("lookKeys: the brand's own read files, under this customer's own key", () => {
  it("a reference row's file and a row never read are never asked for; a file under two posts is asked for once if either was read", () => {
    const rows = [
      row({ fingerprint: fp(1) }),
      row({ fingerprint: fp(2), origin: "own_upload", analysisStatus: "partial" }),
      row({ fingerprint: fp(3), origin: "selected_reference" }),
      row({ fingerprint: fp(4), analysisStatus: "pending" }),
      row({ fingerprint: fp(5), analysisStatus: "failed" }),
      row({ fingerprint: fp(6), analysisStatus: "pending" }), row({ fingerprint: fp(6), analysisStatus: "completed" }),
      // Taken out of the profile, and read: asked for, so "taken out" can be said.
      row({ fingerprint: fp(7), excludedAt: "2026-12-01T00:00:00.000Z" }),
      row({ fingerprint: null }),
    ];
    expect(Array.from(lookKeys(OWNER, rows))).toEqual([1, 2, 6, 7].map((n) => [fileKey(OWNER, fp(n)), fp(n)]));
    for (const status of ANALYSIS_STATUSES) expect([status, lookKeys(OWNER, [row({ analysisStatus: status })]).size]).toEqual([status, status === "completed" || status === "partial" ? 1 : 0]);
    expect(lookKeys("not an owner", rows).size).toBe(0);
  });

  it("with rows given, the video rows are not read again; each reader asks for the same keys, and only those", async () => {
    const rows = [row({ fingerprint: fp(1) }), row({ fingerprint: fp(2) }), row({ fingerprint: fp(3), origin: "selected_reference" }), row({ fingerprint: fp(4), analysisStatus: "pending" })];
    const want = [fileKey(OWNER, fp(1)), fileKey(OWNER, fp(2))];
    const done = await brandSeenFindings(ctx, ctx as never, rows);
    expect(done.ok).toBe(true);
    expect(listVideos).not.toHaveBeenCalled();
    // The four reads of what a look saw, and the four of what was heard (./toldPatternsLoad.ts: the transcript, the
    // reading of it, and the text on screen and composition again with the frames' times), all for the same keys.
    expect(asked.map((a) => a.kind).sort()).toEqual(["color", "composition", "composition", "storytelling", "techniques", "transcript", "typography", "typography"]);
    for (const a of asked) expect([a.kind, a.keys]).toEqual([a.kind, want]);
    asked.length = 0;
    await seenFor(ctx, rows);
    expect(listVideos).not.toHaveBeenCalled();
    // Without rows: read once, here, for both readers.
    asked.length = 0;
    listVideos.mockResolvedValueOnce({ ok: true, data: rows });
    expect((await brandSeenFindings(ctx, ctx as never)).ok).toBe(true);
    expect(listVideos.mock.calls).toEqual([[ctx]]);
    for (const a of asked) expect(a.keys).toEqual(want);
    // The two readers on their own read the rows themselves when none are given.
    listVideos.mockResolvedValue({ ok: true, data: rows });
    await brandTextPatterns(ctx, ctx as never);
    await brandVisualPatterns(ctx, ctx as never);
    expect(listVideos).toHaveBeenCalledTimes(3);
    listVideos.mockReset();
    listVideos.mockImplementation(async () => ({ ok: true, data: [] }));
    // A failed read of the rows is the failure, and nothing is asked of the store.
    asked.length = 0;
    listVideos.mockResolvedValueOnce({ ok: false, code: "db", error: "TEST rows not read" });
    expect(await brandSeenFindings(ctx, ctx as never)).toEqual({ ok: false, code: "db", error: "TEST rows not read" });
    expect(asked).toEqual([]);
  });

  it("by kind of video: what was seen and heard is read once, the same eight reads as without kinds, and the brand's findings are exactly those without kinds", async () => {
    const rows = [1, 2, 3, 4, 5].map((n) => row({ fingerprint: fp(n), format: n <= 3 ? "TEST Recipes" : "TEST Vlogs", formatBasis: n <= 3 ? "customer" : "observed" }));
    for (const n of [1, 2, 3, 4, 5]) lookAt(n, n);
    const plain = await brandSeenFindings(ctx, ctx as never, rows);
    const readsWithout = asked.map((a) => [a.kind, a.keys]).sort();
    asked.length = 0;
    const byKind = await brandSeenByKind(ctx, ctx as never, rows);
    expect(asked.map((a) => [a.kind, a.keys]).sort()).toEqual(readsWithout);
    expect(asked).toHaveLength(8);
    expect(listVideos).not.toHaveBeenCalled();
    if (!plain.ok || !byKind.ok) throw new Error("not read");
    expect(byKind.data.all).toEqual(plain.data);
    expect(byKind.data.kinds.map((k) => [k.key, k.looked])).toEqual([["test recipes", { text: 3, visual: 3 }], ["test vlogs", { text: 2, visual: 2 }]]);
    // The screen's reader gives the same, read the same once.
    asked.length = 0;
    expect(await seenFor(ctx, rows)).toEqual(byKind.data);
    expect(asked).toHaveLength(8);
    // A failed read is the failure: nothing by kind is made of half a reading.
    listVideos.mockResolvedValueOnce({ ok: false, code: "db", error: "TEST rows not read" });
    expect(await brandSeenByKind(ctx, ctx as never)).toEqual({ ok: false, code: "db", error: "TEST rows not read" });
  });

  it("narrowing the keys changes no result: against every key the rows hold, on many made-up brands", () => {
    // mulberry32: the same made-up brands every run.
    let seed = 11;
    const rnd = (n: number) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) % n); };
    // Read rows more often than not, so brands reach patterns; every status still comes up.
    const status = () => (rnd(2) ? (rnd(2) ? "completed" : "partial") : ANALYSIS_STATUSES[rnd(ANALYSIS_STATUSES.length)]);
    const origins = ["connected", "own_upload", "selected_reference"] as const;
    const reached = { patterns: 0, takenOut: 0, visual: 0 };
    for (let round = 0; round < 300; round++) {
      held.clear();
      const rows = Array.from({ length: 1 + rnd(14) }, () => row({
        origin: origins[rnd(3)], fingerprint: rnd(10) ? fp(1 + rnd(10)) : null, analysisStatus: status(),
        excludedAt: rnd(5) ? null : "2026-12-01T00:00:00.000Z",
      }));
      for (let n = 1; n <= 10; n++) if (rnd(4)) lookAt(n, rnd(5));
      const mapOf = (fps: Iterable<string>, kind: string) => new Map(Array.from(fps).flatMap((f) => { const v = held.get(`${fileKey(OWNER, f)}|${kind}`); return v ? [[f, v] as const] : []; }));
      const every = new Set(rows.flatMap((r) => (r.fingerprint ? [r.fingerprint] : [])));
      const narrow = new Set(lookKeys(OWNER, rows).values());
      const text = (fps: Set<string>) => textPatternsOf(rows, mapOf(fps, "typography") as never);
      const visual = (fps: Set<string>) => visualPatternsOf(rows, { composition: mapOf(fps, "composition"), techniques: mapOf(fps, "techniques"), color: mapOf(fps, "color") });
      expect([round, text(narrow)]).toEqual([round, text(every)]);
      expect([round, visual(narrow)]).toEqual([round, visual(every)]);
      const t = text(every);
      reached.patterns += t.patterns.length ? 1 : 0;
      reached.takenOut += t.notes.some((x) => x.includes("taken out")) ? 1 : 0;
      reached.visual += visual(every).patterns.length ? 1 : 0;
    }
    // The made-up brands reach patterns and "taken out", so the comparison is about something.
    expect(Object.values(reached).every((x) => x > 5), JSON.stringify(reached)).toBe(true);
  });
});
