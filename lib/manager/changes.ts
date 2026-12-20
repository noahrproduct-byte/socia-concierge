// What SOCIA Manager may change about a brand, and how. Every field here is one the app already saves and already
// writes from (the Growth Profile, the strategy, the brand settings) or one of the manager's own (lib/manager/
// memory.ts). A change is a list of patches on the brand's saved state, so it reads the same from the conversation
// and from "What SOCIA knows", it can be undone, and nothing is called saved unless a patch was written. Pure.

import { CONTENT_FORMATS, type ContentFormat } from "../routine";
import { MAIN_GOALS, mainGoalLabel, mainGoalsFor, type MainGoalId } from "../growth";
import type { BrandDetail } from "../profile";
import { DIRECTION_MAX, LOG_MAX, REMEMBERED_LABEL, REMEMBER_TEXT, UNDO_MAX, readMemory, remember, sameThing, tidy, type ChangeVia, type LogEntry, type Patch, type PostRef, type Remembered, type RememberedKind } from "./memory";

/** The brand as saved: its own columns and its details. */
export type BrandState = { niche: string | null; brand_name: string | null; goals: string | null; detail: BrandDetail };

export const FIELD_IDS = [
  "brand_name", "niche", "description", "location", "offer",
  "main_goal", "goals", "audience",
  "positioning", "voice", "look", "avoid",
  "video_kinds", "post_types", "topics", "posts",
  "direction", "creative", "pillars", "priorities",
] as const;
export type FieldId = (typeof FIELD_IDS)[number];
export type MemoryField = "like" | "dislike" | "rule" | "forget";
export type ChangeField = FieldId | MemoryField;
export const isField = (v: unknown): v is FieldId => typeof v === "string" && (FIELD_IDS as readonly string[]).includes(v);
export const isChangeField = (v: unknown): v is ChangeField => isField(v) || v === "like" || v === "dislike" || v === "rule" || v === "forget";

export const SECTIONS = ["business", "goals", "brand", "content", "strategy"] as const;
export type SectionId = (typeof SECTIONS)[number];
export const SECTION_LABEL: Record<SectionId, string> = { business: "Business", goals: "Goals", brand: "Brand", content: "Content", strategy: "Strategy" };

/** Post types and posting paces as the older "AI Strategist" settings store them (components/StrategistSettings.tsx). */
export const POST_TYPES = ["Reels", "Carousels", "Stories", "Static posts", "Lives"];
const paceWord = (n: number) => (n <= 2 ? "1–2 posts / week" : n === 3 ? "3 posts / week" : n <= 5 ? "4–5 posts / week" : "Daily");

type Kind = "text" | "long" | "lines" | "choice" | "choices" | "number";
export type FieldSpec = {
  id: FieldId; section: SectionId; label: string; kind: Kind; max: number;
  /** A change of course: the customer approves it before it is saved. */
  approve: boolean;
  /** What to say when nothing is saved. */
  empty: string;
  options?: (s: BrandState) => { id: string; label: string }[];
};

