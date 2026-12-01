// The model evaluation of the nine independent creative properties (docs/editor/CREATIVE_DECISIONS.md section 11).
// Noah, 2026-11-30: "Do not claim that natural-language instructions work correctly until actual model execution
// has demonstrated it. Prepare the model evaluation cases now so they can be executed when API credits become
// available."
//
// This file is pure: the shapes of a case, the fixture footage as the cut reads it, the request a case makes (built
// with the same functions the brief cut uses), and the scoring of one model answer, including the key words the cut
// made from that answer would colour (shownKeyWords, through the brief cut's own shaping). It never calls a model. The
// cases are in creativeProperties.cases.ts; the runner that does call the model, one call per case, only when asked
// twice, is scripts/evals/creative-properties.ts.
import type { AccountContext, ClipInput } from "../analysis";
import type { ClipForEdl, RawEdl } from "../edl";
import { opportunityFromBrief, titleFor, briefText } from "../reference";
import { askedSeconds, styleForFootage, type StylePick } from "../profiles";
import { askedOf, joinText, settingsOf } from "../briefParts";
import { wholeAsk } from "../briefIntent";
import { PICTURE_BRIEF } from "../quickEdit";
import { STYLE_TEMPLATES, styleLines, styleName } from "../styleTemplates";
import type { ClipCard, EdlBrief, Opportunity, TranscriptWord } from "../types";
import { shaped, withDefaultTheme } from "../server";
import { asNewCut } from "../newCut";
import { CLEAN_STYLE, captionStyle } from "../style";
import { captionPages, clearOfText, timeline, FPS } from "../timeline";
import { END_CARD_SEC } from "../teach";
import { resolveTheme } from "../themes/apply";
import { emphasisWord } from "../captionMotion";
import { emphasisIndex } from "@/lib/clipper/emphasis";

/** The nine properties of section 11, in its order. */
export const PROPERTIES = ["captions", "headlines", "overlays", "endCard", "graphics", "animations", "typography", "capitalisation", "highlighting"] as const;
export type Property = (typeof PROPERTIES)[number];

/** Properties the cut model's output has no field for at all (section 11 table): never scored, always marked. */
export const NEVER_EXPRESSIBLE: readonly Property[] = ["captions", "graphics", "animations", "typography"];
/** Properties the output can express only in part: scored on the part it can, the rest marked. */
export const PARTLY_EXPRESSIBLE: readonly Property[] = ["capitalisation", "highlighting"];

type Role = "opening" | "mid" | "cta";

/**
 * One statement about the model's structured output (EDL_SCHEMA in lib/studioClips/analysis.ts), checkable by code.
 * Times are output seconds; a segment's output window is where it falls when the segments play in order.
 * Patterns are JavaScript regular expressions as text, so a result file can carry them.
 */
export type Check =
  | { kind: "textCount"; roles?: Role[]; min?: number; max?: number }
  | { kind: "textExact"; text: string; roles?: Role[] }
  | { kind: "textAllMatch"; pattern: string; flags?: string; roles?: Role[] }
  | { kind: "textSomeMatch"; pattern: string; flags?: string; roles?: Role[] }
  | { kind: "textAllCaps" }
  | { kind: "textHasUppercase" }
  | { kind: "textOverClip"; clipId: string }
  | { kind: "textOverFirstSegment" }
  | { kind: "textOverLastSegment" }
  | { kind: "endCardOn" }
  | { kind: "endCardMatches"; field: "location" | "cta"; pattern: string; flags?: string }
  | { kind: "endCardAllCaps" }
  | { kind: "endCardHasUppercase" }
  | { kind: "emphasisCount"; min?: number; max?: number }
  | { kind: "keyWordsShown"; min?: number; max?: number }
  | { kind: "notesMatch"; pattern: string; flags?: string }
  | { kind: "allOf"; checks: Check[] }
  | { kind: "anyOf"; checks: Check[] };

/** A statement with what it means in words, for the table and for a person reading the results. */
export type Statement = { says: string; check: Check };

export type PropertyExpectation = {
  /** Whether the person's words are about this property. When false, SOCIA's defaults apply and the checks are guards. */
  mentioned: boolean;
  /** Must hold in the output. */
  expected: Statement[];
  /** Must not hold in the output. */
  mustNot: Statement[];
  /**
   * What of this property the model output cannot express (section 11). For captions, graphics, animations and
   * typography it is the whole property, and nothing is scored: no expectation is invented for it.
   */
  notExpressible?: string;
};

