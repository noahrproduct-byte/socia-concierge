// The evaluation sends the product's real prompt, for all nine tasks. Each test drives the product's own entry point
// (the route handler, the server function) with its data reads stubbed to the same fixture the case uses, catches the
// request at the model client with nothing sent, and checks it equals the evaluation's baseline request for that case,
// apart from the model (the product reads it from the environment; the evaluation fixes the registry's default, and a
// paid run refuses while any override is set). The Planner's request is also built by the one shared function
// (lib/planSteps.ts stepPrompt), so the two cannot drift.
import { beforeEach, describe, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => [] as Record<string, unknown>[]);
const state = vi.hoisted(() => ({ detail: null as unknown, profile: null as unknown, evidence: null as unknown, src: null as unknown, igProfile: null as unknown, igMedia: [] as unknown[] }));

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
vi.mock("@/lib/planGuard", () => ({ requireUsage: async () => ({ denied: null, usage: {}, ent: { plan: "pro" }, release: async () => undefined }), recordEvent: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) }));
vi.mock("@/lib/supabase/env", () => ({ getSupabaseUrl: () => "https://fixture.supabase.example" }));
vi.mock("@/lib/crossSite", () => ({ refuseCrossSite: () => null }));
vi.mock("@/lib/context", async (orig) => ({
  ...(await orig<typeof import("@/lib/context")>()),
  resolveContext: async () => ({ ownerId: "u1", viewerId: "u1", workspace: null, role: "owner", isOwner: true, client: {} }),
  brandWorkspace: () => null,
  can: () => false,
}));
vi.mock("@/lib/profile", async (orig) => ({ ...(await orig<typeof import("@/lib/profile")>()), getProfile: async () => state.profile }));
vi.mock("@/lib/instagramSync", async (orig) => ({ ...(await orig<typeof import("@/lib/instagramSync")>()), getIgSnapshot: async () => null, getActiveConnection: async () => ({ username: "fixture", access_token: "fixture-token" }) }));
vi.mock("@/lib/planEvidence", async (orig) => ({ ...(await orig<typeof import("@/lib/planEvidence")>()), loadEvidence: async () => state.evidence }));
vi.mock("@/lib/workspaces", async (orig) => ({ ...(await orig<typeof import("@/lib/workspaces")>()), competitorScopeId: async () => null, updateWorkspace: async () => undefined, scopeToWorkspace: (q: unknown) => q }));
vi.mock("@/lib/intel/understandLoad", () => ({ currentDetail: async () => state.detail, freshDetail: async () => state.detail }));
vi.mock("@/lib/nicheScan/study", async (orig) => ({ ...(await orig<typeof import("@/lib/nicheScan/study")>()), coverImage: async () => null }));
vi.mock("@/lib/publishing/captionContext", async (orig) => {
  const real = await orig<typeof import("@/lib/publishing/captionContext")>();
  return { ...real, buildCaptionContext: async (_ctx: unknown, input: import("@/lib/publishing/captionContext").CaptionInput) => real.captionContextFrom(state.src as never, input, null) };
});
vi.mock("@/lib/planContext", () => ({
  loadPlanContext: async () => ({ brand: state.detail, evidence: state.evidence }),
  planMixFor: async (_c: unknown, input: unknown) => input,
}));

const { generatePlanData } = await import("@/lib/planGenerate");
const { draftReply } = await import("@/lib/commentDrafts");
const { writeTemplates } = await import("@/lib/nicheScan/study");
const { writeIdeas } = await import("@/lib/ideas/server");
const { adaptReel } = await import("@/lib/discoverAdaptServer");
const { startStepPlan } = await import("@/lib/planStepsServer");
const audit = await import("@/app/api/analyze-account/route");
const captionRoute = await import("@/app/api/publishing/caption/route");
const { armParams, armsFor } = await import("./costEval");
const C = await import("./cases");
const { BRANDS } = await import("./fixtures");

const withoutModel = (p: Record<string, unknown>) => {
  const { model: _m, ...rest } = p;
  void _m;
  return JSON.parse(JSON.stringify(rest));
};
/** The evaluation's baseline request for a case, with the product's own cache markers kept (the cache pair's form). */
const baselineOf = (caseId: string) => {
  const task = caseId.split("/")[0] as Parameters<typeof armsFor>[0];
  const c = C.casesOf(task).find((x) => x.id === caseId);
  if (!c) throw new Error(`no case ${caseId}`);
  return armParams(c.request, armsFor(task)[0]);
};
const only = () => {
  expect(sent).toHaveLength(1);
  return withoutModel(sent[0]);
};

beforeEach(() => { sent.length = 0; vi.stubEnv("ANTHROPIC_API_KEY", "fixture-key-never-sent"); });

