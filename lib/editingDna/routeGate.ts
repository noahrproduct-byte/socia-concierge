// Who may use a Personal Editing DNA route, decided in one place for all of
// them (app/api/editing-dna/*). Server only.
//
// The order is the same everywhere and is part of what is promised:
//   1. Not signed in: 401, as on every route of the app.
//   2. Signed in, and Personal Editing DNA is not switched on for the brand's
//      account (or there is no server access, or no brand): 404 "Not found.",
//      whatever the person's role, before any Personal Editing DNA table is
//      read. (The answer is this route's own JSON, not the app's page for an
//      address that does not exist, so the two can be told apart.)
//   3. Switched on, and the person is a Member: 403. The brand's owner and
//      Admins manage its editing profile.
// The brand is the one the server resolved for the person (lib/context.ts):
// nothing in a request can name another owner or another brand. The store is
// reached with the server's own access, limited to that owner and brand in
// every call.

import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { resolveContext, can, type Ctx } from "@/lib/context";
import type { BrandCtx } from "@/lib/editingKnowledge/store";
import { runDeps } from "./runDeps";
import type { Brand } from "./runJob";

export const DNA_NOT_FOUND = () => NextResponse.json({ error: "Not found." }, { status: 404 });

export type DnaRequest =
  | { ok: true; ctx: Ctx; brand: Brand; deps: ReturnType<typeof runDeps>; store: BrandCtx }
  | { ok: false; res: NextResponse };

/** The same decision as data, for a page as well as a route: who is asking, for which brand, and whether they may. */
export type DnaAccess =
  | { state: "signed_out" }
  | { state: "off" }
  | { state: "member"; ctx: Ctx }
  | { state: "ok"; ctx: Ctx; brand: Brand; deps: ReturnType<typeof runDeps>; store: BrandCtx };

export async function dnaAccess(): Promise<DnaAccess> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { state: "signed_out" };
  const ctx = await resolveContext(supabase, user.id);
  const svc = createServiceClient();
  const wsId = ctx.workspace?.id;
  if (!svc || !wsId) return { state: "off" };
  const brand = { ownerId: ctx.ownerId, wsId };
  const deps = runDeps(svc);
  // Switched off, the answer is the same whoever asks.
  if (!(await deps.enabled(brand).catch(() => false))) return { state: "off" };
  if (!can(ctx, "manage_workspace")) return { state: "member", ctx };
  return { state: "ok", ctx, brand, deps, store: { client: svc, ownerId: brand.ownerId, workspace: { id: brand.wsId }, viewerId: ctx.viewerId } };
}

/** Who is asking, for which brand, and whether they may: the response to send when they may not. `memberCopy` says what the Member tried to do. */
export async function dnaRequest(memberCopy: string): Promise<DnaRequest> {
  const a = await dnaAccess();
  if (a.state === "signed_out") return { ok: false, res: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  if (a.state === "off") return { ok: false, res: DNA_NOT_FOUND() };
  if (a.state === "member") return { ok: false, res: NextResponse.json({ error: memberCopy }, { status: 403 }) };
  return { ok: true, ctx: a.ctx, brand: a.brand, deps: a.deps, store: a.store };
}
