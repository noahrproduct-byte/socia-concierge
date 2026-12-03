import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isCronRequest } from "@/lib/cronAuth";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { runDeps } from "@/lib/editingDna/runDeps";
import { pickUpRuns } from "@/lib/editingDna/runJob";

export const runtime = "nodejs";
// The pick-ups run after the response is sent (next/server after()), up to this limit.
export const maxDuration = 300;

// Personal Editing DNA's scheduled job (supabase/editing-dna-cron.sql, every
// two minutes) and its kick (app/api/editing-dna/run calls this when a person
// starts a run). It picks up the runs that are waiting and reads a few files
// of each (lib/editingDna/runJob.ts pickUpRuns), within 240 s.
//
// With the master switch off it does nothing at all: it reads no table and
// answers at once. With it on, each brand's account is checked again before
// anything of that brand is read.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  if (!editingKnowledgeMasterOn()) return NextResponse.json({ off: true });
  after(async () => {
    try {
      const picked = await pickUpRuns(runDeps(svc));
      for (const p of picked) if (p.outcome === "error") console.error("[editing-dna job]", p.brand.wsId, p.error);
    } catch (e) {
      console.error("[editing-dna job]", (e as Error)?.message ?? e);
    }
  });
  return NextResponse.json({ started: true }, { status: 202 });
}

export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
