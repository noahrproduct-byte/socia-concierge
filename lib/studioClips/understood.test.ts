import { describe, expect, it } from "vitest";
import { footageUnderstood } from "./understood";

const card = {} as never;
describe("footage already watched is never analysed or charged again", () => {
  it("a full Understand counts", () => expect(footageUnderstood({ yield: {}, status: "ready", clips: [] })).toBe(true));
  it("Build My Video's copies, every one with its card, count without a yield", () =>
    expect(footageUnderstood({ yield: null, status: "collecting", clips: [{ status: "ready", card }, { status: "ready", card }, { status: "expired", card: null }] })).toBe(true));
  it("one clip without a card, or still uploading, means SOCIA watches first", () => {
    expect(footageUnderstood({ yield: null, status: "collecting", clips: [{ status: "ready", card }, { status: "uploaded", card: null }] })).toBe(false);
    expect(footageUnderstood({ yield: null, status: "collecting", clips: [{ status: "ready", card }, { status: "registered", card: null }] })).toBe(false);
  });
  it("no clips, or understanding under way, is not understood", () => {
    expect(footageUnderstood({ yield: null, status: "collecting", clips: [] })).toBe(false);
    expect(footageUnderstood({ yield: null, status: "understanding", clips: [{ status: "ready", card }] })).toBe(false);
    expect(footageUnderstood(null)).toBe(false);
  });
});
