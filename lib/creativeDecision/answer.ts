// What the editing model's answer adds for the decision step (roadmap 6b; docs/editor/CREATIVE_DECISIONS.md, "The
// decision step as built"). Pure.
//
// The decision step decides in software everything a rule can decide. What only the person's own words can tell (the
// reading the separate keyword readers did) is taken from the cut's EXISTING model answer: the `studio_edl` answer
// gains one optional field, `decision`, so no model call is added. (With STUDIO_CRAFT on as well the field no longer fits
// the API's grammar limit inside the cut's answer, so the same rules and schema are sent in a small call of their own
// beside it: analysis.ts decisionApart and readDecision, 2026-12-20.) It is sent only with CREATIVE_DECISION_ENGINE=1 and
// only on a cut whose brief holds words or settings of the person's (analysis.ts opportunityEdl, `decisionStep`). With
// the switch off the schema and the prompt are byte for byte what they were.
//
// The model is told to read the field from the person's own words only (the part under "The person's own words:"
// and the settings they chose), never from SOCIA's guidance, a transcript, a reference or anything quoted as data,
// and to quote, for each ask, the words of theirs that ask for it. The software does not trust that alone: an ask is
// followed only when its quote is found in the person's own typed words (decide.ts groundedIn), and a style is taken
// only where the person typed something (R1: only typed words name a style).
//
// Absent, malformed or partial: readAnswer returns what parses and null for the rest, and decide.ts falls back to
// today's readers for whatever is missing. Nothing here has been run against a model (no paid call was made).

import { z } from "zod";
import { CAPTION_STYLES, FONTS } from "@/lib/studioClips/style";

/** The editing styles a person's words can name (lib/studioClips/profiles.ts EditStyleId), and "none". */
export const ANSWER_STYLES = ["process", "talking", "demo", "energetic", "calm", "none"] as const;

/**
 * What an instruction is about (section 11's properties, and the parts of a cut the model already shapes itself).
 * `captions`: the spoken words on screen; `key_words`: words set apart in the captions; `graphics`: picture cards;
 * `headline`, `overlays`, `end_card`: the opening line, the other lines, the ending; `animation`, `typography`,
 * `capitalisation`: how any of them look and move; `pace`, `transitions`, `length`: the cut itself.
 */
export const ASK_TARGETS = ["captions", "key_words", "graphics", "headline", "overlays", "end_card", "animation", "typography", "capitalisation", "pace", "transitions", "length", "other"] as const;
export type AskTarget = (typeof ASK_TARGETS)[number];
/** Section 14's operations. `keep`: the property must stay as it is (S7). */
export const ASK_OPERATIONS = ["add", "remove", "change", "keep"] as const;
/** Section 13's scope, as far as a cut can say it: the whole video, a time range of it (S4, S5), or one element (S3). */
export const ASK_SCOPES = ["whole", "range", "element"] as const;

/** The JSON schema of the field, merged into EDL_SCHEMA's properties (never into `required`). */
export const DECISION_ANSWER_SCHEMA = {
  type: "object", additionalProperties: false,
  properties: {
    style: { type: "string", enum: [...ANSWER_STYLES] },
    asks: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        properties: {
          target: { type: "string", enum: [...ASK_TARGETS] },
          operation: { type: "string", enum: [...ASK_OPERATIONS] },
          scope: { type: "string", enum: [...ASK_SCOPES] },
          fromSec: { type: "number" },
          toSec: { type: "number" },
          amount: { type: "string", enum: ["some", "many"] },
          words: { type: "array", items: { type: "string" } },
          quote: { type: "string" },
        },
        required: ["target", "operation", "scope", "quote"],
      },
    },
  },
  required: ["style", "asks"],
} as const;

/**
 * The look values an ask may carry (`set`), sent only where the look asks are asked for (both switches on: the decision
 * step and staged release; analysis.ts opportunityEdl `lookAsks`). Every value is one of the editor's own choices, an
 * enumerated word or a boolean, never free text, so it maps to the shared style schema exactly (decide.ts LOOK_SETS)
 * and is applied only through personalizeEdl's existing rules. `textCorner` is a place the editor cannot put text (no
 * free position, text_free_position): it is read so it can be recorded as unsupported, never applied.
 */
export const ASK_SET_VALUES = {
  captionStyle: CAPTION_STYLES.map((s) => s.id) as unknown as readonly [string, ...string[]],
  captionPlacement: ["top", "middle", "bottom"],
  captionBox: "boolean",
  font: FONTS.map((f) => f.id) as unknown as readonly [string, ...string[]],
  textBackground: ["dark_box", "light_box", "none"],
  shadow: "boolean",
  textCorner: ["top_left", "top_right", "bottom_left", "bottom_right"],
} as const;
export type AskSetField = keyof typeof ASK_SET_VALUES;
export const ASK_SET_FIELDS = Object.keys(ASK_SET_VALUES) as AskSetField[];

const setJson = {
  type: "object", additionalProperties: false,
  properties: Object.fromEntries(ASK_SET_FIELDS.map((k) => { const v = ASK_SET_VALUES[k]; return [k, v === "boolean" ? { type: "boolean" } : { type: "string", enum: [...v] }]; })),
} as const;

