import type { EdlScene } from "./scenes";
import { LEGACY_STYLE } from "./style";
import type { Edl } from "./types";

// What the person asked SOCIA to change on this video, and what came of it: the history under "Tell SOCIA what to
// change". Kept on the cut itself (edl.asks), always the server's copy: a save from the browser adds one entry and never
// rewrites the list (server.ts saveBuildEdl). The cut as it was before a request is the last one in the build's own
// history without that request on it, so "Go back" needs nothing stored twice. Pure, unit-tested (askHistory.test.ts).

export type AskEntry = {
  id: string;
  /** when it was finished */
  at: string;
  /** the person's words */
  said: string;
  /** done; partly: some of it; nothing: the video is as it was; back: the video was put back to before a request */
  state: "done" | "partly" | "nothing" | "back";
  done: string[];
  /** what was not done, and why */
  left: string[];
  /** the second of the video where the change shows, when it is at one moment */
  sec?: number;
};

export const ASKS_MAX = 30;
const STATES = ["done", "partly", "nothing", "back"] as const;
// Cut by whole characters: half an emoji, or a control character, can't be stored in the database.
const line = (v: unknown, max: number) => (typeof v === "string" ? [...v.replace(/[\s\u0000-\u001f]+/g, " ").replace(/\p{Cs}/gu, "").trim()].slice(0, max).join("") : "");
const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => line(x, 300)).filter(Boolean).slice(0, 12) : []);

/** An entry from the browser or stored JSON, bounded; null when it isn't one. */
export function cleanAsk(raw: unknown): AskEntry | null {
  const r = raw as Partial<AskEntry> | null;
  if (!r || typeof r !== "object" || typeof r.id !== "string" || !/^[\w-]{6,40}$/.test(r.id)) return null;
  const said = line(r.said, 600);
  if (!said || !STATES.includes(r.state as AskEntry["state"])) return null;
  const at = typeof r.at === "string" && !Number.isNaN(Date.parse(r.at)) ? new Date(r.at).toISOString() : new Date(0).toISOString();
  return { id: r.id, at, said, state: r.state as AskEntry["state"], done: list(r.done), left: list(r.left), ...(typeof r.sec === "number" && Number.isFinite(r.sec) && r.sec >= 0 && r.sec < 3600 ? { sec: Math.round(r.sec * 10) / 10 } : {}) };
}

/** The requests on a cut, oldest first. */
export const asksOf = (e: Edl | null | undefined): AskEntry[] => (Array.isArray(e?.asks) ? e.asks.map(cleanAsk).filter((x): x is AskEntry => x !== null) : []);

/** One more request on the list; the same one sent twice is there once. */
export const addAsk = (asks: AskEntry[], entry: AskEntry): AskEntry[] => [...asks.filter((a) => a.id !== entry.id), entry].slice(-ASKS_MAX);

/** A request that changed the video. */
export const isMade = (a: Pick<AskEntry, "state">): boolean => a.state === "done" || a.state === "partly";

/**
 * A request carried out, on the list. One already there is never rewritten, except the newest by its own later part (a
 * save sent again because its reply was lost, or what was left after a new cut), and then its words stay as they were.
 */
export function carriedOut(asks: AskEntry[], entry: AskEntry): AskEntry[] {
  const i = asks.findIndex((a) => a.id === entry.id);
  if (i < 0) return addAsk(asks, entry);
  return i === asks.length - 1 && asks[i].state !== "back" && isMade(entry) ? [...asks.slice(0, -1), { ...entry, said: asks[i].said }] : asks;
}

const bare = ({ id: _id, ...s }: EdlScene) => JSON.stringify(s, Object.keys(s).sort());
/** A graphic as itself, whatever its place in the list: ids are renumbered by every save. */
const mark = (s: EdlScene) => [s.kind, s.fx ?? "", s.text ?? "", s.label ?? "", s.atSec ?? "", s.atSec == null ? s.key : ""].join("|");

// What a request can change in the finished video. Records (notes, the check, this list) are not the video.
const SEEN = ["text", "captions", "captionsOff", "captionOverrides", "captionPlaces", "theme", "music", "soundtrack", "audioMix", "voiceover", "cleanSound", "endCard", "lowerThird", "stopwatch", "logo", "finish", "broll", "covers", "emphasis", "scenesSound", "scenesSkin", "scenesBehind", "scenesSplit", "scenesFocus", "width", "height", "caption", "cta", "textLook"] as const;
const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v);

