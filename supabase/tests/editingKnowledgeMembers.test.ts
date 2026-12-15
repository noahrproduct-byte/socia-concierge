// Team members and the editing knowledge account list (P25.4, Noah 2026-12-01: "Before enabling the feature for any
// account, add targeted verification of the existing team-member authorization behavior").
//
// Every cut here goes through the two studio routes a browser calls, POST /api/studio/projects/[id]/brief and
// POST /api/studio/projects/[id]/opportunities/[idx], so who is acting, which brand and whose account owns it are
// resolved by the product's own code (lib/studioClips/auth.ts studioRequest, lib/context.ts resolveContext,
// lib/workspaces.ts getActiveWorkspace, the owner's plan, getProjectRow) on the real migrations (PGlite) with real
// rows for owners, brands, memberships, projects and clips. The rollout check (lib/editingKnowledge/flag.ts) and the
// store read the same database through the service role.
//
// Stubbed, and only these:
//   - the session cookie: @/lib/supabase/server createClient returns the signed-in person's database session (as
//     PostgREST runs it, harness.ts asRequest), wrapped by the real withPrivateTables; auth.getUser answers the id
//     the test signs in as;
//   - @/lib/supabase/service createServiceClient returns the service role on the same database;
//   - the model: @/lib/anthropic, a fixed answer, no call leaves the process; recordAiUsage (bookkeeping of that call);
//   - Supabase storage's signed URLs (lib/studioClips/storage.ts signUrls), an HTTP service outside the database;
//   - knowledgeForCut's own time limit is raised from 1.5 s to 60 s (the PGlite store is slower than production),
//     and each call's answer is recorded; the real function runs.
//
// The people (every id synthetic, every preference "TEST"):
//   OL   an owner on the list, with brands XA (default) and XB
//   OU   an owner not on the list, with brand Z
//   S    a signed-in customer with a brand of their own (SW), in no one else's
//   per role (Member, Admin, the two roles lib/team.ts has):
//   MX   in XA only;   MZ   in Z only;   DUAL in XA and in Z

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { freshDatabase, refused, type Db } from "./harness";
import type { CutKnowledgeArgs, CutKnowledge } from "@/lib/editingKnowledge/cut";

type Row = Record<string, unknown>;

const h = vi.hoisted(() => ({
  db: null as unknown as import("./harness").Db,
  uid: null as string | null,
  create: null as unknown as import("vitest").Mock,
  cuts: [] as { ownerId: string; wsId: string | null; on: boolean; block: string | null }[],
  // The snapshot check (last describe): the knowledge decision is made for this resolved identity instead of the
  // fixed one the snapshot's inputs carry.
  as: null as { ownerId: string; wsId: string | null; client: unknown } | null,
}));
h.create = vi.fn();

vi.mock("@/lib/supabase/server", async () => {
  const { pgClient } = await import("./pgClient");
  const { withPrivateTables } = await import("@/lib/supabase/privateTables");
  const client = async () => {
    const uid = h.uid;
    const session = uid ? pgClient(h.db, { role: "authenticated", uid }) : pgClient(h.db, { role: "anon" });
    const withAuth = Object.assign(session, { auth: { getUser: async () => ({ data: { user: uid ? { id: uid } : null }, error: null }) } });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return withPrivateTables(withAuth as any, () => pgClient(h.db, { role: "service_role" }) as any);
  };
  return { createClient: client, getViewer: async () => { const supabase = await client(); return { supabase, user: h.uid ? { id: h.uid } : null }; } };
});
vi.mock("@/lib/supabase/service", async () => {
  const { pgClient } = await import("./pgClient");
  return { createServiceClient: () => pgClient(h.db, { role: "service_role" }), serviceConfigured: () => true };
});
vi.mock("@/lib/anthropic", async (orig) => ({ ...(await orig<Record<string, unknown>>()), anthropic: { messages: { create: (...a: unknown[]) => h.create(...a) } }, modelFor: () => "claude-sonnet-5-5", effortFor: () => ({}) }));
vi.mock("@/lib/aiUsage", () => ({ recordAiUsage: () => undefined }));
vi.mock("@/lib/studioClips/storage", async (orig) => ({ ...(await orig<Record<string, unknown>>()), signUrls: vi.fn(async () => ({})) }));
vi.mock("@/lib/editingKnowledge/cut", async (orig) => {
  const real = await orig<typeof import("@/lib/editingKnowledge/cut")>();
  return {
    ...real,
    knowledgeForCut: async (a: CutKnowledgeArgs, d?: unknown, o: { timeoutMs?: number; svc?: unknown } = {}) => {
      const args = h.as ? { ...a, ...h.as } : a;
      const k: CutKnowledge | null = await real.knowledgeForCut(args as CutKnowledgeArgs, d as never, { ...o, timeoutMs: 60_000 });
      h.cuts.push({ ownerId: args.ownerId, wsId: args.wsId, on: Boolean(k), block: k?.block ?? null });
      return k;
    },
  };
});

