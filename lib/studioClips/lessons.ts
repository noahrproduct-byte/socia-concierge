// What a person told Tell SOCIA to change, kept for the brand so the next cut does it without being told (Noah,
// 2026-12-11: "It should always learn and grow"). Only the person's own words on a cut SOCIA had already made, and only
// when the request changed the cut; never SOCIA's own first pass. The request check (requestCheck.ts) reads the latest
// ones and checks the next cut against them too, unless the new request says otherwise, and says so in the notes.
// A deliberate change from Phase 3's rule that one hand change is not a preference: these are said in words, applied
// visibly per video, and asked for by Noah (docs/plans/request-checklist.md).
// Table: supabase/studio-lessons.sql. Without it nothing is kept and nothing fails. Server only.

import { createServiceClient } from "@/lib/supabase/service";

/** The most corrections the next cut is checked against. */
export const LESSONS_MAX = 6;
/** Corrections older than this no longer apply. */
const LESSON_DAYS = 120;

/** Whether a request is worth keeping: a change in words, not a question, a thanks or an undo. */
export function keepable(said: string): boolean {
  const s = said.trim().toLowerCase();
  if (s.length < 6 || s.length > 600) return false;
  if (/^(?:thanks?|thank you|ok(?:ay)?|cool|nice|great|perfect)\b/.test(s)) return false;
  if (/^(?:undo|go back|revert)\b/.test(s)) return false;
  // Changes about this cut's own shots ("remove cut 3", "swap clip 5") don't carry to another video.
  if (/\b(?:cut|clip|shot|line|graphic)\s+\d+\b/.test(s) && !/\b(?:each|every|all|always)\b/.test(s)) return false;
  return !/\?\s*$/.test(s);
}

/** Keep one correction. Never throws: keeping it is evidence, the edit is the product. */
export async function noteLesson(ownerId: string, workspaceId: string | null, buildId: string, said: string): Promise<void> {
  if (!keepable(said)) return;
  const db = createServiceClient();
  if (!db) return;
  const { error } = await db.from("studio_lessons").insert({ user_id: ownerId, workspace_id: workspaceId, build_id: buildId, said: said.trim().slice(0, 600) });
  if (error && !/does not exist|relation|schema cache/i.test(error.message ?? "")) console.error("[studio] lesson:", error.message);
}

/** The brand's latest corrections, newest first, without repeats. [] without the table. */
export async function lessonsFor(ownerId: string, workspaceId: string | null): Promise<string[]> {
  const db = createServiceClient();
  if (!db) return [];
  const since = new Date(Date.now() - LESSON_DAYS * 86_400_000).toISOString();
  let q = db.from("studio_lessons").select("said").eq("user_id", ownerId).gte("created_at", since).order("created_at", { ascending: false }).limit(LESSONS_MAX * 3);
  q = workspaceId ? q.eq("workspace_id", workspaceId) : q.is("workspace_id", null);
  const { data, error } = await q;
  if (error || !data) return [];
  const seen = new Set<string>();
  return (data as { said: string }[]).map((r) => r.said.trim()).filter((s) => { const k = s.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, LESSONS_MAX);
}