export const FIELDS: FieldSpec[] = [
  { id: "brand_name", section: "business", label: "Name", kind: "text", max: 120, approve: true, empty: "Add your business name" },
  { id: "niche", section: "business", label: "Industry", kind: "text", max: 200, approve: true, empty: "Say what kind of business it is" },
  { id: "description", section: "business", label: "What you do", kind: "long", max: 600, approve: false, empty: "Describe the business in a sentence or two" },
  { id: "offer", section: "business", label: "What you sell", kind: "long", max: 300, approve: false, empty: "Add your main products or services" },
  { id: "location", section: "business", label: "Location", kind: "text", max: 120, approve: false, empty: "Add where your customers are" },
  { id: "main_goal", section: "goals", label: "Main goal", kind: "choice", max: 60, approve: true, empty: "Choose what matters most", options: (s) => mainGoalsFor(s.detail.growth?.customer_goal).map((g) => ({ id: g.id, label: g.label })) },
  { id: "goals", section: "goals", label: "Growth priorities", kind: "long", max: 1_500, approve: true, empty: "Say what you want to reach, in your words" },
  { id: "audience", section: "goals", label: "Audience", kind: "long", max: 300, approve: true, empty: "Say who you want to reach" },
  { id: "positioning", section: "brand", label: "Positioning", kind: "long", max: DIRECTION_MAX, approve: true, empty: "Say what you want to be known for" },
  { id: "voice", section: "brand", label: "Tone of voice", kind: "text", max: 120, approve: false, empty: "Say how the brand should sound" },
  { id: "look", section: "brand", label: "Visual style", kind: "long", max: 240, approve: false, empty: "Describe how your videos should look" },
  { id: "avoid", section: "brand", label: "Never mention", kind: "long", max: 600, approve: false, empty: "Add words or topics to leave out" },
  { id: "video_kinds", section: "content", label: "Kinds of video", kind: "choices", max: 0, approve: false, empty: "Choose the videos you make", options: () => CONTENT_FORMATS.filter((f) => f.id !== "other").map((f) => ({ id: f.id, label: f.label })) },
  { id: "post_types", section: "content", label: "Post types", kind: "choices", max: 0, approve: false, empty: "Choose the post types you prefer", options: () => POST_TYPES.map((t) => ({ id: t, label: t })) },
  { id: "topics", section: "content", label: "Topics to lean into", kind: "long", max: 300, approve: false, empty: "Add topics you want more of" },
  { id: "posts", section: "content", label: "Posting days a week", kind: "number", max: 7, approve: false, empty: "Choose how often you want to post" },
  { id: "direction", section: "strategy", label: "Content direction", kind: "long", max: DIRECTION_MAX, approve: true, empty: "Agree what your content concentrates on" },
  { id: "creative", section: "strategy", label: "Creative direction", kind: "long", max: DIRECTION_MAX, approve: false, empty: "Say how videos should feel" },
  { id: "pillars", section: "strategy", label: "Content pillars", kind: "lines", max: 5, approve: true, empty: "SOCIA writes these with your strategy" },
  { id: "priorities", section: "strategy", label: "Current priorities", kind: "lines", max: 5, approve: true, empty: "SOCIA writes these with your strategy" },
];
export const fieldSpec = (id: FieldId): FieldSpec => FIELDS.find((f) => f.id === id)!;

// ------------------------------------------------------------ reading and writing paths

const REMEMBERED = "remembered#";
/** The value with every object's keys in one order: the database (jsonb) hands a saved row back with its keys moved. */
const ordered = (v: unknown): unknown => Array.isArray(v) ? v.map(ordered) : v && typeof v === "object"
  ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, ordered(x)])) : v;
const eq = (a: unknown, b: unknown) => JSON.stringify(ordered(a ?? null)) === JSON.stringify(ordered(b ?? null));

function getPath(s: BrandState, path: string): unknown {
  if (path.startsWith(REMEMBERED)) return (readMemory(s.detail.manager).remembered ?? []).find((r) => r.id === path.slice(REMEMBERED.length));
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), s);
}

function setPath<T>(o: T, keys: string[], value: unknown): T {
  const [k, ...rest] = keys;
  const cur = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
  const next = { ...cur };
  if (rest.length) next[k] = setPath(cur[k], rest, value);
  else if (value === undefined || value === null) {
    if (o && k in cur && !["niche", "brand_name", "goals"].includes(k)) delete next[k]; else next[k] = null;
  } else next[k] = value;
  return next as T;
}

function write(s: BrandState, path: string, value: unknown): BrandState {
  if (path.startsWith(REMEMBERED)) {
    const id = path.slice(REMEMBERED.length), m = readMemory(s.detail.manager);
    const rest = (m.remembered ?? []).filter((r) => r.id !== id);
    const remembered = (value ? [...rest, value as Remembered] : rest).sort((a, b) => a.at.localeCompare(b.at));
    return { ...s, detail: { ...s.detail, manager: { ...m, remembered } } };
  }
  return setPath(s, path.split("."), value);
}

export const applyPatches = (s: BrandState, patches: Patch[], side: "now" | "was"): BrandState => patches.reduce((acc, p) => write(acc, p.path, p[side]), s);

// ------------------------------------------------------------ what is saved now

const labels = (ids: readonly string[] | undefined, options: { id: string; label: string }[]) =>
  (ids ?? []).map((i) => options.find((o) => o.id === i)?.label).filter((x): x is string => Boolean(x));

/** The posting target in force: the customer's own, else the strategy's. */
export const postsNow = (d: BrandDetail): number | null => d.growth?.routine?.post_days ?? d.strategy?.frequency?.posts_per_week ?? null;

