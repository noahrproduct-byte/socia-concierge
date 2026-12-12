// The video idea writer's message, moved out of lib/ideas/server.ts (writeIdeas) without a change: pinned here.
import { describe, expect, it } from "vitest";
import { IDEAS_SYSTEM, STYLE_NOTE, ideasUserMessage } from "./prompt";
import type { Evidence } from "@/lib/planEvidence";

const evidence = (over: Partial<Evidence> = {}): Evidence => ({
  postsBlock: "", competitorsBlock: "", outcomesBlock: "", formatsBlock: "", decisionsBlock: "", experimentsBlock: "", trendsBlock: "",
  used: { posts: 0, competitors: 0, winning: 0, windows: false, followers: null }, ...over,
});

describe("the video idea writer's message", () => {
  it("with no evidence says there are no synced posts", () => {
    expect(ideasUserMessage({ niche: "Bakery", goals: null, brand_detail: null }, null, ["face"], null)).toBe(
      "Account: Bakery.\n\n# What SOCIA holds about this account\nNo synced posts yet.\n\n# Task\nWrite 5 video ideas in these styles, spread across them: face to camera (the person talks to the camera).",
    );
  });

  it("puts the account line, the evidence blocks in order and the task, with the person's topic", () => {
    const msg = ideasUserMessage(
      { niche: "Bakery", goals: "More mornings", brand_detail: { location: "Nashville" } },
      evidence({ postsBlock: "POSTS", provenBlock: "PROVEN", formatsBlock: "FORMATS", trendsBlock: "TRENDS", decisionsBlock: "DECISIONS", outcomesBlock: "OUTCOMES" }),
      ["in_person", "animation"], "the 4am bake",
    );
    expect(msg.startsWith("Account: Bakery, Nashville; goal: More mornings.\n")).toBe(true);
    expect(msg).toContain("Location / market: Nashville");
    expect(msg).toContain("# What SOCIA holds about this account\nPOSTS\n\nProven Reels in the niche (build on these):\nPROVEN\n\nFORMATS\n\nTrending in the niche now:\nTRENDS\n\nDECISIONS\n\nOUTCOMES\n\n# Task\n");
    expect(msg.endsWith(`spread across them: ${STYLE_NOTE.in_person}; ${STYLE_NOTE.animation}.\nThe person wants them to be about: the 4am bake`)).toBe(true);
  });

  it("keeps the writer's rules, the filming direction rule among them", () => {
    expect(IDEAS_SYSTEM).toContain("You are SOCIA's creative director");
    expect(IDEAS_SYSTEM).toContain("Plain text everywhere, no markdown, no em dashes.");
  });
});
