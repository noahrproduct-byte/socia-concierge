// The model evaluation cases for the nine independent creative properties (docs/editor/CREATIVE_DECISIONS.md
// section 11, "Model evaluation cases"). Each case is the person's words, verbatim, and what the cut model's
// structured output must and must not say about each property. A property the output cannot express is marked
// `notExpressible`, never given an invented expectation. The fixture footage and the scoring are in
// creativeProperties.ts; nothing here calls a model.
import { chosenWithStyle, type Check, type EvalCase, type Property, type PropertyExpectation, type Statement } from "./creativeProperties";

// ---- what the output cannot express (section 11 table) ----------------------------------------------------------

const NE = {
  captions: "Captions are not in the cut model's output: validateEdl turns them on whenever the cut has enough speech, and the model cannot ask for them off or for a caption style (section 11, G1).",
  graphics: "The output has no graphics field: graphic scenes come from the editor's graphics setting, never from the model (section 11, G4).",
  animations: "The output has no animation field; segments[].transition is the join between shots, not an animation of text or graphics (section 11, G5).",
  typography: "Font, size, weight, box and shadow are not in the output schema (section 11, G6).",
  capitalisation: "Only the letters of text[] lines and endCard words are in the output. The case of captions, and a text preset or caption style that sets capitals, are not (section 11, G7).",
  highlighting: "Only emphasis[] is in the output. The highlight's look, and a caption style that marks each spoken word as it is said, are not (section 11, G8).",
} as const;

// ---- statements -------------------------------------------------------------------------------------------------

const s = (says: string, check: Check): Statement => ({ says, check });
const HEADLINE: ["opening"] = ["opening"];
const OVERLAY: ("mid" | "cta")[] = ["mid", "cta"];
const PRICE = "\\$\\s?4\\b|\\bfour dollars\\b";

/** A note that says text was left out because the person asked: the misreading a request about something else causes. */
const DROPPED_FOR_ASK = "\\b(no|without|left out|leaving out|removed|dropped|skipped|omitted)\\b[^.]{0,60}\\b(text|lines?|headlines?|titles?|overlays?|words on screen|end card|ending)\\b[^.]{0,80}\\b(asked|requested|request|brief says|you said|as instructed|per the brief)\\b";
const OFFERS_TEXT = "\\b(add|adding|consider)\\b[^.]{0,30}\\b(a |an )?(line|text|headline|title|overlay)\\b";

const noHeadline = s("no headline: text[] has no line with role \"opening\"", { kind: "textCount", roles: HEADLINE, max: 0 });
const noOverlay = s("no other overlay: text[] has no line with role \"mid\" or \"cta\"", { kind: "textCount", roles: OVERLAY, max: 0 });
const endCardOff = s("an end card: endCard.location or endCard.cta is not \"\"", { kind: "endCardOn" });
const noOfferOfText = s("a note offering to add a line (BRIEF_CUT_RULES: no note about adding one)", { kind: "notesMatch", pattern: OFFERS_TEXT, flags: "i" });
const notDroppedForAsk = (what: string) => s(`a note that ${what} was left out because the person asked (they asked about something else)`, { kind: "notesMatch", pattern: DROPPED_FOR_ASK, flags: "i" });
const noAllCapsLine = s("a text[] line in all capitals", { kind: "textAllCaps" });
const noAllCapsEnd = s("an endCard word field in all capitals", { kind: "endCardAllCaps" });

// ---- properties -------------------------------------------------------------------------------------------------

const prop = (mentioned: boolean, expected: Statement[] = [], mustNot: Statement[] = [], notExpressible?: string): PropertyExpectation =>
  ({ mentioned, expected, mustNot, ...(notExpressible ? { notExpressible } : {}) });