/** A field's saved value as text (one line per item for lists), or null when nothing is saved. */
export function valueOf(s: BrandState, id: FieldId): string | null {
  const d = s.detail, m = readMemory(d.manager);
  const t = (v: string | null | undefined) => (v?.trim() ? v.trim() : null);
  switch (id) {
    case "brand_name": return t(s.brand_name);
    case "niche": return t(s.niche);
    case "goals": return t(s.goals);
    case "description": return t(d.description);
    case "location": return t(d.location);
    case "offer": return t(d.growth?.business?.offer);
    case "main_goal": return mainGoalLabel(d.growth?.main_goal, d.growth);
    case "audience": return t(d.growth?.audience?.who) ?? t(d.strategy?.audience);
    case "positioning": return m.positioning ?? null;
    case "voice": return t(d.voice);
    case "look": return t(d.look);
    case "avoid": return t(d.avoid);
    case "video_kinds": return labels(d.growth?.routine?.formats, fieldSpec("video_kinds").options!(s)).join("\n") || null;
    case "post_types": return (d.strategist?.formats ?? []).join("\n") || null;
    case "topics": return t(d.strategist?.prioritize);
    case "posts": { const n = postsNow(d); return n ? String(n) : null; }
    case "direction": return m.direction ?? null;
    case "creative": return m.creative ?? null;
    case "pillars": return d.strategy?.pillars?.map((p) => (p.why ? `${p.name}: ${p.why}` : p.name)).join("\n") || null;
    case "priorities": return d.strategy?.priorities?.join("\n") || null;
  }
}

// ------------------------------------------------------------ making a change

export type Made = { ok: true; field: ChangeField; label: string; from: string | null; to: string | null; patches: Patch[] };
export type Refused = { ok: false; why: string; same?: boolean };

const linesOf = (v: string, max: number, each: number) => v.split(/\n|;/).map((x) => tidy(x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, ""), each)).filter(Boolean).slice(0, max);
const NO_STRATEGY = "There's no saved strategy yet. Ask SOCIA to write one first.";

function pick(value: string, options: { id: string; label: string }[]): string[] {
  const parts = value.split(/\n|,|;/).map((x) => x.trim().toLowerCase()).filter(Boolean);
  return options.filter((o) => parts.includes(o.id.toLowerCase()) || parts.includes(o.label.toLowerCase())).map((o) => o.id);
}

/** A kind of video the words name ("talking-head videos"), so a dislike also leaves the list of videos they make. */
export function kindNamed(text: string): ContentFormat | null {
  const flat = (x: string) => x.toLowerCase().replace(/[^a-z]+/g, " ").replace(/\b(videos?|content|clips?|reels?)\b/g, " ").replace(/\s+/g, " ").trim().replace(/s$/, "");
  const t = flat(text);
  return t ? CONTENT_FORMATS.find((f) => f.id !== "other" && flat(f.label) === t)?.id ?? null : null;
}

