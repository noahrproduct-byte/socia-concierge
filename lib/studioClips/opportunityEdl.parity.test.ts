// With EDITING_KNOWLEDGE off, what the editing model is sent for a cut is
// byte-identical to before the editing knowledge integration (PR 4 of Phase 2).
// The snapshot file was written by this test run against main 43e49e7c's own
// server.ts, analysis.ts and brief route (no integration), put in place with
// `git show 43e49e7c:<path>`; the test now proves the changed code still sends
// exactly that. @/lib/anthropic is
// mocked: no model is called.

import { describe, it, expect, vi, beforeEach } from "vitest";

const create = vi.fn();
vi.mock("@/lib/anthropic", () => ({ anthropic: { messages: { create: (...a: unknown[]) => create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

import { opportunityEdl } from "./analysis";
import { FIXTURE_ACCT, FIXTURE_BRIEF, FIXTURE_CLIPS, FIXTURE_OPP } from "./opportunityEdl.fixtures";

// These tests pin the model calls a cut made before the director's check (lib/studioClips/storyCheck.ts); its own tests are in editQuality.test.ts.
process.env.STUDIO_STORY_CHECK = "0";
process.env.STUDIO_REQUEST_CHECK = "0";

const answer = () => ({ stop_reason: "end_turn", content: [{ type: "text", text: '{"segments":[]}' }], usage: {} });

describe("the cut's model call with EDITING_KNOWLEDGE off", () => {
  beforeEach(() => { create.mockReset(); create.mockResolvedValue(answer()); });

  it("sends the same params as before the integration, with and without a brief", async () => {
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, null, null, "talking");
    await opportunityEdl(FIXTURE_OPP, FIXTURE_CLIPS, FIXTURE_ACCT, undefined, FIXTURE_BRIEF, null, "talking");
    const params = create.mock.calls.map((c) => c[0]);
    expect(params).toHaveLength(2);
    await expect(JSON.stringify(params, null, 2)).toMatchFileSnapshot("./__snapshots__/opportunityEdl.flag-off.json");
  });
});