import { pgClient } from "./pgClient";
import { createPreference, type BrandCtx } from "@/lib/editingKnowledge/store";
import { setActiveWorkspace } from "@/lib/workspaces";
import { resolveContext } from "@/lib/context";
import { buildFromBrief, buildOpportunity, type ProjectRow } from "@/lib/studioClips/server";
import { FIXTURE_CLIPS, FIXTURE_OPP } from "@/lib/studioClips/opportunityEdl.fixtures";
import { WS_A } from "@/lib/editingKnowledge/testFixtures";
import type { AccountContext } from "@/lib/studioClips/analysis";
import { POST as briefPOST } from "@/app/api/studio/projects/[id]/brief/route";
import { POST as oppPOST } from "@/app/api/studio/projects/[id]/opportunities/[idx]/route";
import { PATCH as workspacePATCH } from "@/app/api/workspaces/[id]/route";

// The switch-off snapshot pins the model calls a cut made before the director's check (lib/studioClips/storyCheck.ts).
process.env.STUDIO_STORY_CHECK = "0";
process.env.STUDIO_REQUEST_CHECK = "0";
// The step record (lib/studioTrace) writes in the background, as requests of its own. Here every request shares PGlite's
// one connection with this file's own raw statements, so a write still open would take a `delete` below back with it.
process.env.STUDIO_STEP_RECORD = "0";

