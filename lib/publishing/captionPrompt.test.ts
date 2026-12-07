// Generate Caption's prompt, moved out of app/api/publishing/caption/route.ts without a change, and the second half
// of buildCaptionContext (captionContextFrom), now callable from fixed sources: pinned here.
import { describe, expect, it } from "vitest";
import { CAPTION_SYSTEM, PLATFORM_NOTES, captionPromptText, captionSchema, type CaptionPromptInput } from "./captionPrompt";
import { captionContextFrom, type CaptionSources } from "./captionContext";
import { hashtagMax } from "./captionRules";

const base: CaptionPromptInput = {
  action: "generate", kind: "video", count: 1, duration: 18, frames: 0, times: [], images: 0, transcript: null, audio: "",
  perPlatform: false, targets: ["all"], everyPlatform: ["instagram"], current: [], understanding: "", purpose: "", ctaGoal: "", factsPrompt: "FACTS",
};

describe("the caption prompt", () => {
  it("describes the media the way the route did", () => {
    expect(captionPromptText(base).mediaSection).toBe("# The post's media\nA 18-second video. SOCIA couldn't sample its frames in this browser.\nNo transcript: either no speech or it couldn't be transcribed.");
    expect(captionPromptText({ ...base, frames: 2, times: [0.5, 3], transcript: "hi", audio: "Speech" }).mediaSection).toBe(
      "# The post's media\nA 18-second video. The images are 2 frames sampled at 0.5s, 3.0s.\nWhat is said in the video (automatic transcript of its own audio):\n\"\"\"hi\"\"\"\nMeasured sound: Speech",
    );
    expect(captionPromptText({ ...base, kind: "carousel", count: 4, images: 4 }).mediaSection).toBe("# The post's media\nA 4-image carousel. The images are the post's images in order.");
    expect(captionPromptText({ ...base, kind: "none" }).mediaSection).toBe("# The post's media\nNo media has been added yet.");
  });

  it("puts the media, the facts and the task in order; one caption for all, with the hashtag cap", () => {
    const { text, mediaSection } = captionPromptText(base);
    expect(text.startsWith(`${mediaSection}\n\nFACTS\n\n# Task\nWrite one caption (target "all") that is posted unchanged to Instagram. Use at most ${hashtagMax(["instagram"])} hashtags.\n- ${PLATFORM_NOTES.instagram}\nFirst fill "understanding"`)).toBe(true);
  });

  it("a refinement repeats what was understood and the current caption", () => {
    const { text } = captionPromptText({ ...base, action: "shorten", current: [{ target: "all", hook: "h", body: "b", cta: "c", hashtags: ["x"] }], understanding: "U", purpose: "" });
    expect(text).toContain("What SOCIA understood about the post: U\nIts purpose: (not given)\n\n# The current caption (JSON)\n[{\"target\":\"all\",\"hook\":\"h\",\"body\":\"b\",\"cta\":\"c\",\"hashtags\":[\"x\"]}]\n\n# Task\nMake each caption about half as long.");
  });

  it("one caption per platform names each platform's notes; the format lists the targets", () => {
    const { text } = captionPromptText({ ...base, perPlatform: true, targets: ["instagram", "youtube"], everyPlatform: ["instagram", "youtube"] });
    expect(text).toContain(`# Task\nWrite one caption for each of: Instagram, YouTube.\n- ${PLATFORM_NOTES.instagram}\n- ${PLATFORM_NOTES.youtube}`);
    expect(captionSchema(["instagram", "youtube"]).properties.captions.items.properties.target.enum).toEqual(["instagram", "youtube"]);
    expect(CAPTION_SYSTEM).toContain("Hard rules:");
  });
});

describe("captionContextFrom", () => {
  it("builds the brand, the posting account and the user's notes from what was read", () => {
    const src = {
      bits: {
        profile: { niche: "Italian restaurant", brand_name: "Salvo's", goals: null, platforms: null, account_connected: true, brand_detail: { voice: "Casual", location: "Brentwood, TN" } },
        workspaces: [], igByWs: new Map(), others: [],
        current: { id: "current", name: "Salvo's", brandName: "Salvo's", location: "Brentwood, TN", igUsername: "salvos" },
      },
      accounts: [{ platform: "instagram", accountId: "ig1", label: "Salvo's", handle: "salvos" }],
      known: [], plan: null, build: null, snap: null, tt: null, fb: null,
    } as unknown as CaptionSources;
    const ctx = captionContextFrom(src, { postId: null, destinations: [{ platform: "instagram", accountId: "ig1" }], draft: "", notes: "Open late Friday", collaborators: [], userTags: [], planId: null, planDay: null, transcript: null, location: null, studio: null }, null);
    expect(ctx.prompt).toContain("# The brand (saved by the user in SOCIA)\nBrand name: Salvo's\nNiche / what the business is: Italian restaurant");
    expect(ctx.prompt).toContain("# Posting to\n- Instagram: @salvos");
    expect(ctx.prompt).toContain("# What the user told SOCIA about this post (facts you may use)\n\"\"\"Open late Friday\"\"\"");
    expect(ctx.handles).toContain("salvos");
    expect(ctx.corpus).toContain("Open late Friday");
  });
});
