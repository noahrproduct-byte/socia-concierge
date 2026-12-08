import { NextResponse, after } from "next/server";
import { perUserLimit } from "@/lib/rateLimit";
import { studioRequest, requireMutate, isMissingTable, MIGRATION_HINT } from "@/lib/studioClips/auth";
import { scopeToWorkspace } from "@/lib/workspaces";
import { clipOwnsPath, signUrls } from "@/lib/studioClips/storage";
import { STAB_MAX_SEC, STAB_STALE_MS, isMissingStabColumn, listStable, stabilizeClip, stablePath, type StabRecord, type StabilizedMap } from "@/lib/studioClips/stabilize";
import { isStabilizeStrength, type StabilizeStrength } from "@/lib/studioClips/types";
import { errorResponse } from "@/lib/dbError";
import type { Ctx } from "@/lib/context";

export const runtime = "nodejs";
export const maxDuration = 300;

// Stabilize one clip on the server (lib/studioClips/stabilize.ts).
//   POST { strength } -> { status: "working" | "done", urls? }: starts the job (in after(), up to 280 s) or returns the copy that exists
//   GET ?strength=    -> { status, progress, error, urls? }: the job's state; `urls` holds signed links of every finished copy
// The copy is stored next to the clip's source; supabase/studio-stabilize.sql adds the column.

type Row = { id: string; project_id: string; user_id: string; source_path: string | null; duration_s: number | null; stabilized: StabilizedMap | null };

/** The clip row; `hasColumn` is false when supabase/studio-stabilize.sql has not run (storage then stands in for the record). */
async function loadRow(ctx: Ctx, id: string): Promise<{ row: Row | null; hasColumn: boolean }> {
  const base = () => scopeToWorkspace(ctx.client.from("studio_clips").select("id, project_id, user_id, source_path, duration_s, stabilized").eq("id", id).eq("user_id", ctx.ownerId), ctx.workspace?.id ?? null).limit(1);
  const r1 = await base();
  if (!r1.error) return { row: ((r1.data ?? []) as Row[])[0] ?? null, hasColumn: true };
  if (!isMissingStabColumn(r1.error)) throw r1.error;
  const r2 = await scopeToWorkspace(ctx.client.from("studio_clips").select("id, project_id, user_id, source_path, duration_s").eq("id", id).eq("user_id", ctx.ownerId), ctx.workspace?.id ?? null).limit(1);
  if (r2.error) throw r2.error;
  const row = ((r2.data ?? []) as Omit<Row, "stabilized">[])[0];
  return { row: row ? { ...row, stabilized: null } : null, hasColumn: false };
}

const folderOf = (sourcePath: string) => sourcePath.slice(0, sourcePath.lastIndexOf("/") + 1);

