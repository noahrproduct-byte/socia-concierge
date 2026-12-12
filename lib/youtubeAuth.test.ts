import { describe, it, expect, beforeAll } from "vitest";
import { ytAuthUrl, YT_READ_SCOPES, YT_WRITE_SCOPE } from "./youtubeAuth";

// Connecting YouTube is one step (Noah, 2026-12-01): every connect asks for the
// read scopes and the write scope together, on one Google screen.
beforeAll(() => {
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
});

const scopesOf = (url: string) => (new URL(url).searchParams.get("scope") ?? "").split(" ").filter(Boolean);

describe("ytAuthUrl scopes", () => {
  it("asks for reading and publishing together, in one consent", () => {
    const scopes = scopesOf(ytAuthUrl("nonce.settings", "https://sociaos.com/api/auth/youtube/callback"));
    expect(scopes.sort()).toEqual([...YT_READ_SCOPES, YT_WRITE_SCOPE].sort());
  });

  it("still forces offline access + consent so a refresh token always comes back", () => {
    const u = new URL(ytAuthUrl("nonce.settings", "https://sociaos.com/api/auth/youtube/callback"));
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toBe("consent");
  });
});
