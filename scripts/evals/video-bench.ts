// The video bench: real videos for the editing evaluations (docs/plans/editing-intelligence-2026-12-15.md).
//
//   Free, nothing leaves this computer:
//     frames   a saved cut drawn as SOCIA's review sees it: the JPEGs, and look.json with the exact question
//     render   the same cut exported to an MP4 by the code Make exports with, then look.json from the finished file
//     place    the cut with graphics, lines and captions kept off the face by the product's own step, saved as a build
//              file frames and render take, and checked: the face is found again in the finished picture, four times a
//              second, and every caption compared with it. --unmeasured places it as for an account without the measurements;
//              --as-saved checks the cut as it is
//     video    look.json for an MP4 that has no saved cut (another editor's video), from --transcript and the file
//   Paid, one call each, refused without --run-model and a budget:
//     review   sends a look.json once and writes the answer. --repeat N asks N times, to see whether it agrees with itself
//
//   npx tsx scripts/evals/video-bench.ts frames --build build.json --clips clips.json --footage a.mp4 --asked-file prompt.txt --dir out/x
//   npx tsx scripts/evals/video-bench.ts review --look out/x/look.json --out out/x/review.json --run-model --budget 3
//
// frames and render need the development server (--base, default http://localhost:3000) and Google Chrome: the bench
// page (app/dev/bench-lab) does the drawing. Never imported by a test.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { exitOnStop, fail, flag, ledgerPath, list, money, optionRefusal, plainSender, priorSpendArg, refusal, value } from "./guarded";
import { latestByCall, requestHash, spentSoFar, takeLock, type LedgerLine } from "../../lib/studioClips/evals/evalRun";
import { headsOf } from "../../lib/studioClips/heads";
import type { Edl, TranscriptWord } from "../../lib/studioClips/types";
import type { LookAsk } from "../../lib/studioClips/makeReviewModel";
import type { Page } from "playwright";
import type { Bench, BenchCase } from "../../components/studio/BenchLab";

/** An image is priced as 1,600 input tokens (motion-spec.ts), more than a 360-wide frame can be, at the guard's 2 characters a token. */
const IMAGE_CHARS = 3200;
type Look = { name: string; totalSec: number; ask: LookAsk };
type Row = Record<string, unknown>;
const stop = (why: string): never => { console.error(why); process.exit(1); };
const json = <T,>(p: string) => JSON.parse(readFileSync(resolve(p), "utf8")) as T;
const one = (v: unknown) => (Array.isArray(v) ? v[0] : v) as Row;

/** The case: the stored build and its clip rows, as the product's own loader reads them (server.ts buildPlayerData). */
function readCase(): BenchCase {
  if (!value("--build") || !value("--clips")) stop("Give --build <build.json> and --clips <clips.json>.");
  const build = one(json(value("--build")!)), raw = json<unknown>(value("--clips")!);
  const rows = (Array.isArray(raw) ? raw : [raw]) as Row[];
  return {
    edl: (build.edl ?? build) as Edl,
    sources: rows.map((r) => {
      const facts = r.facts as { audio?: { hasAudio?: boolean } } | null, card = r.card as { moments?: [] } | null;
      const heads = headsOf(r as unknown as Parameters<typeof headsOf>[0]);
      return { ...(heads ? { heads } : {}), clipId: r.id as string, position: (r.position as number) ?? 0, name: (r.name as string) ?? "clip", durationSec: (r.duration_s as number) ?? 0, width: r.width as number, height: r.height as number, words: ((r.transcript as { words?: TranscriptWord[] } | null)?.words ?? []) as TranscriptWord[], moments: card?.moments ?? [], hasAudio: facts?.audio?.hasAudio ?? true } as BenchCase["sources"][number];
    }),
  };
}

const asked = () => (value("--asked-file") ? readFileSync(resolve(value("--asked-file")!), "utf8") : value("--asked") ?? "").trim();

function save(dir: string, look: Look) {
  look.ask.frames.forEach((f, i) => writeFileSync(join(dir, `frame-${String(i).padStart(2, "0")}.jpg`), Buffer.from(f.data, "base64")));
  writeFileSync(join(dir, "look.json"), JSON.stringify(look));
  writeFileSync(join(dir, "labels.txt"), look.ask.frames.map((f, i) => `${i}: ${f.label}`).join("\n"));
}

