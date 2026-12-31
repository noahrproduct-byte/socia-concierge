// Owed emails: claimed before sending, released when the provider refuses, never sent twice.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { id: string; email: string; position: number; promo_code: string | null; launch_email_sent_at: string | null; confirmation_sent_at: string | null };
const db = vi.hoisted(() => ({ rows: [] as Row[] }));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => ({
    from: () => ({
      select: () => ({ is: (col: keyof Row) => ({ order: () => ({ limit: async (n: number) => ({ data: db.rows.filter((r) => r[col] == null).sort((a, b) => a.position - b.position).slice(0, n).map((r) => ({ ...r })), error: null }) }) }) }),
      update: (patch: Partial<Row>) => ({
        in: (_c: string, ids: string[]) => ({
          is: (col: keyof Row) => ({ select: async () => { const hit = db.rows.filter((r) => ids.includes(r.id) && r[col] == null); hit.forEach((r) => Object.assign(r, patch)); return { data: hit.map((r) => ({ id: r.id })), error: null }; } }),
          eq: async (col: keyof Row, v: string) => { db.rows.filter((r) => ids.includes(r.id) && r[col] === v).forEach((r) => Object.assign(r, patch)); return { error: null }; },
        }),
      }),
    }),
  }),
}));
vi.mock("@/lib/providerAlarm", () => ({ raiseAdminAlarm: () => {} }));

import { sendPending } from "./server";
import { launchEmail } from "./confirmEmail";

// After the launch offer, when the first 100's code is in their email (during it the email describes the offer).
const build = (r: { position: number | null; promo_code: string | null }) => launchEmail({ position: r.position ?? 0, promoCode: r.promo_code }, Date.parse("2027-01-21T00:00:00-06:00"));

beforeEach(() => {
  db.rows = Array.from({ length: 150 }, (_, i) => ({ id: `r${i + 1}`, email: `p${i + 1}@example.com`, position: i + 1, promo_code: i < 100 ? `C${i + 1}` : null, launch_email_sent_at: null, confirmation_sent_at: "x" }));
});

describe("sendPending", () => {
  it("sends everyone once, in batches of 100, and a repeat sends nothing", async () => {
    const got: string[] = [];
    const send = vi.fn(async (b: { to: string }[]) => { got.push(...b.map((x) => x.to)); return "sent" as const; });
    expect(await sendPending("launch", build, send)).toEqual({ sent: 150, failed: 0, unconfirmed: 0 });
    expect(send.mock.calls.map((c) => c[0].length)).toEqual([100, 50]);
    expect(new Set(got).size).toBe(150);
    expect(await sendPending("launch", build, send)).toEqual({ sent: 0, failed: 0, unconfirmed: 0 });
  });

  it("releases a refused batch for the next try, and never sends it twice in one run", async () => {
    let first = true;
    const send = vi.fn(async () => { if (first) { first = false; return "refused" as const; } return "sent" as const; });
    expect(await sendPending("launch", build, send)).toEqual({ sent: 50, failed: 100, unconfirmed: 0 });
    expect(db.rows.filter((r) => r.launch_email_sent_at == null)).toHaveLength(100);
    expect(await sendPending("launch", build, async () => "sent" as const)).toEqual({ sent: 100, failed: 0, unconfirmed: 0 });
    expect(db.rows.every((r) => r.launch_email_sent_at)).toBe(true);
  });

  it("leaves a batch with no answer marked sent, so a retry never sends it twice", async () => {
    expect(await sendPending("launch", build, async () => "unknown" as const)).toEqual({ sent: 0, failed: 0, unconfirmed: 150 });
    expect(await sendPending("launch", build, async () => "sent" as const)).toEqual({ sent: 0, failed: 0, unconfirmed: 0 });
  });

  it("puts the code in the first 100's emails only", async () => {
    const mails: { to: string; email: { text: string } }[] = [];
    await sendPending("launch", build, async (b) => { mails.push(...b); return "sent" as const; });
    expect(mails.find((m) => m.to === "p100@example.com")!.email.text).toContain("C100");
    expect(mails.find((m) => m.to === "p101@example.com")!.email.text).not.toMatch(/promo code/i);
  });
});
