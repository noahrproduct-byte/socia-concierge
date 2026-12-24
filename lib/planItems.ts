// The weekly plan's per-post fields after the model writes them: bounded,
// with the platform mapped to one SOCIA publishes to (or left out when it
// names none). Older saved plans lack the newer fields; readers treat them
// as optional. Pure.

import { cleanPatterns } from "./library/planPatterns";
import { cleanDismissed, cleanPosted } from "./planPosted";
import { cleanTakes, isClipId } from "./guidedCreation";
import type { Deliverable, EvidenceSplit, PlanBeat, PlanDecision, PlanMade } from "./schema";
import type { OwnPostRef } from "./planEvidenceFormat";
import { sanitizeGuide } from "./studioGuide";
import { isExperimentId, isVersionKey } from "./strategy";
import { sanitizeRef } from "./trendSignals";
import { cleanPlanReference } from "./planReferences";
import { isFrameJob, isFramePath } from "./storyboardDraw";
import { plainReason } from "./plainReason";
import { citedFindings } from "./intel/findingUse";

export type PlanItem = Deliverable["weeklyPlan"][number];

/** Why someone turned an idea down (the brief's examples); the next plan reads them. */
export const FEEDBACK_REASONS = [
  { id: "hard_to_film", label: "Too difficult to film" },
  { id: "not_relevant", label: "Not relevant to my brand" },
  { id: "repetitive", label: "Too repetitive" },
  { id: "dislike_format", label: "I don't like this format" },
  { id: "more_creative", label: "I want something more creative" },
] as const;
export type FeedbackReason = (typeof FEEDBACK_REASONS)[number]["id"];
const REASON_IDS = new Set<string>(FEEDBACK_REASONS.map((r) => r.id));
export const reasonLabel = (id: string) => FEEDBACK_REASONS.find((r) => r.id === id)?.label ?? id;

function cleanDecision(v: unknown): PlanDecision | undefined {
  if (!v || typeof v !== "object") return undefined;
  const d = v as Record<string, unknown>;
  if (d.status !== "approved" && d.status !== "rejected") return undefined;
  const at = typeof d.at === "string" && !Number.isNaN(Date.parse(d.at)) ? d.at : new Date().toISOString();
  if (d.status === "approved") return { status: "approved", at };
  const reasons = Array.isArray(d.reasons) ? d.reasons.filter((r): r is string => typeof r === "string" && REASON_IDS.has(r)).slice(0, 5) : [];
  const note = typeof d.note === "string" && d.note.trim() ? d.note.trim().replace(/\u2014/g, ",").slice(0, 300) : null;
  return { status: "rejected", at, reasons, note };
}

const PLATFORMS: Record<string, string> = { instagram: "Instagram", ig: "Instagram", facebook: "Facebook", fb: "Facebook", youtube: "YouTube", "youtube shorts": "YouTube", tiktok: "TikTok" };

export function platformName(v: string | null | undefined): string | null {
  const k = (v ?? "").toLowerCase().trim();
  if (!k) return null;
  if (PLATFORMS[k]) return PLATFORMS[k];
  const hit = Object.keys(PLATFORMS).find((p) => k.includes(p));
  return hit ? PLATFORMS[hit] : null;
}

export { cutClean, wholeSentences } from "./cutClean";
import { cutClean } from "./cutClean";

const clip = (s: unknown, n: number): string | undefined => {
  if (typeof s !== "string") return undefined;
  const t = cutClean(s.trim().replace(/\u2014/g, ","), n);
  return t || undefined;
};

/** "claude" when the person's own Claude makes the video (Growth Profile: who makes the videos); "you" otherwise. */
export const isMaker = (v: unknown): v is "you" | "claude" => v === "you" || v === "claude";

/** A plan post's own id: the link between the plan and the video made for it. Server-assigned, never from the model. */
export const isItemId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9-]{8,64}$/.test(v);

/** Every post with an id, keeping the ones it has: a plan's posts can be matched to their videos even after edits reorder them. */
export function withItemIds<T extends object>(items: T[], newId: () => string = () => crypto.randomUUID()): (T & { id: string })[] {
  const seen = new Set<string>();
  return items.map((it) => {
    const had = (it as { id?: unknown }).id;
    const id = isItemId(had) && !seen.has(had) ? had : newId();
    seen.add(id);
    return { ...it, id };
  });
}

