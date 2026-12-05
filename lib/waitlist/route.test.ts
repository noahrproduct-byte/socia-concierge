// The public waitlist route and the server step behind it, with the database,
// the rate limiter and the email provider stood in for.
import { beforeEach, describe, expect, it, vi } from "vitest";

const rate = vi.hoisted(() => ({ result: "ok" as "ok" | "limited" | "unavailable", keys: [] as string[] }));
vi.mock("@/lib/oauth/runtime", () => ({
  addressKey: () => "addr",
  rateHit: async (key: string) => { rate.keys.push(key); return rate.result; },
}));

type Row = { id: string; email: string; source: string | null; confirmation_sent_at?: string };
const store = vi.hoisted(() => ({ rows: [] as Row[], fail: null as null | { code: string; message: string }, on: true }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => !store.on ? null : ({
    from: () => ({
      upsert: (row: { email: string; source: string | null }) => ({
        select: async () => {
          if (store.fail) return { data: null, error: store.fail };
          if (store.rows.some((r) => r.email === row.email)) return { data: [], error: null };
          const r = { id: `id-${store.rows.length + 1}`, ...row };
          store.rows.push(r);
          return { data: [{ id: r.id }], error: null };
        },
      }),
      update: (patch: { confirmation_sent_at: string }) => ({ eq: async (_c: string, id: string) => { const r = store.rows.find((x) => x.id === id); if (r) r.confirmation_sent_at = patch.confirmation_sent_at; return { error: null }; } }),
    }),
  }),
}));

const mail = vi.hoisted(() => ({ sent: [] as string[], ok: true, configured: true }));
vi.mock("./confirmEmail", () => ({ sendConfirmation: async (to: string) => { mail.sent.push(to); return mail.ok; }, emailConfigured: () => mail.configured }));
vi.mock("@/lib/waitlist/confirmEmail", () => ({ sendConfirmation: async (to: string) => { mail.sent.push(to); return mail.ok; }, emailConfigured: () => mail.configured }));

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
  store.rows = []; store.fail = null; store.on = true;
  mail.sent = []; mail.ok = true; mail.configured = true; later.fns = [];
});

describe("POST /api/waitlist", () => {
  it("adds a new address once, in its stored form, and emails it once, after the response", async () => {
    const r = await post({ email: "  Noah@Example.com ", source: "instagram" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, confirms: true });
    expect(store.rows).toMatchObject([{ email: "noah@example.com", source: "instagram" }]);
    expect(mail.sent).toEqual([]);
    await runLater();
    expect(mail.sent).toEqual(["noah@example.com"]);
    expect(store.rows[0].confirmation_sent_at).toBeTruthy();
  });

  it("answers a duplicate exactly as it answers a new address, and sends it nothing", async () => {
    const first = await post({ email: "noah@example.com" });
    await runLater();
    const again = await post({ email: "NOAH@example.com" });
    expect(again.status).toBe(first.status);
    expect(await again.json()).toEqual({ ok: true, confirms: true });
    expect(later.fns).toHaveLength(0);
    expect(store.rows).toHaveLength(1);
    expect(mail.sent).toEqual(["noah@example.com"]);
  });

  it("says confirmations are off when the provider isn't set up, for every address", async () => {
    mail.configured = false;
    expect(await (await post({ email: "a@example.com" })).json()).toEqual({ ok: true, confirms: false });
    expect(await (await post({ email: "a@example.com" })).json()).toEqual({ ok: true, confirms: false });
  });

  it("leaves confirmation_sent_at empty when the provider refused", async () => {
    mail.ok = false;
    await post({ email: "a@example.com" });
    await runLater();
    expect(store.rows[0].confirmation_sent_at).toBeUndefined();
  });

  it("refuses an address that isn't one, before touching the limiter", async () => {
    const r = await post({ email: "noah@" });
    expect(r.status).toBe(400);
    expect(rate.keys).toEqual([]);
    expect(store.rows).toHaveLength(0);
  });

  it("answers a bot that filled the hidden field as if it worked, and saves nothing", async () => {
    const r = await post({ email: "bot@example.com", hp: "Spam Inc" });
    expect(await r.json()).toEqual({ ok: true, confirms: true });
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
    const csv = waitlistCsv([{ email: "=cmd@example.com", created_at: "2026-12-05T10:00:00Z", source: 'a"b', confirmation_sent_at: null }]);
    expect(csv).toBe('email,joined_at,source,confirmation_sent_at\r\n"\'=cmd@example.com","2026-12-05T10:00:00Z","a""b",""\r\n');
  });
});
