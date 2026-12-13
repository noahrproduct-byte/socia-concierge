import { describe, it, expect } from "vitest";
import { understandStalled, UNDERSTAND_STALE_MS, UNDERSTAND_HEARTBEAT_MS } from "./understandStale";

const now = Date.parse("2026-12-13T12:00:00Z");
const at = (ago: number) => ({ updatedAt: new Date(now - ago).toISOString() });

describe("understandStalled", () => {
  it("a run writing progress is not stopped", () => {
    expect(understandStalled({ status: "understanding", progress: at(0) }, now)).toBe(false);
    expect(understandStalled({ status: "understanding", progress: at(UNDERSTAND_STALE_MS - 1) }, now)).toBe(false);
  });
  it("progress older than the window means the run stopped", () => {
    expect(understandStalled({ status: "understanding", progress: at(UNDERSTAND_STALE_MS) }, now)).toBe(true);
    expect(understandStalled({ status: "understanding", progress: at(60 * 60_000) }, now)).toBe(true);
  });
  it("missing or unreadable progress is stopped, as the route treats it", () => {
    expect(understandStalled({ status: "understanding", progress: null }, now)).toBe(true);
    expect(understandStalled({ status: "understanding", progress: { updatedAt: "not a date" } }, now)).toBe(true);
  });
  it("only a project being read can be stopped", () => {
    for (const status of ["collecting", "ready", "failed", null]) expect(understandStalled({ status, progress: at(60 * 60_000) }, now)).toBe(false);
  });
  it("a live run's heartbeat lands well inside the window", () => {
    expect(UNDERSTAND_HEARTBEAT_MS * 2).toBeLessThan(UNDERSTAND_STALE_MS);
  });
});
