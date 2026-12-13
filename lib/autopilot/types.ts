// SOCIA Autopilot: the shapes shared by the job, the routes and the page, and the sanitizers every write goes
// through. Pure. The footage itself, its cards and transcripts live in studio_clips (lib/studioClips); this module
// only holds what Autopilot adds: the brand's settings, the video opportunities and the customer's corrections.
import { cleanPosted, type PlanPosted } from "@/lib/planPosted";

export const AUTOPILOT_MODES = ["off", "suggest", "auto_create"] as const;
export type AutopilotMode = (typeof AUTOPILOT_MODES)[number];
export const isMode = (v: unknown): v is AutopilotMode => typeof v === "string" && (AUTOPILOT_MODES as readonly string[]).includes(v);

/**
 * Ready to create, Almost ready (one shot away), Needs specific footage, Insufficient quality, Already covered by
 * existing content, No longer relevant; then what the customer or the job did with it.
 */
export const OPP_STATUSES = ["ready", "almost", "needs_footage", "low_quality", "covered", "stale", "dismissed", "creating", "created", "failed"] as const;
export type OppStatus = (typeof OPP_STATUSES)[number];
export const isOppStatus = (v: unknown): v is OppStatus => typeof v === "string" && (OPP_STATUSES as readonly string[]).includes(v);

/** The statuses the discovery pass decides; the others belong to the customer or to creation and are never overwritten by it. */
export const OPEN_STATUSES: ReadonlySet<OppStatus> = new Set(["ready", "almost", "needs_footage", "low_quality", "covered", "stale"]);

export const STATUS_LABEL: Record<OppStatus, string> = {
  ready: "Ready to create",
  almost: "Almost ready",
  needs_footage: "Needs specific footage",
  low_quality: "Footage quality too low",
  covered: "Already covered",
  stale: "No longer relevant",
  dismissed: "Dismissed",
  creating: "Making it now",
  created: "Ready for you",
  failed: "Couldn't make it",
};

export const CONTENT_TYPES = [
  { id: "process", label: "How it's made" },
  { id: "talking", label: "Talking to camera" },
  { id: "product", label: "Product close-ups" },
  { id: "behind_scenes", label: "Behind the scenes" },
  { id: "before_after", label: "Before and after" },
  { id: "list", label: "Lists and tips" },
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number]["id"] | "other";
const TYPE_IDS = new Set<string>(CONTENT_TYPES.map((t) => t.id));
export const isContentType = (v: unknown): v is ContentType => typeof v === "string" && (TYPE_IDS.has(v) || v === "other");
export const typeLabel = (id: string | null | undefined): string => CONTENT_TYPES.find((t) => t.id === id)?.label ?? "Video";

export const AUTOPILOT_PLATFORMS = ["instagram", "tiktok", "youtube", "facebook"] as const;
export type AutopilotPlatform = (typeof AUTOPILOT_PLATFORMS)[number];

/** `email`: the same notices by email too, when Autopilot email is switched on (lib/autopilot/email.ts). */
export type NotifyPrefs = { ready: boolean; missing: boolean; budget: boolean; failed: boolean; email: boolean };
export const DEFAULT_NOTIFY: NotifyPrefs = { ready: true, missing: true, budget: true, failed: true, email: true };

/** never: a clip used in one video is not offered again. new_concepts: it may be, in a clearly different video. */
export type ReusePref = "never" | "new_concepts";

/** One thing SOCIA has read about the brand from its footage. `clips` is how many clips showed it: evidence, not identity. */
export type MemoryItem = { kind: "product" | "process" | "place" | "format"; text: string; clips: number };
/** `results`: how Autopilot's published videos did, in plain words, written by the discovery pass (lib/autopilot/learning.ts). */
export type BrandMemory = {
  inferred: MemoryItem[]; confirmed: string[]; wrong: string[]; results: string[];
  /** When `results` was last worked out (the job refreshes it once a day while published videos are settling). */
  resultsAt?: string | null;
  /** Discovery passes run today (UTC), for the daily background limit (lib/autopilot/cost.ts). */
  passes?: { day: string; n: number } | null;
  /** The last discovery pass didn't finish (its answer was cut off); cleared by the next pass that does. */
  lookIssue?: { at: string; kind: "cut_off" } | null;
};
export const EMPTY_MEMORY: BrandMemory = { inferred: [], confirmed: [], wrong: [], results: [] };

export type AutopilotSettings = {
  mode: AutopilotMode;
  weeklyMax: number;
  monthlyCredits: number;
  contentTypes: ContentType[];
  platforms: AutopilotPlatform[];
  notify: NotifyPrefs;
  reuse: ReusePref;
  memory: BrandMemory;
  enabledAt: string | null;
  libraryChangedAt: string | null;
  discoveredAt: string | null;
};

