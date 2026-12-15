// The admins' pages of how a video was made: nobody else gets one, checked before anything is read; and what can't be
// read is never shown as a fact.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

const h = vi.hoisted(() => ({ user: null as { email: string } | null, reads: [] as string[], svc: true, tables: {} as Record<string, { data?: unknown; error?: unknown }>, email: { data: { user: { email: "owner@x.test" } }, error: null } as unknown }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404"); }, redirect: (to: string) => { throw new Error(`to ${to}`); } }));
vi.mock("@/lib/supabase/server", () => ({ getViewer: async () => ({ user: h.user }) }));
vi.mock("@/lib/admin", () => ({ isAdminEmail: (e: string) => e === "admin@x.test" }));
vi.mock("@/lib/supabase/service", () => ({
  serviceConfigured: () => h.svc,
  createServiceClient: () => (h.svc ? {
    auth: { admin: { getUserById: async () => { h.reads.push("auth"); return h.email; } } },
    from: (t: string) => {
      h.reads.push(t);
      const res = { data: null, error: null, ...(h.tables[t] ?? { data: [] }) };
      const one = { ...res, data: Array.isArray(res.data) ? res.data[0] ?? null : res.data };
      const q: Record<string, unknown> = { maybeSingle: async () => one, then: (ok: (v: unknown) => unknown) => Promise.resolve(res).then(ok) };
      for (const k of ["select", "eq", "neq", "in", "is", "or", "not", "lt", "order", "limit"]) q[k] = () => q;
      return q;
    },
  } : null),
}));

import List from "@/app/(app)/admin/videos/page";
import One from "@/app/(app)/admin/videos/[id]/page";

const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const list = async () => renderToStaticMarkup((await List({ searchParams: Promise.resolve({}) })) as ReactElement);
const one = async (step?: string) => renderToStaticMarkup((await One({ params: Promise.resolve({ id: ID }), searchParams: Promise.resolve({ step }) })) as ReactElement);
const row = (o: object = {}) => ({ id: 1, run_id: ID, stage: "cut", seq: 1, kind: "ai", name: "studio_edl", model: "claude-opus-5-5", reasoning: null, cut: null, input_tokens: null, output_tokens: null, thinking_tokens: null, cost_micros: null, ms: 900, error: "Timed out", created_at: "2026-12-15T10:00:00Z", project_id: "p", user_id: "u", build_id: ID, ...o });

beforeEach(() => { h.user = { email: "admin@x.test" }; h.reads = []; h.svc = true; h.email = { data: { user: { email: "owner@x.test" } }, error: null }; h.tables = { studio_build_steps: { data: [row()] }, studio_projects: { data: [{ id: "p", title: "Bakery" }] }, studio_builds: { data: [{ prompt: "Say the time first" }] }, studio_clips: { data: [] } }; });

describe("who may open them", () => {
  it.each([["signed out", null, "to /login"], ["a customer", { email: "owner@x.test" }, "404"]])("%s: turned away before anything is read", async (_w, user, why) => {
    h.user = user;
    await expect(list()).rejects.toThrow(why);
    await expect(one()).rejects.toThrow(why);
    expect(h.reads).toEqual([]);
  });
  it("an admin reads both", async () => {
    expect(await list()).toContain("Bakery");
    expect(await one()).toContain("Say the time first");
  });
});

describe("what can't be read or isn't known", () => {
  it("a record that can't be read is an error, never an empty list", async () => {
    for (const broken of [() => { h.tables.studio_build_steps = { error: { code: "PGRST205" } }; }, () => { h.svc = false; }]) {
      broken();
      expect(await list()).toContain("Couldn&#x27;t load the step record");
      expect(await one()).toContain("Couldn&#x27;t load this video&#x27;s steps");
      h.svc = true;
    }
  });
  it("nothing recorded says so", async () => {
    h.tables.studio_build_steps = { data: [] };
    expect(await list()).toContain("No videos recorded here yet");
    expect(await one()).toContain("Nothing was recorded for this video");
  });
  it("a cost nobody knows is never $0", async () => {
    for (const html of [await list(), await one()]) { expect(html).not.toContain("$0"); expect(html).toContain("No AI call gave its cost."); }
  });
  it("a title, email, prompt, clips or opened step that failed to load is said, not stated as a fact", async () => {
    h.tables.studio_projects = h.tables.studio_builds = h.tables.studio_clips = { error: { code: "500" } };
    h.email = { data: { user: null }, error: { message: "down" } };
    const l = await list(), o = await one();
    for (const html of [l, o]) { expect(html).not.toMatch(/Untitled project|No email on this account|no longer in the project/); expect(html).toContain("Email couldn&#x27;t be read"); }
    expect(l).toContain("Title couldn&#x27;t be read");
    expect(o).toContain("what the customer typed");
    expect(o).toContain("the clips&#x27; names");
    h.tables.studio_build_steps = { data: [row()] };
  });
});
