import { describe, expect, it } from "vitest";
import { claimsDone, noticeFor, readChanges } from "./converse";
import type { BrandState } from "./changes";

const brand = (): BrandState => ({ niche: "Bakery", brand_name: "Northside Bakery", goals: null, detail: { growth: { routine: { post_days: 3 } } } });
const now = new Date("2026-12-17T10:00:00Z");

describe("what an answer may say about changes", () => {
  it("catches a reply that says something was done or will hold from now on", () => {
    expect(claimsDone("I've saved that for you.")).toBe(true);
    expect(claimsDone("Your posting days are now updated.")).toBe(true);
    expect(claimsDone("I'll leave promotional videos out from now on.")).toBe(true);
    expect(claimsDone("Here's where we are with the strategy.")).toBe(false);
    // What was agreed earlier is not a claim about this message (seen live, 2026-12-20).
    expect(claimsDone("Local orders and store visits is what we saved as the priority.")).toBe(false);
    expect(claimsDone("That is what you asked for, and I've saved it.")).toBe(true);
  });

  it("says nothing was saved when the reply claims it and nothing was", () => {
    expect(noticeFor("I've saved that.", 0)).toBe("Nothing was saved or changed from this message.");
    expect(noticeFor("I've saved that.", 1)).toBe("Only the changes marked Saved below were saved.");
    expect(noticeFor("Here's the plan.", 0)).toBeNull();
  });

  it("says nothing was saved when a proposed change wasn't saved, whatever the wording", () => {
    // A Member asked; the card says Not saved, and the answer must not read as if it applies.
    expect(noticeFor("Understood, promotional videos stay out.", 0, 1)).toBe("Nothing was saved or changed from this message.");
    expect(noticeFor("Understood.", 1, 1)).toBe("Only the changes marked Saved below were saved.");
  });
});

describe("which changes save at once and which wait for approval", () => {
  it("saves a clear preference in the customer's own words", () => {
    const msg = "I don't like promotional videos";
    const r = readChanges({ changes: [{ field: "dislike", value: "promotional videos", quote: msg, why: "Said so" }] }, brand(), msg, now);
    expect(r.now.map((c) => c.field)).toEqual(["dislike"]);
    expect(r.ask).toEqual([]);
  });

  it("holds a change of course for approval even when asked for plainly", () => {
    const msg = "Focus our content on the morning visit";
    const r = readChanges({ changes: [{ field: "direction", value: "Mornings in the shop", quote: msg, why: "Goal" }] }, brand(), msg, now);
    expect(r.now).toEqual([]);
    expect(r.ask.map((c) => c.field)).toEqual(["direction"]);
  });

  it("holds a change the customer never said, even a small one", () => {
    const msg = "What should we post next week?";
    const r = readChanges({ changes: [{ field: "posts", value: "5", quote: "post five days a week", why: "More reach" }] }, brand(), msg, now);
    expect(r.now).toEqual([]);
    expect(r.ask.map((c) => c.field)).toEqual(["posts"]);
  });

  it("saves posting days only when the number the customer said matches", () => {
    const msg = "Let's post 4 days a week";
    const ok = readChanges({ changes: [{ field: "posts", value: "4", quote: "post 4 days a week", why: "" }] }, brand(), msg, now);
    expect(ok.now.map((c) => c.field)).toEqual(["posts"]);
    const wrong = readChanges({ changes: [{ field: "posts", value: "5", quote: "post 4 days a week", why: "" }] }, brand(), msg, now);
    expect(wrong.now).toEqual([]);
  });

  it("shows nothing for a change that is already so", () => {
    const msg = "Post 3 days a week";
    const r = readChanges({ changes: [{ field: "posts", value: "3", quote: "Post 3 days a week", why: "" }] }, brand(), msg, now);
    expect([...r.now, ...r.ask, ...r.refused]).toEqual([]);
  });
});