describe("the evaluation's baseline request is the product's request, for every task", () => {
  it("content_plan: generatePlanData", async () => {
    for (const [id, n] of [["salvos", 5], ["rise", 5], ["betatwin", 5], ["dani", 6], ["smash", 5]] as const) {
      sent.length = 0;
      const b = BRANDS[id];
      await generatePlanData(C.planInput(b, { onCamera: n }), b.detail, C.evidenceFor(b)).catch(() => undefined);
      expect(only()).toEqual(withoutModel(baselineOf(`content_plan/${id}`)));
    }
  });

  it("plan_step_idea: startStepPlan writes the first day's idea", async () => {
    const rows: Record<string, unknown>[] = [];
    const table = () => {
      const q: Record<string, unknown> = {};
      Object.assign(q, {
        select: () => q, eq: () => q, gte: () => q, not: () => q, order: () => q,
        insert: (r: Record<string, unknown>) => { const row = { ...r, id: "00000000-0000-4000-8000-000000000001", created_at: "2026-12-01T00:00:00Z" }; rows.push(row); return { select: () => ({ single: async () => ({ data: row, error: null }) }) }; },
        then: (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res),
      });
      return q;
    };
    const ctx = { ownerId: "u1", viewerId: "u1", workspace: null, role: "owner", isOwner: true, client: { from: () => table() } } as never;
    for (const [id, brand, ideas, mix] of [["salvos-own-idea", "salvos", "Marco shaping the dough at 7am", 4], ["rise-first-day", "rise", undefined, 3]] as const) {
      sent.length = 0;
      const b = BRANDS[brand];
      state.detail = b.detail;
      state.evidence = C.evidenceFor(b);
      // The stub answers "{}", so no idea comes back and the step stops after its one request; the request is what matters.
      await startStepPlan(ctx, C.planInput(b, { onCamera: mix, animated: 0, ideas })).catch(() => undefined);
      expect(only()).toEqual(withoutModel(baselineOf(`plan_step_idea/${id}`)));
    }
  });

  it("video_ideas: writeIdeas", async () => {
    for (const [id, styles, about] of C.IDEA_SPECS) {
      sent.length = 0;
      const b = BRANDS[id];
      state.profile = { niche: b.niche, goals: b.goal, brand_detail: b.detail };
      state.evidence = C.evidenceFor(b);
      await writeIdeas({ ownerId: "u1", workspace: null, client: {} } as never, { styles, about }).catch(() => undefined);
      expect(only()).toEqual(withoutModel(baselineOf(`video_ideas/${id}`)));
    }
  });

  it("caption: the Generate Caption route", async () => {
    for (const spec of C.CAPTION_SPECS) {
      sent.length = 0;
      const setup = C.captionSetup(spec);
      state.src = setup.src;
      const body = {
        action: spec.action, perPlatform: spec.perPlatform, destinations: setup.input.destinations, draft: spec.draft, notes: spec.notes,
        transcript: spec.transcript ?? undefined, audio: spec.audio, media: { kind: spec.kind, count: spec.count, durationSec: spec.duration },
        planId: setup.input.planId ?? undefined, planDay: setup.input.planDay ?? undefined, current: spec.current, understanding: setup.understanding, purpose: setup.purpose,
      };
      await captionRoute.POST(new Request("http://localhost/api/publishing/caption", { method: "POST", body: JSON.stringify(body) }));
      expect(only()).toEqual(withoutModel(baselineOf(`caption/${spec.id}`)));
    }
  });

  it("comment_reply: draftReply", async () => {
    for (const spec of C.REPLY_SPECS) {
      sent.length = 0;
      const comment = { ...C.replyComment(spec), accountId: "a", postId: "p", commentId: "c", createdAt: null, likeCount: null };
      await draftReply({ comment, brand: C.voiceOf(spec.brand), classify: spec.classify });
      expect(only()).toEqual(withoutModel(baselineOf(`comment_reply/${spec.id}`)));
    }
  });

  it("discover_adapt: adaptReel (first versions; the cover image can't be fetched, as in the fixtures)", async () => {
    for (const [id, b, reel] of C.adaptSpecs().filter(([, , , e]) => !e.length)) {
      sent.length = 0;
      state.detail = b.detail;
      state.profile = { niche: b.niche, brand_name: b.name };
      await adaptReel({ ownerId: "u1", workspace: null, client: { from: () => ({ upsert: async () => ({}) }) } } as never, reel, { again: false, have: 0 }).catch(() => undefined);
      expect(only()).toEqual(withoutModel(baselineOf(`discover_adapt/${id}`)));
    }
  });

  it("niche_scan_templates: writeTemplates", async () => {
    for (const [id, set] of Object.entries(C.TEMPLATE_SETS)) {
      sent.length = 0;
      await writeTemplates("owner", set.niche, set.reels);
      expect(only()).toEqual(withoutModel(baselineOf(`niche_scan_templates/${id}`)));
    }
  });

  it("account_audit: the audit route reads the profile and posts and asks", async () => {
    for (const id of ["salvos", "rise", "betatwin", "dani", "smash"]) {
      sent.length = 0;
      const b = BRANDS[id];
      const a = C.auditAccount(b);
      vi.stubGlobal("fetch", async (url: URL | string) => {
        const u = String(url);
        const json = u.includes("/me/media")
          ? { data: b.media.map((m) => ({ caption: m.caption, media_type: m.media_type, like_count: m.like_count, comments_count: m.comments_count, timestamp: m.timestamp })) }
          : { username: a.username, name: a.name, biography: b.bio, followers_count: a.followers, media_count: a.media_count, account_type: a.account_type };
        return new Response(JSON.stringify(json), { status: 200 });
      });
      await audit.GET(new Request("http://localhost/api/analyze-account"));
      expect(only()).toEqual(withoutModel(baselineOf(`account_audit/${id}`)));
    }
    vi.unstubAllGlobals();
  });

  it("niche_describe: the audit route's describe path", async () => {
    for (const [id, describe] of Object.entries(C.DESCRIPTIONS)) {
      sent.length = 0;
      await audit.POST(new Request("http://localhost/api/analyze-account", { method: "POST", body: JSON.stringify({ describe }) }));
      expect(only()).toEqual(withoutModel(baselineOf(`niche_describe/${id}`)));
    }
  });
});
