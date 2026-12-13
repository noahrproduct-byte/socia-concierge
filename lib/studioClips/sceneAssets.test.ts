import { describe, expect, it } from "vitest";
import { assetKey, assetsFor, picturesFrom, typedWords } from "./visualsModel";
import { artNeedingConfirmation, sanitizeArt, settleMarks, type SceneArt } from "./sceneArt";

const cut = (typed: string) => ({ cutSec: 20, typed: typedWords(typed) });
const LOGO = "data:image/png;base64,iVBORw0KGgo=";
const ask = (art: unknown[]) => ({ scenes: [{ sec: 2, dur: 3, headline: "", art }] });

describe("flags and marks come from the one asset lookup, with their record", () => {
  it("a flagged country resolves to its standard flag and the layer carries where it came from", async () => {
    const data = ask([{ kind: "flag", country: "France" }]);
    const assets = await assetsFor(data, []);
    expect(assets[assetKey("flag", "France")]?.id).toBe("FR");
    const [pic] = picturesFrom(data, [], {}, {}, cut("show the flag of France"), assets);
    const flag = pic.art![0];
    expect(flag).toMatchObject({ kind: "flag", code: "FR", emoji: "🇫🇷", prov: { source: "unicode-flags", rights: "free", needsConfirmation: false } });
  });

  it("an unknown country is not found and no flag is drawn in its place", async () => {
    const data = ask([{ kind: "flag", country: "Atlantis" }]);
    const assets = await assetsFor(data, []);
    expect(assets[assetKey("flag", "Atlantis")]).toBeUndefined();
    expect(picturesFrom(data, [], {}, {}, cut("the flag of Atlantis"), assets)).toEqual([]);
  });

  it("a mark is used only when the lookup cleared it, and it waits for the person's yes", async () => {
    const data = ask([{ kind: "logo", brand: "Notion", domain: "notion.so" }]);
    const assets = await assetsFor(data, ["notion.so"]);
    // Without the lookup's record, a fetched image alone is never used.
    expect(picturesFrom(data, [], { "notion.so": LOGO }, {}, cut("the Notion logo"), {})).toEqual([]);
    const pics = picturesFrom(data, [], { "notion.so": LOGO }, {}, cut("the Notion logo"), assets);
    expect(pics[0].art![0]).toMatchObject({ kind: "logo", prov: { source: "site-icon", rights: "reference", needsConfirmation: true } });
    expect(artNeedingConfirmation(pics)).toEqual(["Notion"]);
    expect(artNeedingConfirmation(settleMarks(pics, true))).toEqual([]);
    expect(settleMarks(pics, false)).toEqual([]);
  });

  it("an older stored mark with no record waits too; flags and maps never do", () => {
    const old: SceneArt[] = [{ kind: "logo", name: "Acme", src: LOGO }, { kind: "flag", name: "japan", code: "JP", emoji: "🇯🇵" }];
    expect(artNeedingConfirmation([{ art: old }])).toEqual(["Acme"]);
    const kept = settleMarks([{ art: old }], false);
    expect(kept[0].art!.map((a) => a.kind)).toEqual(["flag"]);
  });

  it("a stored flag is rebuilt from its code, so it can only be a real flag; its record is kept, bounded", () => {
    expect(sanitizeArt([{ kind: "flag", name: "x", code: "ZZ", emoji: "💣" }])).toEqual([]);
    const [f] = sanitizeArt([{ kind: "flag", name: "Japan", code: "JP", emoji: "💣", prov: { source: "unicode-flags", licence: "A standard.", rights: "free", needsConfirmation: false, extra: "<b>" } }]);
    expect(f).toEqual({ kind: "flag", name: "Japan", code: "JP", emoji: "🇯🇵", prov: { source: "unicode-flags", licence: "A standard.", rights: "free", needsConfirmation: false } });
  });
});
