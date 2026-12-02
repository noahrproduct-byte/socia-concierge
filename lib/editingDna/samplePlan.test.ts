import { describe, expect, it } from "vitest";
import { CLASS_NUMBER_NOT_KEPT, NO_NUMBERS_DATE, planSample, type SampleSources } from "./samplePlan";
import { SKIP } from "./sampling";
import { dnaVideoInput, samplingRecord } from "./types";

const SYNCED = "2026-11-24T06:30:00.000Z";
const FILE = "https://scontent.cdninstagram.com/v/TEST.mp4";
const day = (n: number) => new Date(Date.UTC(2026, 10, 1) - n * 86_400_000).toISOString();
const reel = (i: number, over: Record<string, unknown> = {}) => ({
  id: `TEST-${String(i).padStart(3, "0")}`, media_type: "VIDEO", media_product_type: "REELS", timestamp: day(i), media_url: FILE,
  thumbnail_url: "https://scontent.cdninstagram.com/v/TEST.jpg", permalink: `https://www.instagram.com/reel/TEST${i}/`,
  like_count: 40 + i, comments_count: 3, insights: { views: 1000 + i * 3 }, ...over,
});
const account = (n = 30) => Array.from({ length: n }, (_, i) => reel(i));
const src = (over: Partial<SampleSources> = {}): SampleSources => ({ instagram: { media: account(), collectedAt: SYNCED }, existing: [], ...over });
const existing = (ref: string, over: Partial<SampleSources["existing"][number]> = {}): SampleSources["existing"][number] => ({ origin: "connected", platform: "instagram", sourceRef: ref, fingerprint: null, sampleReasons: [], excludedAt: null, format: null, formatBasis: "unknown", ...over });

describe("the rows SOCIA will study", () => {
  it("lists one valid row per chosen video, holding only what is known before a file is opened", () => {
    const p = planSample(src());
    expect(p.videos).toHaveLength(15);
    expect(p.videos.map((v) => v.sourceRef)).toEqual(p.sample.chosen.map((c) => c.ref));
    for (const v of p.videos) {
      expect(dnaVideoInput.safeParse(v).success, v.sourceRef).toBe(true);
      expect(v.availability).toEqual({ metadata: true, thumbnail: true, footage: false, audio: false, transcript: false });
      expect(v.analysisStatus).toBe("pending");
      expect(v.measurements ?? {}).toEqual({});
      expect(v.characteristics ?? {}).toEqual({});
      expect(v.observations ?? []).toEqual([]);
      expect(v.sampleReasons!.length).toBeGreaterThan(0);
    }
    expect(samplingRecord.safeParse(p.record).success).toBe(true);
  });

  it("is the same plan every time: nothing in it comes from a clock", () => {
    expect(planSample(src())).toEqual(planSample(src()));
  });

  it("counts what each platform really offered", () => {
    const p = planSample(src({ published: [{ platform: "youtube", collectedAt: SYNCED, posts: [{ id: "TEST-y1", views: 5 }, { id: "TEST-y2" }] }] }));
    expect(p.retrieved).toEqual({ instagram: 30, youtube: 2 });
    expect(planSample(src({ instagram: null })).retrieved).toEqual({});
  });

  it("drops a link that is not a secure web address instead of storing it", () => {
    const media = account(5);
    media[0] = reel(0, { permalink: "javascript:alert(1)" });
    expect(planSample(src({ instagram: { media, collectedAt: SYNCED } })).videos.find((v) => v.sourceRef === "TEST-000")!.permalink).toBeNull();
  });

  it("a platform that gives no file is listed with its published details only", () => {
    const p = planSample({ instagram: null, existing: [], published: [{ platform: "tiktok", collectedAt: SYNCED, posts: Array.from({ length: 8 }, (_, i) => ({ id: `TEST-t${i}`, views: 100 + i, publishedAt: day(i), permalink: `https://www.tiktok.com/@test/video/${i}` })) }] });
    expect(p.sample.access).toBe("metadata_only");
    expect(p.videos.every((v) => v.platform === "tiktok" && v.availability.footage === false && v.availability.thumbnail === false)).toBe(true);
    expect(p.videos[0].permalink).toMatch(/^https:\/\/www\.tiktok\.com/);
  });
});

