// The one caller of a competitor Reel's look (Phase 5, item 5d): the niche
// scan, after its references are saved. Server only. docs/editing-knowledge/
// README.md, "Competitive library", is the one explanation.
//
// Why the niche scan and nowhere else. A look needs stills from the Reel's own
// video file, taken by SOCIA's server from the file Instagram's Business
// Discovery gives (never frames a browser sent: those are a person's upload,
// and what is kept under a public Reel's key is read by every brand). The scan
// is the one place that holds that file's link together with a measurement of
// the video (its cuts and length, lib/nicheScan/editing.ts), which is what the
// frames are chosen from. The trend watch pays for a different reading (a few
// frames described in words, reel_watches), not a look, so there is nothing
// of it to reuse as one; "make a video like this" holds only the Reel's code on
// the server. Neither calls a look.
//
// What it is held to, in order:
//   1. the server's look setting (EDITING_DNA_LOOK=1, on no server): off, the
//      scan queues nothing, and nothing is read, taken or asked;
//   2. the editing knowledge switch for the brand's account, read again at
//      each step (off: the queue is dropped, nothing is written);
//   3. the shared store: a Reel already looked at (by any brand) is read, not
//      paid for; one being looked at, or out of tries, is left;
//   4. ./look.ts guardedLookDeps: today's automatic-job AI ceiling
//      (lib/jobBudget.ts, job "competitor-look"), the time left in this step,
//      and at most 10 cents a video by its estimate. What a look cost is added
//      to the day's job total; nothing is charged to the customer.
//   5. at most SCAN_LOOKS.max Reels a scan, one step at a time.
// Best effort: nothing here throws into the scan, and every Reel's outcome is
// counted (reasons) on the scan's state.

import { execFile } from "node:child_process";
import { reelKey } from "@/lib/discoverStyle";
import { STUDY_LOOK, studyLookOn } from "@/lib/editingDna/studyLook";
import type { Planned } from "@/lib/editingDna/framePlan";
import type { WatchedReel } from "@/lib/nicheScan/playbook";
import { ffmpeg, readableVideo } from "@/lib/nicheScan/frames";
import { igKey } from "@/lib/videoObservations/keys";
import type { TakenFrame } from "@/lib/videoObservations/look";
import { takeStills, type Exec } from "@/lib/videoObservations/stills";
import { getReference, updateReference, type BrandCtx } from "../store";
import { competitorStills, lookAtCompetitorReel, readCompetitorLook, type CompetitorLookDeps } from "./look";
import { lookOntoReference } from "./lookMap";

export const SCAN_LOOKS = {
  /** The most Reels one scan asks a look for (each at most 10 cents: at most 60 cents a scan, under the day's job ceiling). */
  max: 6,
  /** The longest all of one Reel's stills may take. */
  stillsMs: 15_000,
  /** Kept back from the step's time for the writes after a look. */
  marginMs: 5_000,
} as const;

/** One Reel waiting for its look: the brand's reference to it, its code, its video file's link and its measurements. */
export type ScanLookItem = { ref: string; code: string; video: string; planned: Planned };
/** The scan's looks, on its saved state: what is still to do, and what came of each Reel done so far. */
export type ScanLookState = { queue: ScanLookItem[]; reasons: Record<string, number> };

/** JSON with every object's keys in order: the database gives a stored object's keys back in its own order. */
const stable = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
const count = (st: ScanLookState, reason: string, n = 1) => { if (n > 0) st.reasons[reason] = (st.reasons[reason] ?? 0) + n; };

/** A scan's measurement of a Reel as what the frame plan reads; null without the video's length. Pure. */
export function plannedOf(e: WatchedReel["editing"]): Planned | null {
  if (!e || typeof e.durationSec !== "number" || !Number.isFinite(e.durationSec) || e.durationSec <= 0) return null;
  const scan = typeof e.measuredSec === "number" && Number.isFinite(e.measuredSec) ? Math.min(e.measuredSec, e.durationSec) : 0;
  const cutTimes = (Array.isArray(e.cuts) ? e.cuts : []).filter((c) => typeof c === "number" && Number.isFinite(c) && c > 0 && c < scan);
  return { durationSec: e.durationSec, cutTimes, cutScanSec: scan };
}

/**
 * What a scan would ask looks for, or null when the look setting is off (then nothing is queued and the scan ends as
 * before): its Instagram Reels with a saved reference, a video file on Instagram's own servers and a measured length,
 * in the scan's order, at most SCAN_LOOKS.max. `ids`: the brand's reference id for each studied Reel's link. Pure
 * apart from reading the setting.
 */
