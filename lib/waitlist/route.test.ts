// The public waitlist route and the server step behind it, with the database,
// the rate limiter and the email provider stood in for.
import { beforeEach, describe, expect, it, vi } from "vitest";

const rate = vi.hoisted(() => ({ result: "ok" as "ok" | "limited" | "unavailable", keys: [] as string[] }));
vi.mock("@/lib/oauth/runtime", () => ({
  addressKey: () => "addr",
  rateHit: async (key: string) => { rate.keys.push(key); return rate.result; },
}));

type Row = { id: string; email: string; source: string | null; position: number; promo_code: string | null; confirmation_sent_at: string | null };
const store = vi.hoisted(() => ({ rows: [] as Row[], fail: null as null | { code: string; message: string }, on: true, noRpc: false }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => !store.on ? null : ({
    // waitlist_join (supabase/waitlist-launch.sql): next number, codes for the first 100, same row for the same address.
    rpc: async (_fn: string, a: { p_email: string; p_source: string | null }) => {
      if (store.noRpc) return { data: null, error: { code: "PGRST202", message: "Could not find the function public.waitlist_join" } };
      if (store.fail) return { data: null, error: store.fail };
      const had = store.rows.find((r) => r.email === a.p_email);
      if (had) return { data: [{ row_id: had.id, row_position: had.position, row_promo_code: had.promo_code, created: false, total: store.rows.length }], error: null };
      const n = store.rows.length + 1;
      const r: Row = { id: `id-${n}`, email: a.p_email, source: a.p_source, position: n, promo_code: n <= 100 ? `SOCIA-${String(n).padStart(3, "0")}-ABCDEF` : null, confirmation_sent_at: null };
      store.rows.push(r);
      return { data: [{ row_id: r.id, row_position: r.position, row_promo_code: r.promo_code, created: true, total: store.rows.length }], error: null };
    },
    from: () => ({
      upsert: (row: { email: string; source: string | null }) => ({
        select: async () => {
          if (store.rows.some((r) => r.email === row.email)) return { data: [], error: null };
          store.rows.push({ id: `id-${store.rows.length + 1}`, ...row, position: 0, promo_code: null, confirmation_sent_at: null });
          return { data: [{ id: "x" }], error: null };
        },
      }),
      // update(patch).eq("id", id) then .is(col, null).select() (claim) or .eq(col, stamp) (release)
      update: (patch: { confirmation_sent_at: string | null }) => ({
        eq: (_c: string, id: string) => {
          const r = store.rows.find((x) => x.id === id);
          return {
            is: () => ({ select: async () => { if (r && r.confirmation_sent_at == null) { r.confirmation_sent_at = patch.confirmation_sent_at; return { data: [{ id }], error: null }; } return { data: [], error: null }; } }),
            eq: async (_c2: string, stamp: string) => { if (r && r.confirmation_sent_at === stamp) r.confirmation_sent_at = patch.confirmation_sent_at; return { error: null }; },
          };
        },
      }),
    }),
  }),
}));

const alarms = vi.hoisted(() => ({ raised: [] as string[] }));
vi.mock("@/lib/providerAlarm", () => ({ raiseAdminAlarm: (a: { fingerprint: string }) => { alarms.raised.push(a.fingerprint); } }));

const mail = vi.hoisted(() => ({ sent: [] as string[], members: [] as { position: number; promoCode: string | null }[], ok: true, configured: true }));
const result = () => (mail.ok ? "sent" : "refused");
vi.mock("./confirmEmail", () => ({ sendConfirmation: async (to: string, m: { position: number; promoCode: string | null }) => { mail.sent.push(to); mail.members.push(m); return result(); }, emailConfigured: () => mail.configured, idempotencyKey: (k: string, ids: string[]) => `${k}:${ids.join(",")}` }));
vi.mock("@/lib/waitlist/confirmEmail", () => ({ sendConfirmation: async (to: string, m: { position: number; promoCode: string | null }) => { mail.sent.push(to); mail.members.push(m); return result(); }, emailConfigured: () => mail.configured, idempotencyKey: (k: string, ids: string[]) => `${k}:${ids.join(",")}` }));

// Work scheduled to run after the response (next/server's after()).
const later = vi.hoisted(() => ({ fns: [] as (() => Promise<void>)[] }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => Promise<void>) => { later.fns.push(fn); } }));
const runLater = async () => { const f = later.fns.splice(0); for (const fn of f) await fn(); };

import { POST } from "@/app/api/waitlist/route";
import { waitlistCsv } from "./server";

const post = (body: unknown, site: string | null = "same-origin", origin?: string) =>
  POST(new Request("http://localhost/api/waitlist", { method: "POST", headers: { "content-type": "application/json", ...(site ? { "sec-fetch-site": site } : {}), ...(origin ? { origin } : {}) }, body: JSON.stringify(body) }));

beforeEach(() => {
  rate.result = "ok"; rate.keys = [];
  store.rows = []; store.fail = null; store.on = true; store.noRpc = false;
  mail.sent = []; mail.members = []; mail.ok = true; mail.configured = true; later.fns = []; alarms.raised = [];
});

