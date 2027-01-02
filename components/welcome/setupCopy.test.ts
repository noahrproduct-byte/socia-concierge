import { describe, expect, it } from "vitest";
import { allDone, endCopy, lift, settled, stateText, type SetupData, type SetupStep, type SetupStepId } from "./setupCopy";

const IDS: SetupStepId[] = ["presence", "brand", "content", "trends", "preferences", "manager", "workspace"];
const make = (states: Partial<Record<SetupStepId, Partial<SetupStep>>>, base: SetupStep["state"] = "done"): SetupData => {
  const steps = IDS.map((id) => ({ id, state: base, detail: null, reason: null, progress: null, ...states[id] }) as SetupStep);
  return { name: "Salvo's Pizza", steps, ready: !steps.some((s) => s.state === "running" || s.state === "waiting") };
};

describe("the welcome's words and light", () => {
  it("is ready, fully lit, only when every step is done", () => {
    const d = make({});
    expect(allDone(d)).toBe(true);
    expect(lift(d)).toBe(1);
    expect(endCopy(d).title).toBe("Your SOCIA is ready.");
  });

  it("never calls a settled setup with unfinished steps ready, and lights only what finished", () => {
    const d = make({ trends: { state: "none", detail: "The research stopped before it finished" }, manager: { state: "none", detail: "This month's AI is used up" } });
    expect(settled(d)).toBe(true);
    expect(allDone(d)).toBe(false);
    expect(lift(d)).toBeCloseTo(5 / 7);
    expect(endCopy(d)).toEqual({ title: "Your SOCIA is ready to use.", line: "Not finished yet: your niche research and your Manager's first note." });
  });

  it("promises only running work, never what comes next", () => {
    const d = make({ trends: { state: "running" }, workspace: { state: "waiting", detail: "Waiting for your posts to be read" } });
    expect(endCopy(d)).toEqual({ title: "Your SOCIA is nearly ready.", line: "Still working on your niche research. It carries on while you look around." });
    const waitingOnly = make({ preferences: { state: "waiting", detail: "Waiting for your posts to be read" } });
    expect(endCopy(waitingOnly)).toEqual({ title: "Your SOCIA is ready to use.", line: "Not finished yet: your content preferences." });
    expect(stateText(waitingOnly.steps.find((s) => s.id === "preferences")!)).toBe("Waiting for your posts to be read");
    expect(stateText({ id: "brand", state: "waiting", detail: null, progress: null })).toBe("Waiting");
  });

  it("asks to connect an account only when none is connected", () => {
    const none = make({ presence: { state: "none", reason: "no_account", detail: "No account connected yet" }, content: { state: "none" } });
    expect(endCopy(none).line).toContain("Connect an Instagram");
    const unread = make({ presence: { state: "none", reason: "not_read", detail: "Not read yet" } });
    expect(endCopy(unread).line).not.toContain("Connect");
    expect(endCopy(unread).line).toBe("Not finished yet: syncing your accounts.");
  });

  it("says a plan waiting on the person is theirs to look at, not unfinished work", () => {
    const d = make({ workspace: { state: "none", reason: "your_turn", detail: "Your plan is waiting for you" } });
    expect(endCopy(d)).toEqual({ title: "Your SOCIA is ready to use.", line: "Your weekly plan is waiting for you." });
    const both = make({ workspace: { state: "none", reason: "your_turn" }, manager: { state: "none" } });
    expect(endCopy(both).line).toBe("Your weekly plan is waiting for you. Not finished yet: your Manager's first note.");
  });

  it("says why for an account SOCIA can't read posts from", () => {
    const tiktok = make({ content: { state: "none", reason: "unsupported_platform", detail: "SOCIA reads Instagram and YouTube posts for this" }, preferences: { state: "none" } });
    expect(endCopy(tiktok).line).toContain("Instagram and YouTube");
    expect(endCopy(tiktok).title).toBe("Your SOCIA is ready to use.");
  });

  it("is honest when the setup couldn't be read", () => {
    expect(endCopy(null)).toEqual({ title: "Welcome to SOCIA.", line: "SOCIA couldn't check your setup just now. Your account is ready to use." });
    expect(lift(null)).toBe(0);
    expect(settled(null)).toBe(false);
  });

  it("names the scan's count and never shows zero for an unknown count", () => {
    expect(stateText({ id: "trends", state: "running", detail: null, progress: { done: 8, total: 24 } })).toBe("8 of 24 Reels studied");
    expect(stateText({ id: "trends", state: "running", detail: null, progress: null })).toBe("Working");
    expect(stateText({ id: "trends", state: "running", detail: null, progress: { done: 0, total: 0 } })).toBe("Working");
    expect(stateText({ id: "manager", state: "none", detail: "Your brand's owner starts this", progress: null })).toBe("Your brand's owner starts this");
  });
});