export const DEFAULT_SETTINGS: AutopilotSettings = {
  mode: "off", weeklyMax: 2, monthlyCredits: 0, contentTypes: [], platforms: [], notify: DEFAULT_NOTIFY, reuse: "new_concepts",
  memory: EMPTY_MEMORY, enabledAt: null, libraryChangedAt: null, discoveredAt: null,
};

export const WEEKLY_MAX_CAP = 14;
export const MONTHLY_CREDITS_CAP = 100_000;

/** A beat of the planned video: which clip, which seconds, what it does in the story. */
export type BeatRole = "hook" | "step" | "talk" | "detail" | "payoff" | "broll";
export type Beat = { role: BeatRole; clipId: string; start: number; end: number; label: string };

/** A shot the footage lacks. `essential`: the video doesn't work without it. */
export type MissingShot = { shot: string; seconds: number; why: string; essential: boolean };

export type PlanRef = { planId: string; index: number; title: string };

export type Opportunity = {
  id: string;
  conceptKey: string;
  title: string;
  summary: string | null;
  kind: ContentType | null;
  hook: string | null;
  status: OppStatus;
  reason: string | null;
  clipIds: string[];
  beats: Beat[];
  missing: MissingShot[];
  recommendation: string | null;
  planRef: PlanRef | null;
  /** The post this draft became outside SOCIA, chosen by the person (supabase/autopilot-posted.sql). Null before it is linked or before the column exists. */
  posted: PlanPosted | null;
  /** The footage it rests on (classify.ts footageSig): a change means it is looked at, and may notify, again. */
  footageSig: string | null;
  projectId: string | null;
  buildId: string | null;
  credits: number | null;
  attempts: number;
  /** When the current or last attempt to make it started. */
  startedAt: string | null;
  lastError: string | null;
  updatedAt: string;
  createdAt: string;
};

// ------------------------------------------------------------ sanitizers ----

const clean = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/—|–/g, ", ").replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Whether a plan post's live title is still the one an idea was matched to (both cleaned the same way). Pure. */
export const samePlanTitle = (stored: string, live: unknown): boolean => {
  const a = clean(stored, 500).toLowerCase().slice(0, 100), b = clean(live, 500).toLowerCase().slice(0, 100);
  return Boolean(a) && a === b;
};
const bool = (v: unknown, dflt: boolean) => (typeof v === "boolean" ? v : dflt);
const int = (v: unknown, lo: number, hi: number, dflt: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : dflt;
};

export function cleanNotify(v: unknown): NotifyPrefs {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return { ready: bool(o.ready, true), missing: bool(o.missing, true), budget: bool(o.budget, true), failed: bool(o.failed, true), email: bool(o.email, true) };
}

const MEMORY_KINDS = new Set(["product", "process", "place", "format"]);
export function cleanMemory(v: unknown): BrandMemory {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const texts = (a: unknown) => (Array.isArray(a) ? Array.from(new Set(a.map((x) => clean(x, 120)).filter(Boolean))).slice(0, 40) : []);
  const inferred = Array.isArray(o.inferred)
    ? o.inferred.flatMap((x): MemoryItem[] => {
      const m = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
      const text = clean(m.text, 120);
      if (!text || typeof m.kind !== "string" || !MEMORY_KINDS.has(m.kind)) return [];
      return [{ kind: m.kind as MemoryItem["kind"], text, clips: int(m.clips, 1, 999, 1) }];
    }).slice(0, 24)
    : [];
  const results = Array.isArray(o.results) ? o.results.map((x) => clean(x, 160)).filter(Boolean).slice(0, 6) : [];
  const at = typeof o.resultsAt === "string" && !Number.isNaN(Date.parse(o.resultsAt)) ? o.resultsAt : null;
  const p = o.passes && typeof o.passes === "object" ? (o.passes as Record<string, unknown>) : null;
  const passes = p && typeof p.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.day) ? { day: p.day, n: int(p.n, 0, 999, 0) } : null;
  const li = o.lookIssue && typeof o.lookIssue === "object" ? (o.lookIssue as Record<string, unknown>) : null;
  const lookIssue = li && li.kind === "cut_off" && typeof li.at === "string" && !Number.isNaN(Date.parse(li.at)) ? { at: li.at, kind: "cut_off" as const } : null;
  return { inferred, confirmed: texts(o.confirmed), wrong: texts(o.wrong), results, resultsAt: at, passes, lookIssue };
}