/** The patches for one field, or why it can't be saved. Values arrive as text, from the model or a form. */
/** `ref`: the brand's own post the customer pointed at, kept with a like, dislike or rule. */
export function makeChange(s: BrandState, field: ChangeField, raw: string, now: Date, id: string, ref?: PostRef | null): Made | Refused {
  const patches: Patch[] = [];
  const put = (path: string, value: unknown) => { const was = getPath(s, path); if (!eq(was, value)) patches.push({ path, was: was ?? null, now: value ?? null }); };
  const d = s.detail, text = typeof raw === "string" ? raw : "";
  const made = (label: string, from: string | null, to: string | null): Made | Refused =>
    patches.length ? { ok: true, field, label, from, to, patches } : { ok: false, why: "That's already what's saved.", same: true };

  if (field === "like" || field === "dislike" || field === "rule") {
    const t = tidy(text, REMEMBER_TEXT);
    if (!t) return { ok: false, why: "There was nothing to remember." };
    const list = readMemory(d.manager).remembered ?? [];
    if (list.some((r) => r.kind === field && sameThing(r.text, t) && (r.ref?.id ?? null) === (ref?.id ?? null))) return { ok: false, why: "That's already saved.", same: true };
    const next = remember(list, field as RememberedKind, t, now, id, ref);
    for (const gone of list.filter((r) => !next.some((n) => n.id === r.id))) patches.push({ path: REMEMBERED + gone.id, was: gone, now: null });
    patches.push({ path: REMEMBERED + id, was: null, now: next.find((r) => r.id === id) ?? null });
    const kind = field === "dislike" ? kindNamed(t) : null;
    const formats = d.growth?.routine?.formats;
    if (kind && formats?.includes(kind)) put("detail.growth.routine.formats", formats.filter((f) => f !== kind));
    return made(REMEMBERED_LABEL[field], null, t);
  }
  if (field === "forget") {
    const list = readMemory(d.manager).remembered ?? [];
    const hit = list.find((r) => r.id === text.trim()) ?? list.find((r) => sameThing(r.text, text));
    if (!hit) return { ok: false, why: "SOCIA has nothing saved like that." };
    patches.push({ path: REMEMBERED + hit.id, was: hit, now: null });
    return made("Forgotten", hit.text, null);
  }

  const spec = fieldSpec(field), from = valueOf(s, field);
  const clean = tidy(text, spec.max || 400);
  const plain = (path: string) => { put(path, clean || null); return made(spec.label, from, clean || null); };
  const strategy = d.strategy?.v === 1 ? d.strategy : null;
  const strategyEdited = () => { if (strategy && patches.some((p) => p.path.startsWith("detail.strategy."))) put("detail.strategy.edited_at", now.toISOString()); };

  switch (field) {
    case "brand_name": case "niche":
      if (!clean) return { ok: false, why: `${spec.label} can't be empty.` };
      return plain(field);
    case "goals": return plain("goals");
    case "description": case "location": case "voice": case "look": case "avoid": return plain(`detail.${field}`);
    case "offer": return plain("detail.growth.business.offer");
    case "topics": return plain("detail.strategist.prioritize");
    case "positioning": case "direction": case "creative": return plain(`detail.manager.${field}`);
    case "audience": {
      if (!clean) return { ok: false, why: "Say who you want to reach." };
      put("detail.growth.audience.who", clean);
      if (strategy) put("detail.strategy.audience", clean);
      strategyEdited();
      return made(spec.label, from, clean);
    }
    case "main_goal": {
      const goal = pick(text, spec.options!(s))[0] as MainGoalId | undefined;
      if (!goal) return { ok: false, why: `SOCIA's main goals are: ${spec.options!(s).map((o) => o.label).join(", ")}.` };
      const label = mainGoalLabel(goal, d.growth)!;
      const others = d.growth?.other_goals;
      put("detail.growth.main_goal", goal);
      if (others?.includes(goal)) put("detail.growth.other_goals", others.filter((g) => g !== goal));
      if (strategy) put("detail.strategy.primary_objective", label);
      // The goal in words that only repeats the old main goal follows it; a goal they wrote themselves stays.
      if (s.goals && MAIN_GOALS.some((g) => mainGoalLabel(g.id, d.growth) === s.goals!.trim())) put("goals", label);
      strategyEdited();
      return made(spec.label, from, label);
    }
    case "video_kinds": {
      const ids = pick(text, spec.options!(s));
      if (text.trim() && !ids.length) return { ok: false, why: "SOCIA doesn't know that kind of video. Tell it what you like instead." };
      const other = d.growth?.routine?.formats?.includes("other") ? ["other"] : [];
      put("detail.growth.routine.formats", [...ids, ...other]);
      return made(spec.label, from, labels(ids, spec.options!(s)).join("\n") || null);
    }
    case "post_types": {
      const ids = pick(text, spec.options!(s));
      if (text.trim() && !ids.length) return { ok: false, why: `The post types are: ${POST_TYPES.join(", ")}.` };
      put("detail.strategist.formats", ids);
      return made(spec.label, from, ids.join("\n") || null);
    }
    case "posts": {
      const n = Math.round(Number(text.match(/\d+/)?.[0] ?? NaN));
      if (!(n >= 1 && n <= 7)) return { ok: false, why: "Posting days can be 1 to 7 a week." };
      if (d.growth?.routine?.post_days !== n) {
        put("detail.growth.routine.post_days", n);
        put("detail.growth.routine.post_days_since", now.toISOString().slice(0, 10));
      }
      if (strategy && strategy.frequency.posts_per_week !== n) put("detail.strategy.frequency", { posts_per_week: n, why: `You chose ${n} posting ${n === 1 ? "day" : "days"} a week, so the plan is built around that.` });
      if (d.strategist?.frequency) put("detail.strategist.frequency", paceWord(n));
      strategyEdited();
      return made(spec.label, from, String(n));
    }
    case "pillars": {
      if (!strategy) return { ok: false, why: NO_STRATEGY };
      const pillars = linesOf(text, 5, 300).map((l) => {
        const at = l.indexOf(":"), name = tidy(at > 0 ? l.slice(0, at) : l, 60);
        return { name, why: at > 0 ? tidy(l.slice(at + 1), 240) : strategy.pillars.find((p) => p.name.toLowerCase() === name.toLowerCase())?.why ?? "You added this pillar." };
      }).filter((p) => p.name);
      if (!pillars.length) return { ok: false, why: "Keep at least one content pillar." };
      put("detail.strategy.pillars", pillars);
      strategyEdited();
      return made(spec.label, from, pillars.map((p) => `${p.name}: ${p.why}`).join("\n"));
    }
    case "priorities": {
      if (!strategy) return { ok: false, why: NO_STRATEGY };
      const list = linesOf(text, 5, 200);
      if (!list.length) return { ok: false, why: "Keep at least one priority." };
      put("detail.strategy.priorities", list);
      strategyEdited();
      return made(spec.label, from, list.join("\n"));
    }
  }
}