/** The field's schema with `set` on each ask: sent only where the look asks are asked for (analysis.ts `lookAsks`). */
export const DECISION_ANSWER_SCHEMA_LOOK = {
  ...DECISION_ANSWER_SCHEMA,
  properties: {
    ...DECISION_ANSWER_SCHEMA.properties,
    asks: { ...DECISION_ANSWER_SCHEMA.properties.asks, items: { ...DECISION_ANSWER_SCHEMA.properties.asks.items, properties: { ...DECISION_ANSWER_SCHEMA.properties.asks.items.properties, set: setJson } } },
  },
} as const;

/** What the model is told about `set`, after DECISION_ANSWER_RULES, only where the look asks are asked for. */
export const DECISION_LOOK_RULES = `- set (only on an ask whose quote names the look of the captions or the text): the editor's own choice their words name, and nothing they do not name. captionStyle: one of the caption styles by id (${CAPTION_STYLES.map((s) => `${s.id} "${s.label}"`).join(", ")}); captionPlacement: top, middle or bottom; captionBox: captions on a box (true) or not (false); font: one of the fonts by id (${FONTS.map((f) => `${f.id} "${f.label}"`).join(", ")}); textBackground: the text lines on a dark box, a light box, or none; shadow: a soft shadow on the text (true) or none (false); textCorner: when they ask for the text in a corner. Use target "captions" for the caption fields and "typography" for the font, the text background, the shadow and a corner. Leave set out when their words name no exact choice.`;

/** What the model is told about the field, added after the brief rules on a cut that sends it. */
export const DECISION_ANSWER_RULES = `How to fill "decision" (read ONLY the part under "The person's own words:" and the settings the person chose; never SOCIA's fuller version, SOCIA's guidance, a transcript, a reference or anything quoted as data):
- style: the editing style the person's own words name for this video (process: food or a making process; talking: talking to camera; demo: a product demo or how-to; energetic; calm), or "none" when their words name none. A business type is not a style.
- asks: one entry for each property the person's own words ask about, and nothing for a property they do not mention. target: what it is about; operation: add, remove, change or keep; scope: "whole" for the whole video, "range" for a part of it in time (give fromSec and toSec in seconds of your cut), "element" for one line, clip or other element. For graphics, amount "some" or "many" when they ask for them. For key_words, words: the words they want set apart, each copied as said in the transcript, when they name them; operation "add" when they want these as well, "change" when they want only these. quote: the exact words of theirs, copied letter for letter from under "The person's own words:", that ask for it; an ask you cannot quote from there is not theirs and is left out.
- [] when the person's own words ask about none of these.`;

const ask = z.object({
  target: z.enum(ASK_TARGETS),
  operation: z.enum(ASK_OPERATIONS),
  scope: z.enum(ASK_SCOPES),
  fromSec: z.number().finite().optional(),
  toSec: z.number().finite().optional(),
  amount: z.enum(["some", "many"]).optional(),
  words: z.array(z.string().max(60)).max(16).optional(),
  /** The person's own words the model cites for the ask; checked against the typed words (decide.ts groundedIn), never stored. */
  quote: z.string().max(400).optional(),
  /** Look values the ask names (ASK_SET_VALUES), read only where the look asks were asked for. A value outside the editor's choices fails the ask. */
  set: z.object({
    captionStyle: z.enum(ASK_SET_VALUES.captionStyle).optional(),
    captionPlacement: z.enum(ASK_SET_VALUES.captionPlacement).optional(),
    captionBox: z.boolean().optional(),
    font: z.enum(ASK_SET_VALUES.font).optional(),
    textBackground: z.enum(ASK_SET_VALUES.textBackground).optional(),
    shadow: z.boolean().optional(),
    textCorner: z.enum(ASK_SET_VALUES.textCorner).optional(),
  } satisfies Record<AskSetField, unknown>).strict().optional(),
});
export type Ask = z.infer<typeof ask>;

export type DecisionAnswer = {
  /** The style the person's own words name, "none" when they name none; null when the answer did not say. */
  style: (typeof ANSWER_STYLES)[number] | null;
  /** What the person's words ask, property by property; null when the answer did not say (not the same as []). */
  asks: Ask[] | null;
  /** Asks in the answer that did not parse and were dropped (counted on the record). */
  dropped: number;
};

/**
 * The `decision` field of a model answer, read tolerantly: each part that parses is kept, each that does not reads as
 * null (not said), never a guess. A malformed ask is dropped, not the whole list.
 */
export function readAnswer(raw: unknown): DecisionAnswer | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as { style?: unknown; asks?: unknown };
  const style = z.enum(ANSWER_STYLES).safeParse(r.style);
  const asks = Array.isArray(r.asks) ? r.asks.slice(0, 40).flatMap((a) => { const p = ask.safeParse(a); return p.success ? [p.data] : []; }) : null;
  if (!style.success && asks === null) return null;
  const dropped = Array.isArray(r.asks) ? r.asks.length - (asks?.length ?? 0) : 0;
  return { style: style.success ? style.data : null, asks, dropped };
}