export type EvalCase = {
  id: string;
  /** Where the case comes from: Noah's five, a phrasing that broke a detector in review, or a plain positive. */
  group: "noah" | "broke-detectors" | "positive";
  /** What the person typed, verbatim. */
  prompt: string;
  /** Settings the person chose for this video, when the case needs them (a length, a ready-made style's lines). */
  chosen?: string;
  /** SOCIA's fuller version of the prompt, when the case is made from one. */
  expanded?: string;
  /** How the expectations read the words, where a reading had to be chosen (for Noah to confirm). */
  reading?: string;
  properties: Record<Property, PropertyExpectation>;
};

// ------------------------------------------------------------ fixture ----

const word = (text: string, startMs: number): TranscriptWord => ({ text, startMs, endMs: startMs + 380, confidence: 0.98 });
const SPOKEN = "Hi, I'm Sal. This is our fresh pizza, made every morning. A slice is just $4. Come see us on Main Street.";
const TALK_WORDS: TranscriptWord[] = SPOKEN.split(" ").map((w, i) => word(w, 600 + i * 420));

const card = (c: Pick<ClipCard, "subject" | "setting" | "action" | "people" | "moments" | "speech" | "tags" | "openerCandidate">): ClipCard => ({
  ...c, quality: { visual: "ok", audio: "ok", notes: [] }, model: "fixture", createdAt: "2026-11-30T00:00:00Z", detail: 2,
});

/**
 * Three clips, as the cut model reads them: the owner talking to camera with a price in the speech (Clip 1), the pizza
 * coming out of the oven, the food shots (Clip 2), the shop sign outside (Clip 3). No frames: the evaluation is about
 * what the words make of the properties, and frames would cost image tokens on every call.
 */
export const FIXTURE_CLIPS: ClipInput[] = [
  {
    id: "clip-talk", position: 1, name: "talk.mov", durationSec: 12, recordedAt: null, facts: null, frames: [],
    transcript: { provider: "fixture", language: "en", text: SPOKEN, words: TALK_WORDS, durationMs: 12000, createdAt: "2026-11-30T00:00:00Z" },
    card: card({
      subject: "the owner of a pizza shop", setting: "behind the counter of a small pizza shop", action: "talks to camera about the pizza and its price", people: "one",
      moments: [
        { start: 0.5, end: 4.6, label: "introduces himself and the fresh pizza", strength: "strong", why: "clear spoken hook" },
        { start: 4.6, end: 7.8, label: "says a slice is just $4", strength: "good", why: "a concrete price" },
        { start: 7.8, end: 11.5, label: "invites people to Main Street", strength: "good", why: "the ask" },
      ],
      speech: { present: true, summary: "The owner says the pizza is fresh every morning, a slice is $4, and invites people in.", hookLine: "This is our fresh pizza, made every morning." },
      tags: ["talking head", "pizza", "price"], openerCandidate: true,
    }),
  },
  {
    id: "clip-oven", position: 2, name: "oven.mov", durationSec: 8, recordedAt: null, facts: null, frames: [], transcript: null,
    card: card({
      subject: "a pepperoni pizza", setting: "a stone pizza oven", action: "the pizza is pulled out of the oven on a peel and sliced", people: "one",
      moments: [
        { start: 0.4, end: 3.2, label: "the peel pulls the pizza out of the oven", strength: "strong", why: "one unbroken move", sound: true },
        { start: 3.6, end: 5.4, label: "the wheel cuts the first slice", strength: "good", why: "satisfying action", sound: true },
        { start: 5.8, end: 7.6, label: "a clean look at the finished pizza", strength: "strong", why: "the payoff" },
      ],
      speech: { present: false, summary: "", hookLine: null },
      tags: ["food", "pizza", "oven"], openerCandidate: true,
    }),
  },
  {
    id: "clip-sign", position: 3, name: "sign.mov", durationSec: 6, recordedAt: null, facts: null, frames: [], transcript: null,
    card: card({
      subject: "the shop's sign", setting: "the street outside the shop", action: "the sign reading \"Sal's Pizza\" seen straight on", people: "none",
      moments: [{ start: 0.5, end: 4.5, label: "the sign \"Sal's Pizza\" readable straight on", strength: "strong", why: "the brand" }],
      speech: { present: false, summary: "", hookLine: null },
      tags: ["sign", "exterior", "brand"], openerCandidate: false,
    }),
  },
];

