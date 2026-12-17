import { describe, expect, it } from "vitest";
import { mondayFor, routeOf } from "./route";

describe("where a message goes", () => {
  it.each([
    ["Give me my content plan for next week.", "next"], ["Make a content plan", null], ["Plan next week", "next"],
    ["Can you build our weekly plan for this week?", "this"], ["Create a plan for next week", "next"], ["I need a content plan for next week", "next"],
  ])("%s starts a plan", (t, week) => expect(routeOf(t)).toEqual({ to: "plan", week }));

  it.each([
    "What's our strategy so far?", "What should we post next week?", "Why aren't our videos performing?", "I don't like these promotional videos.",
    "Can we change our content direction?", "Let's post more frequently.", "Make our content more cinematic.", "Stop recommending talking-head videos.",
    "Reduce promotional content.", "What's the content plan so far?", "I don't want a content plan for next week", "Make our videos more cinematic",
    "How is our content plan going?", "We want more local customers", "Our tone should be warmer", "Post more often",
  ])("%s is a conversation", (t) => {
    expect(routeOf(t)).toEqual({ to: "manager" });
    expect(routeOf(t, { hasWork: true })).toEqual({ to: "manager" });
  });

  it.each(["Write me a script for a Reel about our new menu", "Give me 5 hooks for the launch", "Write a caption for this", "Schedule these posts for tomorrow"])(
    "%s goes to the writer", (t) => expect(routeOf(t)).toEqual({ to: "ask" }));

  it("continues a written piece only when the words point at it", () => {
    expect(routeOf("Make it shorter", { hasWork: true })).toEqual({ to: "ask" });
    expect(routeOf("Change the hook", { hasWork: true })).toEqual({ to: "ask" });
    expect(routeOf("Why is this better?", { hasWork: true })).toEqual({ to: "manager" });
  });
});

describe("the week asked for", () => {
  it("is the next Monday for next week, whatever the day", () => {
    expect(mondayFor("next", "2026-12-14")).toBe("2026-12-21"); // Monday
    expect(mondayFor("next", "2026-12-16")).toBe("2026-12-21"); // Wednesday
    expect(mondayFor("next", "2026-12-20")).toBe("2026-12-21"); // Sunday
  });
  it("is this Monday for this week until Wednesday, then the Planner's own rule", () => {
    expect(mondayFor("this", "2026-12-16")).toBe("2026-12-14");
    expect(mondayFor("this", "2026-12-17")).toBeNull();
    expect(mondayFor(null, "2026-12-16")).toBeNull();
    expect(mondayFor("next", "nonsense")).toBeNull();
  });
});
