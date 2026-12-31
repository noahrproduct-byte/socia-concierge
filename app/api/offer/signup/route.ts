import { createServiceClient } from "@/lib/supabase/service";
import { launchOn } from "@/lib/launch";
import { claimAtSignUp, offerWindow, sameOrigin } from "@/lib/visitOfferServer";

export const runtime = "nodejs";

// The sign-up form created an account: the first-visit offer is recorded for it now, so it is there in whatever
// browser the person confirms their email in (lib/visitOfferServer.ts claimAtSignUp, which decides). Public,
// because nobody is signed in yet, and it always gives the same empty answer: it tells nothing about any account.
//   POST { account } -> 204
export async function POST(req: Request) {
  const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  if (launchOn() || !sameOrigin(req)) return done();
  // No signed window, nothing to do: the request isn't even read.
  const win = offerWindow(req);
  const svc = win ? createServiceClient() : null;
  if (!win || !svc) return done();
  const body = (await req.json().catch(() => null)) as { account?: unknown } | null;
  await claimAtSignUp(svc, win, body?.account);
  return done();
}
