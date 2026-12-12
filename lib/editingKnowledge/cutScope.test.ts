// Brand requirements and confirmed preferences per format, kind and platform on a live cut's request (roadmap 6f, item
// 4; branch ws-exec, 2026-12-08): a confirmed preference scoped to a kind of video, a content format or a platform is
// applied only to a cut of that kind, format or platform, through the same path a real cut takes (cut.ts requestFor
// over cutInputs.ts filledInputs, then retrieval and personalizeEdl). No model, no database.
import { describe, expect, it } from "vitest";
import { requestFor, type CutKnowledgeArgs } from "./cut";
import { destinationOfPlanPost, sourcesOf } from "./cutInputs";
import { personalizeEdl } from "./personalize";
import { retrieveEditingContext } from "./retrieve";
import { P1, WS_A, deps, pref, stated } from "./testFixtures";
import { CLEAN_STYLE } from "@/lib/studioClips/style";
import type { Edl } from "@/lib/studioClips/types";

const ARGS: CutKnowledgeArgs = { client: null, ownerId: "u-test", wsId: WS_A, brief: { prompt: "TEST a short video about our morning dish", expanded: null, chosen: null, guide: null }, industry: "TEST cafe", projectId: P1, decisionStep: true };

// Three confirmed preferences for the caption place, each scoped: to the brand's kind "talking head", to the format
// product_demo, and to TikTok. A real cut names a kind only where the person chose it, a format only from such a kind,
// and a platform only from a plan post.
const KIND = pref(WS_A, { ...stated, category: "captions", name: "TEST captions in the middle for talking head", formats: ["kind:talking head"], value: { captions: { placement: { slot: "middle" } } } } as never);
const FORMAT = pref(WS_A, { ...stated, category: "captions", name: "TEST captions at the top for product demos", formats: ["product_demo"], value: { captions: { placement: { slot: "top" } } } } as never);
const PLATFORM = pref(WS_A, { ...stated, category: "captions", name: "TEST classic captions on TikTok", platforms: ["tiktok"], value: { captions: { style: "classic" } } } as never);

const cut: Edl = { segments: [{ clipId: "c1", in: 0, out: 4 }], text: [], enhance: [], cta: null, music: null, caption: "", notes: [], style: { ...CLEAN_STYLE, captions: { ...CLEAN_STYLE.captions } } } as unknown as Edl;

async function decided(kind: string | null, destination: Parameters<typeof sourcesOf>[2] = null) {
  const a: CutKnowledgeArgs = { ...ARGS, ...(kind ? { kind } : {}), sources: sourcesOf(kind, null, destination) };
  const { req, deps: d } = await requestFor(a, deps({ prefs: [KIND, FORMAT, PLATFORM] }));
  const pkg = await retrieveEditingContext(req!, d);
  const at = (path: string) => pkg.decisions.find((x) => x.path === path)?.winner.provenance.entryId ?? null;
  const applied = personalizeEdl(cut, pkg, { keyWords: "stated" }).edl.style!.captions;
  return { placement: at("captions.placement"), style: at("captions.style"), applied };
}

describe("a scoped confirmed preference applies only to a cut of its kind, format or platform", () => {
  it("the kind's preference only on a cut of that kind; the format's only where the chosen kind names the format", async () => {
    const talking = await decided("talking head");
    expect(talking.placement).toBe(KIND.id);
    expect(talking.applied.position).toBe("middle");
    const demo = await decided("product demo");
    expect(demo.placement).toBe(FORMAT.id);
    expect(demo.applied.position).toBe("top");
    const none = await decided(null);
    expect([none.placement, none.style]).toEqual([null, null]);
    expect(none.applied.position).toBe(CLEAN_STYLE.captions.position);
  });

  it("the platform's preference only on a cut whose plan post is for that platform", async () => {
    const tiktok = await decided(null, destinationOfPlanPost({ platform: "TikTok", purpose: "TEST reach" }));
    expect(tiktok.style).toBe(PLATFORM.id);
    expect(tiktok.applied.preset).toBe("classic");
    const instagram = await decided(null, destinationOfPlanPost({ platform: "Instagram", purpose: "TEST reach" }));
    expect(instagram.style).toBeNull();
    // A plan whose platform is not one of the four exactly names none: nothing is guessed from it.
    expect(destinationOfPlanPost({ platform: "Instagram Reels", purpose: null })).toBeNull();
    expect(destinationOfPlanPost({ platform: "Instagram Reels", purpose: "TEST reach" })).toEqual({ platform: null, objective: "TEST reach", from: "plan_post" });
    expect(destinationOfPlanPost(null)).toBeNull();
  });
});
