// The evaluation sends the product's real prompt: for the calls a test can drive without a database (the Content
// Plan, a comment reply, the niche scan's templates), the request the product would send, caught at the client with
// nothing sent, equals the evaluation's baseline request for the same input apart from the model, which the product
// reads from the environment and the evaluation fixes at the registry's default.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("@/lib/anthropic", async (orig) => {
  const real = await orig<typeof import("@/lib/anthropic")>();
  const reply = { stop_reason: "end_turn", content: [{ type: "text", text: "{}" }], usage: {} };
  return {
    ...real,
    anthropic: {
      messages: {
        create: async (p: Record<string, unknown>) => { sent.push(p); return reply; },
        stream: (p: Record<string, unknown>) => { sent.push(p); return { on() { return this; }, finalMessage: async () => reply }; },
      },
    },
  };
});
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));

const { generatePlanData } = await import("@/lib/planGenerate");
const { draftReply } = await import("@/lib/commentDrafts");
const { writeTemplates } = await import("@/lib/nicheScan/study");
const { armParams, armsFor } = await import("./costEval");
const { TEMPLATE_SETS, casesOf, evidenceFor, planInput, voiceOf } = await import("./cases");
const { BRANDS } = await import("./fixtures");

const withoutModel = (p: Record<string, unknown>) => {
  const { model: _m, ...rest } = p;
  void _m;
  return JSON.parse(JSON.stringify(rest));
};
const baselineOf = (caseId: string) => {
  const task = caseId.split("/")[0] as Parameters<typeof armsFor>[0];
  const c = casesOf(task).find((x) => x.id === caseId)!;
  return armParams(c.request, armsFor(task)[0]);
};

beforeEach(() => { sent.length = 0; });

describe("the evaluation's baseline request is the product's request", () => {
  it("content_plan: generatePlanData for Salvo's", async () => {
    const b = BRANDS.salvos;
    await generatePlanData(planInput(b, { onCamera: 5 }), b.detail, evidenceFor(b)).catch(() => undefined);
    expect(sent).toHaveLength(1);
    expect(withoutModel(sent[0])).toEqual(withoutModel(baselineOf("content_plan/salvos")));
  });

  it("comment_reply: draftReply for Rise Bakery's question", async () => {
    const b = BRANDS.rise;
    await draftReply({ comment: { platform: "instagram", accountId: "a", postId: "p", postCaption: "Cardamom buns are back", commentId: "c", author: "mattcooks", text: "Do you have a gluten free version?", createdAt: null, likeCount: null }, brand: voiceOf(b) });
    expect(sent).toHaveLength(1);
    expect(withoutModel(sent[0])).toEqual(withoutModel(baselineOf("comment_reply/rise-question")));
  });

  it("comment_reply with automatic replies on: the classify rules are sent too", async () => {
    const b = BRANDS.salvos;
    await draftReply({ comment: { platform: "instagram", accountId: "a", postId: "p", postCaption: "Rolling tonight's pappardelle at 7am. Who's coming in?", commentId: "c", author: "jenna.eats", text: "This pasta looks unreal 😍", createdAt: null, likeCount: null }, brand: voiceOf(b), classify: true });
    expect(withoutModel(sent[0])).toEqual(withoutModel(baselineOf("comment_reply/salvos-praise-auto")));
  });

  it("niche_scan_templates: writeTemplates for the pizza set", async () => {
    await writeTemplates("owner", TEMPLATE_SETS.pizza.niche, TEMPLATE_SETS.pizza.reels);
    expect(sent).toHaveLength(1);
    expect(withoutModel(sent[0])).toEqual(withoutModel(baselineOf("niche_scan_templates/pizza")));
  });
});