export function scanLookQueue(watched: WatchedReel[], ids: Map<string, string> | null | undefined, on: () => boolean = studyLookOn): ScanLookItem[] | null {
  if (!on()) return null;
  const out: ScanLookItem[] = [];
  const seen = new Set<string>();
  for (const r of watched) {
    if (out.length >= SCAN_LOOKS.max) break;
    const code = r.platform === "instagram" ? reelKey(r.url) : null;
    const ref = ids?.get(r.url);
    const video = readableVideo(r.video);
    const planned = plannedOf(r.editing);
    if (!code || !igKey(code) || !ref || !video || !planned || seen.has(code)) continue;
    seen.add(code);
    out.push({ ref, code, video: video.toString(), planned });
  }
  return out;
}

export type ScanLookDeps = {
  /** The editing knowledge switch for the brand's account, read now (save.ts switchedOn). */
  access: () => Promise<boolean>;
  /** The look's store, model and clock (./look.ts); its guards are that file's own. `leftMs` is this step's time left. */
  look: CompetitorLookDeps;
  /** Stills from the Reel's video file at these moments (cdnStills). */
  stills: (video: string, times: number[]) => Promise<TakenFrame[]>;
};

/**
 * One step of the scan's looks: Reels from the queue while the step has time for one, each looked at under every
 * guard (or read, when the shared store has it), and what was seen put onto the brand's reference. Mutates and
 * returns the state. Never throws.
 */
export async function runScanLooks(ctx: BrandCtx, st: ScanLookState, deps: ScanLookDeps): Promise<ScanLookState> {
  try {
    if (!studyLookOn()) { count(st, "setting_off", st.queue.length); st.queue = []; return st; }
    if (!(await deps.access().catch(() => false))) { count(st, "switch_off", st.queue.length); st.queue = []; return st; }
    while (st.queue.length) {
      // A Reel is begun only with time for its stills and a look; what is left waits for the next step.
      if (deps.look.leftMs() < SCAN_LOOKS.stillsMs + STUDY_LOOK.minMs) break;
      const item = st.queue.shift()!;
      try {
        const times = await competitorStills(deps.look, item.code, item.planned);
        if (times.length) {
          const taken = await deps.stills(item.video, times).catch(() => [] as TakenFrame[]);
          const out = await lookAtCompetitorReel(deps.look, { shortCode: item.code, measurements: item.planned, taken });
          count(st, `look_${out.status.split(":")[0]}`);
        }
        const look = await readCompetitorLook(deps.look.svc, item.code);
        if (!look || (!look.typography && !look.composition)) { count(st, "nothing_on_record"); continue; }
        const cur = await getReference(ctx, item.ref);
        if (!cur.ok) { count(st, "reference_gone"); continue; }
        const patch = lookOntoReference(cur.data, look);
        const same = patch && stable([patch.characteristics, patch.observations, patch.limitations, patch.availability, patch.analysisStatus]) === stable([cur.data.characteristics, cur.data.observations, cur.data.limitations, cur.data.availability, cur.data.analysisStatus]);
        if (!patch || same) { count(st, "unchanged"); continue; }
        const res = await updateReference(ctx, item.ref, patch, { reason: "Competitor look: what a model saw in still frames of this public Reel" });
        count(st, res.ok ? "mapped" : "write_failed");
      } catch {
        count(st, "failed");
      }
    }
  } catch {
    count(st, "failed", st.queue.length);
    st.queue = [];
  }
  return st;
}

const run: Exec = (bin, args, timeout, maxBuffer) =>
  new Promise((resolve) => {
    execFile(bin, args, { encoding: "buffer", timeout, maxBuffer }, (error, stdout, stderr) => {
      const e = error as (Error & { killed?: boolean; code?: unknown }) | null;
      const stopped = Boolean(e && (e.killed || e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"));
      resolve({ out: stdout as Buffer, err: String(stderr ?? ""), code: e ? (typeof e.code === "number" ? e.code : null) : 0, stopped });
    });
  });

/**
 * Stills from a Reel's video file on Instagram's own servers (the file the scan measured), with the shipped ffmpeg,
 * held in memory only. None when the link is not one the scan may read or there is no ffmpeg. Never throws.
 */
export async function cdnStills(video: string, times: number[]): Promise<TakenFrame[]> {
  const url = readableVideo(video);
  if (!url) return [];
  const bin = await ffmpeg().catch(() => null);
  if (!bin) return [];
  return takeStills(bin, url.toString(), times, run, { limits: { allMs: SCAN_LOOKS.stillsMs } }).catch(() => []);
}
