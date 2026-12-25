// Reads the facts the research status page summarises (lib/research/status.ts, research plan R0.6). Server only,
// read only, with the service client after the page's admin check. Each read that fails is null, never zero.
import { researchConfigured, researchConnection } from "@/lib/igResearch";
import { ytConfigured } from "@/lib/youtube";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";
import { relevanceCheckOn } from "@/lib/research/relevance";
import { libraryWriteOn } from "@/lib/library/publicReels";
import { libraryReadOn } from "@/lib/nicheScan/playbookHistory";
import type { JobRow, LibraryCounts, PlaybookRow, ResearchFacts, StudyRow, WatchRow } from "./status";

type Svc = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

/** How many rows each read looks at, newest first: enough for rates, bounded for the page. */
const LIMITS = { playbooks: 500, scans: 300, watches: 2000, studies: 3000 } as const;

async function rows<T>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[] | null> {
  try {
    const { data, error } = await q;
    return error || !Array.isArray(data) ? null : (data as T[]);
  } catch {
    return null;
  }
}

/** How many rows a filter matches; null when it couldn't be counted. */
async function count(q: PromiseLike<{ count: number | null; error: unknown }>): Promise<number | null> {
  try {
    const { count: n, error } = await q;
    return error || n == null ? null : n;
  } catch {
    return null;
  }
}

/** The shared Reel record by availability; null when any count failed (the table missing, say), never a zero. */
async function libraryCounts(svc: Svc): Promise<LibraryCounts | null> {
  const of = (a?: string) => {
    const q = svc.from("public_reels").select("video_key", { count: "exact", head: true });
    return count(a ? q.eq("availability", a) : q);
  };
  const [total, noFile, linkExpired, gone] = await Promise.all([of(), of("no_file"), of("link_expired"), of("gone")]);
  return total == null || noFile == null || linkExpired == null || gone == null ? null : { total, noFile, linkExpired, gone };
}

export async function loadResearchFacts(svc: Svc | null, now = new Date()): Promise<ResearchFacts> {
  const connected = researchConfigured() ? await researchConnection().then((c) => c !== null).catch(() => null) : false;
  const switches = {
    editingKnowledge: editingKnowledgeMasterOn(),
    relevanceCheck: relevanceCheckOn(),
    libraryWrite: libraryWriteOn(),
    libraryRead: libraryReadOn(),
    researchConfigured: researchConfigured(),
    researchConnected: connected,
    youtubeKey: ytConfigured(),
    anthropicKey: Boolean(process.env.ANTHROPIC_API_KEY),
  };
  if (!svc) return { switches, playbooks: null, scans: null, watches: null, studies: null, autoWatchBrands: null, now };

  const [playbooks, scanRows, watches, studies, auto, refreshRuns, library] = await Promise.all([
    rows<PlaybookRow>(svc.from("niche_trends").select("niche, updated_at").like("niche", "%:playbook:v1").order("updated_at", { ascending: false }).limit(LIMITS.playbooks)),
    rows<JobRow & { result?: { counts?: { frameFailures?: unknown } } | null }>(
      svc.from("intelligence_jobs").select("workspace_id, user_id, status, error, created_at, finished_at, trigger, result->counts").eq("kind", "niche_scan").order("created_at", { ascending: false }).limit(LIMITS.scans),
    ),
    rows<WatchRow>(svc.from("reel_watches").select("status, error").order("claimed_at", { ascending: false }).limit(LIMITS.watches)),
    rows<StudyRow>(svc.from("niche_trends").select("read:data->>read").like("niche", "reelstudy:%").order("updated_at", { ascending: false }).limit(LIMITS.studies)),
    (async () => {
      try {
        const { count, error } = await svc.from("trend_discovery").select("owner_id", { count: "exact", head: true }).eq("auto", true);
        return error ? null : (count ?? null);
      } catch {
        return null;
      }
    })(),
    rows<{ created_at: string }>(svc.from("product_events").select("created_at").eq("name", "background_ai_run").eq("props->>job", "niche_scan").order("created_at", { ascending: false }).limit(1)),
    libraryCounts(svc),
  ]);
  const scans = scanRows?.map((j) => ({ ...j, frameFailures: (j as { counts?: { frameFailures?: unknown } }).counts?.frameFailures ?? null })) ?? null;
  return { switches, playbooks, scans, watches, studies, autoWatchBrands: auto, refreshRuns, library, now };
}