/** The state with the change made and written to the log. */
export function commit(s: BrandState, c: Made, via: ChangeVia, now: Date, id: string): { state: BrandState; entry: LogEntry } {
  const entry: LogEntry = { id, at: now.toISOString(), field: c.field, label: c.label, from: c.from, to: c.to, via, patches: c.patches };
  const done = applyPatches(s, c.patches, "now");
  const m = readMemory(done.detail.manager);
  const log = [...(m.log ?? []), entry].slice(-LOG_MAX);
  // Older entries keep what changed, and lose what is needed to undo it.
  const slim = log.map((l, i) => { if (i >= log.length - UNDO_MAX || !l.patches) return l; const { patches: _p, ...rest } = l; void _p; return rest; });
  return { state: { ...done, detail: { ...done.detail, manager: { ...m, log: slim } } }, entry };
}

/** Put back what one change replaced, only while nothing newer changed the same thing. */
export function undo(s: BrandState, id: string, now: Date): { ok: true; state: BrandState; entry: LogEntry } | Refused {
  const m = readMemory(s.detail.manager), entry = (m.log ?? []).find((l) => l.id === id);
  if (!entry?.patches?.length) return { ok: false, why: "That change is too old to undo here. You can edit it in What SOCIA knows." };
  if (entry.undone) return { ok: false, why: "That change was already undone.", same: true };
  // When the strategy was last edited moves with every edit, so it never decides whether this one can be undone.
  const real = entry.patches.filter((p) => p.path !== "detail.strategy.edited_at");
  if (!real.every((p) => eq(getPath(s, p.path), p.now))) return { ok: false, why: "This was changed again since, so it can't be undone. You can edit it in What SOCIA knows." };
  const back = applyPatches(s, real, "was");
  const after = readMemory(back.detail.manager), undone = { ...entry, undone: now.toISOString() };
  return { ok: true, entry: undone, state: { ...back, detail: { ...back.detail, manager: { ...after, log: (after.log ?? []).map((l) => (l.id === id ? undone : l)) } } } };
}

// ------------------------------------------------------------ saved at once, or approved first

const flat = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
const NUM: Record<string, number> = { once: 1, one: 1, twice: 2, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, daily: 7, everyday: 7 };
/** Asking for an opinion is not asking for a change. */
const ASKS_OPINION = /^(so |and |but |well |ok |okay |hey )*(should|would|what if|what about|do you think|is it|is that|are we|why|how|could it|when|which|what|who)\b/;

/** The posting days the words name themselves ("5 times a week", "every day"). "More often" names none. */
export function postsNamed(text: string): number[] {
  const t = flat(text).replace(/\bevery day\b/g, "daily");
  return t.split(" ").map((w) => (/^[1-7]$/.test(w) ? Number(w) : NUM[w] ?? 0)).filter(Boolean);
}

/**
 * Whether a change the model read from a message may be saved straight away. Only when it is a small one, the words
 * it rests on are in the customer's own message, and they asked for it rather than about it. Everything else is
 * shown for approval first.
 */
export function maySaveNow(field: ChangeField, value: string, quote: string, message: string): boolean {
  if (isField(field) && fieldSpec(field).approve) return false;
  const q = flat(quote);
  if (q.length < 6 || !flat(message).includes(q)) return false;
  const sentence = message.split(/(?<=[.!?\n])\s+/).find((x) => flat(x).includes(q)) ?? message;
  if (ASKS_OPINION.test(flat(sentence))) return false;
  if (field === "posts") return postsNamed(message).includes(Number(value.match(/\d+/)?.[0]));
  return true;
}