/** A settings row from the database (snake_case) into AutopilotSettings; anything missing falls back to the defaults. */
export function settingsFromRow(r: Record<string, unknown> | null | undefined): AutopilotSettings {
  if (!r) return DEFAULT_SETTINGS;
  return {
    mode: isMode(r.mode) ? r.mode : "off",
    weeklyMax: int(r.weekly_max, 0, WEEKLY_MAX_CAP, 2),
    monthlyCredits: int(r.monthly_credits, 0, MONTHLY_CREDITS_CAP, 0),
    contentTypes: Array.isArray(r.content_types) ? r.content_types.filter(isContentType) : [],
    platforms: Array.isArray(r.platforms) ? r.platforms.filter((p): p is AutopilotPlatform => (AUTOPILOT_PLATFORMS as readonly string[]).includes(p as string)) : [],
    notify: cleanNotify(r.notify),
    reuse: r.reuse === "never" ? "never" : "new_concepts",
    memory: cleanMemory(r.memory),
    enabledAt: typeof r.enabled_at === "string" ? r.enabled_at : null,
    libraryChangedAt: typeof r.library_changed_at === "string" ? r.library_changed_at : null,
    discoveredAt: typeof r.discovered_at === "string" ? r.discovered_at : null,
  };
}

/** What a PATCH may change, already bounded; keys the body doesn't send are left out. */
export function settingsPatch(body: unknown): Partial<Record<string, unknown>> {
  const b = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  if (isMode(b.mode)) out.mode = b.mode;
  if (b.weeklyMax !== undefined) out.weekly_max = int(b.weeklyMax, 0, WEEKLY_MAX_CAP, 2);
  if (b.monthlyCredits !== undefined) out.monthly_credits = int(b.monthlyCredits, 0, MONTHLY_CREDITS_CAP, 0);
  if (Array.isArray(b.contentTypes)) out.content_types = Array.from(new Set(b.contentTypes.filter(isContentType)));
  if (Array.isArray(b.platforms)) out.platforms = Array.from(new Set(b.platforms.filter((p) => (AUTOPILOT_PLATFORMS as readonly string[]).includes(p as string))));
  if (b.notify !== undefined) out.notify = cleanNotify(b.notify);
  if (b.reuse === "never" || b.reuse === "new_concepts") out.reuse = b.reuse;
  return out;
}

const BEAT_ROLES = new Set(["hook", "step", "talk", "detail", "payoff", "broll"]);
export function cleanBeats(v: unknown): Beat[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): Beat[] => {
    const b = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const clipId = typeof b.clipId === "string" && /^[0-9a-f-]{36}$/i.test(b.clipId) ? b.clipId : null;
    const start = typeof b.start === "number" && Number.isFinite(b.start) ? Math.max(0, b.start) : null;
    const end = typeof b.end === "number" && Number.isFinite(b.end) ? b.end : null;
    if (!clipId || start == null || end == null || end <= start) return [];
    return [{ role: BEAT_ROLES.has(b.role as string) ? (b.role as BeatRole) : "step", clipId, start: Math.round(start * 10) / 10, end: Math.round(end * 10) / 10, label: clean(b.label, 80) }];
  }).slice(0, 12);
}

export function cleanMissing(v: unknown): MissingShot[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): MissingShot[] => {
    const m = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const shot = clean(m.shot, 160);
    if (!shot) return [];
    return [{ shot, seconds: int(m.seconds, 1, 60, 5), why: clean(m.why, 160), essential: m.essential === true }];
  }).slice(0, 4);
}

export function oppFromRow(r: Record<string, unknown>): Opportunity {
  const plan = r.plan_ref && typeof r.plan_ref === "object" ? (r.plan_ref as Record<string, unknown>) : null;
  return {
    id: String(r.id),
    conceptKey: String(r.concept_key ?? ""),
    title: clean(r.title, 120) || "Untitled video",
    summary: clean(r.summary, 400) || null,
    kind: isContentType(r.kind) ? r.kind : null,
    hook: clean(r.hook, 200) || null,
    status: isOppStatus(r.status) ? r.status : "stale",
    reason: clean(r.reason, 300) || null,
    clipIds: Array.isArray(r.clip_ids) ? r.clip_ids.filter((x): x is string => typeof x === "string") : [],
    beats: cleanBeats(r.beats),
    missing: cleanMissing(r.missing),
    recommendation: clean(r.recommendation, 400) || null,
    planRef: plan && typeof plan.planId === "string" && typeof plan.index === "number" ? { planId: plan.planId, index: plan.index, title: clean(plan.title, 120) } : null,
    posted: cleanPosted(r.posted),
    footageSig: typeof r.footage_sig === "string" ? r.footage_sig : null,
    projectId: typeof r.project_id === "string" ? r.project_id : null,
    buildId: typeof r.build_id === "string" ? r.build_id : null,
    credits: typeof r.credits === "number" ? r.credits : null,
    attempts: typeof r.attempts === "number" ? r.attempts : 0,
    startedAt: typeof r.started_at === "string" ? r.started_at : null,
    lastError: clean(r.last_error, 300) || null,
    updatedAt: String(r.updated_at ?? ""),
    createdAt: String(r.created_at ?? ""),
  };
}

/** A concept key the model wrote, made safe and stable: lowercase words joined by hyphens. */
export function conceptKey(v: unknown): string {
  const k = (typeof v === "string" ? v : "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return k.length >= 2 ? k : "";
}
