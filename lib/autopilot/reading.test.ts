import { describe, it, expect } from "vitest";
import { readingSplit, READING_STALE_MS, QUEUE_MS, UPLOAD_GRACE_MS, type ReadState } from "./server";

const now = Date.parse("2026-12-13T02:00:00Z");
const iso = (agoMs: number) => new Date(now - agoMs).toISOString();
const clip = (project_id: string, status = "uploaded", card: unknown = null, agoMs = 60 * 60_000) => ({ project_id, status, card: card as never, created_at: iso(agoMs) });
const st = (status: string, autopilot: string | null, o: { progressAgo?: number; updatedAgo?: number; error?: string } = {}): ReadState => ({
  status, autopilot, progressAt: o.progressAgo == null ? null : iso(o.progressAgo), updatedAt: iso(o.updatedAgo ?? 60_000), error: o.error ?? null,
});

describe("which unread clips are really being read", () => {
  it("counts a run writing progress, and Autopilot footage within the job's window", () => {
    const p = new Map([["run", st("understanding", null, { progressAgo: 30_000 })], ["queued", st("collecting", "footage", { updatedAgo: 12 * 60_000 })]]);
    expect(readingSplit([clip("run"), clip("queued")], p, now)).toMatchObject({ pending: 2, notUploaded: 0, unread: { count: 0 } });
  });
  it("never says 'reading' forever: footage the job hasn't started within its window is not read", () => {
    const p = new Map([["stuck", st("collecting", "footage", { updatedAgo: QUEUE_MS + 1 })]]);
    expect(readingSplit([clip("stuck")], p, now)).toMatchObject({ pending: 0, unread: { count: 1 } });
  });
  it("clips a finished, stopped or failed run left without a card are not read, with the failure's own words", () => {
    const p = new Map([
      ["done", st("ready", "footage")],
      ["stopped", st("understanding", null, { progressAgo: READING_STALE_MS + 1 })],
      ["studio", st("collecting", null)],
      ["failed", st("failed", "footage", { error: "Not enough credits." })],
    ]);
    const out = readingSplit([clip("done"), clip("done"), clip("stopped"), clip("studio"), clip("failed")], p, now);
    expect(out.pending).toBe(0);
    expect(out.unread.count).toBe(5);
    expect(out.unread.projects[0]).toEqual({ id: "done", count: 2, failed: false, error: null });
    expect(out.unread.projects.find((x) => x.id === "failed")).toEqual({ id: "failed", count: 1, failed: true, error: "Not enough credits." });
  });
  it("a clip whose upload never finished is 'not uploaded', never sent to be read; one still uploading is in nothing", () => {
    const p = new Map([["q", st("collecting", "footage")]]);
    expect(readingSplit([clip("q", "registered", null, UPLOAD_GRACE_MS + 1)], p, now)).toEqual({ pending: 0, notUploaded: 1, unread: { count: 0, projects: [] } });
    expect(readingSplit([clip("q", "registered", null, 60_000)], p, now)).toEqual({ pending: 0, notUploaded: 0, unread: { count: 0, projects: [] } });
  });
  it("leaves out clips that have a card or can't be read at all", () => {
    const p = new Map([["x", st("ready", null)]]);
    expect(readingSplit([clip("x", "ready", { subject: "s" }), clip("x", "expired"), clip("x", "failed")], p, now).unread.count).toBe(0);
  });
});
