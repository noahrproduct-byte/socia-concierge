import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { refuseCrossSite } from "@/lib/crossSite";
import { resolveContext, can, type Ctx } from "@/lib/context";
import { perUserLimit } from "@/lib/rateLimit";
import { scheduleBackground } from "@/lib/background";
import { appOrigin } from "@/lib/oauth/config";
import { runDeps } from "@/lib/editingDna/runDeps";
import { MEDIA_NOT_LOADED, startBrandRun, type Brand } from "@/lib/editingDna/runJob";
import { runView } from "@/lib/editingDna/runView";
import { getProfile } from "@/lib/editingDna/store";

export const runtime = "nodejs";
export const maxDuration = 60;

// A brand's study of its own videos (lib/editingDna/run.ts): how it stands
// (GET) and starting it (POST). For the brand's owner and Admins, and only for
// an account Personal Editing DNA is switched on for. Someone who is not
// signed in gets 401, as on every route of the app; for anyone signed in whose
// account is not switched on, this route answers 404, whatever their role. No
// file is read here: starting only lists the videos to study, and the
// scheduled job reads them.

const NOT_FOUND = () => NextResponse.json({ error: "Not found." }, { status: 404 });

/** Who is asking, for which brand, and whether they may: the response to send when they may not. */
async function allowed(): Promise<{ ok: true; ctx: Ctx; brand: Brand; deps: ReturnType<typeof runDeps> } | { ok: false; res: NextResponse }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, res: NextResponse.json({ error: "Not signed in." }, { status: 401 }) };
  const ctx = await resolveContext(supabase, user.id);
  const svc = createServiceClient();
  const wsId = ctx.workspace?.id;
  if (!svc || !wsId) return { ok: false, res: NOT_FOUND() };
  const brand = { ownerId: ctx.ownerId, wsId };
  const deps = runDeps(svc);
  // Switched off, the feature is not there to be found, whoever asks.
  if (!(await deps.enabled(brand).catch(() => false))) return { ok: false, res: NOT_FOUND() };
  if (!can(ctx, "manage_workspace")) return { ok: false, res: NextResponse.json({ error: "Only the workspace owner or an admin can have SOCIA study this brand's videos." }, { status: 403 }) };
  return { ok: true, ctx, brand, deps };
}

export async function GET() {
  const who = await allowed();
  if (!who.ok) return who.res;
  const profile = await getProfile({ client: who.deps.svc, ownerId: who.brand.ownerId, workspace: { id: who.brand.wsId } });
  if (!profile.ok) return NextResponse.json({ error: "SOCIA couldn't load this just now. Try again in a minute." }, { status: 502 });
  return NextResponse.json({ run: runView(profile.data) });
}

/** Asks the scheduled job to pick the run up now, in its own invocation. Best effort: the schedule picks it up anyway. */
function kick(): void {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return;
  scheduleBackground("editing-dna kick", () =>
    fetch(`${appOrigin()}/api/jobs/editing-dna`, { method: "POST", headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10_000) }).catch(() => null),
  );
}

export async function POST(req: Request) {
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const who = await allowed();
  if (!who.ok) return who.res;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_run", 6, "studying your videos", who.ctx.ownerId);
  if (limited) return limited;
  const started = await startBrandRun(who.deps, who.brand, who.ctx.viewerId);
  if (!started.ok) {
    if (started.code === "off") return NOT_FOUND();
    console.error("[editing-dna] start failed:", started.error);
    if (started.code === "no_media") return NextResponse.json({ error: MEDIA_NOT_LOADED }, { status: 503 });
    return NextResponse.json({ error: "SOCIA couldn't start studying your videos just now. Try again in a minute." }, { status: 502 });
  }
  const profile = await getProfile({ client: who.deps.svc, ownerId: who.brand.ownerId, workspace: { id: who.brand.wsId } });
  if (started.data.started) kick();
  return NextResponse.json({ started: started.data.started, run: runView(profile.ok ? profile.data : null) }, { status: started.data.started ? 202 : 200 });
}