/** A shot as it is seen and heard: what means the same is the same ("1x", "no zoom", full volume and a plain cut are how a shot is without them). */
const shot = (s: Edl["segments"][number]) => {
  const { id: _i, note: _n, role: _r, volume, transition, motion, intent: _w, chosen: _c, ...rest } = s as Edl["segments"][number] & { note?: unknown; role?: unknown };
  const { locked: _l, speed, ...moves } = (motion ?? {}) as Record<string, unknown> & { speed?: { rate?: number } };
  const moving = { ...moves, ...(speed && speed.rate !== 1 ? { speed } : {}) };
  return { ...rest, volume: volume ?? 1, transition: transition ?? "cut", motion: Object.keys(moving).length ? moving : null };
};
/** The style as it is drawn: a stored cut without one, or missing a value, has the look it always had (style.ts LEGACY_STYLE). */
const look = (e: Edl) => ({ ...LEGACY_STYLE, ...e.style, captions: { ...LEGACY_STYLE.captions, ...e.style?.captions } });

/** Whether two cuts are the same video. */
export function sameVideo(a: Edl, b: Edl): boolean {
  const of = (e: Edl) => JSON.stringify([sorted(e.segments.map(shot)), sorted(look(e)), ...SEEN.map((k) => sorted((e as unknown as Record<string, unknown>)[k] ?? null)), (e.scenes ?? []).map((s) => bare(s))]);
  return of(a) === of(b);
}

/**
 * The entry as it is true of the video that was stored. The saved cut is checked like every save, so something put on
 * it in the browser may not have stayed: that is said, never left as done.
 */
export function settleAsk(entry: AskEntry, before: Edl | null | undefined, sent: Edl, saved: Edl): AskEntry {
  if (!isMade(entry)) return entry;
  const had = new Set((before?.scenes ?? []).map(mark)), has = new Set((saved.scenes ?? []).map(mark));
  const fresh = (sent.scenes ?? []).filter((s) => !had.has(mark(s))), lost = fresh.filter((s) => !has.has(mark(s))).length;
  // None of its graphics is there: the lines that say they were added are not true either.
  const done = lost && lost === fresh.length ? entry.done.filter((d) => !d.startsWith("graphic added")) : entry.done;
  const nothing = Boolean(before && sameVideo(before, saved)) || (lost > 0 && !done.length);
  if (!lost && !nothing) return entry;
  const left = [...entry.left, nothing ? "the change didn't stay on the video when it was saved. Ask again, or say it another way" : `${lost === 1 ? "one graphic" : `${lost} graphics`} didn't stay on the video when it was saved`];
  const { sec: _sec, ...rest } = entry;
  return nothing ? { ...rest, state: "nothing", done: [], left } : { ...(done === entry.done ? entry : rest), state: "partly", done, left };
}

/** The last few requests for the model, so "still not there" and "move it later" have something to mean. Empty when there are none. */
export function askedBefore(asks: AskEntry[]): string {
  const last = asks.slice(-5);
  if (!last.length) return "";
  const came = (a: AskEntry) => (a.state === "back" ? "the person put the video back to before this" : [a.done.length ? `done: ${a.done.join("; ")}` : "", a.left.length ? `not done: ${a.left.join("; ")}` : ""].filter(Boolean).join(". ") || a.state).slice(0, 400);
  return `Asked before on this video, oldest first. These are finished: do not do them again, use them only to understand what the person means now.\n${last.map((a) => `- "${a.said.slice(0, 300)}" -> ${came(a)}`).join("\n")}`;
}

/** The stored cut as it was just before a request; null when it is no longer kept. */
export function cutBefore(history: (Edl | null | undefined)[] | null | undefined, id: string): Edl | null {
  const kept = (history ?? []).filter((e): e is Edl => Boolean(e?.segments?.length));
  for (let i = kept.length - 1; i >= 0; i--) if (!(kept[i].asks ?? []).some((a) => a?.id === id)) return kept[i];
  return null;
}

/** A cut as it goes into the build's history: which requests were on it, without their words (the cut as it is now has them). */
export const asksSlim = (stored: Edl): Edl => {
  const { remaking: _r, ...e } = stored; void _r;
  return e.asks?.length ? { ...e, asks: e.asks.map((a) => ({ id: a.id }) as AskEntry) } : e;
};

/** A new cut is being made for longer than this only when whatever was making it was cut off (the route's limit is 5 minutes). */
export const REMAKING_MS = 5.5 * 60 * 1000;
/** The new cut being made of this video right now, wherever it was asked for; null when none is. */
export function remakingNow(e: Edl | null | undefined, now = Date.now()): { at: string; said: string } | null {
  const r = e?.remaking, at = Date.parse(r?.at ?? "");
  return r && !Number.isNaN(at) && now - at < REMAKING_MS ? { at: r.at, said: typeof r.said === "string" ? r.said : "" } : null;
}

/** The requests the video can be put back to before. */
export const canGoBack = (edl: Edl, history: (Edl | null | undefined)[] | null | undefined): string[] =>
  asksOf(edl).filter((a) => a.state !== "nothing" && cutBefore(history, a.id)).map((a) => a.id);