describe("the numbers on a planned row", () => {
  it("are dated by when they were read from the platform, not by when the plan is made", () => {
    const p = planSample(src());
    expect(p.videos.every((v) => v.metricsAt === SYNCED)).toBe(true);
    const yt = planSample({ instagram: null, existing: [], published: [{ platform: "youtube", collectedAt: "2026-10-30T12:00:00+02:00", posts: [{ id: "TEST-y1", views: 5 }] }] });
    expect(yt.videos[0].metricsAt).toBe("2026-10-30T10:00:00.000Z");
  });

  it("with no date they were read on they are not kept, and the row says so", () => {
    for (const collectedAt of [null, "not a date"]) {
      const p = planSample(src({ instagram: { media: account(6), collectedAt } }));
      for (const v of p.videos) {
        expect(v.metrics).toEqual({});
        expect(v.metricsAt).toBeNull();
        expect(v.limitations).toEqual([NO_NUMBERS_DATE]);
        expect(dnaVideoInput.safeParse(v).success).toBe(true);
      }
    }
  });

  it("are only the ones the platform returned, never a zero in place of a missing one", () => {
    const media = account(6);
    media[0] = reel(0, { insights: undefined, like_count: undefined, comments_count: undefined });
    media[1] = reel(1, { insights: undefined });
    media[2] = reel(2, { insights: { views: 12.5 }, like_count: -4 });
    const p = planSample(src({ instagram: { media, collectedAt: SYNCED } }));
    const by = new Map(p.videos.map((v) => [v.sourceRef, v]));
    expect(by.get("TEST-000")!.metrics).toEqual({});
    expect(by.get("TEST-000")!.metricsAt).toBeNull();
    expect(by.get("TEST-000")!.limitations).toEqual([]);
    expect(by.get("TEST-001")!.metrics).toEqual({ likes: 41, comments: 3 });
    // A number that is not a whole count is not a count.
    expect(by.get("TEST-002")!.metrics).toEqual({ comments: 3 });
    expect(p.videos.every((v) => dnaVideoInput.safeParse(v).success)).toBe(true);
  });
});

