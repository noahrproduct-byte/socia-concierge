import { NextResponse, after } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isCronRequest } from "@/lib/cronAuth";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { runDeps } from "@/lib/editingDna/runDeps";
import { pickUpListens, pickUpLooks, pickUpRuns } from "@/lib/editingDna/runJob";

export const runtime = "nodejs";
// The pick-ups run after the response is sent (next/server after()), up to this limit. It is the limit the job plans
// its time against (lib/editingDna/runJob.ts JOB.limitMs, in ms); a test holds the two together.
export const maxDuration = 300;

// Personal Editing DNA's scheduled job (supabase/editing-dna-cron.sql, every
// two minutes) and its kick (app/api/editing-dna/run calls this when a person
// starts a run). It picks up the runs that are waiting and reads a few files
// of each (lib/editingDna/runJob.ts pickUpRuns). It begins no file after the
// first 75 s of a call, so that a file begun last, which can take up to
// 195 s, still ends inside the limit above.
//
// With the master switch off it does nothing at all: it reads no table and
// answers at once. With it on, it reads which runs are waiting, and each of
// those brands' accounts is checked again before any of that brand's videos,
// media or files is read.
/** What came of a heard step that is not logged: it went as it should. */
const HEARD_OK = new Set(["transcribed", "copied", "already", "told", "not_possible"]);

async function run(req: Request) {
  if (!isCronRequest(req)) return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  const svc = createServiceClient();
  if (!svc) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set." }, { status: 503 });
  if (!editingKnowledgeMasterOn()) return NextResponse.json({ off: true });
  after(async () => {
    try {
      const began = Date.now();
      const deps = runDeps(svc);
      const picked = await pickUpRuns(deps);
      for (const p of picked) {
        if (p.outcome === "error" || p.outcome === "no_media" || p.error) console.error("[editing-dna job]", p.brand.wsId, p.outcome, p.error);
        if (p.slice?.ran) for (const t of p.slice.trouble ?? []) console.error("[editing-dna job]", p.brand.wsId, t);
      }
      // Then, in what is left of the call: videos that were read and still need a look. Nothing happens here
      // unless EDITING_DNA_LOOK is 1 on this server (lib/editingDna/runDeps.ts gives no such pass otherwise).
      for (const l of await pickUpLooks(deps, { began })) {
        if (l.outcome === "error" || l.outcome === "no_media") console.error("[editing-dna job] look", l.brand.wsId, l.outcome, l.error);
        // A fault of this server stops the pass for every brand: said once, with what the reader said.
        if (l.stopped === "server") console.error("[editing-dna job] look stopped", l.brand.wsId, l.looked?.at(-1)?.note);
        for (const v of l.looked ?? []) if (v.status !== "seen" && v.status !== "already") console.error("[editing-dna job] look", l.brand.wsId, v.video, v.status, v.note ?? "");
      }
      // Then: transcripts of videos already read, and readings of how they are told. Nothing happens here unless
      // EDITING_DNA_TRANSCRIPT or EDITING_DNA_STORY is set on this server. Only SOCIA's own notes are logged: never
      // a word that was heard, nor where the sound was put.
      for (const l of await pickUpListens(deps, { began })) {
        if (l.outcome === "error" || l.outcome === "no_media") console.error("[editing-dna job] heard", l.brand.wsId, l.outcome, l.error);
        if (l.stopped === "server") console.error("[editing-dna job] heard stopped", l.brand.wsId, l.heard?.at(-1)?.note);
        for (const v of l.heard ?? []) if (!HEARD_OK.has(v.status)) console.error("[editing-dna job] heard", l.brand.wsId, v.video, v.kind, v.status, v.note ?? "");
      }
    } catch (e) {
      console.error("[editing-dna job]", (e as Error)?.message ?? e);
    }
  });
  return NextResponse.json({ started: true }, { status: 202 });
}

export async function GET(req: Request) { return run(req); }
export async function POST(req: Request) { return run(req); }
