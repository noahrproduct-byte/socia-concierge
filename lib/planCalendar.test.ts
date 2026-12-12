import { describe, expect, it } from "vitest";
import { itemStatus, newMarks, outsideEntries, planLinks, postedConflict } from "./planCalendar";

const item = (day: string, extra: Record<string, unknown> = {}) => ({ id: `it-${day}`, day, title: `${day} video`, hook: "h", concept: "c", ...extra });
const row = (id: string, day: string, status: string, plan = "p1", created = "2026-12-01T10:00:00Z") => ({ id, plan_id: plan, plan_day: day, status, created_at: created, updated_at: created, published_media_id: status === "published" ? "ig1" : null, permalink: null });
const dest = (postId: string, platform: string, status: string, externalPostId: string | null = null) => ({ postId, platform, status, externalPostId, publishedAt: status === "published" ? "2026-12-02T10:00:00Z" : null, permalink: null });
const mark = (extra: Record<string, unknown> = {}) => ({ at: "2026-12-05T10:00:00Z", source: "manual", ...extra });
const plan = (id: string, items: ReturnType<typeof item>[], created = "2026-11-30T09:00:00Z") => ({ id, created_at: created, data: { weeklyPlan: items } });

// Rows are the Calendar: these helpers only read them. Each test checks they are left exactly as they were.
const frozen = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("never publish", () => {
  it("marking a video posted adds a read-only card, never a Calendar entry", () => {
    const rows: ReturnType<typeof row>[] = [];
    const { outside, labelled } = outsideEntries([plan("p1", [item("Monday", { posted: mark() })])], rows as never);
    expect(outside).toHaveLength(1);
    expect(labelled.size).toBe(0);
    expect(rows).toHaveLength(0);
  });

  it("a Calendar draft for a posted video is labelled, not published or changed", () => {
    const rows = [row("d1", "Monday", "draft")];
    const before = frozen(rows);
    const { outside, labelled } = outsideEntries([plan("p1", [item("Monday", { posted: mark() })])], rows as never);
    expect([...labelled]).toEqual(["d1"]);
    expect(outside).toHaveLength(0);
    expect(rows).toEqual(before);
  });
});

describe("never duplicate", () => {
  it("a video SOCIA scheduled or published shows as itself, with no second card", () => {
    for (const status of ["scheduled", "publishing", "published"]) {
      const { outside, labelled } = outsideEntries([plan("p1", [item("Monday", { posted: mark() })])], [row("r", "Monday", status)] as never);
      expect(outside).toHaveLength(0);
      expect(labelled.size).toBe(0);
    }
  });

  it("one linked post shows once even when two planned videos point at it", () => {
    const linked = mark({ source: "platform", platform: "instagram", mediaId: "m1" });
    const { outside } = outsideEntries([plan("p2", [item("Tuesday", { posted: linked })]), plan("p1", [item("Monday", { posted: linked })])], []);
    expect(outside).toHaveLength(1);
  });

  it("a mark already saved is not new in a later save, with or without item ids", () => {
    const stored = [{ day: "Monday", posted: mark() as never }];
    expect(newMarks([{ day: "Monday", posted: mark() as never }], stored)).toHaveLength(0);
    expect(newMarks([{ day: "Monday", posted: mark({ at: "2026-12-06T10:00:00Z" }) as never }], stored)).toHaveLength(1);
  });

  it("a post SOCIA published is linked as SOCIA's, not also as a reported one", () => {
    const [link] = planLinks([plan("p1", [item("Monday", { posted: mark() })])], [row("r", "Monday", "published")] as never);
    expect(link.posts).toEqual([expect.objectContaining({ via: "socia", verified: true, mediaId: "ig1", platform: "instagram" })]);
    expect(link.calendarPostId).toBe("r");
  });
});

