// A preference for one of the brand's own kinds of video (lib/editingKnowledge/kindScope.ts), as a person is shown
// it while no cut names a kind. Nothing in the product writes one yet; the store and the database can hold one, so
// what the screen would say of it is held true here against a real cut's knowledge. Every preference is synthetic.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { kindScope } from "@/lib/editingKnowledge/kindScope";
import { retrieveEditingContext, type RetrieveInput } from "@/lib/editingKnowledge/retrieve";
import { WS_A, deps, pref, stated } from "@/lib/editingKnowledge/testFixtures";
import type { Preference } from "@/lib/editingKnowledge/types";
import { preferenceView } from "./profileView";
import { SAYS } from "./supportLevel";
import { KIND_UNREAD, scopeOnly, scopeWords } from "./words";

// A kind entry can be written only while this is on (kindScope.ts kindsOn); it is set nowhere outside tests.
beforeEach(() => { vi.stubEnv("EDITING_DNA_KINDS", "1"); });
afterEach(() => { vi.unstubAllEnvs(); });

const KIND = kindScope("Recipe videos");
const row = (over: Record<string, unknown>): Preference =>
  pref(WS_A, { ...stated, category: "captions", name: "TEST for one kind", value: { captions: { placement: { slot: "top" } } }, formats: [KIND], ...over } as never);
const cut = (prefs: Preference[], over: Partial<RetrieveInput> = {}) => retrieveEditingContext({ brandId: WS_A, brief: { prompt: "TEST a video" }, ...over } as RetrieveInput, deps({ prefs }));

describe("a preference for one kind of video, while no cut names a kind", () => {
  const standings: [string, Record<string, unknown>][] = [
    ["stated", {}],
    ["rejected", { kind: "rejected" }],
    ["rejected, with a platform", { kind: "rejected", platforms: ["tiktok"] }],
    ["observed", { kind: "observed", confidence: "high", source: "TEST scan", observations: 9, isSynthetic: true }],
  ];

  it("its row never shows the stored key, and says no cut reads it, whatever its standing", () => {
    for (const [what, over] of standings) {
      const p = row(over);
      const view = preferenceView(p);
      const said = scopeWords({ formats: p.formats, platforms: p.platforms, standing: view.standing });
      expect([what, said.includes("kind:"), said.includes("recipe")]).toEqual([what, false, false]);
      expect([what, said.endsWith(KIND_UNREAD)]).toEqual([what, true]);
      expect([what, /told to avoid/.test(said)]).toEqual([what, false]);
      expect([what, scopeOnly(p)]).toEqual([what, p.platforms.length ? "only for one kind of video and only on TikTok" : "only for one kind of video"]);
      expect([what, view.level?.level, view.level?.says]).toEqual([what, "saved", SAYS.savedKind]);
      expect([what, view.levels.every((l) => l.level === "saved")]).toEqual([what, true]);
    }
  });

  it("and that is what a cut does: nothing of it is in a cut's knowledge, a 'no' included, with or without a platform named", async () => {
    for (const [what, over] of standings) {
      for (const req of [{}, { platform: "tiktok" }, { platform: "instagram" }] as Partial<RetrieveInput>[]) {
        const withIt = await cut([row(over)], req);
        const without = await cut([], req);
        const tag = `${what} / ${JSON.stringify(req)}`;
        expect([tag, JSON.stringify({ parts: withIt.parts, decisions: withIt.decisions, constraints: withIt.constraints })]).toEqual([tag, JSON.stringify({ parts: without.parts, decisions: without.decisions, constraints: without.constraints })]);
        expect([tag, contextBlock(withIt).text]).toEqual([tag, contextBlock(without).text]);
      }
    }
  });

  it("a rejection for a fixed format keeps the sentence it had: the model is told to avoid it in case the video is one of them", () => {
    const said = scopeWords({ formats: ["talking_head"], platforms: [], standing: "rejected" });
    expect(said).toMatch(/Only for these kinds of video: .*\. SOCIA's cuts do not name a kind of video or a platform, so the editing model is told to avoid this/);
    const view = preferenceView(row({ kind: "rejected", formats: ["talking_head"] }));
    expect(view.level?.says).toBe(SAYS.rejected);
  });
});
