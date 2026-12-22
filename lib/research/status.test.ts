import { describe, expect, it, vi } from "vitest";
import { scanWhy, summariseResearch, type ResearchFacts } from "./status";

const now = new Date("2026-12-21T12:00:00Z");
const switches = { editingKnowledge: true, relevanceCheck: false, researchConfigured: true, researchConnected: null, youtubeKey: true, anthropicKey: true };
const facts = (over: Partial<ResearchFacts> = {}): ResearchFacts => ({ switches, playbooks: [], scans: [], watches: [], studies: [], autoWatchBrands: 0, now, ...over });

describe("research status (R0.6)", () => {
  it("keeps what couldn't be read as null, never zero", () => {
    const s = summariseResearch(facts({ playbooks: null, scans: null, watches: null, studies: null, autoWatchBrands: null }));
    expect(s.playbooks).toBeNull();
    expect(s.latestScans).toBeNull();
    expect(s.scanFrameFailures).toBeNull();
    expect(s.watches).toBeNull();
    expect(s.studies).toBeNull();
    expect(s.autoWatchBrands).toBeNull();
    expect(s.switches.researchConnected).toBeNull();
  });
  it("finds the newest playbook and the stale ones", () => {
    const s = summariseResearch(facts({ playbooks: [{ niche: "a:playbook:v1", updated_at: "2026-12-13T10:00:00Z" }, { niche: "b:playbook:v1", updated_at: "2026-12-20T10:00:00Z" }] }));
    expect(s.playbooks).toEqual({ total: 2, newest: "2026-12-20T10:00:00Z", olderThan14Days: 0 });
    expect(summariseResearch(facts({ playbooks: [{ niche: "a", updated_at: "2026-11-01T00:00:00Z" }] })).playbooks?.olderThan14Days).toBe(1);
  });
  it("keeps each brand's latest scan, says why it stopped, and adds up its frame failures", () => {
    const s = summariseResearch(facts({
      scans: [
        { workspace_id: "w1", user_id: "u", status: "failed", error: "Out of time", created_at: "2026-12-20T00:00:00Z", finished_at: null, trigger: "cron", frameFailures: { no_file: 3, link_expired: 1, junk: 9 } },
        { workspace_id: "w1", user_id: "u", status: "done", error: null, created_at: "2026-12-13T00:00:00Z", finished_at: "2026-12-13T01:00:00Z", frameFailures: { no_file: 50 } },
        { workspace_id: null, user_id: "u2", status: "done", error: null, created_at: "2026-12-19T00:00:00Z", finished_at: "2026-12-19T01:00:00Z", frameFailures: { no_file: 2 } },
      ],
    }));
    expect(s.latestScans?.map((j) => [j.scope, j.status, j.why])).toEqual([["w1", "failed", "Out of time"], ["owner:u2", "done", null]]);
    expect(s.scanFrameFailures).toEqual([{ reason: "no_file", count: 5 }, { reason: "link_expired", count: 1 }]);
    expect(scanWhy({ status: "running", error: null })).toBe("still running or waiting");
  });
  it("counts watches and reads their failure reasons, old texts as unknown", () => {
    const s = summariseResearch(facts({
      watches: [
        { status: "ok", error: null },
        { status: "failed", error: "Video frames couldn't be read." },
        { status: "failed", error: "Video frames couldn't be read (link_expired)." },
        { status: "failed", error: "The answer was cut off." },
        { status: "pending", error: null },
      ],
    }));
    expect(s.watches).toEqual({ total: 5, ok: 1, failed: 3, pending: 1, failures: [{ reason: "link_expired", count: 1 }, { reason: "unknown", count: 1 }] });
  });
  it("gives the cover-only share of studies, with no share when there are none", () => {
    expect(summariseResearch(facts({ studies: [{ read: "cover" }, { read: "cover" }, { read: "frames" }, { read: "cover" }] })).studies).toEqual({ total: 4, frames: 1, cover: 3, caption: 0, coverOnlyShare: 0.75 });
    expect(summariseResearch(facts()).studies?.coverOnlyShare).toBeNull();
  });
});

describe("the research status page is for admins only", () => {
  it("404s for a signed-in non-admin and sends a signed-out visitor to log in, before reading anything", async () => {
    vi.resetModules();
    const load = vi.fn();
    const viewer = { user: null as { email: string } | null };
    vi.doMock("@/lib/supabase/server", () => ({ getViewer: async () => viewer }));
    vi.doMock("@/lib/supabase/service", () => ({ createServiceClient: () => null }));
    vi.doMock("@/lib/research/statusLoad", () => ({ loadResearchFacts: load }));
    vi.doMock("@/lib/admin", () => ({ isAdminEmail: (e: string) => e === "admin@example.com" }));
    vi.doMock("next/navigation", () => ({
      notFound: () => { throw new Error("NOT_FOUND"); },
      redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
    }));
    const { default: Page } = await import("@/app/(app)/admin/research/page");
    await expect(Page()).rejects.toThrow("REDIRECT /login");
    viewer.user = { email: "someone@example.com" };
    await expect(Page()).rejects.toThrow("NOT_FOUND");
    expect(load).not.toHaveBeenCalled();
    viewer.user = { email: "admin@example.com" };
    load.mockResolvedValue(facts());
    await expect(Page()).resolves.toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
