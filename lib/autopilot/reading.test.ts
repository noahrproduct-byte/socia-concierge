import { describe, it, expect } from "vitest";
import { readingSplit, READING_STALE_MS, type ReadState } from "./server";

const now = Date.parse("2026-12-13T02:00:00Z");
const clip = (project_id: string, status = "uploaded", card: unknown = null) => ({ project_id, status, card: card as never });
const st = (status: string, autopilot: string | null, progressAgoMs: number | null): ReadState => ({ status, autopilot, progressAt: progressAgoMs == null ? null : new Date(now - progressAgoMs).toISOString() });

describe("which unread clips are really being read", () => {
  it("counts a run that is writing progress, and Autopilot footage waiting for the job", () => {
    const p = new Map([["run", st("understanding", null, 30_000)], ["queued", st("collecting", "footage", null)]]);
    expect(readingSplit([clip("run"), clip("queued")], p, now)).toEqual({ pending: 2, unread: { count: 0, projects: [] } });
  });
  it("never shows as being read the clips a finished or stopped run left without a card", () => {
    const p = new Map([
      ["done", st("ready", "footage", null)],
      ["stopped", st("understanding", null, READING_STALE_MS + 1)],
      ["studio", st("collecting", null, null)],
      ["failed", st("failed", "footage", null)],
    ]);
    const out = readingSplit([clip("done"), clip("done"), clip("stopped"), clip("studio"), clip("failed")], p, now);
    expect(out.pending).toBe(0);
    expect(out.unread.count).toBe(5);
    expect(out.unread.projects[0]).toEqual({ id: "done", count: 2 });
  });
  it("leaves out clips that have a card or can't be read at all", () => {
    const p = new Map([["x", st("ready", null, null)]]);
    expect(readingSplit([clip("x", "ready", { subject: "s" }), clip("x", "expired"), clip("x", "failed")], p, now).unread.count).toBe(0);
  });
  it("a clip whose upload never finished isn't read by the job", () => {
    const p = new Map([["q", st("collecting", "footage", null)]]);
    expect(readingSplit([clip("q", "registered")], p, now)).toMatchObject({ pending: 0, unread: { count: 1 } });
  });
});

import { readDiscoveryAnswer } from "./discover";
describe("a discovery answer that can't be read is an error, not 'nothing found'", () => {
  it("reads a complete answer", () => {
    expect(readDiscoveryAnswer('```json\n{"opportunities":[]}\n```', "end_turn")).toEqual({ opportunities: [] });
  });
  it("throws on a cut-off, empty or broken answer", () => {
    expect(() => readDiscoveryAnswer('{"opportunities":[{"title":"a"', "max_tokens")).toThrow(/cut off/);
    expect(() => readDiscoveryAnswer("", "end_turn")).toThrow(/no JSON/);
    expect(() => readDiscoveryAnswer("{not json}", "end_turn")).toThrow(/valid JSON/);
  });
});