describe("a row is one post", () => {
  it("an id two platforms both use is taken once, the other post is left out by name, and never put together from both", () => {
    const yt = { platform: "youtube" as const, collectedAt: "2026-10-01T00:00:00.000Z", posts: [{ id: "TEST-000", views: 77, publishedAt: "2020-01-01T00:00:00.000Z", permalink: "https://www.youtube.com/shorts/TEST" }, { id: "TEST-y1", views: 5 }] };
    const p = planSample(src({ instagram: { media: account(3), collectedAt: SYNCED }, published: [yt] }));
    const row = p.videos.find((v) => v.sourceRef === "TEST-000")!;
    expect(p.videos.filter((v) => v.sourceRef === "TEST-000")).toHaveLength(1);
    expect([row.platform, row.publishedAt, row.permalink, row.metrics, row.metricsAt]).toEqual(["instagram", day(0), "https://www.instagram.com/reel/TEST0/", { views: 1000, likes: 40, comments: 3 }, SYNCED]);
    // Both platforms' offers are counted as offered, and the one left out is named: no post goes missing without a reason.
    expect(p.retrieved).toEqual({ instagram: 3, youtube: 2 });
    expect(p.sample.considered).toBe(4);
    expect(p.sharedIds).toEqual([{ ref: "TEST-000", kept: "instagram", leftOut: "youtube" }]);
    expect(p.sample.notes).toContain("1 post was left out because a post on another platform has the same id, and a brand's videos are told apart by that id (TEST-000 on youtube).");
    expect(planSample(src()).sharedIds).toEqual([]);
    expect(planSample(src()).sample.notes.join(" ")).not.toMatch(/same id/);
    // Between two platforms that give no file, which one keeps the id does not depend on the order they are passed in.
    const fb = { platform: "facebook" as const, collectedAt: SYNCED, posts: [{ id: "TEST-y1", interactions: 9, permalink: "https://www.facebook.com/TEST" }] };
    const one = planSample({ instagram: null, existing: [], published: [yt, fb] });
    const other = planSample({ instagram: null, existing: [], published: [fb, yt] });
    expect(other).toEqual(one);
    const shared = one.videos.find((v) => v.sourceRef === "TEST-y1")!;
    expect([shared.platform, shared.metrics, shared.permalink]).toEqual(["youtube", { views: 5 }, null]);
    expect(one.sharedIds).toEqual([{ ref: "TEST-y1", kept: "youtube", leftOut: "facebook" }]);
  });

  it("an id the brand already has a row for stays with that row's platform, from one plan to the next", () => {
    // A TikTok post was listed earlier under this id. Instagram now offers a post with the same id.
    const stored = existing("TEST-000", { platform: "tiktok" });
    const p = planSample(src({ instagram: { media: account(3), collectedAt: SYNCED }, existing: [stored] }));
    expect(p.videos.some((v) => v.sourceRef === "TEST-000")).toBe(false);
    expect(p.sharedIds).toEqual([{ ref: "TEST-000", kept: "tiktok", leftOut: "instagram" }]);
    expect(p.sample.notes.join(" ")).toMatch(/1 post was left out because a post on another platform has the same id.*\(TEST-000 on instagram\)/);
    // When TikTok offers it too, the id is TikTok's post: it is the one considered (and left out here only for having no file).
    const tiktok = { platform: "tiktok" as const, collectedAt: SYNCED, posts: [{ id: "TEST-000", views: 9 }] };
    const both = planSample(src({ instagram: { media: account(3), collectedAt: SYNCED }, existing: [stored], published: [tiktok] }));
    expect(both.videos.some((v) => v.sourceRef === "TEST-000")).toBe(false);
    expect(both.sample.skipped.find((x) => x.ref === "TEST-000")?.reason).toBe(SKIP.noFile);
    expect(both.sharedIds).toEqual([{ ref: "TEST-000", kept: "tiktok", leftOut: "instagram" }]);
    // And with nothing else to watch, TikTok's post is listed, as TikTok's.
    const alone = planSample({ instagram: null, existing: [stored], published: [tiktok, { platform: "youtube", collectedAt: SYNCED, posts: [{ id: "TEST-000", views: 500 }] }] });
    const row = alone.videos.find((v) => v.sourceRef === "TEST-000")!;
    expect([row.platform, row.metrics, alone.sharedIds]).toEqual(["tiktok", { views: 9 }, [{ ref: "TEST-000", kept: "tiktok", leftOut: "youtube" }]]);
    // An upload or a reference with that id decides nothing about connected posts.
    const upload = planSample(src({ instagram: { media: account(3), collectedAt: SYNCED }, existing: [existing("TEST-000", { origin: "own_upload", platform: null })] }));
    expect(upload.videos.find((v) => v.sourceRef === "TEST-000")?.platform).toBe("instagram");
  });

  it("a class that came from a number the row does not keep says so", () => {
    const fb = { platform: "facebook" as const, collectedAt: SYNCED, posts: Array.from({ length: 8 }, (_, i) => ({ id: `TEST-f${i}`, interactions: i === 7 ? 900 : 40 + i })) };
    const p = planSample({ instagram: null, existing: [], published: [fb] });
    const best = p.videos.find((v) => v.sourceRef === "TEST-f7")!;
    expect([best.performance, best.metrics, best.limitations]).toEqual(["outperformer", {}, [CLASS_NUMBER_NOT_KEPT]]);
    expect(p.videos.every((v) => v.limitations!.length === 1 && dnaVideoInput.safeParse(v).success)).toBe(true);
    // A post with no number at all has no class and nothing to say about one.
    const bare = planSample({ instagram: null, existing: [], published: [{ platform: "tiktok", collectedAt: SYNCED, posts: [{ id: "TEST-t1" }] }] });
    expect([bare.videos[0].performance, bare.videos[0].limitations]).toEqual(["unknown", []]);
  });
});

