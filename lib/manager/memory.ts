// What SOCIA Manager keeps for a brand that had no home yet (brand_detail.manager): its positioning, its content
// and creative direction, the likes, dislikes and rules the customer told SOCIA, and a log of what was changed.
// Everything else the manager knows stays in the fields it already lives in (lib/manager/changes.ts). brandContext
// (lib/prompt.ts) prints managerLines, so plans, ideas, scripts, captions and video edits follow it. Pure.

export type RememberedKind = "like" | "dislike" | "rule";
/** One of the brand's own posts the customer pointed at ("make more like this"), as SOCIA read it when they did. */
export type PostRef = { platform: string; id: string; title: string; date: string | null; format: string; url: string | null; metric: string | null };
export type Remembered = { id: string; kind: RememberedKind; text: string; at: string; ref?: PostRef };

/** One stored value before and after a change, so the change can be undone while nothing newer replaced it. */
export type Patch = { path: string; was: unknown; now: unknown };
export type ChangeVia = "chat" | "edit";
export type LogEntry = { id: string; at: string; field: string; label: string; from: string | null; to: string | null; via: ChangeVia; undone?: string; patches?: Patch[] };

export type ManagerMemory = {
  v: 1;
  /** What the brand wants to be known for. */
  positioning?: string;
  /** What the content concentrates on now. */
  direction?: string;
  /** How the videos should look and feel. */
  creative?: string;
  remembered?: Remembered[];
  log?: LogEntry[];
};

export const REMEMBER_MAX = 40;
export const REMEMBER_TEXT = 160;
export const LOG_MAX = 30;
/** Only the newest changes carry what is needed to undo them. */
export const UNDO_MAX = 10;
export const DIRECTION_MAX = 400;

const KINDS: RememberedKind[] = ["like", "dislike", "rule"];
export const REMEMBERED_LABEL: Record<RememberedKind, string> = { like: "Likes", dislike: "Doesn't want", rule: "Always" };

/** One line of plain text, without em dashes. */
export const tidy = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\s*—\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, max).trim() : "";

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const iso = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

const str = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
/** A pointed-at post, made safe to read; null when it isn't one. Only http(s) links are kept. */
export function readRef(v: unknown): PostRef | null {
  if (!isObj(v)) return null;
  const platform = str(v.platform, 20), id = str(v.id, 80), title = tidy(v.title, 120), format = tidy(v.format, 40) || "post";
  if (!platform || !id || !title) return null;
  const url = str(v.url, 500);
  return { platform, id, title, format, date: iso(v.date) ? (v.date as string).slice(0, 10) : null, url: url && /^https?:\/\//.test(url) ? url : null, metric: tidy(v.metric, 60) || null };
}

/** The stored memory, made safe to read: unknown keys and malformed rows are dropped. */
export function readMemory(raw: unknown): ManagerMemory {
  const i = isObj(raw) ? raw : {};
  const remembered = (Array.isArray(i.remembered) ? i.remembered : []).filter(isObj).flatMap((r): Remembered[] => {
    const text = tidy(r.text, REMEMBER_TEXT), at = iso(r.at);
    const ref = readRef(r.ref);
    return text && at && typeof r.id === "string" && KINDS.includes(r.kind as RememberedKind) ? [{ id: r.id.slice(0, 24), kind: r.kind as RememberedKind, text, at, ...(ref ? { ref } : {}) }] : [];
  }).slice(-REMEMBER_MAX);
  const log = (Array.isArray(i.log) ? i.log : []).filter(isObj).flatMap((l): LogEntry[] => {
    const at = iso(l.at);
    if (!at || typeof l.id !== "string" || typeof l.field !== "string") return [];
    const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 600) : null);
    return [{
      id: l.id.slice(0, 24), at, field: l.field.slice(0, 40), label: tidy(l.label, 60) || l.field, from: text(l.from), to: text(l.to), via: l.via === "edit" ? "edit" : "chat",
      ...(iso(l.undone) ? { undone: l.undone as string } : {}),
      ...(Array.isArray(l.patches) ? { patches: l.patches.filter((p): p is Patch => isObj(p) && typeof p.path === "string") } : {}),
    }];
  }).slice(-LOG_MAX);
  return {
    v: 1,
    ...(tidy(i.positioning, DIRECTION_MAX) ? { positioning: tidy(i.positioning, DIRECTION_MAX) } : {}),
    ...(tidy(i.direction, DIRECTION_MAX) ? { direction: tidy(i.direction, DIRECTION_MAX) } : {}),
    ...(tidy(i.creative, DIRECTION_MAX) ? { creative: tidy(i.creative, DIRECTION_MAX) } : {}),
    ...(remembered.length ? { remembered } : {}),
    ...(log.length ? { log } : {}),
  };
}

/** Words that decide whether two remembered lines say the same thing. */
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\b(the|a|an|our|my|your|these|those|any|more|videos?|content|posts?)\b/g, " ").replace(/\s+/g, " ").trim();
export const sameThing = (a: string, b: string): boolean => {
  const x = key(a), y = key(b);
  return x && y ? x === y : a.trim().toLowerCase() === b.trim().toLowerCase();
};

/** The list with one more line. The same thing said again replaces the earlier line, also when they changed their mind. */
export function remember(list: Remembered[], kind: RememberedKind, text: string, now: Date, id: string, ref?: PostRef | null): Remembered[] {
  const t = tidy(text, REMEMBER_TEXT);
  if (!t) return list;
  // Stored in the form readMemory gives back, so Undo finds exactly what was written.
  const kept = ref ? readRef(ref) : null;
  return [...list.filter((r) => !sameThing(r.text, t)), { id, kind, text: t, at: now.toISOString(), ...(kept ? { ref: kept } : {}) }].slice(-REMEMBER_MAX);
}

const PLATFORM_NAME: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", youtube: "YouTube", tiktok: "TikTok" };
/** "their Instagram Reel "The 5am shaping" (Dec 14, 2,140 views)", for a prompt line. */
export function refLine(r: PostRef): string {
  const when = r.date ? new Date(`${r.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : null;
  const extra = [when, r.metric].filter(Boolean).join(", ");
  return `their ${PLATFORM_NAME[r.platform] ?? r.platform} ${r.format} "${r.title}"${extra ? ` (${extra})` : ""}`;
}

/** The memory as prompt lines. Nothing saved, nothing said. */
export function managerLines(raw: unknown): string[] {
  const m = readMemory(raw);
  const of = (k: RememberedKind) => (m.remembered ?? []).filter((r) => r.kind === k).map((r) => (r.ref ? `${r.text} (the example they pointed at: ${refLine(r.ref)})` : r.text));
  const likes = of("like"), dislikes = of("dislike"), rules = of("rule");
  return [
    m.positioning ? `Positioning (agreed with the customer): ${m.positioning}` : "",
    m.direction ? `Content direction (agreed with the customer): ${m.direction}` : "",
    m.creative ? `Creative direction for every video, its filming and its edit: ${m.creative}` : "",
    dislikes.length ? `The customer told SOCIA they do NOT want this (hard rule: never suggest, write, plan or edit it):\n${dislikes.map((x) => `- ${x}`).join("\n")}` : "",
    rules.length ? `The customer's standing rules (follow them):\n${rules.map((x) => `- ${x}`).join("\n")}` : "",
    likes.length ? `What the customer told SOCIA they like (lean towards it):\n${likes.map((x) => `- ${x}`).join("\n")}` : "",
  ].filter(Boolean);
}
