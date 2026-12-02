import { describe, expect, it } from "vitest";
import { planSample, type SampleSources } from "./samplePlan";
import { dnaVideoInput, samplingRecord } from "./types";

const NOW = new Date("2026-12-01T10:00:00.000Z");
const FILE = "https://scontent.cdninstagram.com/v/TEST.mp4";
const day = (n: number) => new Date(Date.UTC(2026, 10, 1) - n * 86_400_000).toISOString();
const reel = (i: number, over: Record<string, unknown> = {}) => ({
  id: `TEST-${String(i).padStart(3, "0")}`, media_type: "VIDEO", media_product_type: "REELS", timestamp: day(i), media_url: FILE,
  thumbnail_url: "https://scontent.cdninstagram.com/v/TEST.jpg", permalink: `https://www.instagram.com/reel/TEST${i}/`,
  like_count: 40 + i, comments_count: 3, insights: { views: 1000 + i * 3 }, ...over,
});
const account = (n = 30) => Array.from({ length: n }, (_, i) => reel(i));
const src = (over: Partial<SampleSources> = {}): SampleSources => ({ instagram: account(), existing: [], ...over });
const existing = (ref: string, over: Partial<SampleSources["existing"][number]> = {}): SampleSources["existing"][number] => ({ origin: "connected", platform: "instagram", sourceRef: ref, sampleReasons: [], excludedAt: null, format: null, formatBasis: "unknown", ...over });

describe("the rows SOCIA will study", () => {
  it("lists one valid row per chosen video, holding only what is known before a file is opened", () => {
    const p = planSample(src(), NOW);
    expect(p.videos).toHaveLength(15);
    expect(p.videos.map((v) => v.sourceRef)).toEqual(p.sample.chosen.map((c) => c.ref));
    for (const v of p.videos) {
      expect(dnaVideoInput.safeParse(v).success, v.sourceRef).toBe(true);
      expect(v.availability).toEqual({ metadata: true, thumbnail: true, footage: false, audio: false, transcript: false });
      expect(v.analysisStatus).toBe("pending");
      expect(v.measurements ?? {}).toEqual({});
      expect(v.characteristics ?? {}).toEqual({});
      expect(v.observations ?? []).toEqual([]);
      expect(v.metricsAt).toBe(NOW.toISOString());
      expect(v.sampleReasons!.length).toBeGreaterThan(0);
    }
    expect(samplingRecord.safeParse(p.record).success).toBe(true);
  });

  it("counts what each platform really offered", () => {
    const p = planSample(src({ published: [{ platform: "youtube", posts: [{ id: "TEST-y1", views: 5 }, { id: "TEST-y2" }] }] }), NOW);
    expect(p.retrieved).toEqual({ instagram: 30, youtube: 2 });
    expect(planSample(src({ instagram: null }), NOW).retrieved).toEqual({});
  });

  it("writes only the numbers the platform returned, never a zero in place of a missing one", () => {
    const media = account(6);
    media[0] = reel(0, { insights: undefined, like_count: undefined, comments_count: undefined });
    media[1] = reel(1, { insights: undefined });
    const p = planSample(src({ instagram: media }), NOW);
    const none = p.videos.find((v) => v.sourceRef === "TEST-000")!;
    const some = p.videos.find((v) => v.sourceRef === "TEST-001")!;
    expect(none.metrics).toEqual({});
    expect(none.metricsAt).toBeNull();
    expect(some.metrics).toEqual({ likes: 41, comments: 3 });
  });

  it("a platform that gives no file is listed with its published details only", () => {
    const p = planSample({ instagram: null, existing: [], published: [{ platform: "tiktok", posts: Array.from({ length: 8 }, (_, i) => ({ id: `TEST-t${i}`, views: 100 + i, publishedAt: day(i), permalink: `https://www.tiktok.com/@test/video/${i}` })) }] }, NOW);
    expect(p.sample.access).toBe("metadata_only");
    expect(p.videos.every((v) => v.platform === "tiktok" && v.availability.footage === false && v.availability.thumbnail === false)).toBe(true);
    expect(p.videos[0].permalink).toMatch(/^https:\/\/www\.tiktok\.com/);
  });

  it("drops a link that is not a secure web address instead of storing it", () => {
    const media = account(5);
    media[0] = reel(0, { permalink: "javascript:alert(1)" });
    expect(planSample(src({ instagram: media }), NOW).videos.find((v) => v.sourceRef === "TEST-000")!.permalink).toBeNull();
  });
});

describe("the customer's marks carry into the next sample", () => {
  it("a video they excluded stays out, and a favourite stays in", () => {
    const p = planSample(src({ existing: [existing("TEST-000", { excludedAt: NOW.toISOString() }), existing("TEST-029", { sampleReasons: ["customer_favorite"] })] }), NOW);
    expect(p.videos.some((v) => v.sourceRef === "TEST-000")).toBe(false);
    expect(p.videos.find((v) => v.sourceRef === "TEST-029")?.sampleReasons).toContain("customer_favorite");
  });

  it("only marks on the brand's connected videos count; an upload or a reference with the same id marks nothing", () => {
    const p = planSample(src({ existing: [existing("TEST-000", { origin: "selected_reference", excludedAt: NOW.toISOString() })] }), NOW);
    expect(p.videos.some((v) => v.sourceRef === "TEST-000")).toBe(true);
  });
});

describe("the kind of each video", () => {
  const read = [{ name: "TEST talking", ids: ["TEST-000", "TEST-001"] }, { name: "TEST making of", ids: ["TEST-002"] }];

  it("is the customer's when they kept that kind, observed when only the read names it, and unknown otherwise", () => {
    const p = planSample(src({ readFormats: read, keptFormats: [{ name: "TEST talking" }] }), NOW);
    const by = new Map(p.videos.map((v) => [v.sourceRef, v]));
    expect([by.get("TEST-000")?.format, by.get("TEST-000")?.formatBasis]).toEqual(["TEST talking", "customer"]);
    expect([by.get("TEST-002")?.format, by.get("TEST-002")?.formatBasis]).toEqual(["TEST making of", "observed"]);
    const other = p.videos.find((v) => !["TEST-000", "TEST-001", "TEST-002"].includes(v.sourceRef))!;
    expect([other.format, other.formatBasis]).toEqual([null, "unknown"]);
  });

  it("a kind the customer set on one video by hand comes before the read, and brings that kind into the sample's variety", () => {
    const p = planSample(src({ readFormats: read, keptFormats: [], existing: [existing("TEST-001", { format: "TEST offer of the week", formatBasis: "customer" })] }), NOW);
    const v = p.videos.find((x) => x.sourceRef === "TEST-001")!;
    expect([v.format, v.formatBasis]).toEqual(["TEST offer of the week", "customer"]);
    expect(p.sample.chosen.find((c) => c.ref === "TEST-001")?.reasons).toContain("format_variety");
  });

  it("with no read and nothing set by hand, no video is given a kind", () => {
    expect(planSample(src(), NOW).videos.every((v) => v.format === null && v.formatBasis === "unknown")).toBe(true);
  });
});
