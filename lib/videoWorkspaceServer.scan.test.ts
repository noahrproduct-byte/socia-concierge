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
  it("doesn't hand the model the cross-brand viral pool unfiltered, directly or through Discover's lists", () => {
    expect(src).not.toMatch(/trendingPool\(/);
    // Discover's Trending page and its Recommended list (which borrows related Reels from every brand) are both the pool.
    const cands = src.slice(src.indexOf("async function candidates("), src.indexOf("const RESEARCH_SYSTEM"));
    expect(cands).not.toMatch(/discover\?\.trending|discover\?\.recommended/);
    expect(cands).toMatch(/reelsToCopy/);
  });
  it("tells the model that only a video that did well against its usual is evidence", () => {
    expect(prompts[0]).toMatch(/never call it successful, proven, viral/);
  });
  it("keeps research off the brand's row", () => {
    expect(src).not.toMatch(/updateWorkspace|brand_detail: next|videoResearch/);
  });
});
