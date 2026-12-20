// What kind of video this is, decided once by the cut model, which has seen the footage, heard the words and read the
// request, and kept on the cut (Edl.read) so the graphics, the animation and the check of the finished video work from
// the same answer instead of each guessing. Pure, and safe in the browser.
import { OVER_SCHEMA } from "@/lib/studioClips/overSpeech";
import { CARRIERS, isCarrier, isKind, KIND_IDS, type Carrier, type KindId } from "./kinds";

export type VideoRead = {
  kind: KindId;
  /** a second kind it clearly is as well (a lesson filmed while cooking), never a hedge */
  also?: KindId;
  /** what the viewer stays for in this video, which can differ from what is usual for its kind */
  carrier: Carrier;
  /** who it is for and what it should leave them with */
  aim: string;
  /** what in the footage, the words or the request says so */
  why: string;
  /** stretches where nobody speaks that the video needs for their picture (silence.ts) */
  quiet?: Quiet[];
  /** they asked for every pause in the talking to go (silence.ts) */
  pauses?: "out";
};
export type Quiet = { clipId: string; start: number; end: number };

const AIM_MAX = 200;
const words = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, AIM_MAX) : "");

const QUIET_MAX = 12;
function quietOf(v: unknown): Quiet[] {
  return (Array.isArray(v) ? v : []).flatMap((x: Partial<Record<keyof Quiet, unknown>> | null) => {
    if (!x || typeof x.clipId !== "string" || !x.clipId || typeof x.start !== "number" || typeof x.end !== "number" || !Number.isFinite(x.start) || !Number.isFinite(x.end)) return [];
    const start = Math.max(0, Math.round(x.start * 100) / 100), end = Math.round(x.end * 100) / 100;
    return end > start ? [{ clipId: x.clipId, start, end }] : [];
  }).slice(0, QUIET_MAX);
}
/** What a model says must not be seen (`hide`), or be seen again (`show`), as it named it: plain words only (an ID and a crème brûlée too), they are matched against what SOCIA saw. */
export const toldOf = (v: unknown): { hide: string[]; show: string[] } => ({ hide: hideRead(v), show: hideRead({ hide: (v as { show?: unknown } | null | undefined)?.show }) });
export function hideRead(v: unknown): string[] {
  const list = (v as { hide?: unknown } | null | undefined)?.hide;
  return [...new Set((Array.isArray(list) ? list : []).flatMap((x) => { const t = typeof x === "string" ? x.normalize("NFC").toLowerCase().replace(/['\u2018\u2019\u02bc]s\b/g, "").replace(/[^\p{L}\s-]/gu, " ").replace(/\s+/g, " ").trim().replace(/^(again )?(?:the|a|an|my|our|your) /, "$1") : ""; return t.length >= 2 && !/^(?:it|me|us|we|he|in|on|at|of|to|my|no|so|up|is|or|an|as)$/.test(t) && t.replace(/^again /, "").split(" ").length <= 3 ? [t] : []; }))].slice(0, 8);
}

/** A read that can be used, bounded; undefined when it names no kind there is. */
export function cleanRead(v: unknown): VideoRead | undefined {
  const x = v as Partial<Record<keyof VideoRead, unknown>> | null | undefined;
  if (!x || typeof x !== "object" || !isKind(x.kind) || !isCarrier(x.carrier)) return undefined;
  const quiet = quietOf(x.quiet);
  return { kind: x.kind, ...(isKind(x.also) && x.also !== x.kind ? { also: x.also } : {}), carrier: x.carrier, aim: words(x.aim), why: words(x.why), ...(quiet.length ? { quiet } : {}), ...(x.pauses === "out" ? { pauses: "out" as const } : {}) };
}

/** The read's place in the cut's answer. First, so the kind is decided before any shot is chosen. */
export const READ_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    kind: { type: "string", enum: KIND_IDS },
    also: { type: "string", enum: [...KIND_IDS, ""] },
    carrier: { type: "string", enum: Object.keys(CARRIERS) },
    aim: { type: "string" },
    why: { type: "string" },
    hide: { type: "array", items: { type: "string" } },
    show: { type: "array", items: { type: "string" } },
    pauses: { type: "string", enum: ["natural", "out"] },
    quiet: { type: "array", items: { type: "object", additionalProperties: false, properties: { clipId: { type: "string" }, start: { type: "number" }, end: { type: "number" } }, required: ["clipId", "start", "end"] } },
  },
  required: ["kind", "also", "carrier", "aim", "why", "hide", "show", "pauses", "quiet"],
} as const;

export function craftSchema<S extends { properties: Record<string, unknown>; required: readonly string[] }>(schema: S): S {
  // A video that is none of the nine house shapes says so, instead of taking the nearest (houseStyle.ts).
  const genre = schema.properties.genre as { enum?: readonly string[] } | undefined;
  const segments = schema.properties.segments as { items?: { properties?: Record<string, unknown> } } | undefined;
  // What is heard of each shot is one answer of three, so "not heard" can be said (soundAnswer).
  const heard = segments?.items?.properties?.sound ? { segments: { ...segments, items: { ...segments.items, properties: { ...segments.items.properties, sound: { type: "string", enum: ["normal", "action", "off"] } } } } } : {};
  return { ...schema, properties: { read: READ_SCHEMA, ...schema.properties, ...heard, ...(genre?.enum ? { genre: { ...genre, enum: [...genre.enum, "none"] } } : {}), over: OVER_SCHEMA }, required: ["read", ...schema.required, "over"] };
}

/** What the model said is heard of each shot, in the cut's own terms: "action" keeps the shot's real sound up, "off" plays it silent (its words are then neither heard nor captioned). */
export function soundAnswer<R extends { segments: { sound?: unknown }[] }>(raw: R): R {
  return { ...raw, segments: raw.segments.map((s) => (typeof s.sound === "string" ? { ...s, sound: s.sound === "action", ...(s.sound === "off" ? { volume: 0 } : {}) } : s)) };
}
