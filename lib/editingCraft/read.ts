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
};

const AIM_MAX = 200;
const words = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, AIM_MAX) : "");

/** A read that can be used, bounded; undefined when it names no kind there is. */
export function cleanRead(v: unknown): VideoRead | undefined {
  const x = v as Partial<Record<keyof VideoRead, unknown>> | null | undefined;
  if (!x || typeof x !== "object" || !isKind(x.kind) || !isCarrier(x.carrier)) return undefined;
  return { kind: x.kind, ...(isKind(x.also) && x.also !== x.kind ? { also: x.also } : {}), carrier: x.carrier, aim: words(x.aim), why: words(x.why) };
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
  },
  required: ["kind", "also", "carrier", "aim", "why"],
} as const;

export function craftSchema<S extends { properties: Record<string, unknown>; required: readonly string[] }>(schema: S): S {
  // A video that is none of the nine house shapes says so, instead of taking the nearest (houseStyle.ts).
  const genre = schema.properties.genre as { enum?: readonly string[] } | undefined;
  return { ...schema, properties: { read: READ_SCHEMA, ...schema.properties, ...(genre?.enum ? { genre: { ...genre, enum: [...genre.enum, "none"] } } : {}), over: OVER_SCHEMA }, required: ["read", ...schema.required, "over"] };
}