/** Signed links of every finished copy: the row's records, and whatever copies are in storage (the truth without the column). */
// A clip row's paths can be edited by its owner's session, and these are listed and signed with the service role:
// only a path inside the clip's own folder is ever used (clipOwnsPath), so a planted path reaches no one else's file.
async function finishedUrls(ctx: Ctx, row: Row): Promise<Partial<Record<StabilizeStrength, string>>> {
  const paths: Partial<Record<StabilizeStrength, string>> = row.source_path && clipOwnsPath(row, row.source_path) ? await listStable(ctx.client, folderOf(row.source_path)) : {};
  for (const [k, r] of Object.entries(row.stabilized ?? {}) as [StabilizeStrength, StabRecord | undefined][]) if (r?.status === "done" && r.path && clipOwnsPath(row, r.path)) paths[k] = r.path;
  const list = Object.values(paths).filter((p): p is string => Boolean(p));
  if (!list.length) return {};
  const urls = await signUrls(ctx.client, list).catch(() => ({}) as Record<string, string>);
  return Object.fromEntries((Object.entries(paths) as [StabilizeStrength, string][]).map(([k, p]) => [k, urls[p]]).filter(([, u]) => Boolean(u)));
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const strength = new URL(req.url).searchParams.get("strength");
  if (!isStabilizeStrength(strength)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const { row, hasColumn } = await loadRow(r.ctx, id);
    if (!row) return NextResponse.json({ error: "That clip does not exist." }, { status: 404 });
    const urls = await finishedUrls(r.ctx, row);
    if (urls[strength]) return NextResponse.json({ status: "done", progress: 1, error: null, urls });
    const rec = row.stabilized?.[strength];
    // Without the column there is no record of a running job: the copy is done when its file appears, and the
    // editor gives up after its own deadline.
    if (!hasColumn) return NextResponse.json({ status: "working", progress: null, error: null, urls, untracked: true });
    if (!rec) return NextResponse.json({ status: "failed", error: "No stabilized copy has been asked for.", urls });
    const stale = rec.status === "working" && Date.now() - Date.parse(rec.at) > STAB_STALE_MS;
    return NextResponse.json({ status: stale ? "failed" : rec.status, progress: rec.progress ?? 0, error: stale ? "The job stopped before it finished. Try again." : rec.error ?? null, urls });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/clips/[id]/stabilize", e);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await studioRequest();
  if (!r.ok) return r.res;
  const { ctx } = r;
  const forbidden = requireMutate(ctx);
  if (forbidden) return forbidden;
  const body = (await req.json().catch(() => null)) as { strength?: unknown } | null;
  const strength = body?.strength;
  if (!isStabilizeStrength(strength)) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const { row, hasColumn } = await loadRow(ctx, id);
    if (!row) return NextResponse.json({ error: "That clip does not exist." }, { status: 404 });
    if (!row.source_path || !clipOwnsPath(row, row.source_path)) return NextResponse.json({ error: "This clip hasn't finished uploading." }, { status: 409 });
    if ((row.duration_s ?? 0) > STAB_MAX_SEC) return NextResponse.json({ error: `Clips up to ${STAB_MAX_SEC} seconds can be stabilized on the server. Trim this one first, or stabilize a shorter part.` }, { status: 413 });
    const existing = await finishedUrls(ctx, row);
    if (existing[strength]) return NextResponse.json({ status: "done", urls: existing });
    const cur = row.stabilized?.[strength];
    if (cur?.status === "working" && Date.now() - Date.parse(cur.at) < STAB_STALE_MS) return NextResponse.json({ status: "working", progress: cur.progress ?? 0 });
    // The record of the job: on the row when the column exists; nowhere otherwise (the copy's file is then the record).
    const write = async (rec: StabRecord) => {
      if (!hasColumn) return;
      const { data } = await scopeToWorkspace(ctx.client.from("studio_clips").select("stabilized").eq("id", id).eq("user_id", ctx.ownerId), ctx.workspace?.id ?? null).limit(1);
      const map = (((data ?? []) as { stabilized: StabilizedMap | null }[])[0]?.stabilized ?? {}) as StabilizedMap;
      await scopeToWorkspace(ctx.client.from("studio_clips").update({ stabilized: { ...map, [strength]: rec } }).eq("id", id).eq("user_id", ctx.ownerId), ctx.workspace?.id ?? null);
    };
    // Each one is minutes of server video work: a ceiling per account and hour, counted only when a job really starts.
    const limited = await perUserLimit(ctx.ownerId, "stabilize", 20, "stabilized clips");
    if (limited) return limited;
    await write({ status: "working", progress: 0, at: new Date().toISOString() });
    const clip = { id: row.id, project_id: row.project_id, user_id: row.user_id, source_path: row.source_path, duration_s: row.duration_s };
    after(async () => {
      let lastWrite = 0;
      try {
        const path = await stabilizeClip({
          client: ctx.client, clip, strength,
          onProgress: async (share) => { const t = Date.now(); if (t - lastWrite < 2000) return; lastWrite = t; await write({ status: "working", progress: Math.round(share * 100) / 100, at: new Date().toISOString() }).catch(() => null); },
        });
        await write({ status: "done", path, progress: 1, error: null, at: new Date().toISOString() });
      } catch (e) {
        console.error("[studio/stabilize]", (e as Error)?.message ?? e);
        await write({ status: "failed", error: `Couldn't stabilize this clip: ${(e as Error)?.message ?? "ffmpeg failed"}.`, at: new Date().toISOString() }).catch(() => null);
      }
    });
    return NextResponse.json({ status: "working", progress: 0, untracked: !hasColumn, path: stablePath(folderOf(row.source_path), strength) });
  } catch (e) {
    if (isMissingTable(e)) return NextResponse.json({ error: MIGRATION_HINT, migration: true }, { status: 503 });
    return errorResponse("studio/clips/[id]/stabilize", e);
  }
}
