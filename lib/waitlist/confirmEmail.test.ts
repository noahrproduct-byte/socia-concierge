import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmationEmail, emailConfigured, idempotencyKey, launchEmail, sendBatch, sendConfirmation } from "./confirmEmail";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const SUPPORTER = { position: 68, promoCode: "SOCIA-068-7F3A9C" };
const LATE = { position: 123, promoCode: null };

describe("waitlist emails", () => {
  it("sends nothing without a provider key and sender", async () => {
    vi.stubEnv("RESEND_API_KEY", ""); vi.stubEnv("WAITLIST_FROM_EMAIL", "");
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect(emailConfigured()).toBe(false);
    expect(await sendConfirmation("a@example.com", SUPPORTER)).toBe("refused");
    expect(await sendBatch([{ to: "a@example.com", email: launchEmail(SUPPORTER) }])).toBe("refused");
    expect(f).not.toHaveBeenCalled();
  });

  it("sends one branded email through Resend and reports what the provider said", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key"); vi.stubEnv("WAITLIST_FROM_EMAIL", "SOCIA <hello@sociaos.com>");
    const f = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", f);
    expect(await sendConfirmation("a@example.com", SUPPORTER)).toBe("sent");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ from: "SOCIA <hello@sociaos.com>", to: ["a@example.com"], subject: "You're officially one of SOCIA's first 100! 🎉" });
    expect(body.text).toContain("SOCIA-068-7F3A9C");
    f.mockResolvedValueOnce(new Response("no", { status: 422 }));
    expect(await sendConfirmation("a@example.com", SUPPORTER)).toBe("refused");
    f.mockResolvedValueOnce(new Response("busy", { status: 503 }));
    expect(await sendConfirmation("a@example.com", SUPPORTER)).toBe("unknown");
    f.mockRejectedValueOnce(new Error("timeout"));
    expect(await sendConfirmation("a@example.com", SUPPORTER)).toBe("unknown");
  });

  it("sends a batch in one request, at most 100", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key"); vi.stubEnv("WAITLIST_FROM_EMAIL", "SOCIA <hello@sociaos.com>");
    const f = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", f);
    expect(await sendBatch([{ to: "a@example.com", email: launchEmail(SUPPORTER) }, { to: "b@example.com", email: launchEmail(LATE) }])).toBe("sent");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails/batch");
    expect(JSON.parse(init.body as string)).toHaveLength(2);
    expect(await sendBatch(Array.from({ length: 101 }, (_, i) => ({ to: `p${i}@example.com`, email: launchEmail(LATE) })))).toBe("refused");
  });

  it("sends an idempotency key so a timed-out send that went isn't sent twice", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key"); vi.stubEnv("WAITLIST_FROM_EMAIL", "SOCIA <hello@sociaos.com>");
    const f = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", f);
    const key = idempotencyKey("launch", ["b", "a"]);
    expect(key).toBe(idempotencyKey("launch", ["a", "b"]));
    expect(key).not.toBe(idempotencyKey("launch", ["a", "c"]));
    expect(key.length).toBeLessThanOrEqual(256);
    await sendBatch([{ to: "a@example.com", email: launchEmail(LATE) }], key);
    expect(((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>)["Idempotency-Key"]).toBe(key);
  });

  it("drops the launch-goal line once SOCIA has launched", () => {
    expect(confirmationEmail(SUPPORTER).text).toMatch(/launching once we reach 100/);
    expect(confirmationEmail(SUPPORTER, { launched: true }).text).not.toMatch(/launching once/);
  });

  it("gives a supporter their number, discount and code", () => {
    const e = confirmationEmail(SUPPORTER);
    expect(e.text).toContain("You're officially supporter #068 out of our first 100 members.");
    expect(e.text).toContain("Your waitlist position: #068");
    expect(e.text).toContain("Your exclusive discount: 25% off");
    expect(e.text).toContain("Your personal promo code: SOCIA-068-7F3A9C");
    expect(e.html).toContain("SOCIA-068-7F3A9C");
  });

  it("gives everyone after 100 their number and no offer", () => {
    for (const e of [confirmationEmail(LATE), launchEmail(LATE)]) {
      expect(e.text).not.toMatch(/promo code|25% off|SOCIA-\d{3}-/i);
      expect(e.html).not.toMatch(/promo code|SOCIA-\d{3}-/i);
    }
    expect(confirmationEmail(LATE).text).toContain("#123");
  });

  it("the launch email has the sign-up link, and the code and how to redeem it only for supporters", () => {
    const e = launchEmail(SUPPORTER);
    expect(e.subject).toBe("SOCIA is live, and your 25% discount is ready");
    expect(e.html).toContain('href="https://sociaos.com/signup"');
    expect(e.html).toContain(">Get started<");
    expect(e.text).toContain("SOCIA-068-7F3A9C");
    expect(e.text).toMatch(/Create your SOCIA account with this email address/);
    expect(launchEmail(LATE).html).toContain(">Get started<");
  });

  it("never promises a duration it doesn't know, and has no em dash", () => {
    for (const e of [confirmationEmail(SUPPORTER), confirmationEmail(LATE), launchEmail(SUPPORTER), launchEmail(LATE)]) {
      for (const s of [e.subject, e.html, e.text]) {
        expect(s).not.toMatch(/—|first month|per month|for \d+ months|forever|lifetime|launch date/i);
      }
    }
  });

  it("escapes nothing it shouldn't and everything it should", () => {
    const e = confirmationEmail({ position: 1, promoCode: "<b>x</b>" });
    expect(e.html).not.toContain("<b>x</b>");
    expect(e.html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
});