/** The account the cut is made for. No owner id: nothing is recorded against an account. */
export const FIXTURE_ACCOUNT: AccountContext = { niche: "pizza shop", location: "Nashville, Tennessee", goals: "more people coming in for lunch", brand: null };

/**
 * SOCIA's own guidance that goes with every case, as the one-screen editor sends it: the general guide for a cut and
 * the style SOCIA read from the account's videos. The style lines are written to tempt a misreading: capitals, a
 * text box, a price on screen. None of them is the person's.
 */
export const FIXTURE_GUIDE = joinText(
  PICTURE_BRIEF,
  styleLines({ direction: { pace: "fast" }, notes: ["Your look: bold ALL CAPS headlines in a dark text box with a heavy shadow.", "Openings that work in your niche: the price on screen in the first second; a big title card at the end."], cutPauses: false }, { name: styleName(null, false), hasDirection: false }),
)!;

const template = (id: string) => STYLE_TEMPLATES.find((t) => t.id === id)!;
/** Settings a person chose with a ready-made style, as the brief route joins them (its lines last, under its name). */
export const chosenWithStyle = (settings: string, templateId: "fast" | "simple" | "explainer" | "documentary"): string =>
  joinText(settings, styleLines(template(templateId), { name: styleName(template(templateId), true), hasDirection: false }))!;

// ------------------------------------------------------------ request ----

export type CaseRequest = {
  brief: EdlBrief;
  /** The brief text the cut model reads (briefText: partsForModel, then the reference). */
  text: string;
  opp: Opportunity;
  clips: ClipInput[];
  acct: AccountContext;
  pick: StylePick;
  /** True when the brief route would keep the whole video with no model call (wholeAsk). */
  whole: boolean;
};

/**
 * The request a case makes, built the way buildFromBrief (lib/studioClips/server.ts) builds it: the four brief parts,
 * the brief as an opportunity over every understood clip, the editing style from the footage and the person's typed
 * words. Pure.
 */
export function caseRequest(c: EvalCase): CaseRequest {
  const brief: EdlBrief = { prompt: c.prompt, ...(c.expanded ? { expanded: c.expanded } : {}), ...(c.chosen ? { chosen: c.chosen } : {}), guide: FIXTURE_GUIDE, reference: null, referenceName: null };
  const clips = FIXTURE_CLIPS;
  const title = titleFor(c.prompt, null);
  const opp = opportunityFromBrief(title, c.prompt, clips.map((x) => ({ id: x.id, position: x.position, durationSec: x.durationSec, card: x.card })), -2);
  const said = settingsOf(brief);
  const pick = styleForFootage({ typed: c.prompt, videoSec: askedSeconds(said ?? c.prompt), niche: FIXTURE_ACCOUNT.niche, clips: clips.map((x) => ({ id: x.id, position: x.position, durationSec: x.durationSec, words: x.transcript?.words })) });
  const whole = wholeAsk({ prompt: c.prompt, expanded: brief.expanded, chosen: brief.chosen, guide: brief.guide }).keepWhole;
  return { brief, text: briefText(brief), opp, clips, acct: FIXTURE_ACCOUNT, pick, whole };
}

// ------------------------------------------------------- what the cut shows ----

/** The fixture clips as the cut's shaping reads them (lib/studioClips/server.ts toClipForEdl): no measured facts. */
export const FIXTURE_FOR_EDL: ClipForEdl[] = FIXTURE_CLIPS.map((c) => {
  const words = c.transcript?.words?.length ? c.transcript.words : null;
  return {
    id: c.id, position: c.position, durationSec: c.durationSec, words, silences: null, medianLuma: null, warmth: null,
    brightness: null, contrastLevel: null, rmsDb: null, audioLevel: null, hasSpeech: Boolean(c.card?.speech.present && words),
  };
});
const FIXTURE_WORDS = Object.fromEntries(FIXTURE_FOR_EDL.map((c) => [c.id, c.words]));

/** What the brief cut reads besides the answer: the editing style and the person's words (askedOf, settingsOf). */
export type CutContext = { style: StylePick["id"]; asked: string | null; person: string | null };
const cutContext = (c: EvalCase): CutContext => {
  const r = caseRequest(c);
  return { style: r.pick.id, asked: settingsOf(r.brief), person: askedOf(r.brief) };
};

/**
 * The key words a new cut made from this answer colours, one per caption page that has one, as the person would see
 * them. The answer goes through the brief cut's own steps (buildFromBrief in lib/studioClips/server.ts): shaped,
 * which keeps the model's marks that were really said and adds numbers and names (pickEmphasis); the new cut's style
 * and theme (Clean, classic captions, which draw the stored key words); then the caption pages the composition draws,
 * clear of the lines and the ending, and on each the word its caption style colours (ClipComposition.tsx). Left out:
 * fillCut, which only adds clips after the key words are stored. [] when the cut has no captions. Pure.
 */