describe("POST /api/waitlist", () => {
  it("adds a new address once, in its stored form, tells it its number, and emails it once, after the response", async () => {
    const r = await post({ email: "  Noah@Example.com ", source: "instagram" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, already: false, confirms: true, position: 1, supporter: true, total: 1 });
    expect(store.rows).toMatchObject([{ email: "noah@example.com", source: "instagram" }]);
    expect(mail.sent).toEqual([]);
    await runLater();
    expect(mail.sent).toEqual(["noah@example.com"]);
    expect(mail.members).toEqual([{ position: 1, promoCode: "SOCIA-001-ABCDEF" }]);
    expect(store.rows[0].confirmation_sent_at).toBeTruthy();
  });

  it("tells a repeat address only that it is on the list, never its number, and sends it nothing", async () => {
    await post({ email: "noah@example.com" });
    await runLater();
    const again = await post({ email: "NOAH@example.com" });
    expect(again.status).toBe(200);
    const body = await again.json();
    expect(body).toEqual({ ok: true, already: true, confirms: true, total: 1 });
    expect(body).not.toHaveProperty("position");
    expect(later.fns).toHaveLength(0);
    expect(store.rows).toHaveLength(1);
    expect(mail.sent).toEqual(["noah@example.com"]);
  });

  it("gives the 101st a number but no discount, and tells the admins once at 100", async () => {
    for (let i = 1; i <= 99; i++) store.rows.push({ id: `id-${i}`, email: `p${i}@example.com`, source: null, position: i, promo_code: `C${i}`, confirmation_sent_at: "x" });
    expect(await (await post({ email: "hundred@example.com" })).json()).toMatchObject({ position: 100, supporter: true, total: 100 });
    await runLater();
    expect(alarms.raised).toEqual(["waitlist-goal-100"]);
    expect(await (await post({ email: "late@example.com" })).json()).toMatchObject({ position: 101, supporter: false, total: 101 });
    await runLater();
    // Checked again on every later join; the alert itself is recorded once (one fingerprint).
    expect(new Set(alarms.raised)).toEqual(new Set(["waitlist-goal-100"]));
    expect(mail.members.at(-1)).toEqual({ position: 101, promoCode: null });
  });

  it("says confirmations are off when the provider isn't set up", async () => {
    mail.configured = false;
    expect(await (await post({ email: "a@example.com" })).json()).toMatchObject({ ok: true, confirms: false, position: 1 });
    expect(await (await post({ email: "a@example.com" })).json()).toMatchObject({ ok: true, already: true, confirms: false });
  });

  it("leaves confirmation_sent_at empty when the provider refused, so a retry can send it", async () => {
    mail.ok = false;
    await post({ email: "a@example.com" });
    await runLater();
    expect(store.rows[0].confirmation_sent_at).toBeNull();
  });

  it("still takes sign-ups, without numbers, before waitlist-launch.sql has run", async () => {
    store.noRpc = true;
    expect(await (await post({ email: "a@example.com" })).json()).toEqual({ ok: true, already: false, confirms: true, total: null });
    expect(store.rows).toHaveLength(1);
  });

  it("refuses an address that isn't one, before touching the limiter", async () => {
    const r = await post({ email: "noah@" });
    expect(r.status).toBe(400);
    expect(rate.keys).toEqual([]);
    expect(store.rows).toHaveLength(0);
  });

  it("answers a bot that filled the hidden field as if it worked, and saves nothing", async () => {
    const r = await post({ email: "bot@example.com", hp: "Spam Inc" });
    expect(await r.json()).toEqual({ ok: true, already: true, confirms: true });
    expect(later.fns).toHaveLength(0);
    expect(store.rows).toHaveLength(0);
    expect(mail.sent).toEqual([]);
  });

  it("refuses requests from other sites", async () => {
    expect((await post({ email: "a@example.com" }, "cross-site")).status).toBe(403);
    expect((await post({ email: "a@example.com" }, null)).status).toBe(403);
    expect((await post({ email: "a@example.com" }, null, "https://evil.example")).status).toBe(403);
    expect((await post({ email: "a@example.com" }, null, "http://localhost")).status).toBe(200);
    expect(store.rows).toHaveLength(1);
    store.rows = [];
    expect(store.rows).toHaveLength(0);
  });

  it("limits per network address and overall, and refuses when the limiter can't be checked", async () => {
    rate.result = "limited";
    expect((await post({ email: "a@example.com" })).status).toBe(429);
    rate.result = "unavailable";
    expect((await post({ email: "a@example.com" })).status).toBe(503);
    expect(rate.keys).toContain("waitlist:addr");
    expect(store.rows).toHaveLength(0);
  });

  it("says plainly when the table isn't there yet or the database fails", async () => {
    store.fail = { code: "42P01", message: 'relation "waitlist_signups" does not exist' };
    const r = await post({ email: "a@example.com" });
    expect(r.status).toBe(503);
    expect((await r.json()).error).toMatch(/isn't open yet/);
    store.on = false;
    expect((await post({ email: "a@example.com" })).status).toBe(503);
  });

  it("keeps the source short and plain", async () => {
    await post({ email: "s@example.com", source: "<script>tiktok</script>" });
    expect(store.rows[0].source).toBe("scripttiktokscript");
  });
});

describe("waitlistCsv", () => {
  it("quotes every cell and neutralises spreadsheet formulas", () => {
    const csv = waitlistCsv([{ email: "=cmd@example.com", created_at: "2026-12-05T10:00:00Z", source: 'a"b', confirmation_sent_at: null, position: 7, promo_code: "SOCIA-007-ABCDEF" }]);
    expect(csv).toBe('position,email,joined_at,source,promo_code,confirmation_sent_at,launch_email_sent_at\r\n"7","\'=cmd@example.com","2026-12-05T10:00:00Z","a""b","SOCIA-007-ABCDEF","",""\r\n');
  });
});
