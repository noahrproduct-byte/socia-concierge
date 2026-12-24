import { describe, it, expect } from "vitest";
import { datedItems, entryFor, mondayOf, todayContent } from "./todayContent";

const TZ = "America/Chicago";
type Item = { day: string; concept: string; hook: string; format: string; id?: string };
const plan = (id: string, created_at: string, days: string[], extra: { weekOf?: string } = {}) => ({
  id,
  created_at,
  data: { ...extra, weeklyPlan: days.map((day, k): Item => ({ day, concept: `${id}-${k}`, hook: "", format: "Reel", id: `${id}-item-${k}` })) as never },
});

describe("which plan a day belongs to", () => {
  it("a plan made on Sunday is next week's: Monday's post lands on Monday", () => {
    // Sunday 20 December 2026, afternoon in Chicago.
    const p = plan("A", "2026-12-20T20:00:00Z", ["Monday", "Wednesday", "Friday"]);
    const got = datedItems([p], TZ, "2026-12-21", 7);
    expect(got.map((g) => [g.date, g.item.day])).toEqual([["2026-12-21", "Monday"], ["2026-12-23", "Wednesday"], ["2026-12-25", "Friday"]]);
  });

  it("only the window's days are kept", () => {
    const p = plan("A", "2026-12-20T20:00:00Z", ["Monday", "Wednesday", "Sunday"]);
    expect(datedItems([p], TZ, "2026-12-22", 3).map((g) => g.date)).toEqual(["2026-12-23"]);
  });

  it("the newest plan for a week wins; an older week's plan still fills its own days", () => {
    const old = plan("OLD", "2026-12-15T15:00:00Z", ["Monday", "Saturday", "Sunday"]); // a Tuesday: week of Dec 14
    const remade = plan("NEW", "2026-12-20T22:00:00Z", ["Tuesday"]); // Sunday: week of Dec 21
    const older = plan("OLDER", "2026-12-19T15:00:00Z", ["Monday", "Tuesday"]); // Saturday: also week of Dec 21, older
    const got = datedItems([remade, older, old], TZ, "2026-12-19", 7);
    expect(got.map((g) => [g.date, g.plan.id])).toEqual([["2026-12-19", "OLD"], ["2026-12-20", "OLD"], ["2026-12-22", "NEW"]]);
  });

  it("a plan asked for a named week (weekOf) lands in that week", () => {
    const p = plan("W", "2026-12-21T15:00:00Z", ["Monday"], { weekOf: "2026-12-28" });
    expect(datedItems([p], TZ, "2026-12-21", 14).map((g) => g.date)).toEqual(["2026-12-28"]);
  });

  it("a day that isn't a weekday is left out rather than guessed", () => {
    const p = plan("A", "2026-12-20T20:00:00Z", ["Launch day", "Monday"]);
    expect(datedItems([p], TZ, "2026-12-21", 7).map((g) => g.item.day)).toEqual(["Monday"]);
  });
});

describe("the Monday of a week", () => {
  it("finds the Monday for every day of the week", () => {
    expect(mondayOf("2026-12-21")).toBe("2026-12-21");
    expect(mondayOf("2026-12-23")).toBe("2026-12-21");
    expect(mondayOf("2026-12-27")).toBe("2026-12-21");
    expect(mondayOf("2027-01-01")).toBe("2026-12-28");
  });
});

describe("a plan post's Calendar entry", () => {
  const row = (id: string, plan_day: string, created_at: string, plan_item_id: string | null = null) => ({ id, plan_id: "P", plan_day, status: "draft" as const, created_at, scheduled_at: "2026-12-21T18:00:00Z", media_path: null, media_url: null, published_media_id: null, plan_item_id });

  it("the entry made for its id wins over the day's", () => {
    const rows = [row("day", "Monday", "2026-12-21T10:00:00Z"), row("mine", "Monday", "2026-12-20T10:00:00Z", "item-1")];
    expect(entryFor("P", { id: "item-1", day: "Monday" }, rows)?.id).toBe("mine");
  });

  it("an entry made for another post of the plan never stands in for this one", () => {
    const rows = [row("other", "Monday", "2026-12-21T10:00:00Z", "item-2")];
    expect(entryFor("P", { id: "item-1", day: "Monday" }, rows)).toBeNull();
  });

  it("without ids, the newest entry for the same weekday is the post's", () => {
    const rows = [row("old", "Monday", "2026-12-20T10:00:00Z"), row("new", "monday", "2026-12-21T10:00:00Z")];
    expect(entryFor("P", { day: "Monday" }, rows)?.id).toBe("new");
  });
});

// A small stand-in for the Supabase client: rows per table, filtered by eq/in, a column list that can be "missing"
// (a migration not run), order and limit. Enough to run the loader end to end without a database.
type Row = Record<string, unknown>;
function fakeClient(tables: Record<string, Row[]>, missing: Record<string, string[]> = {}) {
  return {
    from(table: string) {
      let rows = [...(tables[table] ?? [])];
      let cols = "";
      const q = {
        select(c: string) { cols = c; return q; },
        eq(k: string, v: unknown) { rows = rows.filter((r) => r[k] === v); return q; },
        in(k: string, vs: unknown[]) { rows = rows.filter((r) => vs.includes(r[k])); return q; },
        order(k: string, o: { ascending: boolean }) { rows.sort((a, b) => (String(a[k]) < String(b[k]) ? 1 : -1) * (o.ascending ? -1 : 1)); return q; },
        limit(n: number) { rows = rows.slice(0, n); return q; },
        async maybeSingle() { return { data: rows[0] ?? null, error: null }; },
        then(ok: (v: { data: Row[] | null; error: { message: string } | null }) => unknown) {
          const gone = (missing[table] ?? []).find((c) => cols.split(",").map((x) => x.trim()).includes(c));
          return Promise.resolve(gone ? { data: null, error: { message: `column ${table}.${gone} does not exist` } } : { data: rows, error: null }).then(ok);
        },
      };
      return q;
    },
  };
}

