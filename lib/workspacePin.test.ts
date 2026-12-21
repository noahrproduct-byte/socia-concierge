// A brand save names the workspace its page was showing, and is refused when the account has moved to another one
// (lib/workspacePin.ts). Before this, a page left open saved into whichever workspace was active.
import { describe, expect, it } from "vitest";
import { PIN_HEADER, pinAllows, pinHeaders, pinOf, workspaceChangedCopy } from "./workspacePin";
import { refuseOtherWorkspace } from "./workspacePinGuard";

const req = (pin?: string) => new Request("https://sociaos.com/api/brand/knowledge", { method: "PUT", headers: pin ? { [PIN_HEADER]: pin } : {} });
const socia = { workspace: { id: "w-socia", name: "Socia" } } as never;

describe("the workspace pin", () => {
  it("is the active workspace's id, or a fixed word for an account with none", () => {
    expect(pinOf({ workspace: { id: "w1" } })).toBe("w1");
    expect(pinOf({ workspace: null })).toBe("none");
  });

  it("allows the same workspace and a request with no pin, and nothing else", () => {
    expect(pinAllows("w1", "w1")).toBe(true);
    expect(pinAllows(null, "w1")).toBe(true);
    expect(pinAllows("", "w1")).toBe(true);
    expect(pinAllows("w2", "w1")).toBe(false);
    expect(pinAllows("none", "w1")).toBe(false);
  });

  it("sends the pin it is given, and nothing when there is none and no page", () => {
    expect(pinHeaders("w1")).toEqual({ [PIN_HEADER]: "w1" });
    expect(pinHeaders(null)).toEqual({});
  });
});

describe("a save from a page that was showing another workspace", () => {
  it("is refused with a 409 that says where the account is now and that nothing was saved", async () => {
    const res = refuseOtherWorkspace(req("w-salvos"), socia);
    expect(res?.status).toBe(409);
    const j = (await res!.json()) as { error: string; code: string };
    expect(j.code).toBe("workspace_changed");
    expect(j.error).toContain("now on Socia");
    expect(j.error).toContain("Nothing was saved");
    // The workspace the page was opened for is never named: a member may not be in it.
    expect(j.error).not.toContain("w-salvos");
  });

  it("goes ahead for the same workspace and for a page from before the pin existed", () => {
    expect(refuseOtherWorkspace(req("w-socia"), socia)).toBeNull();
    expect(refuseOtherWorkspace(req(), socia)).toBeNull();
  });

  it("is refused when the account has no workspace now but the page had one", () => {
    expect(refuseOtherWorkspace(req("w-salvos"), { workspace: null } as never)?.status).toBe(409);
  });

  it("is written in plain words, with no em dash", () => {
    for (const c of [workspaceChangedCopy("Socia"), workspaceChangedCopy(null)]) expect(c).not.toMatch(/[—–]/);
  });
});
