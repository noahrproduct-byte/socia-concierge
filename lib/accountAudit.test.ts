// The account audit's prompts, moved out of app/api/analyze-account/route.ts without a change: pinned here.
import { describe, expect, it } from "vitest";
import { AUDIT_SYSTEM, DESCRIBE_SYSTEM, auditPosts, auditUserPrompt, describeUserPrompt, extractionSchema, parseAuditJson, tidyExtracted, type Extracted } from "./accountAudit";
import { NICHES } from "./niches";

describe("the account audit's prompts", () => {
  it("sends the 20 newest posts, each caption cut at 220 characters, with missing counts as null", () => {
    const media = Array.from({ length: 25 }, (_, i) => ({ caption: i === 0 ? "x".repeat(300) : `post ${i}`, media_type: "VIDEO", like_count: i, ...(i === 1 ? {} : { comments_count: 2 }) }));
    const posts = auditPosts(media);
    expect(posts).toHaveLength(20);
    expect(posts[0].caption).toHaveLength(220);
    expect(posts[1]).toEqual({ type: "VIDEO", likes: 1, comments: null, caption: "post 1" });
    expect(auditPosts([{}])[0]).toEqual({ type: undefined, likes: null, comments: null, caption: "" });
  });

  it("writes the account, the bio, the posts and the allowed niches", () => {
    const text = auditUserPrompt({ username: "risebakery", name: null, followers: 2650, media_count: null, account_type: "BUSINESS" }, "", auditPosts([{ caption: "Croissants", media_type: "VIDEO", like_count: 3, comments_count: 1 }]));
    expect(text).toBe(`Instagram account to analyze:
Username: risebakery
Display name: (none)
Bio: (none)
Followers: 2650 · Posts: (unknown) · Type: BUSINESS

Recent posts (newest first):
${JSON.stringify([{ type: "VIDEO", likes: 3, comments: 1, caption: "Croissants" }], null, 1)}

Allowed niches: ${NICHES.join(", ")}`);
    expect(describeUserPrompt("my bakery")).toBe(`What I plan to create content about: my bakery\n\nAllowed niches: ${NICHES.join(", ")}`);
  });

  it("reads the answer and keeps it bounded the way the route does", () => {
    expect(parseAuditJson("```json\n{\"a\":1}\n```")).toEqual({ a: 1 });
    expect(parseAuditJson("Here it is: {\"a\":2} done")).toEqual({ a: 2 });
    expect(parseAuditJson("nothing")).toBeNull();
    const x = tidyExtracted({ confidence: 140.4, signals: ["a", "b", "c", "d", "e", "f", "g"], candidates: [1, 2, 3, 4], highlights: ["a", "b", "c", "d"] } as unknown as Extracted);
    expect([x.confidence, x.signals.length, x.candidates.length, x.highlights.length]).toEqual([100, 6, 3, 3]);
    expect(tidyExtracted({ confidence: "n/a" } as unknown as Extracted).confidence).toBe(0);
  });

  it("keeps both instructions and the answer format", () => {
    expect(AUDIT_SYSTEM).toContain("Judge the niche from RECURRING PATTERNS");
    expect(DESCRIBE_SYSTEM).toContain("candidates must be an empty array");
    expect(extractionSchema.required).toContain("best_format");
    expect(extractionSchema.properties.niche.enum).toBe(NICHES);
  });
});