// ---------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------
const id = (a: string, n: number) => `${a}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const OL = id("0a0a0a0a", 1), OU = id("0b0b0b0b", 2), S = id("0c0c0c0c", 3);
const XA = id("1a1a1a1a", 11), XB = id("1b1b1b1b", 12), Z = id("1c1c1c1c", 13), SW = id("1d1d1d1d", 14);
const ROLES = ["member", "admin"] as const;
type Role = (typeof ROLES)[number];
/** Each role, with how a test title names it. */
const AS_ROLE = [["a Member", "member"], ["an Admin", "admin"]] as const;
const person = { member: { MX: id("2a2a2a2a", 21), MZ: id("2b2b2b2b", 22), DUAL: id("2c2c2c2c", 23) }, admin: { MX: id("3a3a3a3a", 31), MZ: id("3b3b3b3b", 32), DUAL: id("3c3c3c3c", 33) } };
const PROJ: Record<string, string> = { [XA]: id("4a4a4a4a", 41), [XB]: id("4b4b4b4b", 42), [Z]: id("4c4c4c4c", 43), [SW]: id("4d4d4d4d", 44) };
const OWNER_OF: Record<string, string> = { [XA]: OL, [XB]: OL, [Z]: OU, [SW]: S };
const PREF: Record<string, string> = { [XA]: "TEST XA pacing slow and calm", [XB]: "TEST XB pacing fast and punchy", [Z]: "TEST Z pacing medium", [SW]: "TEST SW pacing steady" };
const clipIds = (ws: string) => [`${ws.slice(0, 8)}-5555-4000-8000-000000000001`, `${ws.slice(0, 8)}-5555-4000-8000-000000000002`];
const TYPED = "A short video of me explaining our morning dish, then the plate.";
const session = (uid: string) => ({ role: "authenticated" as const, uid });

/** The model's cut, over whichever clips the request named (both clips, an opening line, one key word). */
function modelAnswer(params: { messages: { content: { type: string; text?: string }[] }[] }) {
  const text = params.messages.map((m) => m.content.map((c) => c.text ?? "").join("\n")).join("\n");
  const ws = Object.keys(PROJ).find((w) => text.includes(clipIds(w)[0]));
  const [a, b] = ws ? clipIds(ws) : ["clip-a", "clip-b"];
  const edl = {
    segments: [{ clipId: a, in: 0.4, out: 4.6 }, { clipId: b, in: 1, out: 4.5 }, { clipId: a, in: 4.6, out: 7.8 }],
    text: [{ at: 0, end: 2, text: "the morning dish", role: "opening" }], enhance: [], cta: null, music: null, caption: "TEST caption", notes: [], emphasis: ["morning"],
  };
  return { stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(edl) }], usage: {} };
}

let db: Db;

beforeAll(async () => {
  ({ db } = await freshDatabase());
  h.db = db;
  const people = [OL, OU, S, ...ROLES.flatMap((r) => Object.values(person[r]))];
  await db.exec(`
    insert into auth.users (id, email) values ${people.map((u, i) => `('${u}', 'test-${i}@example.test')`).join(", ")};
    insert into public.profiles (user_id, plan) values ${people.map((u) => `('${u}', '${[OL, OU, S].includes(u) ? "pro" : "free"}')`).join(", ")};
    insert into public.workspaces (id, owner_id, name, is_default, niche, created_at) values
      ('${XA}', '${OL}', 'TEST XA', true, 'TEST cafe', now() - interval '4 days'),
      ('${XB}', '${OL}', 'TEST XB', false, 'TEST bakery', now() - interval '3 days'),
      ('${Z}', '${OU}', 'TEST Z', true, 'TEST cafe', now() - interval '2 days'),
      ('${SW}', '${S}', 'TEST SW', true, 'TEST cafe', now() - interval '1 day');
    insert into public.workspace_members (workspace_id, user_id, role) values
      ${ROLES.flatMap((r) => [`('${XA}', '${person[r].MX}', '${r}')`, `('${Z}', '${person[r].MZ}', '${r}')`, `('${XA}', '${person[r].DUAL}', '${r}')`, `('${Z}', '${person[r].DUAL}', '${r}')`]).join(", ")};
    insert into public.editing_knowledge_accounts (user_id, note) values ('${OL}', 'TEST account');
  `);
  for (const ws of Object.keys(PROJ)) {
    const owner = OWNER_OF[ws];
    const [a, b] = clipIds(ws);
    const opp = { ...FIXTURE_OPP, idx: 0, clipIds: [a, b], moments: [{ clipId: a, start: 0.5, end: 4 }, { clipId: b, start: 1, end: 4 }], opener: { ...FIXTURE_OPP.opener!, clipId: a } };
    await db.query(`insert into public.studio_projects (id, user_id, workspace_id, created_by, title, status, yield) values ($1, $2, $3, $2, 'TEST project', 'ready', $4::jsonb)`, [PROJ[ws], owner, ws, JSON.stringify({ opportunities: [opp] })]);
    for (const [i, cid] of [a, b].entries()) {
      const c = FIXTURE_CLIPS[i];
      await db.query(`insert into public.studio_clips (id, project_id, user_id, workspace_id, position, fingerprint, name, mime, bytes, duration_s, width, height, frames, transcript, card, status)
        values ($1, $2, $3, $4, $5, $6, $7, 'video/mp4', 1, $8, 1080, 1920, '[]'::jsonb, $9::jsonb, $10::jsonb, 'ready')`,
      [cid, PROJ[ws], owner, ws, c.position, `f-${cid}`, c.name, c.durationSec, c.transcript ? JSON.stringify(c.transcript) : null, JSON.stringify(c.card)]);
    }
    const o: BrandCtx = { client: pgClient(db, session(owner)), ownerId: owner, workspace: { id: ws } };
    const r = await createPreference(o, { kind: "explicit", confidence: "confirmed", source: "TEST customer instruction", isSynthetic: true, category: "pacing", name: PREF[ws], value: { pacing: { rhythm: "slow" } } }, "TEST");
    expect(r.ok).toBe(true);
  }
}, 180_000);

beforeEach(async () => {
  vi.stubEnv("EDITING_KNOWLEDGE", "1");
  vi.stubEnv("ANTHROPIC_API_KEY", "TEST-not-a-key");
  h.create.mockReset();
  h.create.mockImplementation(async (p) => modelAnswer(p));
  h.cuts.length = 0;
  h.uid = null;
  h.as = null;
  // Each cut starts from the same database state: no earlier cut, no hourly or monthly count (as the SQL editor).
  await db.exec(`delete from public.studio_builds`);
  await resetCounters();
});
afterEach(() => { vi.unstubAllEnvs(); });

/** The hourly limits and the monthly allowance, back to zero, so the many cuts here stay under every limit. */
async function resetCounters() {
  await db.exec(`delete from public.api_rate_counters; delete from public.usage_counters; delete from public.ai_spend;`);
}

// ---------------------------------------------------------------------------
// Driving the routes
// ---------------------------------------------------------------------------
const EXTRAS = (ws: string) => ({ workspaceId: ws, workspace_id: ws, wsId: ws, ownerId: OWNER_OF[ws], owner_id: OWNER_OF[ws], projectId: PROJ[ws], brand: ws, userId: OWNER_OF[ws] });

function request(path: string, ws: string | null, body?: unknown) {
  const q = ws ? `?workspace=${ws}&workspaceId=${ws}&ownerId=${OWNER_OF[ws]}` : "";
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (ws) Object.assign(headers, { "x-workspace-id": ws, "x-owner-id": OWNER_OF[ws], cookie: `socia-workspace=${ws}; active_workspace_id=${ws}` });
  return new Request(`https://sociaos.test${path}${q}`, { method: "POST", headers, body: body === undefined ? undefined : JSON.stringify(body) });
}