async function drawn(mode: "frames" | "render" | "place") {
  const c = readCase(), footage = list("--footage") ?? stop("Give the footage: --footage a.mp4,b.mp4 in the clips' order.");
  if (footage.length !== c.sources.length) stop(`The case has ${c.sources.length} clips and ${footage.length} were given.`);
  const dir = resolve(value("--dir") ?? stop("Give the folder for the results: --dir <path>.")); mkdirSync(dir, { recursive: true });
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({ channel: "chrome", headless: !flag("--show") });
  try {
    const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
    page.on("pageerror", (e) => console.error("page:", e.message));
    await page.goto(`${value("--base") ?? "http://localhost:3000"}/dev/bench-lab`, { waitUntil: "networkidle" });
    await page.setInputFiles("#bench-footage", footage.map((f) => resolve(f)));
    await page.waitForFunction(() => Boolean((window as unknown as { bench?: unknown }).bench));
    page.setDefaultTimeout(0);
    if (mode === "place") { await placed(page, c, dir); return; }
    const got = mode === "frames"
      ? await page.evaluate((x) => (window as unknown as { bench: Bench }).bench.look(x), c)
      : await page.evaluate((x) => (window as unknown as { bench: Bench }).bench.render(x), c);
    const report = "report" in got ? (got.report as { findings?: unknown[]; sound?: { rmsDb: number; peakDb: number }[] } | null) : null;
    if (mode === "render") {
      const [d] = await Promise.all([page.waitForEvent("download"), page.click("#bench-made")]);
      await d.saveAs(join(dir, "video.mp4"));
    }
    const { lookAsk } = await import("../../lib/studioClips/makeReviewAsk");
    const b = lookAsk(c.edl, c.sources.map((s) => ({ ...s, id: s.clipId, shows: null })), { asked: asked(), frames: got.frames, sound: report?.sound ?? null });
    save(dir, { name: basename(dir), totalSec: b.totalSec, ask: { stage: mode === "render" ? "file" : "draft", ...b.ask } });
    console.log(`${basename(dir)}: ${got.frames.length} frames of ${b.totalSec.toFixed(1)}s in ${(got.ms / 1000).toFixed(1)}s${"chars" in got ? `, ${Math.round(got.chars / 1000)} KB to send` : `, ${(got.bytes / 1e6).toFixed(1)} MB, faults: ${JSON.stringify(report?.findings ?? null)}`}. ${dir}`);
  } finally { await browser.close(); }
}

async function placed(page: Page, c: BenchCase, dir: string) {
  const { captionsHold } = await import("../../lib/studioClips/evals/captionsHold");
  const ran = flag("--as-saved") ? { c, notes: [] as string[], ms: 0 }
    : await page.evaluate(([x, measured]) => (window as unknown as { bench: Bench }).bench.place(x as BenchCase, { measured: measured as boolean }), [c, !flag("--unmeasured")] as const);
  const { timeline } = await import("../../lib/studioClips/timeline");
  const total = timeline(ran.c.edl).durationSec, secs = Array.from({ length: Math.floor(total * 4) }, (_, i) => Math.round((i / 4 + 0.1) * 100) / 100);
  const faces = await page.evaluate(([x, t]) => (window as unknown as { bench: Bench }).bench.faces(x as BenchCase, t as number[]), [ran.c, secs] as const);
  const drawn = await page.evaluate(([x, t]) => (window as unknown as { bench: Bench }).bench.drawn(x as BenchCase, t as number[]), [ran.c, secs] as const);
  const held = captionsHold(ran.c.edl, faces, ran.c.sources, drawn);
  writeFileSync(join(dir, "build.json"), JSON.stringify({ edl: ran.c.edl }));
  writeFileSync(join(dir, "place.json"), JSON.stringify({ notes: ran.notes, heads: ran.c.sources.map((s) => ({ clipId: s.clipId, heads: s.heads ?? null })), faces, drawn, ...held }, null, 1));
  console.log(`${basename(dir)}: ${ran.notes.join(" ") || "nothing moved."} ${faces.length} of ${secs.length} frames looked at: a face in ${held.faced}, a caption in ${drawn.filter((d) => d.band).length}.`);
  for (const s of held.shots) console.log(`  shot ${s.shot} ${s.from.toFixed(1)}-${s.to.toFixed(1)}s: captions ${s.places.join(" then ") || "none"}; face ${s.face ? `${Math.round(s.face.top * 100)}-${Math.round(s.face.bottom * 100)}%` : "none"}; on the face in ${s.crossing} of ${s.seen} frames (about ${s.expected} should have both)${s.crossing ? ` (by up to ${(s.worst * 100).toFixed(1)}% of the frame)` : ""}`);
  if (held.failed.length) { console.log(`  FAILED: ${held.failed.join("; ")}.`); process.exitCode = 1; } else console.log("  passed");
}

