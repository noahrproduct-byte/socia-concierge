// Reference videos on My editing style (lib/editingDna/referenceVideos.ts, referenceVideosServer.ts) on the real
// migrations (PGlite), with the service-role client SOCIA's server uses. Tracker rows 17 and 28.
//   O  an owner with two brands (W1, W2); B another customer (WB)
// Every video is synthetic. No model is called and no video is fetched.

import { beforeAll, describe, expect, it } from "vitest";
import { freshDatabase, type Db } from "./harness";
import { pgClient } from "./pgClient";
import { seed, U, W } from "./seed";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { saveReference } from "@/lib/editingKnowledge/store";
import { evidenceVideos, listVideos, saveVideo } from "@/lib/editingDna/store";
import { patternsOf } from "@/lib/editingDna/patterns";
import { profileView } from "@/lib/editingDna/profileView";
import { planSample } from "@/lib/editingDna/samplePlan";
import { MAX_REFERENCES, REFERENCE_WORDS, parseReferenceLink } from "@/lib/editingDna/referenceVideos";
import { addReferenceVideo, heldChoices, heldSource, removeReferenceVideo } from "@/lib/editingDna/referenceVideosServer";
import { claimObservation, finishObservation } from "@/lib/videoObservations/store";

let db: Db;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let svc: any;
const brand = (owner: string, ws: string, viewer?: string): BrandCtx => ({ client: svc, ownerId: owner, workspace: { id: ws }, viewerId: viewer ?? owner });
const IG = parseReferenceLink("https://www.instagram.com/reel/TESTref0001/")!;
const YT = parseReferenceLink("https://youtu.be/TESTyt00001")!;
const T0 = new Date("2026-12-08T10:00:00.000Z");

beforeAll(async () => {
  ({ db } = await freshDatabase({ before: { "security-hardening.sql": seed } }));
  svc = pgClient(db, { role: "service_role" });
}, 180_000);

describe("adding a reference keeps its identifier only", () => {
  it("a pasted Reel and a YouTube link are rows of the brand's references holding the platform, the id and the link, and nothing read from a file", async () => {
    const a = await addReferenceVideo(brand(U.O, W.W1), IG);
    const b = await addReferenceVideo(brand(U.O, W.W1), YT);
    expect(a.ok && b.ok).toBe(true);
    const { rows } = await db.query<Record<string, unknown>>("select * from public.editing_dna_videos where workspace_id = $1 and origin = 'selected_reference' order by source_ref", [W.W1]);
    expect(rows.map((r) => [r.platform, r.source_ref, r.permalink])).toEqual([
      ["instagram", "ig:TESTref0001", "https://www.instagram.com/reel/TESTref0001/"],
      ["youtube", "yt:TESTyt00001", "https://www.youtube.com/watch?v=TESTyt00001"],
    ]);
    for (const r of rows) {
      // No file, frame, cover copy, caption or account: no fingerprint, nothing measured, observed or paid for.
      expect([r.fingerprint, r.analysis_status, r.access, r.measurements, r.observations, r.characteristics, r.cost, r.metrics]).toEqual([null, "unavailable", "metadata_only", {}, [], {}, {}, {}]);
      expect((r.availability as Record<string, boolean>).footage).toBe(false);
      expect((r.availability as Record<string, boolean>).audio).toBe(false);
    }
  });

  it("adding the same video again is the row it has; nothing is written twice", async () => {
    const again = await addReferenceVideo(brand(U.O, W.W1), IG);
    expect(again.ok && again.data.created).toBe(false);
    const { rows } = await db.query("select id from public.editing_dna_videos where workspace_id = $1 and source_ref = 'ig:TESTref0001'", [W.W1]);
    expect(rows).toHaveLength(1);
  });

  it("a look on record in the shared store for the same public Reel is noted on the row and not paid for again; none on record is noted as none", async () => {
    const key = "ig:TESTref0002";
    const c = await claimObservation(svc, key, "typography", 1, T0);
    expect(c.claimed).toBe(true);
    await finishObservation(svc, key, "typography", 1, { attempt: c.claimed ? c.attempt : 0 }, { observations: { TEST: true }, frames: [], model: "TEST-model", costMicros: 1 }, T0);
    const before = await db.query<{ n: number }>("select count(*)::int as n from public.video_observations");
    const seen = await addReferenceVideo(brand(U.O, W.W1), parseReferenceLink("https://www.instagram.com/reel/TESTref0002/")!);
    expect(seen.ok && seen.data.lookOnRecord).toBe(true);
    const after = await db.query<{ n: number }>("select count(*)::int as n from public.video_observations");
    expect(after.rows[0].n).toBe(before.rows[0].n);
    const all = await listVideos(brand(U.O, W.W1), { origin: "selected_reference" });
    expect(all.ok && all.data.find((v) => v.sourceRef === key)?.limitations).toContain(REFERENCE_WORDS.lookOnRecord);
    expect(all.ok && all.data.find((v) => v.sourceRef === "ig:TESTref0001")?.limitations).not.toContain(REFERENCE_WORDS.lookOnRecord);
  });

  it("a brand keeps at most MAX_REFERENCES; one more is refused with nothing written", async () => {
    const ctx = brand(U.B, W.WB);
    for (let i = 0; i < MAX_REFERENCES; i++) expect((await addReferenceVideo(ctx, parseReferenceLink(`https://www.instagram.com/reel/TESTcap${String(i).padStart(4, "0")}/`)!)).ok).toBe(true);
    const over = await addReferenceVideo(ctx, parseReferenceLink("https://www.instagram.com/reel/TESTcapOver/")!);
    expect(over).toMatchObject({ ok: false, error: REFERENCE_WORDS.tooMany });
    await db.query("delete from public.editing_dna_videos where workspace_id = $1", [W.WB]);
  });
});