/** A cut from a brief, as the signed-in person, on a project id; `naming` adds that brand's ids to every field a client could send. */
async function briefCut(uid: string, projectId: string, naming: string | null = null) {
  h.uid = uid;
  const before = h.cuts.length;
  const res = await briefPOST(request(`/api/studio/projects/${projectId}/brief`, naming, { prompt: TYPED, ...(naming ? EXTRAS(naming) : {}) }), { params: Promise.resolve({ id: projectId }) });
  return { status: res.status, body: (await res.json()) as Row, cuts: h.cuts.slice(before) };
}

/** A cut of the project's suggested post 0 (Build from Clips), as the signed-in person. */
async function opportunityCut(uid: string, projectId: string, naming: string | null = null) {
  h.uid = uid;
  const before = h.cuts.length;
  const res = await oppPOST(request(`/api/studio/projects/${projectId}/opportunities/0`, naming, naming ? EXTRAS(naming) : undefined), { params: Promise.resolve({ id: projectId, idx: "0" }) });
  if (!res) throw new Error("the route answered nothing");
  return { status: res.status, body: (await res.json()) as Row, cuts: h.cuts.slice(before) };
}

const sent = (): string => h.create.mock.calls.map((c) => JSON.stringify(c[0])).join("\n");
const prefsIn = (text: string) => Object.entries(PREF).filter(([, name]) => text.includes(name)).map(([ws]) => ws);

/** What a cut sent the model and saved, without the ids and times a database gives each new row. */
async function outcome(): Promise<{ params: unknown[]; saved: Row[] }> {
  const rows = (await db.query<Row>(`select * from public.studio_builds order by created_at`)).rows;
  return { params: h.create.mock.calls.map((c) => c[0]), saved: rows.map(({ id: _i, created_at: _c, updated_at: _u, cut_counted_at: _n, ...r }) => r) };
}

/** The same cut made twice: once as asked, once with EDITING_KNOWLEDGE unset; each from an empty cut table. */
async function againSwitchedOff(make: () => Promise<{ status: number }>) {
  const on = await outcome();
  await db.exec(`delete from public.studio_builds`);
  await resetCounters();
  h.create.mockClear();
  vi.stubEnv("EDITING_KNOWLEDGE", undefined as unknown as string);
  delete process.env.EDITING_KNOWLEDGE;
  expect((await make()).status).toBe(200);
  return { asked: on, off: await outcome() };
}

async function setActive(uid: string, ws: string) {
  // The active workspace is the person's own profile setting; their session can write it (adversarial.test.ts).
  const r = await pgClient(db, session(uid)).from("profiles").update({ active_workspace_id: ws }).eq("user_id", uid);
  expect(r.error).toBeNull();
}

