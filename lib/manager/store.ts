// Reads and writes the brand SOCIA Manager works on: the profile row for the default workspace, the workspace row for
// any other (the same rule as app/api/profile/route.ts). Every write merges into the row as saved right now, and
// reports what the database answered, so "Saved" is only ever said about a row that was written. Server only.
import { brandWorkspace, can, forbiddenCopy, type Ctx } from "../context";
import { updateWorkspace } from "../workspaces";
import { syncPostingTarget } from "../postingStreakLoad";
import type { BrandDetail } from "../profile";
import { commit, makeChange, undo, type BrandState, type ChangeField } from "./changes";
import type { ChangeVia, LogEntry, PostRef } from "./memory";

const COLS = "niche, brand_name, goals, brand_detail";
type Row = { niche: string | null; brand_name: string | null; goals: string | null; brand_detail: BrandDetail | null };

/** The brand as saved right now. Throws when it can't be read: a write must never merge into an empty copy. */
export async function readState(ctx: Ctx): Promise<BrandState> {
  const ws = brandWorkspace(ctx);
  const { data, error } = ws
    ? await ctx.client.from("workspaces").select(COLS).eq("owner_id", ctx.ownerId).eq("id", ws.id).maybeSingle()
    : await ctx.client.from("profiles").select(COLS).eq("user_id", ctx.ownerId).maybeSingle();
  if (error) throw new Error(`brand unreadable: ${error.message}`);
  const r = (data ?? {}) as Partial<Row>;
  return { niche: r.niche ?? null, brand_name: r.brand_name ?? null, goals: r.goals ?? null, detail: r.brand_detail ?? {} };
}

async function writeState(ctx: Ctx, s: BrandState): Promise<boolean> {
  const row = { niche: s.niche, brand_name: s.brand_name, goals: s.goals, brand_detail: s.detail };
  const ws = brandWorkspace(ctx);
  if (ws) return updateWorkspace(ctx.client, ctx.ownerId, ws.id, row);
  const { error } = await ctx.client.from("profiles").upsert({ user_id: ctx.ownerId, ...row, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) console.error("[manager] save", error.message);
  return !error;
}

/** Only the owner or an admin changes what the whole brand is written from. */
export const mayEdit = (ctx: Ctx): boolean => can(ctx, "manage_workspace");

export type Saved = { ok: true; entry: LogEntry; state: BrandState } | { ok: false; why: string; same?: boolean; status: number };

const newId = (now: Date) => `m${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function afterSave(ctx: Ctx, before: BrandState, after: BrandState) {
  const was = before.detail.growth?.routine?.post_days, now = after.detail.growth?.routine?.post_days;
  // The streak counts against the new target from next week, as it does when Settings changes it.
  if (now && now !== was) await syncPostingTarget(ctx, now).catch((e) => console.error("[manager] posting target:", (e as Error)?.message ?? e));
}

export async function saveChange(ctx: Ctx, field: ChangeField, value: string, via: ChangeVia, now = new Date(), ref?: PostRef | null): Promise<Saved> {
  if (!mayEdit(ctx)) return { ok: false, why: forbiddenCopy("manage_workspace"), status: 403 };
  const before = await readState(ctx);
  const made = makeChange(before, field, value, now, newId(now), ref);
  if (!made.ok) return { ok: false, why: made.why, same: made.same, status: made.same ? 200 : 422 };
  const { state, entry } = commit(before, made, via, now, newId(now));
  if (!(await writeState(ctx, state))) return { ok: false, why: "It couldn't be saved just now. Nothing was changed. Try again.", status: 500 };
  await afterSave(ctx, before, state);
  return { ok: true, entry, state };
}

export async function undoChange(ctx: Ctx, id: string, now = new Date()): Promise<Saved> {
  if (!mayEdit(ctx)) return { ok: false, why: forbiddenCopy("manage_workspace"), status: 403 };
  const before = await readState(ctx);
  const r = undo(before, id, now);
  if (!r.ok) return { ok: false, why: r.why, same: r.same, status: 409 };
  if (!(await writeState(ctx, r.state))) return { ok: false, why: "It couldn't be undone just now. Nothing was changed. Try again.", status: 500 };
  await afterSave(ctx, before, r.state);
  return { ok: true, entry: r.entry, state: r.state };
}
