import { NextResponse } from "next/server";
import { refuseCrossSite } from "@/lib/crossSite";
import { createClient } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { setupFor, startSetup } from "@/lib/welcomeSetupLoad";

export const runtime = "nodejs";
// The findings run and the Manager's first note keep working after the response (next/server after()).
export const maxDuration = 300;

// The welcome's setup for the current brand (lib/welcomeSetup.ts): each step's real state from saved data.
//   GET   -> { data: { name, steps: [{ id, state, detail, reason, progress }], ready } }   read only (a replay):
//            starts nothing, so no step says it is starting
//   POST  -> the same shape, after starting what is missing; a real welcome POSTs on every poll. Only the brand
//            owner's POST starts anything, and each piece once (a repeat call starts nothing new)
// A read that fails answers 503, never a step shown as not done.
async function context(req: Request) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return { error: crossSite };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  return { ctx: await resolveContext(supabase, user.id) };
}

const unread = () => NextResponse.json({ error: "SOCIA couldn't read your setup just now. Try again in a moment." }, { status: 503 });

export async function GET(req: Request) {
  const c = await context(req);
  if (c.error) return c.error;
  try {
    return NextResponse.json({ data: await setupFor(c.ctx!) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("[welcome] setup read", (e as Error)?.message ?? e);
    return unread();
  }
}

export async function POST(req: Request) {
  const c = await context(req);
  if (c.error) return c.error;
  try {
    return NextResponse.json({ data: await startSetup(c.ctx!) }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("[welcome] setup start", (e as Error)?.message ?? e);
    return unread();
  }
}
