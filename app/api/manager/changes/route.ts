import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { refuseCrossSite } from "@/lib/crossSite";
import { isChangeField } from "@/lib/manager/changes";
import { saveChange, undoChange } from "@/lib/manager/store";
import { knowsFrom, strategyFrom } from "@/lib/manager/overview";

export const runtime = "nodejs";

// Saving, approving and undoing a change to what SOCIA knows (lib/manager/changes.ts), from "What SOCIA knows" and
// from the cards in the conversation. No model call. Only the brand's owner or an admin (lib/manager/store.ts).
//   POST { action: "save", field, value, from? }  -> { entry, knows, strategy }  (from: "chat" when approved in the conversation)
//   POST { action: "undo", id }            -> { entry, knows, strategy }
export async function POST(req: Request) {
  const cross = refuseCrossSite(req);
  if (cross) return cross;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const ctx = await resolveContext(supabase, user.id);
  const b = (await req.json().catch(() => null)) as { action?: unknown; field?: unknown; value?: unknown; id?: unknown; from?: unknown } | null;
  try {
    let r;
    if (b?.action === "save") {
      if (!isChangeField(b.field) || typeof b.value !== "string" || b.value.length > 4_000) return NextResponse.json({ error: "Send a field and its new value." }, { status: 400 });
      r = await saveChange(ctx, b.field, b.value, b.from === "chat" ? "chat" : "edit");
    } else if (b?.action === "undo") {
      if (typeof b.id !== "string" || !/^[a-z0-9]{4,40}$/i.test(b.id)) return NextResponse.json({ error: "Send the change to undo." }, { status: 400 });
      r = await undoChange(ctx, b.id);
    } else return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    if (!r.ok) return NextResponse.json({ error: r.why, same: r.same ?? false }, { status: r.status });
    return NextResponse.json({ entry: r.entry, knows: knowsFrom(r.state), strategy: strategyFrom(r.state, [], null) });
  } catch (e) {
    console.error("[manager] change", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "SOCIA couldn't read your brand just now. Nothing was changed. Try again." }, { status: 503 });
  }
}
