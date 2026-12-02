// Guards for P27.1 on the research server's own source: the words the model is given never call the customer
// "the owner" (it leaked into what they read), and the Reels read across every brand are not handed to the model
// unfiltered (an unrelated viral Reel was picked as a reference for an app revenue series, 2026-12-01).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = readFileSync(join(__dirname, "videoWorkspaceServer.ts"), "utf8");
const prompts = [...src.matchAll(/const (?:UNDERSTAND|RESEARCH|DETAILS|PLAN)_SYSTEM = `([\s\S]*?)`;/g)].map((m) => m[1]);
const researchPrompt = /const RESEARCH_SYSTEM = `([\s\S]*?)`;/.exec(src)![1];

describe("Help me make a video, research server", () => {
  it("has every prompt to check", () => expect(prompts).toHaveLength(4));
  it("never calls the customer the owner in what the model is told to write", () => {
    for (const p of prompts) expect(p.replace(/never "the owner"/g, "")).not.toMatch(/\bthe owner\b|\bowner's\b/i);
    expect(src).not.toMatch(/`The owner's idea/);
  });
  it("hands the model the cross-brand pool only filtered by the idea's own words, never Discover's cross-brand lists", () => {
    const cands = src.slice(src.indexOf("async function candidates("), src.indexOf("const RESEARCH_SYSTEM"));
    expect(cands).toMatch(/poolForIdea\(pool\.filter\([\s\S]*?\), read\.keywords\)/);
    // Another business's Reel is only ever an inspiration.
    expect(src).toMatch(/c\.source === POOL_SOURCE \? "inspiration"/);
    expect(cands).not.toMatch(/\.\.\.pool\b|discover\?\.trending|discover\?\.recommended/);
    expect(cands).toMatch(/reelsToCopy/);
  });
  it("lets a video from another field in only as inspiration for a named technique, and ranks relevance before performance", () => {
    expect(researchPrompt).toMatch(/Relevance comes before performance/);
    expect(researchPrompt).toMatch(/only as "inspiration" for one technique you name/);
    expect(researchPrompt).toMatch(/Never pick a video just because it did well/);
  });
  it("caps what this feature may take of the shared YouTube and Instagram quotas", () => {
    expect(src).toMatch(/rateHit\(all, window, allMax\)/);
    expect(src).toMatch(/"global:vw_youtube", YT_ALL_DAY, 86400/);
    expect(src).toMatch(/"global:vw_instagram", IG_ALL_HOUR, 3600/);
  });
  it("only claims lessons the captions, titles and numbers can show", () => {
    expect(researchPrompt).toMatch(/never about footage, editing or sound, which you haven't seen/);
  });
  it("lets a What did well lesson stand only on videos that did well", () => {
    expect(src).toMatch(/l\.area !== "results" \|\| l\.refKeys\.length >= RESULTS_FROM/);
    expect(src).toMatch(/provenRef\(r\)/);
  });
  it("never lets the three timelines share one formula", () => {
    expect(researchPrompt).toMatch(/never the same parts in the same order for all three, and never a fixed formula/);
  });
  it("tells the model that only a video that did well against its usual is evidence", () => {
    expect(researchPrompt).toMatch(/never call it successful, proven, viral/);
  });
  it("keeps research off the brand's row", () => {
    expect(src).not.toMatch(/updateWorkspace|brand_detail: next|videoResearch/);
  });
});
