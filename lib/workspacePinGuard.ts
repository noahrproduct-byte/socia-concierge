// The server half of lib/workspacePin.ts: refuse a brand save meant for a workspace the account is no longer on.
import { NextResponse } from "next/server";
import type { Ctx } from "@/lib/context";
import { PIN_HEADER, pinAllows, pinOf, workspaceChangedCopy } from "@/lib/workspacePin";

/** The 409 for a save whose page was showing another workspace, or null when the save may go ahead. */
export function refuseOtherWorkspace(req: Request, ctx: Pick<Ctx, "workspace">): NextResponse | null {
  if (pinAllows(req.headers.get(PIN_HEADER), pinOf(ctx))) return null;
  return NextResponse.json({ error: workspaceChangedCopy(ctx.workspace?.name ?? null), code: "workspace_changed" }, { status: 409 });
}