export function shownKeyWords(raw: RawEdl, ctx: CutContext = { style: "process", asked: null, person: null }): string[] {
  const cut = shaped(raw, FIXTURE_FOR_EDL, FIXTURE_ACCOUNT, ctx.asked, ctx.style, null, true, ctx.person);
  cut.style = CLEAN_STYLE;
  const edl = asNewCut(withDefaultTheme(cut, FIXTURE_FOR_EDL, null), { brief: ctx.person });
  const emphasis = edl.emphasis;
  if (!edl.captions || !emphasis?.length) return [];
  const style = edl.style ?? CLEAN_STYLE;
  const spec = captionStyle(style.captions.preset);
  const theme = resolveTheme(edl);
  const card = edl.endCard && (!theme || theme.layout.outro !== "none") ? edl.endCard : null;
  const cardFrom = card ? timeline(edl).durationFrames - Math.round(END_CARD_SEC * FPS) + 9 : Infinity;
  const linesClearCaptions = theme?.typography.titleAnimation !== "letters" && theme?.typography.captionPreset !== "vox";
  const pages = clearOfText(captionPages(edl, FIXTURE_WORDS, FPS, spec.pageMs, spec.maxWords), linesClearCaptions ? edl : { text: [] }, FPS, cardFrom);
  const out: string[] = [];
  for (const p of pages) {
    const tokens = p.page.tokens.filter((t) => t.text.trim()).map((t) => t.text);
    const key = spec.mark === "motion" ? emphasisWord(tokens.map((t) => t.trim()), undefined, emphasis) : emphasisIndex(tokens, emphasis);
    if (key >= 0) out.push(tokens[key].trim());
  }
  return out;
}

// ------------------------------------------------------------ scoring ----

type Line = { at: number; end: number; text: string; role: string };
const linesOf = (raw: RawEdl, roles?: Role[]): Line[] =>
  (raw.text ?? []).map((t) => ({ at: Number(t.at) || 0, end: Number(t.end ?? t.at) || 0, text: String(t.text ?? ""), role: String(t.role ?? "") }))
    .filter((t) => t.text.trim() && (!roles || roles.includes(t.role as Role)));

/** Each segment's window in output seconds, in play order. */
function windows(raw: RawEdl): { clipId: string; from: number; to: number }[] {
  let t = 0;
  return (raw.segments ?? []).map((s) => {
    const len = Math.max(0, (Number(s.out) || 0) - (Number(s.in) || 0));
    const w = { clipId: s.clipId, from: t, to: t + len };
    t += len;
    return w;
  });
}
const overlaps = (l: Line, w: { from: number; to: number }) => l.at < w.to && Math.max(l.end, l.at + 0.01) > w.from;
const letters = (s: string) => s.replace(/[^\p{L}]/gu, "");
/** All letters capitals, and at least two of them ("OK" counts, "$4" does not). */
export const isAllCaps = (s: string): boolean => letters(s).length >= 2 && letters(s) === letters(s).toUpperCase() && letters(s) !== letters(s).toLowerCase();
const hasUpper = (s: string): boolean => /\p{Lu}/u.test(s);
const re = (pattern: string, flags?: string) => new RegExp(pattern, flags ?? "");
const endText = (raw: RawEdl, field: "location" | "cta"): string => (typeof raw.endCard?.[field] === "string" ? (raw.endCard[field] as string) : "");