/** The video Build My Video made for this post (Guided Creation): its studio project and the chosen clips it was made from, so building again opens it instead of making another. */
export function cleanBuilt(v: unknown): { project: string; clips: string[] } | undefined {
  const o = (v ?? {}) as Record<string, unknown>;
  if (!isClipId(o.project) || !Array.isArray(o.clips)) return undefined;
  const clips = o.clips.filter(isClipId).slice(0, BEATS_MAX);
  return clips.length ? { project: o.project, clips } : undefined;
}

/** The draft Autopilot made for this post: a studio project id and when. Pure. */
export function cleanAutopilotDraft(v: unknown): { project: string; at: string } | undefined {
  const o = (v ?? {}) as Record<string, unknown>;
  if (!isClipId(o.project)) return undefined;
  const at = typeof o.at === "string" && !Number.isNaN(Date.parse(o.at)) ? o.at : new Date(0).toISOString();
  return { project: o.project, at };
}

/**
 * The draft link is written by the server only (lib/autopilot/server.ts linkPlanItem): a save from the browser keeps
 * the stored one and ignores whatever the page sent, so a tab opened before Autopilot finished never drops it. Items
 * are matched by id, else by position when the stored item predates ids, and only while the title (or concept) is
 * unchanged. Pure.
 */
type Linked = { id?: string; title?: string; concept?: string; autopilot?: { project: string; at: string } };
const ideaOf = (p: Linked): string => String(p.title || p.concept || "").replace(/\s+/g, " ").trim().toLowerCase();

export function keepAutopilotDraft<T extends Linked>(incoming: T[], stored: Linked[]): T[] {
  const byId = new Map(stored.filter((s) => s.id).map((s) => [s.id as string, s]));
  return incoming.map((item, i) => {
    const match = item.id && byId.has(item.id) ? byId.get(item.id) : !stored[i]?.id ? stored[i] : undefined;
    // Only while the post is still the same idea: a new idea accepted on this post drops the old idea's draft.
    const was = match && ideaOf(match) && ideaOf(match) === ideaOf(item) ? match : undefined;
    const { autopilot: _sent, ...rest } = item;
    void _sent;
    const kept = cleanAutopilotDraft(was?.autopilot);
    return (kept ? { ...rest, autopilot: kept } : rest) as T;
  });
}

/** The most shots a post keeps: SOCIA's weekly posts have up to four; a planned video (lib/videoWorkspace.ts) up to 14. */
export const BEATS_MAX = 14;

/** A post's timed beats, made safe: at most BEATS_MAX (a Help me make a video plan has up to 14 shots), each with a label and what to show, times in order within three minutes. Pure. */
export function cleanBeats(v: unknown): PlanBeat[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: PlanBeat[] = [];
  for (const raw of v.slice(0, BEATS_MAX)) {
    const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const takes = cleanTakes(b.takes);
    const label = clip(b.label as string, 40);
    const show = clip(b.show as string, 220);
    const say = clip(b.say as string, 240);
    const how = clip(typeof b.how === "string" && b.how.trim() ? plainReason(b.how) : "", 220);
    const from = Math.max(0, Math.min(180, Math.round(Number(b.from))));
    const to = Math.max(0, Math.min(180, Math.round(Number(b.to))));
    if (!label || !show || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) continue;
    if (out.length && from < out[out.length - 1].from) continue;
    out.push({ label, from, to, show, ...(say ? { say } : {}), ...(how ? { how } : {}), ...(isFrameJob(b.frameJob) ? { frameJob: b.frameJob } : {}), ...(isFramePath(b.frame) ? { frame: b.frame } : {}), ...(b.filmed === true ? { filmed: true as const } : {}), ...(takes ? { takes } : {}) });
  }
  return out.length >= 2 ? out : undefined;
}

