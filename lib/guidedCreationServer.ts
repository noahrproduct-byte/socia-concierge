// Guided Creation, server side: a saved plan may only point at footage its owner (and workspace) holds. Whatever
// names another account's project or clip is dropped before the plan is saved (Noah 2026-12-10: account isolation).
import { allClipIds, cleanTakes, isClipId, type ShotTakes } from "./guidedCreation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { scopeToWorkspace } from "./workspaces";

type Footage = { footage?: string; built?: { project: string; clips: string[] }; autopilot?: { project: string; at: string }; beats?: { takes?: ShotTakes | null }[] | null };

/** The plan's items with footage only where it is owned: pure, given the ids the owner holds. */
export function keepOwnedFootage<T extends Footage>(items: T[], ownedProjects: Set<string>, ownedClips: Set<string>): T[] {
  return items.map((item) => {
    const footage = item.footage && ownedProjects.has(item.footage) ? item.footage : undefined;
    const built = item.built && ownedProjects.has(item.built.project) ? item.built : undefined;
    const autopilot = item.autopilot && ownedProjects.has(item.autopilot.project) ? item.autopilot : undefined;
    const beats = item.beats?.map((b) => {
      if (!b.takes) return b;
      const takes = cleanTakes({ clips: b.takes.clips.filter((c) => ownedClips.has(c)), chosen: ownedClips.has(b.takes.chosen ?? "") ? b.takes.chosen : null, skipped: b.takes.skipped });
      const { takes: _old, ...rest } = b;
      void _old;
      return takes ? { ...rest, takes } : rest;
    });
    return { ...item, footage, built, autopilot, beats } as T;
  });
}

/** The same, reading the owner's own projects and clips from the database (workspace-scoped). */
export async function ownedFootage<T extends Footage>(client: SupabaseClient, ownerId: string, wsId: string | null, items: T[]): Promise<T[]> {
  const projectIds = [...new Set(items.flatMap((i) => [i.footage, i.built?.project, i.autopilot?.project]).filter(isClipId))];
  const clipIds = [...new Set(items.flatMap((i) => allClipIds(i.beats ?? [])).filter(isClipId))];
  const ownedProjects = new Set<string>();
  const ownedClips = new Set<string>();
  if (projectIds.length) {
    const { data } = await scopeToWorkspace(client.from("studio_projects").select("id").eq("user_id", ownerId).in("id", projectIds), wsId);
    for (const r of (data ?? []) as { id: string }[]) ownedProjects.add(r.id);
  }
  if (clipIds.length) {
    const { data } = await scopeToWorkspace(client.from("studio_clips").select("id").eq("user_id", ownerId).in("id", clipIds).is("purged_at", null), wsId);
    for (const r of (data ?? []) as { id: string }[]) ownedClips.add(r.id);
  }
  return keepOwnedFootage(items, ownedProjects, ownedClips);
}