describe("a reference is never the brand's evidence", () => {
  it("evidence, patterns and the next study's sample leave references out", async () => {
    const own = await saveVideo(brand(U.O, W.W1), { origin: "connected", platform: "instagram", sourceRef: "TEST-own-1", label: "TEST own", availability: { metadata: true, thumbnail: true, footage: true, audio: true, transcript: false }, analysisStatus: "completed", analysisVersion: 1, analyzedAt: T0.toISOString(), measurements: { durationSec: 12 }, isSynthetic: true });
    expect(own.ok).toBe(true);
    const all = await listVideos(brand(U.O, W.W1));
    expect(all.ok && all.data.some((v) => v.origin === "selected_reference")).toBe(true);
    // Evidence keeps each class apart (./evidence.ts); what the patterns rest on is the brand's own only.
    const evidence = await evidenceVideos(brand(U.O, W.W1));
    expect(patternsOf(evidence.ok ? evidence.data : []).videos).toBe(1);
    const view = profileView(null, all.ok ? all.data : [], []);
    expect(view.counts).toMatchObject({ own: 1, counted: 1 });
    expect(view.counts.references).toBeGreaterThanOrEqual(2);
    const plan = planSample({ instagram: null, existing: all.ok ? all.data : [] });
    expect(plan.videos.every((v) => v.origin !== "selected_reference")).toBe(true);
  });
});

describe("removing a reference, and who can", () => {
  it("another brand of the same owner, and another customer, can neither see nor remove it; its own brand removes the row", async () => {
    const mine = await listVideos(brand(U.O, W.W1), { origin: "selected_reference" });
    const id = mine.ok ? mine.data.find((v) => v.sourceRef === "ig:TESTref0001")!.id : "";
    const otherBrand = await listVideos(brand(U.O, W.W2), { origin: "selected_reference" });
    expect(otherBrand.ok && otherBrand.data).toEqual([]);
    expect(await removeReferenceVideo(brand(U.O, W.W2), id)).toMatchObject({ ok: false, code: "not_found" });
    expect(await removeReferenceVideo(brand(U.B, W.WB), id)).toMatchObject({ ok: false, code: "not_found" });
    expect(await removeReferenceVideo(brand(U.B, W.W1), id)).toMatchObject({ ok: false, code: "not_found" });
    expect((await db.query("select id from public.editing_dna_videos where id = $1", [id])).rows).toHaveLength(1);
    expect(await removeReferenceVideo(brand(U.O, W.W1), id)).toEqual({ ok: true, data: { id } });
    expect((await db.query("select id from public.editing_dna_videos where id = $1", [id])).rows).toHaveLength(0);
  });

  it("removing a reference never removes a video of the brand's own, and leaves the shared look on record", async () => {
    const all = await listVideos(brand(U.O, W.W1));
    const own = all.ok ? all.data.find((v) => v.origin === "connected")! : null;
    expect(await removeReferenceVideo(brand(U.O, W.W1), own!.id)).toMatchObject({ ok: false, code: "not_found" });
    expect((await db.query("select id from public.editing_dna_videos where id = $1", [own!.id])).rows).toHaveLength(1);
    const seen = all.ok ? all.data.find((v) => v.sourceRef === "ig:TESTref0002")! : null;
    expect((await removeReferenceVideo(brand(U.O, W.W1), seen!.id)).ok).toBe(true);
    expect((await db.query("select video_key from public.video_observations where video_key = 'ig:TESTref0002'")).rows).toHaveLength(1);
  });
});

describe("picking a video SOCIA already holds for the brand", () => {
  it("only the brand's own library rows are offered and resolved; another brand's id is not", async () => {
    const held = await saveReference(brand(U.O, W.W1), { platform: "instagram", contentUrl: "https://www.instagram.com/reel/TESTheld001/", availability: { metadata: true, thumbnail: false, footage: false, audio: false, transcript: false }, source: "competitor", isSynthetic: true }, "TEST");
    expect(held.ok).toBe(true);
    const id = held.ok ? held.data.id : "";
    const choices = await heldChoices(brand(U.O, W.W1));
    expect(choices.map((c) => c.link)).toContain("https://www.instagram.com/reel/TESTheld001/");
    expect(await heldChoices(brand(U.O, W.W2))).toEqual([]);
    expect(await heldSource(brand(U.O, W.W2), id)).toBeNull();
    expect(await heldSource(brand(U.O, W.W1), id)).toEqual({ platform: "instagram", id: "TESTheld001", link: "https://www.instagram.com/reel/TESTheld001/" });
  });
});
