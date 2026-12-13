import { describe, it, expect } from "vitest";
import { readDiscoveryAnswer, DiscoveryCutOff } from "./discover";
import { cleanMemory } from "./types";

describe("a discovery answer that can't be read is never 'nothing found'", () => {
  it("reads a complete answer", () => {
    expect(readDiscoveryAnswer('```json\n{"opportunities":[]}\n```', "end_turn")).toEqual({ opportunities: [] });
  });
  it("a cut-off answer is its own error (recorded, not retried); an empty or broken one is retried", () => {
    expect(() => readDiscoveryAnswer('{"opportunities":[{"title":"a"', "max_tokens")).toThrow(DiscoveryCutOff);
    expect(() => readDiscoveryAnswer("", "end_turn")).toThrow(/no JSON/);
    expect(() => readDiscoveryAnswer("{not json}", "end_turn")).toThrow(/valid JSON/);
    try { readDiscoveryAnswer("", "end_turn"); } catch (e) { expect(e).not.toBeInstanceOf(DiscoveryCutOff); }
  });
  it("the unfinished look survives a memory round trip and nothing else is taken for one", () => {
    expect(cleanMemory({ lookIssue: { at: "2026-12-13T02:00:00.000Z", kind: "cut_off" } }).lookIssue).toEqual({ at: "2026-12-13T02:00:00.000Z", kind: "cut_off" });
    expect(cleanMemory({ lookIssue: { at: "x", kind: "cut_off" } }).lookIssue).toBeNull();
    expect(cleanMemory({ lookIssue: { at: "2026-12-13T02:00:00.000Z", kind: "other" } }).lookIssue).toBeNull();
  });
});