/** The experiments a line cites, of the ones given: "[e1abc]" or "[e1abc, ended Dec 21, 2026]", as the evidence writes them. */
export const resultsCited = (text: string, ids: readonly string[]): string[] => ids.filter((id) => isExperimentId(id) && new RegExp(`\\b${id}\\b`, "i").test(text));

/** Words that need something after them: an id taken away there leaves "one of your experiments" in its place. */
const NEEDS = /\b(?:from|per|in|of|by|with|and|or|see|on|to|than|like|both|as|for|against|after)\s*$/i;
/** Words that already name what the id stands for: "Your test e1abc was supported". */
const NAMED = /\b(?:experiment|test|lesson|result|finding)s?\s*$/i;
/** What joins two ids: "e1abc and e2def", "P3/e1abc". */
const JOIN = "(?:[\\s,;:/+&]|\\b(?:and|or)\\b)";
/** Nothing but the codes of posts, Reels and findings. */
const CODES = /^\s*[PRF]\d{1,2}(?:[\s,;&/+]+(?:(?:and|or)\s+)?[PRF]\d{1,2})*\s*$/i;

/**
 * The line without those ids. In the form the evidence uses, in brackets in front, the bracket goes. Anything else a
 * bracket says stays, a post or finding cited beside the id stays, and an id the sentence leans on becomes words.
 */
function withoutResultIds(text: string, ids: readonly string[]): string {
  const one = `\\b(?:${ids.join("|")})\\b(?:,?\\s*ended [A-Z][a-z]{2,8} \\d{1,2}, \\d{4})?`, has = (s: string) => new RegExp(one, "i").test(s);
  // Ids named together go together, so no "and" is left between them.
  const run = `${one}(?:${JOIN}+${one})*`, words = (m: string) => ((m.match(new RegExp(one, "gi")) ?? []).length > 1 ? "some of your experiments" : "one of your experiments");
  let front = false;
  // "[e1abc] and [e2def]" is one source list, like "[e1abc and e2def]".
  const joined = text.replace(new RegExp(`\\[\\s*${run}\\s*\\](?:${JOIN}+\\[\\s*${run}\\s*\\])+`, "gi"), (m: string) => `[${m.replace(/[[\]]/g, "")}]`);
  let t = joined.replace(/\[[^[\]]*\]|\([^()]*\)/g, (m: string, at: number, all: string) => {
    if (!has(m)) return m;
    const left = m.slice(1, -1).replace(new RegExp(`(${JOIN}*)${run}(${JOIN}*)`, "gi"), (x: string, before: string, after: string, i: number, inner: string) => (i === 0 || i + x.length === inner.length ? "" : before || after)).trim();
    if (/[\p{L}\p{N}]/u.test(left)) return m[0] === "[" && !CODES.test(left) ? left : `${m[0]}${left}${m[m.length - 1]}`;
    if (!all.slice(0, at).trim()) front = true;
    return NEEDS.test(all.slice(0, at)) ? words(m) : "";
  });
  if (front) t = t.replace(new RegExp(`^${JOIN}+`, "i"), "");
  t = t.replace(new RegExp(run, "gi"), (m: string, at: number, all: string) => (/^\s*[:,-]/.test(all.slice(at + m.length)) && !all.slice(0, at).trim() || NAMED.test(all.slice(0, at)) ? "" : words(m)));
  // A dash or a point before a number may be part of it ("-40%", ".5x"), so it stays as written.
  t = t.replace(/\s+/g, " ").replace(/\s+([,:;]|\.(?!\d))/g, "$1").trim().replace(/^(?:[,:;]\s*|\.(?!\d)\s*|[-\u2013\u2014]\s+(?!\d))+/, "");
  // A capital for a plain word only: "iPhone" and "@name" are written as they are.
  return /^[a-z]+(?![\p{L}])/u.test(t) ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/** Experiment ids on a regular post, bounded; a test post never has them. */
const cleanBuiltOn = (v: unknown, experiment: unknown): string[] | undefined => {
  const ids = Array.isArray(v) && !isExperimentId(experiment) ? [...new Set(v.filter(isExperimentId))].slice(0, 3) : [];
  return ids.length ? ids : undefined;
};

/** The ids an observed line may cite: P# for the account's own posts, R# for niche Reels; and F# for a stored finding (lib/intel/findingUse.ts), in brackets only, so "f1.8" isn't one. */
const CITED = /\b[PR]\d{1,2}\b/g;

/**
 * A post's evidence in its three kinds, made safe. With `known` (the ids the
 * model was shown), an observed line is kept only when every id it cites is
 * one of them and it cites at least one: a "fact" with no source isn't kept as
 * a fact. With no observed line left, the basis can't be "data". `results` are
 * the experiments whose result the model was shown: one is a source too, and
 * its id is taken out of the line, which the customer reads. Pure.
 */
export function cleanEvidenceSplit(v: unknown, known?: Set<string>, results?: readonly string[]): EvidenceSplit | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const lines = Array.isArray(o.observed) ? o.observed : [];
  const observed = lines.slice(0, 6).flatMap((l) => {
    const raw = clip(l as string, 240);
    if (!raw) return [];
    if (!known) return [raw];
    const tests = resultsCited(raw, results ?? []), t = tests.length ? withoutResultIds(raw, tests) : raw;
    // Read from the line as it was written: taking an id out can take the brackets with it, and F# counts in brackets only.
    const ids = [...(raw.toUpperCase().match(CITED) ?? []), ...citedFindings(raw)];
    return t && ids.length + tests.length > 0 && ids.every((id) => known.has(id)) ? [t] : [];
  }).slice(0, 4);
  const reading = clip(o.reading as string, 400) ?? "";
  const expect = clip(o.expect as string, 300) ?? "";
  let basis: EvidenceSplit["basis"] = o.basis === "thin" || o.basis === "experiment" ? o.basis : "data";
  if (basis === "data" && !observed.length) basis = "thin";
  if (!observed.length && !reading && !expect) return undefined;
  return { observed, reading, expect, basis };
}

