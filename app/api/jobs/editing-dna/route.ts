import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isCronRequest } from "@/lib/cronAuth";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { runDeps } from "@/lib/editingDna/runDeps";
import { pickUpRuns } from "@/lib/editingDna/runJob";

export const runtime = "nodejs";
// The pick-ups run after the response is sent (next/server after()), up to this limit. It is the limit the job plans
// its time against (lib/editingDna/runJob.ts JOB.limitMs, in ms); a test holds the two together.
export const maxDuration = 300;

// Personal Editing DNA's scheduled job (supabase/editing-dna-cron.sql, every
// two minutes) and its kick (app/api/editing-dna/run calls this when a person
// starts a run). It picks up the runs that are waiting and reads a few files
// of each (lib/editingDna/runJob.ts pickUpRuns). It begins no file after the
// first 120 s of a call, so that a file begun last, which can take up to
// 150 s, still ends inside the limit above.
//
// With the master switch off it does nothing at all: it reads no table and
// answers at once. With it on, it reads which runs are waiting, and each of
// those brands' accounts is checked again before any of that brand's videos,
// media or files is read.
async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  if (!editingKnowledgeMasterOn()) return NextResponse.json({ off: true });
  after(async () => {
    try {
      const picked = await pickUpRuns(runDeps(svc));
      for (const p of picked) {
        if (p.outcome === "error" || p.outcome === "no_media" || p.error) console.error("[editing-dna job]", p.brand.wsId, p.outcome, p.error);
        if (p.slice?.ran) for (const t of p.slice.trouble ?? []) console.error("[editing-dna job]", p.brand.wsId, t);
      }
    } catch (e) {
      console.error("[editing-dna job]", (e as Error)?.message ?? e);
    }
  });
  return NextResponse.json({ started: true }, { status: 202 });
}

export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
