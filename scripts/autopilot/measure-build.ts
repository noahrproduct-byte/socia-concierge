// Measure what ONE real Autopilot video costs to make, by provider, to check the 3-credit price (lib/credits/config.ts
// video_builds). A paid run needs Noah's approval. It refuses unless SOCIA_EVAL_APPROVED=1 and --max-usd are both
// given, and --max-usd can be at most 5. Never run by a test or by CI.
//
//   npx tsx --env-file=.env.local scripts/autopilot/measure-build.ts --owner <uuid> --opportunity <uuid> [--workspace <uuid>] --plan-only
//   SOCIA_EVAL_APPROVED=1 npx tsx --env-file=.env.local scripts/autopilot/measure-build.ts --owner <uuid> --opportunity <uuid> [--workspace <uuid>] --max-usd 2 --run
//
// What a run does: makes the one video idea (it must be Ready to create) exactly as "Make this video" does
// (lib/autopilot/create.ts createVideo, as a manual make: the account's own 3 credits are spent and refunded if it
// fails; nothing is published), on the owner's account, with the hard ceiling installed before any code that could
// call a model is loaded (lib/autopilot/measure.ts): every AI request is priced at its most before it is sent, and
// the run stops before one that could pass the ceiling. Requests to any paid provider other than Anthropic are
// refused, so footage must already be analysed (Autopilot only proposes analysed clips). Afterwards it reads the
// build's own rows from the cost ledger (lib/autopilot/cost.ts) and prints the cost by provider next to the price.
// --max-usd is one budget shared with every paid evaluation (~/.socia/eval-spend-ledger.jsonl, taken under its lock
// for the whole run): a run refuses to start when the ledger's total already uses it up, may spend only what is left,
// and writes its worst case before each request and the cost measured from the ledger at the end. The in-process
// ceiling stays as the second check. Keys come from the environment and are never printed.

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(n);
const value = (n: string): string | null => { const i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1] : null; };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function main(): Promise<number> {
  const owner = value("--owner"), opp = value("--opportunity"), ws = value("--workspace");
  if (!owner || !ID.test(owner) || !opp || !ID.test(opp) || (ws != null && !ID.test(ws)) || flag("--run") === flag("--plan-only")) {
    console.error("Usage: measure-build.ts --owner <uuid> --opportunity <uuid> [--workspace <uuid>] (--plan-only | --max-usd <n> --run). Nothing was run.");
    return 2;
  }
  // FIRST, before any other module loads: the cap, at a ceiling of 0. lib/anthropic.ts takes fetch when it loads,
  // and almost any app module can load it, so nothing else is imported until this is in place (safeguards.test.ts
  // checks the order). The ceiling is raised only once the shared budget has been read.
  const { ceilingMicros, capFetch, measureLine, sharedBudget, MEASURE_CEILING_USD } = await import("../../lib/autopilot/measure");
  const supabaseHost = (() => { try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname; } catch { return ""; } })();
  const runId = `${new Date().toISOString().replace(/[:.]/g, "-")}-${process.pid}`;
  const state = { spentMicros: 0, calls: 0, refused: null as string | null, maxMicros: 0 };
  let ledgerPath: string | null = null;
  let record: ((path: string, value: unknown) => void) | null = null;
  globalThis.fetch = capFetch(globalThis.fetch.bind(globalThis), MEASURE_CEILING_USD * 1_000_000, supabaseHost ? [supabaseHost] : [], state,
    (st) => { if (ledgerPath && record) record(ledgerPath, measureLine(runId, st.spentMicros / 1e6, "reserved worst case (no answer recorded yet)", st.calls)); });

  const cap = ceilingMicros(value("--max-usd"));
  if (flag("--run")) {
    if (process.env.SOCIA_EVAL_APPROVED !== "1") { console.error("A paid run needs Noah's approval: set SOCIA_EVAL_APPROVED=1 together with --max-usd. Nothing was run."); return 2; }
    if ("error" in cap) { console.error(cap.error); return 2; }
    // Calls reach the ledger with this build's reference only through the cost guard's reservations: off, nothing to measure.
    if ((process.env.COST_GUARD_MODE ?? "").trim().toLowerCase() === "off") { console.error("COST_GUARD_MODE is off here, so the build's calls wouldn't be recorded under its reference. Unset it (shadow is the default) and run again. Nothing was run."); return 2; }
  }
  if (!supabaseHost || !process.env.SUPABASE_SERVICE_ROLE_KEY) { console.error("The database settings aren't in the environment (run with --env-file=.env.local). Nothing was run."); return 2; }

  // One budget over every paid run: the shared ledger, read under its lock and held until this run ends.
  const { SHARED_LEDGER } = await import("../../lib/ai/evals/run");
  const { readJsonl, appendDurable, takeLock } = await import("../../lib/studioClips/evals/evalRun");
  let release: (() => void) | null = null;
  let maxMicros = 0;
  ledgerPath = SHARED_LEDGER;
  record = appendDurable;
  if (flag("--run")) {
    release = takeLock(SHARED_LEDGER, { runner: "autopilot-measure", what: "spend ledger" });
    process.on("exit", () => release?.());
    const budget = sharedBudget(readJsonl<{ callId: string; usd: number }>(SHARED_LEDGER).entries, "micros" in cap ? cap.micros : 0);
    console.log(`Shared spend ledger ${SHARED_LEDGER}: $${budget.spentUsd.toFixed(4)} spent by earlier paid runs.`);
    if (budget.error) { console.error(budget.error); return 2; }
    maxMicros = budget.leftMicros;
  }

  // Only now does the cap allow anything: what --max-usd leaves in the shared ledger (0 for --plan-only).
  state.maxMicros = maxMicros;

  const { createServiceClient } = await import("../../lib/supabase/service");
  const { readSettings, readLibrary } = await import("../../lib/autopilot/server");
  const { createVideo, videoCredits } = await import("../../lib/autopilot/create");
  const { oppFromRow } = await import("../../lib/autopilot/types");
  const { costOf, measureVerdict } = await import("../../lib/autopilot/cost");
  const svc = createServiceClient();
  if (!svc) { console.error("No database client. Nothing was run."); return 2; }

  const q = svc.from("autopilot_opportunities").select("*").eq("id", opp).eq("user_id", owner);
  const { data: row, error } = await (ws ? q.eq("workspace_id", ws) : q.is("workspace_id", null)).maybeSingle();
  if (error || !row) { console.error("That video idea wasn't found for this owner and workspace. Nothing was run."); return 2; }
  const o = oppFromRow(row);
  console.log(`Idea: ${o.title} (${o.status}), ${o.clipIds.length} clips. Price: ${videoCredits()} credits. Ceiling for this run: $${(maxMicros / 1e6).toFixed(2)} (what --max-usd leaves in the shared ledger, at most $${MEASURE_CEILING_USD}).`);
  if (o.status !== "ready") { console.error("Only an idea that is Ready to create can be measured. Nothing was run."); return 2; }
  if (flag("--plan-only")) { console.log("Plan only: nothing was made or charged."); return 0; }

  const { settings } = await readSettings(svc, owner, ws);
  const lib = await readLibrary(svc, owner, ws);
  const out = await createVideo({ svc, ownerId: owner, wsId: ws, settings, observations: new Map(lib.observations.map((x) => [x.clipId, x] as const)), manual: { viewerId: owner } }, opp);
  console.log(`Result: ${out.status}${out.status === "held" ? ` (${out.why})` : out.status === "failed" ? ` (${out.error})` : ""}. AI requests sent: ${state.calls}; most they could have cost: $${(state.spentMicros / 1e6).toFixed(4)}.${state.refused ? ` Stopped: ${state.refused}.` : ""}`);
  if (out.status !== "created") return 1;

  // The ledger rows are written as each call finishes; a few seconds lets the last ones land.
  await new Promise((r) => setTimeout(r, 8000));
  const cost = await costOf(svc, out.costRef);
  if (!cost) { console.error("The cost ledger couldn't be read. The video was made; read its rows later by ref", JSON.stringify(out.costRef)); return 1; }
  for (const p of cost.byProvider) console.log(`  ledger, ${p.provider}: $${(p.micros / 1e6).toFixed(4)} (${p.calls} calls)`);
  const verdict = measureVerdict(cost, state.calls, videoCredits());
  if (!verdict.complete) {
    // No figure and no verdict from a ledger that's missing calls: the worst case stays in the shared spend ledger.
    console.error(`Incomplete: ${verdict.why}. No cost and no verdict on the price. Check that the cost ledger SQL is installed, then read the rows by ref ${out.costRef.kind}/${out.costRef.id} again later.`);
    console.log(`Video: project ${out.projectId}, ${Math.round(out.seconds)} s.`);
    return 1;
  }
  const cmp = verdict.cmp;
  appendDurable(SHARED_LEDGER, measureLine(runId, cmp.usd, "usage", cost.calls));
  console.log(`Measured from the cost ledger: $${cmp.usd.toFixed(4)} over ${cost.calls} calls (the run sent ${state.calls} AI requests).`);
  console.log(`Charged: ${videoCredits()} credits ($${cmp.chargedUsd.toFixed(2)}). The pricing rule would give ${cmp.ruleCredits} credits for this cost: ${cmp.covered ? "covered" : "NOT covered"}.`);
  console.log(`Video: project ${out.projectId}, ${Math.round(out.seconds)} s. Ledger ref ${out.costRef.kind}/${out.costRef.id}.`);
  return 0;
}

main().then((code) => process.exit(code), (e) => { console.error((e as Error)?.message ?? e); process.exit(1); });
