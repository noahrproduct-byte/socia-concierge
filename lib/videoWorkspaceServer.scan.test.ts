// Guards for P27.1 on the research server's own source: the words the model is given never call the customer
// "the owner" (it leaked into what they read), and the Reels read across every brand are not handed to the model
// unfiltered (an unrelated viral Reel was picked as a reference for an app revenue series, 2026-12-01).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(join(__dirname, "videoWorkspaceServer.ts"), "utf8");
const prompts = [...src.matchAll(/const (?:RESEARCH|PLAN)_SYSTEM = `([\s\S]*?)`;/g)].map((m) => m[1]);

describe("Help me make a video, research server", () => {
  it("has both prompts to check", () => expect(prompts).toHaveLength(2));
  it("never calls the customer the owner in what the model is told to write", () => {
    for (const p of prompts) expect(p.replace(/never "the owner"/g, "")).not.toMatch(/\bthe owner\b|\bowner's\b/i);
    expect(src).not.toMatch(/`The owner's idea/);
  });
  it("doesn't hand the model the cross-brand viral pool unfiltered", () => {
    expect(src).not.toMatch(/trendingPool\(/);
  });
});
