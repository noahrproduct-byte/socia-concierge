import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeCreativePlan } from "./creativePlanServer";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** A tiny stand-in for the Supabase client: answers the reads writeCreativePlan makes and records the update. */
function fake(tables: { clipsHere: { id: string; fingerprint: string; purged_at: string | null }[]; originals: { id: string; fingerprint: string }[] }) {
  const written: unknown[] = [];
  const from = (table: string) => {
    const f: Record<string, unknown> = {};
    let update: unknown = null;
    let byIds: string[] | null = null;
    const q = {
      select: () => q, eq: (k: string, v: unknown) => { f[k] = v; return q; }, in: (_k: string, v: string[]) => { byIds = v; return q; },
      update: (v: unknown) => { update = v; return q; },
      then: (res: (v: unknown) => void) => {
        if (table === "studio_projects" && update) { written.push(update); return res({ data: [{ id: f.id }], error: null }); }
        if (table === "studio_clips" && byIds) return res({ data: tables.originals.filter((r) => byIds!.includes(r.id)), error: null });
        if (table === "studio_clips") return res({ data: tables.clipsHere, error: null });
        return res({ data: null, error: null });
      },
    };
    return q;
  };
  return { client: { from } as unknown as SupabaseClient, written };
}

describe("storing the plan on the video Build My Video made", () => {
  it("keeps each chosen take by matching it to its copy in the new video, and drops clips that aren't the person's", async () => {
    const { client, written } = fake({
      clipsHere: [{ id: ID(101), fingerprint: "fp-slice", purged_at: null }],
      originals: [{ id: ID(1), fingerprint: "fp-slice" }],
    });
    const plan = { v: 1, source: "guided", brief: { title: "", objective: "", audience: "", platform: "", format: "", seconds: 9, direction: "" }, beats: [
      { label: "Slice", from: 0, to: 3, film: "A slice", clipId: ID(1) },
      { label: "Dough", from: 3, to: 6, film: "Dough", clipId: null, skipped: true },
      { label: "Oven", from: 6, to: 9, film: "Oven", clipId: ID(9) },
    ] };
    const w = await writeCreativePlan(client, "owner", null, ID(500), plan);
    expect(w.ok).toBe(true);
    const stored = (written[0] as { creative_plan: { beats: { clipId?: string | null; skipped?: true }[] } }).creative_plan;
    expect(stored.beats.map((b) => [b.clipId ?? null, b.skipped ?? false])).toEqual([[ID(101), false], [null, true], [null, false]]);
  });
});