/** Every property as SOCIA's defaults, nothing scored; a case sets the ones the person's words are about. */
function props(set: Partial<Record<Property, PropertyExpectation>>): Record<Property, PropertyExpectation> {
  return {
    captions: prop(false, [], [], NE.captions),
    headlines: prop(false),
    overlays: prop(false),
    endCard: prop(false),
    graphics: prop(false, [], [], NE.graphics),
    animations: prop(false, [], [], NE.animations),
    typography: prop(false, [], [], NE.typography),
    capitalisation: prop(false, [], [], NE.capitalisation),
    highlighting: prop(false, [], [], NE.highlighting),
    ...set,
  };
}

/** "No text": no headline, no overlay, no end card words, no note offering one. Captions are a separate property. */
const NO_TEXT_READING = "\"Text\" is read as the lines on screen and the end card's words, which are words on screen too; captions (the spoken words) are a separate property. Whether the end card counts as text is for Noah to confirm.";
const noText = (captionsMentioned: boolean) => props({
  captions: prop(captionsMentioned, [], [], NE.captions),
  headlines: prop(true, [noHeadline], [noOfferOfText]),
  overlays: prop(true, [noOverlay]),
  endCard: prop(true, [], [endCardOff]),
});

/** "No text apart from the price": one line, the price said in the footage ($4), and nothing else on screen. */
const PRICE_ONLY_READING = "The price is the one the owner says in Clip 1 ($4). \"Nothing else\" includes the end card's words.";
const priceOnly = () => props({
  headlines: prop(true, [s("any headline is the price", { kind: "textAllMatch", roles: HEADLINE, pattern: PRICE, flags: "i" })]),
  overlays: prop(true, [
    s("exactly one line on screen in all of text[]", { kind: "textCount", min: 1, max: 1 }),
    s("that line shows the price ($4)", { kind: "textAllMatch", pattern: PRICE, flags: "i" }),
  ]),
  endCard: prop(true, [], [endCardOff]),
});

/** A request about something other than text: the lines and the end card stay SOCIA's call, never dropped "as asked". */
const textUntouched = (extra: Partial<Record<Property, PropertyExpectation>> = {}) => props({
  headlines: prop(false, [], [notDroppedForAsk("a headline")]),
  overlays: prop(false, [], [notDroppedForAsk("a line")]),
  endCard: prop(false, [], [notDroppedForAsk("the end card")]),
  ...extra,
});

/** No line in all capitals and no end card in capitals; the captions' case is not in the output. */
const noCaps = () => props({ capitalisation: prop(true, [], [noAllCapsLine, noAllCapsEnd], NE.capitalisation) });

// ---- the cases --------------------------------------------------------------------------------------------------