describe("todayContent, end to end on stored rows", () => {
  const OWNER = "owner-1";
  const PLAN = "plan-1";
  const PROJECT = "55555555-5555-4555-8555-555555555555";
  // Monday 21 December 2026, 9:00 in Chicago; the plan was made the Sunday before, so it is this week's.
  const NOW = new Date("2026-12-21T15:00:00Z");
  const item = (day: string, extra: Record<string, unknown> = {}) => ({ id: `id-${day}`, day, concept: `${day} idea`, hook: `${day} hook`, format: "Reel", beats: [{ label: "A", from: 0, to: 8, show: "x" }], ...extra });
  const base = () => ({
    profiles: [{ user_id: OWNER, brand_detail: { timezone: TZ } }],
    plans: [{ id: PLAN, user_id: OWNER, created_at: "2026-12-20T20:00:00Z", data: { weeklyPlan: [item("Monday"), item("Tuesday", { autopilot: { project: PROJECT, at: "2026-12-20T21:00:00Z" } }), item("Friday")] } }],
    scheduled_posts: [
      { id: "cal-mon", user_id: OWNER, plan_id: PLAN, plan_day: "Monday", status: "scheduled", created_at: "2026-12-20T22:00:00Z", scheduled_at: "2026-12-22T00:00:00Z", media_path: "a.mp4", media_url: null, plan_item_id: null, review_status: null, ready_at: null },
      // Autopilot's saved draft: no plan link, reached only through studio_builds.post_id.
      { id: "ap-post", user_id: OWNER, plan_id: null, plan_day: null, status: "draft", created_at: "2026-12-20T23:00:00Z", scheduled_at: null, media_path: "b.mp4", media_url: null, plan_item_id: null, review_status: null, ready_at: null },
    ] as Row[],
    studio_builds: [{ user_id: OWNER, project_id: PROJECT, post_id: "ap-post", updated_at: "2026-12-20T23:00:00Z" }] as Row[],
    post_destinations: [] as Row[],
    post_approvals: [] as Row[],
  });
  const ctx = (tables: Record<string, Row[]>, role: "owner" | "member" = "owner", missing: Record<string, string[]> = {}) =>
    ({ viewerId: OWNER, ownerId: OWNER, workspace: null, role, client: fakeClient(tables, missing), isOwner: role === "owner" }) as never;

  it("dates the week in the owner's zone and reads each post's status from the Calendar and the editor", async () => {
    const out = await todayContent(ctx(base()), NOW);
    expect(out.today).toBe("2026-12-21");
    expect(out.todayItems.map((i) => [i.day, i.status, i.next])).toEqual([["Monday", "scheduled", "Your post is scheduled for today at 6:00 PM."]]);
    expect(out.upcoming.map((i) => [i.date, i.status, i.postId])).toEqual([["2026-12-22", "ready_for_approval", "ap-post"], ["2026-12-25", "needs_footage", null]]);
    expect(out.upcoming[1].seconds).toBe(8);
  });

  it("a cancelled editor post no longer counts", async () => {
    const t = base();
    t.scheduled_posts[1].status = "cancelled";
    const out = await todayContent(ctx(t), NOW);
    expect(out.upcoming[0].status).toBe("in_creation");
  });

  it("a member sees a submitted video as waiting for approval", async () => {
    const t = base();
    t.post_approvals.push({ user_id: OWNER, post_id: "ap-post", status: "pending", submitted_at: "2026-12-21T00:00:00Z" });
    const out = await todayContent(ctx(t, "member"), NOW);
    expect(out.upcoming[0].next).toBe("Your video is waiting for approval.");
  });

  it("still reads every post when the later Calendar columns are missing", async () => {
    const out = await todayContent(ctx(base(), "owner", { scheduled_posts: ["plan_item_id"] }), NOW);
    expect(out.todayItems[0].status).toBe("scheduled");
  });

  it("the week runs Monday to Sunday and keeps the days already gone", async () => {
    // Wednesday 23 December 2026 in Chicago: Monday's post is in the week, not in today or what's coming up.
    const out = await todayContent(ctx(base()), new Date("2026-12-23T15:00:00Z"));
    expect(out.weekStart).toBe("2026-12-21");
    expect(out.week.map((i) => i.date)).toEqual(["2026-12-21", "2026-12-22", "2026-12-25"]);
    expect(out.todayItems).toEqual([]);
    expect(out.upcoming.map((i) => i.date)).toEqual(["2026-12-25"]);
    expect(out.hasPlan).toBe(true);
  });

  it("another owner's plan and posts are never read", async () => {
    const t = base();
    for (const r of [...t.plans, ...t.scheduled_posts, ...t.studio_builds]) r.user_id = "someone-else";
    const out = await todayContent(ctx(t), NOW);
    expect(out.hasPlan).toBe(false);
    expect(out.todayItems).toEqual([]);
  });
});