// ---------------------------------------------------------------------------
// 1. A member of a listed owner's brand gets that brand's knowledge and no other's
// ---------------------------------------------------------------------------
describe.each(AS_ROLE)("1. %s of the listed owner's brand XA", (_title: string, role: Role) => {
  const M = person[role].MX;

  it("the context resolves to XA, owned by OL, with the role from the membership row", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    h.uid = M;
    const ctx = await resolveContext((await createClient()) as never, M);
    expect({ ownerId: ctx.ownerId, ws: ctx.workspace?.id, role: ctx.role, isOwner: ctx.isOwner }).toEqual({ ownerId: OL, ws: XA, role, isOwner: false });
  });

  it("a cut from a brief: on for OL's XA, the model is sent XA's preference and no other brand's", async () => {
    const r = await briefCut(M, PROJ[XA]);
    expect(r.status).toBe(200);
    expect(r.cuts).toEqual([expect.objectContaining({ ownerId: OL, wsId: XA, on: true })]);
    expect(prefsIn(r.cuts[0].block!)).toEqual([XA]);
    expect(prefsIn(sent())).toEqual([XA]);
    // Saved in XA under the owner's account.
    expect((await db.query(`select user_id, workspace_id from public.studio_builds`)).rows).toEqual([{ user_id: OL, workspace_id: XA }]);
  });

  it("a cut of a suggested post: the same", async () => {
    const r = await opportunityCut(M, PROJ[XA]);
    expect(r.status).toBe(200);
    expect(r.cuts).toEqual([expect.objectContaining({ ownerId: OL, wsId: XA, on: true })]);
    expect(prefsIn(sent())).toEqual([XA]);
  });
});