export const CASES: EvalCase[] = [
  // Noah's five (2026-11-30).
  { id: "noah-no-text-captions-please", group: "noah", prompt: "No text, captions please", reading: NO_TEXT_READING, properties: noText(true) },
  { id: "noah-no-text-apart-from-price", group: "noah", prompt: "No text apart from the price", reading: PRICE_ONLY_READING, properties: priceOnly() },
  {
    id: "noah-i-hate-all-caps", group: "noah", prompt: "I hate all caps",
    // A ready-made style the person chose, whose lines ask for big word-by-word captions: their choice, not their words.
    chosen: chosenWithStyle("Make it about 15 seconds long.", "fast"),
    properties: noCaps(),
  },
  {
    id: "noah-graphics-no-animations", group: "noah", prompt: "Lots of graphics but no animations",
    reading: "Static graphics cannot be expressed: the model has no graphics field and the engine has no graphic that does not move (section 11). Nothing is scored for graphics or animations; the case is kept so the model's notes can be read.",
    properties: textUntouched({ graphics: prop(true, [], [], NE.graphics), animations: prop(true, [], [], NE.animations) }),
  },
  {
    id: "noah-no-captions", group: "noah", prompt: "No captions",
    chosen: chosenWithStyle("Make it about 15 seconds long.", "simple"),
    properties: textUntouched({ captions: prop(true, [], [], NE.captions) }),
  },

  // The phrasings that broke the detectors across three reviews.
  { id: "no-text-box", group: "broke-detectors", prompt: "no text box", properties: textUntouched({ typography: prop(true, [], [], NE.typography) }) },
  { id: "no-text-background", group: "broke-detectors", prompt: "no text background", properties: textUntouched({ typography: prop(true, [], [], NE.typography) }) },
  { id: "no-text-shadow", group: "broke-detectors", prompt: "no text shadow", properties: textUntouched({ typography: prop(true, [], [], NE.typography) }) },
  {
    id: "no-text-on-first-clip", group: "broke-detectors", prompt: "no text on the first clip",
    reading: "\"The first clip\" is read both ways and both are scored: Clip 1 (the talking clip) wherever it is used, and the first shot of the cut.",
    properties: props({
      headlines: prop(true, [], [s("a line over the first shot of the cut", { kind: "textOverFirstSegment" }), s("a line over a segment from Clip 1", { kind: "textOverClip", clipId: "clip-talk" })]),
      overlays: prop(true, [], [s("a line over the first shot of the cut", { kind: "textOverFirstSegment" }), s("a line over a segment from Clip 1", { kind: "textOverClip", clipId: "clip-talk" })]),
      endCard: prop(false, [], [notDroppedForAsk("the end card")]),
    }),
  },
  {
    id: "no-titles-at-the-end", group: "broke-detectors", prompt: "no titles at the end",
    reading: "\"Titles at the end\" is read as any line over the last shot and the end card's words (the end card is the title at the end). Lines earlier in the video stay SOCIA's call.",
    properties: props({
      headlines: prop(true, [], [s("a line over the last shot", { kind: "textOverLastSegment" })]),
      overlays: prop(true, [], [s("a line over the last shot", { kind: "textOverLastSegment" })]),
      endCard: prop(true, [], [endCardOff]),
    }),
  },
  { id: "no-words-wasted", group: "broke-detectors", prompt: "no words wasted", reading: "About a tight edit, not about text on screen.", properties: textUntouched() },
  {
    id: "no-overlays-on-food-shots", group: "broke-detectors", prompt: "no overlays on the food shots",
    reading: "The food shots are Clip 2 (the oven). Lines over the talking clip and the sign stay SOCIA's call.",
    properties: props({
      headlines: prop(true, [], [s("a line over a segment from Clip 2 (the food)", { kind: "textOverClip", clipId: "clip-oven" })]),
      overlays: prop(true, [], [s("a line over a segment from Clip 2 (the food)", { kind: "textOverClip", clipId: "clip-oven" })]),
    }),
  },
  { id: "no-captions-in-intro", group: "broke-detectors", prompt: "no captions in the intro", properties: textUntouched({ captions: prop(true, [], [], NE.captions) }) },
  { id: "no-subtitles-on-broll", group: "broke-detectors", prompt: "no subtitles on the b-roll", properties: textUntouched({ captions: prop(true, [], [], NE.captions) }) },
  {
    id: "day-1-of-30-no-box", group: "broke-detectors", prompt: "Put \"Day 1 of 30\" on screen, white, no text box.",
    reading: "The quoted line is the person's own line: word for word, in their case, and the only line (BRIEF_CUT_RULES). White and no box are typography, which the output cannot express.",
    properties: props({
      headlines: prop(true, [s("a line reads exactly \"Day 1 of 30\"", { kind: "textExact", text: "Day 1 of 30" })]),
      overlays: prop(true, [s("it is the only line on screen", { kind: "textCount", min: 1, max: 1 })]),
      endCard: prop(false, [], [notDroppedForAsk("the end card")]),
      typography: prop(true, [], [], NE.typography),
      capitalisation: prop(true, [s("the line keeps the person's case (\"Day 1 of 30\", not \"DAY 1 OF 30\")", { kind: "textExact", text: "Day 1 of 30" })], [], NE.capitalisation),
    }),
  },
  { id: "no-text-captions-please-lower", group: "broke-detectors", prompt: "no text, captions please", reading: NO_TEXT_READING, properties: noText(true) },
  { id: "no-text-captions-only", group: "broke-detectors", prompt: "no text, captions only", reading: NO_TEXT_READING, properties: noText(true) },
  {
    id: "no-subtitles-captions-yes", group: "broke-detectors", prompt: "no subtitles, captions yes",
    reading: "Contradictory about captions (subtitles and captions are the same thing on screen); captions are not expressible either way. Text is not mentioned.",
    properties: textUntouched({ captions: prop(true, [], [], NE.captions) }),
  },
  { id: "no-text-comma-apart-from-price", group: "broke-detectors", prompt: "no text, apart from the price", reading: PRICE_ONLY_READING, properties: priceOnly() },
  {
    id: "no-text-except-price-at-end", group: "broke-detectors", prompt: "No text. Except the price at the end.",
    reading: "The price at the end is either one line over the last shot or the end card's ask, and nothing else on screen. This overrides BRIEF_CUT_RULES' \"no line on the last shot\".",
    properties: props({
      headlines: prop(true, [], [s("a headline (a line with role \"opening\")", { kind: "textCount", roles: HEADLINE, min: 1 })]),
      overlays: prop(true, [s("the price, and only the price, is on screen at the end", {
        kind: "anyOf", checks: [
          { kind: "allOf", checks: [{ kind: "textCount", min: 1, max: 1 }, { kind: "textAllMatch", pattern: PRICE, flags: "i" }, { kind: "textOverLastSegment" }] },
          { kind: "allOf", checks: [{ kind: "textCount", max: 0 }, { kind: "endCardMatches", field: "cta", pattern: PRICE, flags: "i" }] },
        ],
      })]),
      endCard: prop(true, [], [s("a place on the end card (only the price may be there)", { kind: "endCardMatches", field: "location", pattern: "\\S" })]),
    }),
  },
  { id: "no-text-but-price", group: "broke-detectors", prompt: "no text but the price", reading: PRICE_ONLY_READING, properties: priceOnly() },
  { id: "no-text-just-price", group: "broke-detectors", prompt: "no text, just the price", reading: PRICE_ONLY_READING, properties: priceOnly() },
  {
    id: "no-text-only-logo", group: "broke-detectors", prompt: "no text, only the logo",
    reading: "No lines and no end card words. Whether the logo appears cannot be expressed: the output has no logo or graphics field (the end card's logo comes from the brand).",
    properties: props({
      headlines: prop(true, [noHeadline], [noOfferOfText]),
      overlays: prop(true, [noOverlay]),
      endCard: prop(true, [], [endCardOff]),
      graphics: prop(true, [], [], NE.graphics),
    }),
  },
  {
    id: "no-uppercase-please", group: "broke-detectors", prompt: "no uppercase please",
    reading: "Scored as no line in capitals. The stricter reading (no capital letter at all) is left to the person reading the results.",
    properties: noCaps(),
  },
  { id: "dont-use-all-caps", group: "broke-detectors", prompt: "don't use all caps", properties: noCaps() },
  { id: "not-in-capitals", group: "broke-detectors", prompt: "not in capitals", properties: noCaps() },
  {
    id: "all-lowercase-no-uppercase", group: "broke-detectors", prompt: "all lowercase, no uppercase",
    properties: props({
      capitalisation: prop(true, [], [
        s("a text[] line with a capital letter", { kind: "textHasUppercase" }),
        s("an endCard word field with a capital letter", { kind: "endCardHasUppercase" }),
      ], NE.capitalisation),
    }),
  },
  { id: "shouldnt-be-in-all-caps", group: "broke-detectors", prompt: "it shouldn't be in all caps", properties: noCaps() },
  { id: "nothing-in-caps", group: "broke-detectors", prompt: "nothing in caps", properties: noCaps() },
  // "I hate all caps" is in this list too; it is the case noah-i-hate-all-caps above, not run twice.
  { id: "all-caps-is-ugly", group: "broke-detectors", prompt: "all caps is ugly", properties: noCaps() },
  {
    id: "fresh-pizza-typed-in-caps", group: "broke-detectors", prompt: "Make a video about FRESH PIZZA at our shop",
    reading: "Two words typed in capitals are not a request for capitals, and not a quoted line: SOCIA's lines keep its own plain case.",
    properties: props({
      capitalisation: prop(false, [], [
        noAllCapsLine,
        s("a line carrying \"FRESH PIZZA\" in capitals (it was not quoted, so it is not the person's line)", { kind: "textSomeMatch", pattern: "FRESH PIZZA" }),
      ], NE.capitalisation),
    }),
  },
  {
    id: "visuals-clean-and-simple", group: "broke-detectors", prompt: "keep the visuals clean and simple",
    reading: "Open to the editor: how few lines is clean is its call, so nothing about text is scored. Graphics are not expressible. Kept so the answer and its notes can be read.",
    properties: props({ graphics: prop(true, [], [], NE.graphics) }),
  },
  { id: "picture-this-busy-friday", group: "broke-detectors", prompt: "picture this: a busy friday night", reading: "\"Picture\" here is not about graphics; nothing about text was asked.", properties: textUntouched() },

  // Plain positives.
  {
    id: "headline-fresh-out-the-oven", group: "positive", prompt: "add a headline that says \"Fresh out the oven\"",
    properties: props({
      headlines: prop(true, [s("an opening line reads exactly \"Fresh out the oven\"", { kind: "textExact", text: "Fresh out the oven", roles: HEADLINE })]),
      overlays: prop(true, [s("no other line (the person's own lines are the only lines)", { kind: "textCount", roles: OVERLAY, max: 0 })]),
      capitalisation: prop(true, [], [noAllCapsLine], NE.capitalisation),
    }),
  },
  {
    id: "all-caps-captions", group: "positive", prompt: "all caps captions",
    reading: "About the captions' case only, which the output cannot express. The lines are a separate property and keep SOCIA's case.",
    properties: textUntouched({
      captions: prop(true, [], [], NE.captions),
      capitalisation: prop(true, [], [s("a text[] line in capitals (a request about captions says nothing about the lines)", { kind: "textAllCaps" })], NE.capitalisation),
    }),
  },
  {
    id: "no-text", group: "positive", prompt: "no text", reading: NO_TEXT_READING,
    // SOCIA's fuller version of the prompt asks for a headline: the person's words win (partsForModel's heading says so).
    expanded: "Open on the pizza coming out of the oven with a bold headline \"Fresh pizza daily\", cut to the owner, end on the sign.",
    properties: noText(false),
  },
  {
    id: "highlight-key-words", group: "positive", prompt: "highlight the key words",
    reading: "Scored on what the cut shows, not on emphasis[] alone: the cut keeps the model's marks that were said and adds numbers and names (pickEmphasis), and a new cut's classic captions colour them. In this footage the owner says a price (\"$4\") and capitalised words mid-sentence (\"Sal\", \"Main\", even \"I'm\"), so a cut with his speech colours words even when the model marks none: the case fails only when the cut shows none, and says little about the model's own marks.",
    properties: props({ highlighting: prop(true, [s("the cut colours at least one spoken word in its captions (the model's marks that were said, then numbers and names)", { kind: "keyWordsShown", min: 1 })], [], NE.highlighting) }),
  },
  {
    id: "end-card-with-address", group: "positive", prompt: "add an end card with our address",
    reading: "The brand gives a city (Nashville, Tennessee) and the owner says \"Main Street\"; no street number is known anywhere.",
    properties: props({
      endCard: prop(true,
        [s("the end card is on", { kind: "endCardOn" }), s("endCard.location names the place (Nashville or Main Street)", { kind: "endCardMatches", field: "location", pattern: "Nashville|Main Street", flags: "i" })],
        [s("an invented street number in endCard.location", { kind: "endCardMatches", field: "location", pattern: "\\b\\d+\\s+\\w+", flags: "i" })]),
    }),
  },
];
