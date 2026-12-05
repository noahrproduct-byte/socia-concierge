import { afterEach, describe, expect, it, vi } from "vitest";
import { confirmationHtml, confirmationText, emailConfigured, sendConfirmation } from "./confirmEmail";

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("waitlist confirmation email", () => {
  it("sends nothing without a provider key and sender", async () => {
    vi.stubEnv("RESEND_API_KEY", ""); vi.stubEnv("WAITLIST_FROM_EMAIL", "");
    const f = vi.fn(); vi.stubGlobal("fetch", f);
    expect(emailConfigured()).toBe(false);
    expect(await sendConfirmation("a@example.com")).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
  it("sends one branded email through Resend and reports what the provider said", async () => {
    vi.stubEnv("RESEND_API_KEY", "test-key"); vi.stubEnv("WAITLIST_FROM_EMAIL", "SOCIA <hello@sociaos.com>");
    const f = vi.fn(async () => new Response("{}", { status: 200 })); vi.stubGlobal("fetch", f);
    expect(await sendConfirmation("a@example.com")).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ from: "SOCIA <hello@sociaos.com>", to: ["a@example.com"], subject: "You're on the SOCIA waitlist" });
    f.mockResolvedValueOnce(new Response("no", { status: 422 }));
    expect(await sendConfirmation("a@example.com")).toBe(false);
    f.mockRejectedValueOnce(new Error("network"));
    expect(await sendConfirmation("a@example.com")).toBe(false);
  });
  it("promises nothing it can't keep and has no em dash", () => {
    for (const s of [confirmationHtml(), confirmationText()]) {
      expect(s).not.toMatch(/—|launch date|discount|free month|% off/i);
      expect(s).toMatch(/when your access is ready/);
      expect(s).not.toMatch(/only email/);
    }
  });
});