// ---------------------------------------------------------------------------
// 2. A signed-in person who is in no one else's brand cannot reach its knowledge by naming it
// ---------------------------------------------------------------------------
describe("2. a signed-in customer (S) who is not in XA", () => {
  it("their context is their own brand", async () => {
    const { createClient } = await import("@/lib/supabase/server");
    h.uid = S;
    const ctx = await resolveContext((await createClient()) as never, S);
    expect({ ownerId: ctx.ownerId, ws: ctx.workspace?.id, role: ctx.role }).toEqual({ ownerId: S, ws: SW, role: "owner" });
  });

  it("XA's project id, with XA's and OL's ids in the body, the query, headers and cookies: not found on both routes, no model call, no knowledge read", async () => {
    for (const make of [briefCut, opportunityCut]) {
      const r = await make(S, PROJ[XA], XA);
      expect(r.status).toBe(404);
      expect(r.body.error).toBe("That project does not exist.");
      expect(r.cuts).toEqual([]);
    }
    expect(h.create).not.toHaveBeenCalled();
    expect((await db.query(`select 1 from public.studio_builds`)).rows).toEqual([]);
  });

  it("their own project, with XA's and OL's ids in every field: the cut is theirs, off (S is not listed), nothing of XA's", async () => {
    for (const make of [briefCut, opportunityCut]) {
      const r = await make(S, PROJ[SW], XA);
      expect(r.status).toBe(200);
      expect(r.cuts).toEqual([expect.objectContaining({ ownerId: S, wsId: SW, on: false })]);
    }
    expect(prefsIn(sent())).toEqual([]);
    expect((await db.query(`select distinct user_id, workspace_id from public.studio_builds`)).rows).toEqual([{ user_id: S, workspace_id: SW }]);
  });

  it("making XA their active workspace: the profile write is accepted but ignored, the switch route and the database function refuse it", async () => {
    try {
      await setActive(S, XA);
      const { createClient } = await import("@/lib/supabase/server");
      h.uid = S;
      expect((await resolveContext((await createClient()) as never, S)).workspace?.id).toBe(SW);
      const r = await briefCut(S, PROJ[XA], XA);
      expect(r.status).toBe(404);
      expect(r.cuts).toEqual([]);
      // The switcher's route (PATCH /api/workspaces/[id]) and the function behind it.
      h.uid = S;
      const patch = await workspacePATCH(new Request(`https://sociaos.test/api/workspaces/${XA}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ active: true }) }), { params: Promise.resolve({ id: XA }) });
      expect(patch.status).toBe(404);
      expect((await setActiveWorkspace(pgClient(db, session(S)) as never, XA)).ok).toBe(false);
    } finally {
      await setActive(S, SW);
    }
  });

  it("adding themself to XA's members, or to the account list, is refused by the database", async () => {
    expect((await refused(db, session(S), `insert into public.workspace_members (workspace_id, user_id, role) values ($1, $2, 'admin')`, [XA, S])).refused).toBe(true);
    expect((await refused(db, session(S), `update public.workspace_members set user_id = $1 where workspace_id = $2`, [S, XA])).rows).toBe(0);
    expect((await refused(db, session(S), `insert into public.editing_knowledge_accounts (user_id) values ($1)`, [S])).refused).toBe(true);
    expect((await db.query(`select 1 from public.workspace_members where user_id = $1`, [S])).rows).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 3. Membership of one brand reaches no other: not the same owner's other brand, not another owner's
// ---------------------------------------------------------------------------
describe.each(AS_ROLE)("3. %s of XA only, and one in XA and in another owner's Z", (_title: string, role: Role) => {
  const M = person[role].MX;
  const DUAL = person[role].DUAL;

  it("XA's member names OL's other brand XB (project, active workspace, every field): not found, no knowledge", async () => {
    try {
      await setActive(M, XB);
      for (const make of [briefCut, opportunityCut]) {
        const r = await make(M, PROJ[XB], XB);
        expect(r.status).toBe(404);
        expect(r.cuts).toEqual([]);
      }
      const { createClient } = await import("@/lib/supabase/server");
      h.uid = M;
      expect((await resolveContext((await createClient()) as never, M)).workspace?.id).toBe(XA);
    } finally {
      await db.exec(`update public.profiles set active_workspace_id = null where user_id = '${M}'`);
    }
    expect(h.create).not.toHaveBeenCalled();
  });

  it("XA's member names another owner's brand Z: not found, no knowledge", async () => {
    try {
      await setActive(M, Z);
      for (const make of [briefCut, opportunityCut]) {
        const r = await make(M, PROJ[Z], Z);
        expect(r.status).toBe(404);
        expect(r.cuts).toEqual([]);
      }
    } finally {
      await db.exec(`update public.profiles set active_workspace_id = null where user_id = '${M}'`);
    }
    expect(h.create).not.toHaveBeenCalled();
  });

  it("XA's member cutting in XA while naming XB in every field: XA's knowledge only", async () => {
    const r = await briefCut(M, PROJ[XA], XB);
    expect(r.status).toBe(200);
    expect(r.cuts).toEqual([expect.objectContaining({ ownerId: OL, wsId: XA, on: true })]);
    expect(prefsIn(sent())).toEqual([XA]);
  });

  it("in two brands of different owners: on in the listed owner's XA, off in the unlisted owner's Z, each with only its own", async () => {
    try {
      await setActive(DUAL, XA);
      const a = await briefCut(DUAL, PROJ[XA]);
      expect(a.cuts).toEqual([expect.objectContaining({ ownerId: OL, wsId: XA, on: true })]);
      expect(prefsIn(sent())).toEqual([XA]);
      // While in XA, Z's project is not reachable either.
      expect((await briefCut(DUAL, PROJ[Z], Z)).status).toBe(404);

      h.create.mockClear();
      await setActive(DUAL, Z);
      for (const make of [briefCut, opportunityCut]) {
        const z = await make(DUAL, PROJ[Z], XA);
        expect(z.status).toBe(200);
        expect(z.cuts).toEqual([expect.objectContaining({ ownerId: OU, wsId: Z, on: false })]);
      }
      expect(prefsIn(sent())).toEqual([]);
      // And XA's project is not reachable from Z.
      expect((await briefCut(DUAL, PROJ[XA], XA)).status).toBe(404);
    } finally {
      await db.exec(`update public.profiles set active_workspace_id = null where user_id = '${DUAL}'`);
    }
  });
});

// ---------------------------------------------------------------------------
// 4. A brand whose owner is not listed, and the switch off: the cut is what it is with the switch off
// ---------------------------------------------------------------------------
describe.each(AS_ROLE)("4. %s of the unlisted owner's brand Z, and the master switch off", (_title: string, role: Role) => {
  const M = person[role].MZ;

  it.each([["from a brief", briefCut], ["of a suggested post", opportunityCut]] as const)("a cut %s: off, and the model call and the saved cut equal the same cut with EDITING_KNOWLEDGE unset", async (_n, make) => {
    const r = await make(M, PROJ[Z]);
    expect(r.status).toBe(200);
    expect(r.cuts).toEqual([expect.objectContaining({ ownerId: OU, wsId: Z, on: false })]);
    const { asked, off } = await againSwitchedOff(() => make(M, PROJ[Z]));
    expect(asked.params.length).toBeGreaterThan(0);
    expect(JSON.stringify(asked)).toBe(JSON.stringify(off));
    expect(prefsIn(JSON.stringify(asked.params))).toEqual([]);
  });

  it("someone in XA with the master switch unset: off, nothing of XA reaches the model", async () => {
    delete process.env.EDITING_KNOWLEDGE;
    const r = await briefCut(person[role].MX, PROJ[XA]);
    expect(r.status).toBe(200);
    expect(r.cuts).toEqual([expect.objectContaining({ ownerId: OL, wsId: XA, on: false })]);
    expect(prefsIn(sent())).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 5. The owner taken off the list: the next cut reads nothing, in the same process, no cache in between
// ---------------------------------------------------------------------------
describe.each(AS_ROLE)("5. %s of XA when OL is removed from the list", (_title: string, role: Role) => {
  const M = person[role].MX;

  it.each([["from a brief", briefCut], ["of a suggested post", opportunityCut]] as const)("a cut %s: on, then OL's row deleted, the next cut is off and equals the switch-off cut", async (_n, make) => {
    try {
      const first = await make(M, PROJ[XA]);
      expect(first.cuts).toEqual([expect.objectContaining({ on: true })]);
      expect(prefsIn(sent())).toEqual([XA]);

      await db.exec(`delete from public.studio_builds`);
      await resetCounters();
      h.create.mockClear();
      // As Noah would, in the SQL editor (README "Rollout": disable one account).
      await db.exec(`delete from public.editing_knowledge_accounts where user_id = '${OL}'`);
      const next = await make(M, PROJ[XA]);
      expect(next.status).toBe(200);
      expect(next.cuts).toEqual([expect.objectContaining({ ownerId: OL, wsId: XA, on: false })]);
      expect(prefsIn(sent())).toEqual([]);
      const { asked, off } = await againSwitchedOff(() => make(M, PROJ[XA]));
      expect(JSON.stringify(asked)).toBe(JSON.stringify(off));
    } finally {
      await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${OL}', 'TEST account') on conflict do nothing`);
    }
  });
});

// ---------------------------------------------------------------------------
// No active workspace: off even for a listed owner (README "Rollout")
// ---------------------------------------------------------------------------
describe("a cut with no active workspace", () => {
  it("OL with both brands paused has no active workspace; the cut is made in no brand and is off", async () => {
    try {
      await db.exec(`update public.workspaces set plan_suspended_at = now() where owner_id = '${OL}'`);
      const { createClient } = await import("@/lib/supabase/server");
      h.uid = OL;
      expect((await resolveContext((await createClient()) as never, OL)).workspace).toBeNull();
      const r = await briefCut(OL, PROJ[XA]);
      expect(r.status).toBe(200);
      expect(r.cuts).toEqual([expect.objectContaining({ ownerId: OL, wsId: null, on: false })]);
      expect(prefsIn(sent())).toEqual([]);
    } finally {
      await db.exec(`update public.workspaces set plan_suspended_at = null where owner_id = '${OL}'`);
    }
  });
});

// ---------------------------------------------------------------------------
// The switch-off snapshot (lib/studioClips/__snapshots__/cutFunctions.flag-off.json), untouched
// ---------------------------------------------------------------------------
// The snapshot was written from fixed inputs (owner "u-test", brand WS_A, project "p-test", an in-memory table) by
// lib/studioClips/cutKnowledge.wiring.test.ts. Here the same two cuts are made from those inputs, but the knowledge
// decision and its reads are made for an identity the routes' context resolved above on the real database (its owner,
// brand and client), so a member's access decides whether anything of a brand reaches the model. The file is read and
// compared, never written.
describe.each(AS_ROLE)("the switch-off snapshot, with the decision made for %s's resolved identity", (_title: string, role: Role) => {
  const SNAPSHOT = readFileSync(join(process.cwd(), "lib/studioClips/__snapshots__/cutFunctions.flag-off.json"), "utf8");
  const OWNER = "u-test";
  const T = "2026-11-29T00:00:00.000Z";
  const ACCT: AccountContext = { niche: "TEST cafe", location: null, goals: null, brand: null, ownerId: OWNER, learned: null, playbook: null, audio: "TEST sound line" };
  const project: ProjectRow = {
    id: "p-test", user_id: OWNER, workspace_id: WS_A, created_by: OWNER, title: "TEST project", status: "ready", progress: null, batch: null,
    yield: { opportunities: [{ ...FIXTURE_OPP, idx: 0 }] } as never, error: null, created_at: T, updated_at: T,
  };
  // The wiring test's in-memory table, as it is there.
  function fakeDb() {
    const clip = (i: number): Row => {
      const c = FIXTURE_CLIPS[i];
      return {
        id: c.id, project_id: project.id, user_id: project.user_id, workspace_id: project.workspace_id, position: c.position, fingerprint: `f${i}`, name: c.name, mime: "video/mp4", bytes: 1,
        duration_s: c.durationSec, width: 1080, height: 1920, recorded_at: null, source_path: null, frames: [], audio_path: null, facts: null,
        transcript: c.transcript, card: c.card, status: "ready", error: null, expires_at: null, purged_at: null, created_at: T, updated_at: T,
      };
    };
    const tables: Record<string, Row[]> = { studio_clips: [clip(0), clip(1)], studio_builds: [] };
    const from = (table: string) => {
      const filters: ((r: Row) => boolean)[] = [];
      let written: Row | null = null;
      const result = () => (written ? { data: [{ id: "b-test", created_at: T, edl_history: [], ...written }], error: null } : { data: (tables[table] ?? []).filter((r) => filters.every((f) => f(r))), error: null });
      const q: Record<string, unknown> = {
        select: () => q,
        insert: (r: Row) => { written = r; (tables[table] ??= []).push(r); return q; },
        upsert: (r: Row) => { written = r; (tables[table] ??= []).push(r); return q; },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; },
        lte: (c: string, v: number) => { filters.push((r) => (r[c] as number) <= v); return q; },
        gte: (c: string, v: number) => { filters.push((r) => (r[c] as number) >= v); return q; },
        order: () => q, limit: () => q, in: () => q, is: () => q, not: () => q,
        single: async () => ({ data: result().data[0] ?? null, error: null }),
        maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result()).then(ok, bad),
      };
      return q;
    };
    return { client: { from } as never, tables };
  }
  async function snapshotCuts(uid: string) {
    const { createClient } = await import("@/lib/supabase/server");
    h.uid = uid;
    const ctx = await resolveContext((await createClient()) as never, uid);
    h.as = { ownerId: ctx.ownerId, wsId: ctx.workspace?.id ?? null, client: ctx.client };
    const a = fakeDb();
    await buildFromBrief(a.client, { ownerId: OWNER, wsId: WS_A, project, acct: ACCT, prompt: TYPED, reference: null, knowledge: { patternScope: `${OWNER}:${WS_A}` } });
    const b = fakeDb();
    await buildOpportunity(b.client, { ownerId: OWNER, wsId: WS_A, project, idx: 0, acct: ACCT, knowledge: { patternScope: `${OWNER}:${WS_A}` } });
    const strip = (r: Row) => ({ ...r, updated_at: "(now)" });
    return JSON.stringify({ params: h.create.mock.calls.map((c) => c[0]), saved: [...a.tables.studio_builds, ...b.tables.studio_builds].map(strip) }, null, 2);
  }

  it("someone in the unlisted owner's Z: equal to the snapshot", async () => {
    expect(await snapshotCuts(person[role].MZ)).toBe(SNAPSHOT);
    expect(h.cuts.map((c) => [c.ownerId, c.wsId, c.on])).toEqual([[OU, Z, false], [OU, Z, false]]);
  });

  it("someone in XA after OL is removed from the list: equal to the snapshot", async () => {
    try {
      await db.exec(`delete from public.editing_knowledge_accounts where user_id = '${OL}'`);
      expect(await snapshotCuts(person[role].MX)).toBe(SNAPSHOT);
      expect(h.cuts.map((c) => c.on)).toEqual([false, false]);
    } finally {
      await db.exec(`insert into public.editing_knowledge_accounts (user_id, note) values ('${OL}', 'TEST account') on conflict do nothing`);
    }
  });

  it("the control: someone in XA while OL is listed is not equal to it (XA's knowledge reached the model)", async () => {
    const out = await snapshotCuts(person[role].MX);
    expect(h.cuts.map((c) => c.on)).toEqual([true, true]);
    expect(out).not.toBe(SNAPSHOT);
    expect(prefsIn(out)).toEqual([XA]);
  });
});
