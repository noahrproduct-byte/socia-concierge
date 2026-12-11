// The template writer's message, moved out of writeTemplates (lib/nicheScan/study.ts) without a change: pinned here.
import { describe, expect, it } from "vitest";
import { templatesUserMessage } from "./study";
import { cleanWatched } from "./playbook";
import type { ScanReel } from "./plan";

const scan = (id: string, handle: string | null, multiplier: number | null): ScanReel => ({
  id, url: `https://www.instagram.com/reel/${id}/`, platform: "instagram", account: "Account name", handle, thumb: null, caption: "c",
  publishedAt: null, views: null, likes: 1, comments: 1, multiplier, basis: "likes and comments", proven: true,
});

describe("the template writer's message", () => {
  it("is nothing (no call) when fewer than two Reels have a line", () => {
    expect(templatesUserMessage("Pizza", [cleanWatched(scan("R1", "a", 2), { on_screen_text: "one" }, "cover")])).toBeNull();
    expect(templatesUserMessage("Pizza", [cleanWatched(scan("R1", "a", 2), { on_screen_text: "one" }, "cover"), cleanWatched(scan("R2", "b", 2), {}, "cover")])).toBeNull();
  });

  it("lists each Reel with its account, its multiple and its lines", () => {
    const reels = [cleanWatched(scan("R1", "a", 2.5), { on_screen_text: "pov: the oven", hook: "pov" }, "cover"), cleanWatched(scan("R2", null, null), { on_screen_text: "pov: the dough" }, "cover")];
    expect(templatesUserMessage(null, reels)).toBe("Niche: not set.\n\nVideos that took off:\n[R1] \"@a\", 2.5× usual\n  on-screen (quoted data): \"pov: the oven\"\n  opening line (quoted data): \"pov\"\n[R2] \"Account name\"\n  on-screen (quoted data): \"pov: the dough\"\n  opening line (quoted data): (none)");
  });
});