describe("the customer's marks carry into the next sample", () => {
  it("a video they excluded stays out, and a favourite stays in", () => {
    const p = planSample(src({ existing: [existing("TEST-000", { excludedAt: SYNCED }), existing("TEST-029", { sampleReasons: ["customer_favorite"] })] }));
    expect(p.videos.some((v) => v.sourceRef === "TEST-000")).toBe(false);
    expect(p.sample.skipped.find((s) => s.ref === "TEST-000")?.reason).toBe(SKIP.excluded);
    expect(p.videos.find((v) => v.sourceRef === "TEST-029")?.sampleReasons).toContain("customer_favorite");
  });

  it("a file they excluded under an upload is out under the post that holds the same file", () => {
    const fp = "TESTfp-same-file-000001";
    const p = planSample(src({ existing: [existing("TEST-000", { fingerprint: fp }), existing("upload:TEST-x", { origin: "own_upload", fingerprint: fp, excludedAt: SYNCED }), existing("TEST-001", { fingerprint: "TESTfp-another-0000002" })] }));
    expect(p.videos.some((v) => v.sourceRef === "TEST-000")).toBe(false);
    expect(p.sample.skipped.find((s) => s.ref === "TEST-000")?.reason).toBe(SKIP.excluded);
    expect(p.videos.some((v) => v.sourceRef === "TEST-001")).toBe(true);
  });

  it("a reference the customer picked excludes nothing of the brand's own, by id or by file", () => {
    const fp = "TESTfp-same-file-000001";
    const p = planSample(src({ existing: [existing("TEST-000", { fingerprint: fp }), existing("TEST-000", { origin: "selected_reference", fingerprint: fp, excludedAt: SYNCED, sampleReasons: ["customer_favorite"], format: "TEST theirs", formatBasis: "customer" })] }));
    const v = p.videos.find((x) => x.sourceRef === "TEST-000")!;
    expect(v).toBeDefined();
    expect(v.sampleReasons).not.toContain("customer_favorite");
    // An upload with the same id as a post marks nothing on the post either.
    const up = planSample(src({ existing: [existing("TEST-001", { origin: "own_upload", excludedAt: SYNCED })] }));
    expect(up.videos.some((x) => x.sourceRef === "TEST-001")).toBe(true);
  });
});

describe("the kind of each video", () => {
  const read = [{ name: "TEST talking", ids: ["TEST-000", "TEST-001"] }, { name: "TEST making of", ids: ["TEST-002"] }];

  it("on a planned row is SOCIA's observation or nothing, never the customer's, whatever kinds they kept", () => {
    for (const keptFormats of [undefined, [], [{ name: "TEST talking" }], [{ name: "TEST talking" }, { name: "TEST making of" }]]) {
      const p = planSample(src({ readFormats: read, keptFormats }));
      expect(p.videos.every((v) => v.formatBasis !== "customer")).toBe(true);
      expect(p.videos.every((v) => (v.format == null) === (v.formatBasis === "unknown"))).toBe(true);
    }
  });

  it("is observed where the read names it, and unknown otherwise", () => {
    const p = planSample(src({ readFormats: read }));
    const by = new Map(p.videos.map((v) => [v.sourceRef, v]));
    expect([by.get("TEST-000")?.format, by.get("TEST-000")?.formatBasis]).toEqual(["TEST talking", "observed"]);
    expect([by.get("TEST-002")?.format, by.get("TEST-002")?.formatBasis]).toEqual(["TEST making of", "observed"]);
    const other = p.videos.find((v) => !["TEST-000", "TEST-001", "TEST-002"].includes(v.sourceRef))!;
    expect([other.format, other.formatBasis]).toEqual([null, "unknown"]);
  });

  it("a kind the person dropped is put on no video once they have kept their kinds", () => {
    const p = planSample(src({ readFormats: read, keptFormats: [{ name: "TEST talking" }] }));
    const v = p.videos.find((x) => x.sourceRef === "TEST-002");
    expect([v?.format, v?.formatBasis]).toEqual([null, "unknown"]);
  });

  it("a kind the customer set on one video by hand brings that kind into the sample's variety, and the row still does not claim it", () => {
    const p = planSample(src({ readFormats: read, existing: [existing("TEST-020", { format: "TEST offer of the week", formatBasis: "customer" })] }));
    // Three kinds now: two from the read, one the customer set.
    expect(p.sample.chosen.find((c) => c.ref === "TEST-020")?.reasons).toContain("format_variety");
    const v = p.videos.find((x) => x.sourceRef === "TEST-020")!;
    expect([v.format, v.formatBasis]).toEqual([null, "unknown"]);
    // A kind on a row that only SOCIA observed is not the customer's and is not carried from the row.
    const stale = planSample(src({ readFormats: read, existing: [existing("TEST-020", { format: "TEST old read", formatBasis: "observed" })] }));
    expect(stale.sample.chosen.find((c) => c.ref === "TEST-020")?.reasons ?? []).not.toContain("format_variety");
    expect(stale.sample.chosen.filter((c) => c.reasons.includes("format_variety"))).toHaveLength(2);
  });

  it("with no read and nothing set by hand, no video is given a kind", () => {
    expect(planSample(src()).videos.every((v) => v.format === null && v.formatBasis === "unknown")).toBe(true);
  });
});