const nn = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/** One of the account's own posts as a plan post cites it, read back bounded; null when it isn't one. */
export function sanitizeOwnPost(v: unknown): OwnPostRef | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || !/^P\d{1,2}$/.test(o.id)) return null;
  const url = typeof o.url === "string" && /^https:\/\/[^\s"'<>]+$/.test(o.url) && o.url.length <= 400 ? o.url : null;
  return {
    id: o.id, url,
    date: typeof o.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? o.date : null,
    title: clip(o.title as string, 80) ?? "(no caption)",
    format: clip(o.format as string, 20) ?? "Post",
    likes: nn(o.likes) ?? 0, comments: nn(o.comments) ?? 0,
    views: nn(o.views), reach: nn(o.reach), saved: nn(o.saved), shares: nn(o.shares),
  };
}

export function normalizePlanItem(p: PlanItem): PlanItem {
  return {
    ...p,
    maker: isMaker(p.maker) ? p.maker : undefined,
    title: clip(p.title, 80),
    // Shown to the customer, so without the codes the model was given (lib/plainReason.ts).
    purpose: clip(p.purpose && plainReason(p.purpose), 200),
    rationale: typeof p.rationale === "string" ? plainReason(p.rationale) : p.rationale,
    audience: clip(p.audience, 160),
    platform: platformName(p.platform) ?? undefined,
    direction: clip(p.direction, 900),
    filmLike: clip(p.filmLike, 600),
    filmReference: undefined,
    // Only well-formed library pattern keys are kept (lib/library/planPatterns.ts).
    patterns: cleanPatterns(p.patterns).length ? cleanPatterns(p.patterns) : undefined,
    filmRef: sanitizeRef(p.filmRef) ?? undefined,
    production: clip(p.production, 600),
    beats: cleanBeats(p.beats),
    successMetric: clip(p.successMetric && plainReason(p.successMetric), 160),
    cta: clip(p.cta, 200),
    editing: clip(p.editing, 600),
    evidenceSplit: cleanEvidenceSplit(p.evidenceSplit),
    ownPosts: Array.isArray(p.ownPosts) ? p.ownPosts.map(sanitizeOwnPost).filter((x): x is OwnPostRef => x != null).slice(0, 4) : undefined,
    builtOn: cleanBuiltOn(p.builtOn, p.experiment),
    experiment: isExperimentId(p.experiment) ? p.experiment : undefined,
    version: isExperimentId(p.experiment) && isVersionKey(p.version) ? p.version : undefined,
    versionOf: isExperimentId(p.experiment) && isVersionKey(p.version) && isItemId(p.versionOf) ? p.versionOf : undefined,
    // The model's cited id never reaches a saved plan; the Reel it named does, bounded.
    reference: undefined,
    ref: sanitizeRef(p.ref) ?? undefined,
    // The person's own pick (lib/planReferences.ts): an Instagram Reel's link only, never a caption.
    pickedRef: cleanPlanReference(p.pickedRef) ?? undefined,
    animated: p.animated === true ? true : undefined,
    slot: p.animated === true && (p.slot === 1 || p.slot === 2) ? p.slot : undefined,
    // Guided Creation: the studio project holding this post's footage (lib/guidedCreation.ts).
    footage: isClipId(p.footage) ? p.footage : undefined,
    built: cleanBuilt(p.built),
    autopilot: cleanAutopilotDraft(p.autopilot),
  };
}

