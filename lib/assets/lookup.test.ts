import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearAssetCache, customerLibrarySource, lookupAsset, DEFAULT_SOURCES } from "./lookup";
import { flagEmoji, flagFor } from "./flags";

beforeEach(() => clearAssetCache());

describe("asset lookup", () => {
  it("finds SOCIA's own sound with its provenance and rights", async () => {
    const a = await lookupAsset({ kind: "sfx", text: "a subtle whoosh when the logo comes in" });
    expect(a?.id).toBe("swish");
    expect(a?.provenance).toMatchObject({ source: "socia-sfx", rights: "free", needsConfirmation: false });
  });

  it("says nothing was found instead of substituting", async () => {
    expect(await lookupAsset({ kind: "sfx", text: "a dog barking" })).toBeNull();
    expect(await lookupAsset({ kind: "flag", text: "Atlantis" })).toBeNull();
    expect(await lookupAsset({ kind: "icon", text: "xyzzy" })).toBeNull();
    expect(await lookupAsset({ kind: "sfx", text: "   " })).toBeNull();
  });

  it("draws flags from the ISO code with no image copied", async () => {
    expect(flagEmoji("fr")).toBe("🇫🇷");
    expect(flagFor("the flag of Japan")?.code).toBe("JP");
    expect(flagFor("de")?.emoji).toBe("🇩🇪");
    expect(flagFor("zz")).toBeNull();
    const a = await lookupAsset({ kind: "flag", text: "Brazil" });
    expect(a?.ref.emoji).toBe("🇧🇷");
    expect(a?.provenance.rights).toBe("free");
  });

  it("marks a company's mark as reference-only and needing confirmation, and rejects non-domains", async () => {
    const a = await lookupAsset({ kind: "logo", text: "https://www.Notion.so/product" });
    expect(a?.id).toBe("notion.so");
    expect(a?.provenance).toMatchObject({ rights: "reference", needsConfirmation: true });
    expect(await lookupAsset({ kind: "logo", text: "not a domain" })).toBeNull();
  });

  it("picks an icon by the words on a card", async () => {
    expect((await lookupAsset({ kind: "icon", text: "money" }))?.id).toBe("money");
  });

  it("looks in the customer's library first and caches the answer so one query is read once", async () => {
    const load = vi.fn(async () => [{ id: "clip-1", label: "Espresso pour", tags: ["coffee", "espresso", "pour"] }, { id: "clip-2", label: "Storefront", tags: ["shop"] }]);
    const sources = [customerLibrarySource(load), ...DEFAULT_SOURCES];
    const a = await lookupAsset({ kind: "customer-media", text: "espresso pour" }, { sources, cacheKey: "ws1" });
    expect(a).toMatchObject({ id: "clip-1", provenance: { rights: "customer-owned" } });
    await lookupAsset({ kind: "customer-media", text: "Espresso Pour" }, { sources, cacheKey: "ws1" });
    expect(load).toHaveBeenCalledTimes(1);
    // another workspace is its own cache and its own data
    await lookupAsset({ kind: "customer-media", text: "espresso pour" }, { sources, cacheKey: "ws2" });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not accept a weak library match, and a failing source does not break the lookup", async () => {
    const weak = customerLibrarySource(async () => [{ id: "c", label: "Storefront", tags: ["shop"] }]);
    expect(await lookupAsset({ kind: "customer-media", text: "espresso pour machine" }, { sources: [weak] })).toBeNull();
    const broken = { id: "x", kinds: ["sfx" as const], remote: true, find: async () => { throw new Error("down"); } };
    expect((await lookupAsset({ kind: "sfx", text: "whoosh" }, { sources: [broken, ...DEFAULT_SOURCES] }))?.id).toBe("whoosh");
  });
});
