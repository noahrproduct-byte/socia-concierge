import { describe, expect, it } from "vitest";
import { assetKey, assetsFor, picturesFrom, typedWords } from "./visualsModel";
import { artNeedingConfirmation, hasFlags, sanitizeArt, settleMarks, withoutFlags, type SceneArt } from "./sceneArt";
import { leftOutNotes } from "@/components/studio/renderBuild";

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

describe("flags only where they are true and drawable", () => {
  it("a flag needs its country named: never inferred from a language or a dish", async () => {
    const data = ask([{ kind: "flag", country: "Spain" }]);
    const assets = await assetsFor(data, []);
    expect(picturesFrom(data, [], {}, {}, cut("add a picture for learning spanish"), assets)).toEqual([]);
    expect(picturesFrom(data, [], {}, {}, cut("add the flag of Spain"), assets)).toHaveLength(1);
  });
  it("Scotland, England and Wales are not found, never shown with the Union flag", async () => {
    for (const c of ["Scotland", "England", "Wales"]) expect((await assetsFor(ask([{ kind: "flag", country: c }]), []))[assetKey("flag", c)]).toBeUndefined();
  });
  it("flags come out where the machine can't draw them, and the note says so", () => {
    const scenes = [{ art: [{ kind: "flag", name: "France", code: "FR", emoji: "🇫🇷" } as SceneArt] }, { art: [{ kind: "flag", name: "Japan", code: "JP", emoji: "🇯🇵" } as SceneArt, { kind: "map", name: "Japan", d: "M0 0 L1 1 Z", c: [50, 50] } as SceneArt] }];
    expect(hasFlags(scenes)).toBe(true);
    const out = withoutFlags(scenes);
    expect(out).toHaveLength(1);
    expect(out[0].art!.map((a) => a.kind)).toEqual(["map"]);
    expect(leftOutNotes({ marksLeftOut: ["Notion", "Slack"], flagsLeftOut: true })).toEqual([
      "Left out until you say yes: Notion, Slack (other companies' logos). Open the editor to use them or take them out.",
      "Country flags were left out: this browser can't draw them. A Mac, iPhone or Android phone can.",
    ]);
    expect(leftOutNotes({ marksLeftOut: [], flagsLeftOut: false })).toEqual([]);
  });
});
