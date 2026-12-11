// The links of My editing style's references reach a cut only where the confirmed profile governs; a read that
// cannot be made is none. Nothing real is read: the service client is a stub.

import { describe, expect, it, vi } from "vitest";
import { myStyleLinksFor } from "./referenceVideosServer";

const brand = { ownerId: "u-test", wsId: "aaaaaaaa-1111-4000-8000-000000000001" };

describe("myStyleLinksFor", () => {
  it("reads nothing until the confirmed profile governs, or with no brand", async () => {
    const svc = vi.fn(() => null);
    expect(await myStyleLinksFor(svc, brand, { governs: "legacy" })).toEqual([]);
    expect(await myStyleLinksFor(svc, { ...brand, wsId: null }, { governs: "dna" })).toEqual([]);
    expect(svc).not.toHaveBeenCalled();
  });
  it("a client that cannot be made, or a read that fails, is none", async () => {
    expect(await myStyleLinksFor(() => { throw new Error("TEST no client"); }, brand, { governs: "dna" })).toEqual([]);
    expect(await myStyleLinksFor(() => ({ from: () => { throw new Error("TEST outage"); } }) as never, brand, { governs: "dna" })).toEqual([]);
  });
});