/** An MP4 with no saved cut: a frame every two seconds (more when short), beside its transcript (an .srt, or lines of "start-end: words"). */
async function fromVideo() {
  const file = resolve(value("--video") ?? stop("Give the video: --video <file.mp4>."));
  const dir = resolve(value("--dir") ?? stop("Give the folder for the results: --dir <path>.")); mkdirSync(dir, { recursive: true });
  const { LOOK_FRAMES } = await import("../../lib/studioClips/makeReview");
  const total = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString());
  const said = readTranscript(value("--transcript"));
  const n = Math.min(LOOK_FRAMES, Math.max(12, Math.ceil(total / 1.4)));
  const tmp = mkdtempSync(join(tmpdir(), "video-bench-"));
  try {
    const frames = Array.from({ length: n }, (_, i) => Math.round(Math.min(total - 0.15, 0.1 + (i * (total - 0.25)) / (n - 1)) * 10) / 10).map((t, i) => {
      const jpg = join(tmp, `${i}.jpg`);
      execFileSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", file, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", jpg]);
      const now = said.filter((s) => s.end > t - 0.4 && s.start < t + 0.4).map((s) => s.text).join(" ");
      return { label: `${t.toFixed(1)}s. ${now ? `being said around here: "${now}"` : said.length ? "no one is talking" : "the words said are not known"}`, data: readFileSync(jpg).toString("base64") };
    });
    save(dir, { name: basename(dir), totalSec: total, ask: { stage: "file", asked: asked(), description: `A finished video of ${total.toFixed(1)}s. How it was cut is not known: judge the picture and the words. Give no operations.`, spoken: said.map((s) => `${s.start.toFixed(1)}-${s.end.toFixed(1)}s: ${s.text}`), events: [], sound: [], frames } });
    console.log(`${basename(dir)}: ${frames.length} frames of ${total.toFixed(1)}s. ${dir}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

function readTranscript(p: string | null): { start: number; end: number; text: string }[] {
  if (!p) return [];
  const t = readFileSync(resolve(p), "utf8"), at = (h: string, m: string, s: string) => Number(h) * 3600 + Number(m) * 60 + Number(s.replace(",", "."));
  const srt = [...t.matchAll(/(\d+):(\d+):([\d.,]+)\s*-->\s*(\d+):(\d+):([\d.,]+)[^\n]*\n([\s\S]*?)(?=\n\s*\n|$)/g)].map((m) => ({ start: at(m[1], m[2], m[3]), end: at(m[4], m[5], m[6]), text: m[7].replace(/\s+/g, " ").trim() }));
  if (srt.length) return srt;
  const lines = [...t.matchAll(/^\s*\[?([\d.]+)\s*(?:-|to)\s*([\d.]+)s?\]?:?\s+(.+)$/gm)].map((m) => ({ start: Number(m[1]), end: Number(m[2]), text: m[3].trim() }));
  return lines.length ? lines : stop(`No times could be read in ${p}: an .srt, or lines like "1.0-3.2: words".`);
}

async function review() {
  const no = refusal("A review calls the model.") ?? optionRefusal();
  if (no) stop(no);
  const looks = (list("--look") ?? stop("Give what to review: --look a/look.json,b/look.json.")).map((p) => json<Look>(p));
  const repeat = Number(value("--repeat") ?? 1);
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > 3) stop("--repeat is 1, 2 or 3.");
  const { wellFormed } = await import("../../lib/anthropic");
  const { makeReviewParams, readMakeReview } = await import("../../lib/studioClips/makeReviewModel");
  const { priceOf, sizeOf, worstCaseUsd, SpendGuard } = await import("../../lib/studioClips/evals/spendGuard");
  const jobs = looks.flatMap((l) => Array.from({ length: repeat }, (_, k) => {
    const params = makeReviewParams(l.ask) as unknown as Record<string, unknown> & { model: string };
    const s = sizeOf(params as never);
    return { name: l.name, hash: requestHash(params as never), round: k + 1, totalSec: l.totalSec, params, size: { ...s, chars: s.chars + s.images * IMAGE_CHARS } };
  }));
  const price = priceOf(jobs[0].params.model), worst = jobs.reduce((n, j) => n + worstCaseUsd(j.size, price), 0);
  console.log(`${jobs.length} call${jobs.length === 1 ? "" : "s"} on ${jobs[0].params.model}. Worst case ${money(worst)} together.`);
  if (flag("--estimate")) return;
  const budget = Number(value("--budget") ?? stop("Give --budget <dollars>: the most every run on this ledger may have spent together."));
  const out = resolve(value("--out")!), ledger = ledgerPath(out);
  mkdirSync(dirname(out), { recursive: true });
  // One run at a time on this ledger, and a call is written down at its worst case before it is sent (evalRun.ts).
  const unlock = takeLock(ledger, { runner: "video-bench", what: "ledger" });
  process.once("exit", unlock); exitOnStop();
  const spent = (existsSync(ledger) ? readFileSync(ledger, "utf8").split("\n").filter(Boolean).map((l, i) => { const x = JSON.parse(l) as LedgerLine; return { ...x, callId: x.callId ?? `line ${i}` }; }) : []);
  const spentBefore = spentSoFar(latestByCall(spent), []) + (priorSpendArg() ?? 0);
  const guard = new SpendGuard(budget, price, spentBefore);
  console.log(`Already spent on this ledger: ${money(spentBefore)} of ${money(budget)}.`);
  const send = await plainSender();
  const results: Row[] = existsSync(out) ? json<Row[]>(out) : [];
  for (const j of jobs) {
    if (results.some((r) => r.hash === j.hash && r.round === j.round && r.look)) { console.log(`${j.name} ${j.round}: already answered, kept.`); continue; }
    const ok = guard.allows([j.size], [price]);
    if (!ok.ok) { console.log(`Not sent: ${ok.reason}`); break; }
    const t0 = Date.now(), callId = randomUUID();
    const line = (status: LedgerLine["status"], usd: number, basis: LedgerLine["basis"], usage: LedgerLine["usage"]) => appendFileSync(ledger, `${JSON.stringify({ callId, runner: "video-bench", key: `${j.name}/${j.round}`, at: new Date().toISOString(), status, model: j.params.model, usage, usd, basis } satisfies LedgerLine)}\n`);
    line("sending", worstCaseUsd(j.size, price), "reserved worst case (no answer recorded yet)", null);
    const res = (await send({ ...j.params, system: wellFormed(j.params.system), messages: wellFormed(j.params.messages) } as never)) as { content: unknown[]; stop_reason?: string; usage?: Record<string, number> };
    const cost = guard.record(j.params.model, res.usage ?? null, j.size);
    line("answered", cost.usd, res.usage ? "usage" : "worst case (no usage returned)", (res.usage ?? null) as LedgerLine["usage"]);
    const look = readMakeReview(res, j.totalSec);
    // Kept as answered even when it can't be read: it was paid for, and an unreadable answer is a result.
    results.push({ name: j.name, hash: j.hash, round: j.round, usd: cost.usd, ms: Date.now() - t0, stop: res.stop_reason, look, ...(look ? {} : { raw: res.content }) });
    writeFileSync(out, JSON.stringify(results, null, 2));
    console.log(`${j.name} ${j.round}: ${look ? `${look.issues.map((i) => i.severity).join(", ") || "nothing wrong"}` : "not readable"}. ${money(cost.usd)}, ${Math.round((Date.now() - t0) / 1000)}s`);
  }
  console.log(`Spent ${money(guard.spentUsd)}. Results: ${out}`);
}

const mode = process.argv[2];
(mode === "frames" || mode === "render" || mode === "place" ? drawn(mode) : mode === "video" ? fromVideo() : mode === "review" ? review() : Promise.resolve(stop("Say what to do: place, frames, render, video or review."))).catch(fail);
