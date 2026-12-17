import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { refuseCrossSite } from "@/lib/crossSite";
import { cleanThread, oldTitle, threadTitle } from "@/lib/manager/thread";

export const runtime = "nodejs";

// The SOCIA Manager conversation, so it is there next time (lib/manager/thread.ts). The person's own row, read and
// written with their own session; a member's conversation is theirs, not the owner's.
//   GET                       -> { messages, updatedAt }
//   PUT { messages }          -> { ok }
//   POST { action: "new" }    -> { ok }   the current one is kept as the earlier conversation
async function who() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const ctx = await resolveContext(supabase, user.id);
  return { supabase, userId: user.id, wsId: ctx.workspace?.id ?? null };
}

async function current(w: NonNullable<Awaited<ReturnType<typeof who>>>) {
  const { data, error } = await w.supabase.from("conversations").select("id, messages, updated_at").eq("user_id", w.userId).eq("title", threadTitle(w.wsId)).order("updated_at", { ascending: false }).limit(1);
  if (error) throw error;
  return (data?.[0] as { id: string; messages: unknown; updated_at: string } | undefined) ?? null;
}

export async function GET() {
  const w = await who();
  if (!w) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  try {
    const row = await current(w);
    return NextResponse.json({ messages: cleanThread(row?.messages) ?? [], updatedAt: row?.updated_at ?? null });
  } catch (e) {
    console.error("[manager] thread read", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "Your conversation couldn't be loaded." }, { status: 503 });
  }
}

export async function PUT(req: Request) {
  const cross = refuseCrossSite(req);
  if (cross) return cross;
  const w = await who();
  if (!w) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { messages?: unknown } | null;
  if (JSON.stringify(b?.messages ?? null).length > 600_000) return NextResponse.json({ error: "The conversation is too long to save." }, { status: 413 });
  const messages = cleanThread(b?.messages);
  if (!messages) return NextResponse.json({ error: "Send the conversation." }, { status: 400 });
  try {
    const row = await current(w);
    const at = new Date().toISOString();
    const { error } = row
      ? await w.supabase.from("conversations").update({ messages, updated_at: at }).eq("id", row.id).eq("user_id", w.userId)
      : await w.supabase.from("conversations").insert({ user_id: w.userId, title: threadTitle(w.wsId), messages, updated_at: at });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[manager] thread save", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "The conversation couldn't be saved." }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const cross = refuseCrossSite(req);
  if (cross) return cross;
  const w = await who();
  if (!w) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { action?: unknown } | null;
  if (b?.action !== "new") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  try {
    const row = await current(w);
    if (row) {
      const { error } = await w.supabase.from("conversations").update({ title: oldTitle(w.wsId) }).eq("id", row.id).eq("user_id", w.userId);
      if (error) throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[manager] thread new", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "A new conversation couldn't be started." }, { status: 503 });
  }
}