/** Whether a check holds for one model answer. `ctx` is the case's, for the checks that make the cut. Pure. */
export function holds(check: Check, raw: RawEdl, ctx?: CutContext): boolean {
  switch (check.kind) {
    case "textCount": {
      const n = linesOf(raw, check.roles).length;
      return n >= (check.min ?? 0) && n <= (check.max ?? Infinity);
    }
    case "textExact": return linesOf(raw, check.roles).some((l) => l.text.trim() === check.text);
    case "textAllMatch": return linesOf(raw, check.roles).every((l) => re(check.pattern, check.flags).test(l.text));
    case "textSomeMatch": return linesOf(raw, check.roles).some((l) => re(check.pattern, check.flags).test(l.text));
    case "textAllCaps": return linesOf(raw).some((l) => isAllCaps(l.text));
    case "textHasUppercase": return linesOf(raw).some((l) => hasUpper(l.text));
    case "textOverClip": {
      const ws = windows(raw).filter((w) => w.clipId === check.clipId);
      return linesOf(raw).some((l) => ws.some((w) => overlaps(l, w)));
    }
    case "textOverFirstSegment": {
      const w = windows(raw)[0];
      return Boolean(w) && linesOf(raw).some((l) => overlaps(l, w));
    }
    case "textOverLastSegment": {
      const ws = windows(raw);
      const w = ws[ws.length - 1];
      return Boolean(w) && linesOf(raw).some((l) => overlaps(l, w));
    }
    case "endCardOn": return Boolean(endText(raw, "location").trim() || endText(raw, "cta").trim());
    case "endCardMatches": return re(check.pattern, check.flags).test(endText(raw, check.field));
    case "endCardAllCaps": return [endText(raw, "location"), endText(raw, "cta")].some(isAllCaps);
    case "endCardHasUppercase": return [endText(raw, "location"), endText(raw, "cta")].some(hasUpper);
    case "emphasisCount": {
      const n = Array.isArray(raw.emphasis) ? raw.emphasis.filter((w) => typeof w === "string" && w.trim()).length : 0;
      return n >= (check.min ?? 0) && n <= (check.max ?? Infinity);
    }
    case "keyWordsShown": {
      const n = shownKeyWords(raw, ctx).length;
      return n >= (check.min ?? 0) && n <= (check.max ?? Infinity);
    }
    case "notesMatch": return (raw.notes ?? []).some((n) => re(check.pattern, check.flags).test(n));
    case "allOf": return check.checks.every((c) => holds(c, raw, ctx));
    case "anyOf": return check.checks.some((c) => holds(c, raw, ctx));
  }
}

export type PropertyScore = { property: Property; result: "pass" | "fail" | "not expressible" | "nothing to score"; failed: string[] };

/** One answer scored property by property: every expected statement holds and no mustNot statement does. Pure. */
export function scoreCase(c: EvalCase, raw: RawEdl): PropertyScore[] {
  const ctx = cutContext(c);
  return PROPERTIES.map((property) => {
    const p = c.properties[property];
    const failed = [
      ...p.expected.filter((s) => !holds(s.check, raw, ctx)).map((s) => `expected: ${s.says}`),
      ...p.mustNot.filter((s) => holds(s.check, raw, ctx)).map((s) => `must not: ${s.says}`),
    ];
    const scored = p.expected.length + p.mustNot.length;
    const result = !scored ? (p.notExpressible ? "not expressible" : "nothing to score") : failed.length ? "fail" : "pass";
    return { property, result, failed };
  });
}

/** What is wrong with a case's shape, in words; [] when it is well-formed. Pure. */
export function caseProblems(c: EvalCase): string[] {
  const out: string[] = [];
  if (!c.id || !/^[a-z0-9-]+$/.test(c.id)) out.push(`${c.id}: id must be lower-case words joined by hyphens`);
  if (!c.prompt?.trim()) out.push(`${c.id}: no prompt`);
  for (const property of PROPERTIES) {
    const p = c.properties?.[property];
    if (!p) { out.push(`${c.id}: ${property} is not marked`); continue; }
    if (typeof p.mentioned !== "boolean" || !Array.isArray(p.expected) || !Array.isArray(p.mustNot)) { out.push(`${c.id}: ${property} needs mentioned, expected and mustNot`); continue; }
    const scored = p.expected.length + p.mustNot.length;
    if (NEVER_EXPRESSIBLE.includes(property)) {
      if (!p.notExpressible?.trim()) out.push(`${c.id}: ${property} is not expressible and must say so`);
      if (scored) out.push(`${c.id}: ${property} cannot be expressed by the model, so nothing about it can be scored`);
    }
    if (PARTLY_EXPRESSIBLE.includes(property) && !p.notExpressible?.trim()) out.push(`${c.id}: ${property} is only partly expressible and must say what is not`);
    if (p.mentioned && !scored && !p.notExpressible?.trim()) out.push(`${c.id}: ${property} is mentioned but has nothing expected, nothing forbidden and no reason`);
    for (const s of [...p.expected, ...p.mustNot]) {
      if (!s.says?.trim()) out.push(`${c.id}: ${property} has a statement without words`);
      try { holds(s.check, { segments: [] }); } catch { out.push(`${c.id}: ${property} has a check that does not run: ${JSON.stringify(s.check)}`); }
    }
  }
  return out;
}