const CORE: Record<string, number> = { day: 32, concept: 1200, hook: 400, format: 200, rationale: 800, evidence: 800, predictedPerformance: 200 };

/** Plan days sent back by the browser (an edit, a decision, an added idea): known fields only, each bounded, at most 28 (7 filmed, up to 14 animated, ideas the person added); anything else is dropped. */
/** The person's "filmed" or "edited" mark, kept only in its exact shape. */
function cleanMade(v: unknown): PlanMade | null {
  const m = v as Partial<PlanMade> | null;
  if (!m || typeof m !== "object" || (m.step !== "filmed" && m.step !== "edited")) return null;
  return { step: m.step, at: typeof m.at === "string" && !Number.isNaN(Date.parse(m.at)) ? m.at : new Date().toISOString() };
}

export function sanitizePlanItems(items: unknown[]): PlanItem[] {
  return items.slice(0, 28).flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const r = raw as Record<string, unknown>;
    const core = Object.fromEntries(Object.entries(CORE).map(([k, n]) => [k, typeof r[k] === "string" ? (r[k] as string).slice(0, n) : ""])) as Pick<PlanItem, "day" | "concept" | "hook" | "format" | "rationale" | "evidence" | "predictedPerformance">;
    if (!core.day || !core.concept) return [];
    const item = normalizePlanItem({ ...core, title: r.title as string, purpose: r.purpose as string, audience: r.audience as string, platform: r.platform as string, direction: r.direction as string, production: r.production as string, successMetric: r.successMetric as string, cta: r.cta as string, editing: r.editing as string, evidenceSplit: r.evidenceSplit as PlanItem["evidenceSplit"], ownPosts: r.ownPosts as PlanItem["ownPosts"], beats: r.beats as PlanItem["beats"], builtOn: r.builtOn as string[], experiment: r.experiment as string, version: r.version as PlanItem["version"], versionOf: r.versionOf as string, maker: r.maker as PlanItem["maker"], ref: r.ref as PlanItem["ref"], pickedRef: r.pickedRef as PlanItem["pickedRef"], filmRef: r.filmRef as PlanItem["filmRef"], filmLike: r.filmLike as string, animated: r.animated as boolean, slot: r.slot as PlanItem["slot"], footage: r.footage as string, built: r.built as PlanItem["built"], autopilot: r.autopilot as PlanItem["autopilot"] });
    const decision = cleanDecision(r.decision);
    const guide = sanitizeGuide(r.guide, new Date());
    const made = cleanMade(r.made);
    const posted = cleanPosted(r.posted);
    const postedDismissed = cleanDismissed(r.postedDismissed);
    return [{ ...item, ...(posted ? { posted } : {}), ...(postedDismissed ? { postedDismissed } : {}), ...(isItemId(r.id) ? { id: r.id } : {}), ...(r.source === "own" ? { source: "own" as const } : {}), ...(typeof r.words === "string" && r.words.trim() ? { words: r.words.trim().slice(0, 800) } : {}), ...(decision ? { decision } : {}), ...(guide ? { guide } : {}), ...(made ? { made } : {}) }];
  });
}