describe("never cancel", () => {
  it("Already posted on a video still set to publish is refused, and the entry stays as it was", () => {
    const rows = [row("s1", "Monday", "scheduled")];
    const before = frozen(rows);
    const blocked = postedConflict("p1", [item("Monday", { posted: mark() })], rows as never);
    expect(blocked?.day).toBe("Monday");
    expect(rows).toEqual(before);
  });

  it("a draft, a cancelled entry or another plan's entry doesn't block the mark", () => {
    expect(postedConflict("p1", [item("Monday")], [row("d", "Monday", "draft")] as never)).toBeNull();
    expect(postedConflict("p1", [item("Monday")], [row("c", "Monday", "cancelled")] as never)).toBeNull();
    expect(postedConflict("p1", [item("Monday")], [row("o", "Monday", "scheduled", "p9")] as never)).toBeNull();
  });

  it("a cancelled entry is history: the newer draft is the video's place", () => {
    const rows = [row("c", "Monday", "cancelled", "p1", "2026-12-03T10:00:00Z"), row("d", "Monday", "draft", "p1", "2026-12-01T10:00:00Z")];
    const [link] = planLinks([plan("p1", [item("Monday")])], rows as never);
    expect(link.calendarPostId).toBe("d");
  });
});

describe("one status", () => {
  it("reads the same from the plan and the Calendar", () => {
    expect(itemStatus("p1", item("Monday"), [row("d", "Monday", "draft")] as never)).toBe("Planned");
    expect(itemStatus("p1", item("Monday", { decision: { status: "approved", at: "x" } }), [row("d", "Monday", "draft")] as never)).toBe("Planned");
    expect(itemStatus("p1", item("Monday"), [row("s", "Monday", "scheduled")] as never)).toBe("Scheduled");
    expect(itemStatus("p1", item("Monday"), [row("s", "Monday", "published")] as never)).toBe("Posted");
    expect(itemStatus("p1", item("Monday", { autopilot: { project: "proj", at: "x" } }), [])).toBe("Editing");
    expect(itemStatus("p1", item("Monday", { made: { step: "edited", at: "x" } }), [])).toBe("Ready to post");
  });

  it("the link record names the project and who made it", () => {
    const links = planLinks([plan("p1", [item("Monday", { footage: "own" }), item("Tuesday", { autopilot: { project: "ap", at: "x" } }), item("Wednesday", { posted: mark({ url: "https://www.instagram.com/reel/x/" }) })])], []);
    expect(links.map((l) => l.project)).toEqual([{ id: "own", by: "person" }, { id: "ap", by: "autopilot" }, null]);
    expect(links[2].posts).toEqual([expect.objectContaining({ via: "reported", verified: false })]);
    expect(links[0].brief).toEqual({ hook: "h", concept: "c", direction: null });
  });
});

describe("every platform, same as the Planner", () => {
  it("a post sent to YouTube only links the YouTube post", () => {
    const [link] = planLinks([plan("p1", [item("Monday")])], [{ ...row("r", "Monday", "published"), published_media_id: null }] as never, [dest("r", "youtube", "published", "yt1")] as never);
    expect(link.posts).toEqual([expect.objectContaining({ platform: "youtube", mediaId: "yt1", via: "socia", verified: true })]);
    expect(link.status).toBe("Posted");
  });

  it("out on Instagram, failed on YouTube: posted, like the Planner says, and the outside card isn't added", () => {
    const rows = [{ ...row("r", "Monday", "failed"), published_media_id: "ig1" }];
    const dests = [dest("r", "instagram", "published", "ig1"), dest("r", "youtube", "failed")];
    const [link] = planLinks([plan("p1", [item("Monday")])], rows as never, dests as never);
    expect(link.status).toBe("Posted");
    expect(link.posts.map((p) => p.platform)).toEqual(["instagram"]);
    expect(itemStatus("p1", item("Monday"), rows as never, dests as never)).toBe("Posted");
    const { outside, labelled } = outsideEntries([plan("p1", [item("Monday", { posted: mark() })])], rows as never, dests as never);
    expect(outside).toHaveLength(0);
    expect(labelled.size).toBe(0);
  });
});

