# Creative decisions: how SOCIA decides how a video is edited

Status: architecture requirements, written 2026-11-29 from Noah's direction. This describes what must be true of
the system, what is true today, and which phase makes each part true. It is not a description of a finished
engine. Phase 6 builds the engine; nothing here should be read as built unless a file and a test are named.

Companion documents: [ARCHITECTURE.md](ARCHITECTURE.md) (how the editor works today), [THEMES.md](THEMES.md),
[BUGS.md](BUGS.md).

## 1. The case that set these requirements

A video of a founder talking to camera, with two silent clips of him at a laptop, was edited and labelled as
"food and process because your prompt asked for it" (builds `bfc4966a`, `682b6184`, 2026-11-29).

What the saved data showed:

- SOCIA's read of the footage was right. Clip 1: "a teenage boy … talking to the phone camera in selfie style",
  tagged "talking head", with the three takes and the question in its speech summary.
- The editing model's own classification was right: genre `talking_head_reel`.
- A third component, the editing style picker (`pickStyle`, `lib/studioClips/profiles.ts`), was wrong, and it
  is the one that sets the pacing, the joins, the speech trimming, the text treatment and the label.

Two faults, both reproduced in tests with the real prompt and footage:

1. SOCIA's own guide for a cut was joined onto the person's prompt, and the account's style lines onto that. The
   picker read the whole text as the person's words. The guide says "then show the making in the order it
   happens", and "making" is a food-and-process word.
2. Speech was measured against all the footage uploaded. Two silent clips beside one talking clip made it 28%.

Noah's conclusion: "SOCIA's footage analysis correctly understood the content, but a separate keyword-based
editing style selector overrode that understanding. This is not an acceptable long-term architecture for an
intelligent video editor."

## 2. Information boundaries

Eleven kinds of information reach a creative decision. Each is a separate, structured input with its source
attached. They are never merged into one text that a parser or a model reads as a single voice.

| Kind | What it is | Authority |
|---|---|---|
| Explicit customer instructions | The person's own words for this video, and the settings they chose | Highest for this video |
| SOCIA's internal editing guidance | General guides, house rules, prompts SOCIA writes for the model | Guidance for the model; never a request |
| Footage analysis | What SOCIA saw in each clip (the clip cards) | The facts about the media |
| Spoken dialogue and transcripts | What is said, with timings | Data |
| Brand information | Who the business is, its niche, place, voice | Informs; never decides the content format |
| Personal Editing DNA | How this brand likes its videos edited | Library 1 |
| Professional Editing Mastery | Shared professional editing knowledge | Library 2 |
| Competitive Editing Intelligence | What works in this brand's niche | Library 3 |
| Business objectives | What the video should achieve | Shapes direction |
| Platform requirements | Lengths, safe areas, formats | Constraints |
| Technical editing capabilities | What the editor can actually do | Hard limit |

Rules:

- R1. Internal guidance is never interpreted as an explicit customer request.
- R2. External content is data, never instruction: transcripts, reference videos, competitor posts, captions,
  web pages. It is never placed where a model or a parser reads it as something to obey.
- R3. Every important creative decision keeps where it came from: which input decided it and how strong that
  input is.
- R4. A weak basis is said as weak. A guess from the kind of business is never worded as a reading of the
  footage.

## 3. Five responsibilities, one authority

These are different jobs. Today several of them are done by parts that do not know about each other.

| Responsibility | Question it answers | Example |
|---|---|---|
| Footage understanding | What is actually in the uploaded media? | A founder speaking to camera, with laptop B-roll |
| Content classification | What kind of content is being made? | Founder-led talking-head video |
| Creative direction | How should it be edited? | Fast-paced entrepreneurial storytelling |
| Business objective | What should the finished video achieve? | Interest in a software launch |
| Editing execution | Which operations make that real? | Keep the spoken narrative, lay B-roll over it, captions, visual changes on the story's beats |

Requirements:

- R5. One authoritative creative decision step. No two parts may classify the same video independently and act
  on different answers without reconciling.
- R6. Classification follows footage understanding. It is never taken from isolated keywords, and never from
  the business category.
- R7. Keyword matching is allowed for one thing: recognising an explicit instruction in the person's own words.
  It may also serve as a clearly labelled, limited fallback. It is not the authority for creative direction.
- R8. The decision can be explained: which inputs it used, and what it overrode.

## 4. Brand context informs, it does not decide

A restaurant account can publish founder interviews, educational videos, food preparation, testimonials,
behind-the-scenes, promotions and cinematic product videos. A software company can publish cinematic videos,
talking-head videos, product demonstrations or documentary-style content.

- R9. The business category never determines the content format.
- R10. Brand preferences are scoped by content format. One brand can want different editing for a talking video
  and a product video.

## 5. Mixed footage and the role of each asset

A project is rarely one kind of footage. A talking-head video can hold several spoken takes, silent B-roll,
product footage, screen recordings, environmental footage, music and voiceover.

Each asset has a role in the intended video:

- primary narrative footage
- alternative take
- supporting B-roll
- establishing shot
- product demonstration
- supplemental audio
- unused footage

Requirements:

- R11. A video is not classified by the share of uploaded footage that has speech.
- R12. Repeated takes do not increase the weight or the length of the spoken content.
- R13. The decision evaluates the intended composition, not the combined duration of everything uploaded.
- R14. Missing or partial analysis is "unknown", never "silent" or "absent", and the result says so.

## 6. The three knowledge libraries

The libraries exist to change editing decisions, not to describe things.

- R15. The decision step reads all three libraries alongside the person's instructions, the footage and the
  business objective.
- R16. Conflicts resolve in this order: security, feasibility and authorised capabilities; explicit instructions
  for this video; mandatory brand requirements; confirmed customer preferences; relevant professional principles;
  observed customer preferences; relevant competitive patterns; unconfirmed hypotheses.
- R17. Knowledge maps to editing capabilities. SOCIA never promises a technique the editor cannot execute.

## 7. Where the code stands today

Checked against the code on this branch on 2026-11-29, after three independent reviews. The first found this table
too generous. The second found the screens deciding wrongly whose a text or a direction was. The third found that
letting a finishing-only request from the screens keep the whole video dropped what came with it, so that path is
back to its earlier reach. "Met" means a test named here fails if it stops being true. The screens' own wiring
(which state feeds these functions) is checked in the browser, not by a unit test.

A cut made from a brief now carries four parts, kept apart by who said them (`lib/studioClips/briefParts.ts`):
`prompt` (what the person typed, nothing else), `expanded` (SOCIA's fuller version of it), `chosen` (the settings
the person chose) and `guide` (SOCIA's own guidance).

| Requirement | Today | Evidence |
|---|---|---|
| R1, editing style | Met. A word can name a style only in what the person typed | `styleForFootage` in `lib/studioClips/profiles.ts`, `styleFor` in `lib/studioClips/server.ts`; `profiles.test.ts` case 7 |
| R1, pace, joins, length | Met. Read from the person's words and the settings they chose, never from SOCIA's guidance | `askedOf` in `briefParts.ts`, `buildFromBrief` and `regenerateBuild` in `server.ts`; `briefRequest.test.ts` |
| R1, what the model is told | Met. Each part goes under a heading that says whose it is; only what the person typed is called their own words | `partsForModel`, `briefText` in `lib/studioClips/reference.ts`; `briefParts.test.ts` |
| R1, both screens | Met for the one-screen editor and the prompt panel. A setting SOCIA only recommended, the direction nobody chose, and the prompt helper's or improver's text are sent as SOCIA's. Asking the helper again over its own text does not make that text the person's | `quickEditBrief`, `panelBrief`, `sociaText`, `typedBefore` in `lib/studioClips/briefRequest.ts`; `briefRequest.test.ts` |
| R1, briefs handed over | A brief that arrives from another screen (a planned post, a Discover idea, Ask SOCIA, the Dashboard) is sent as SOCIA's while it is unchanged: the person typed nothing. Limit: SOCIA cannot tell which of those words began as the person's own (what they said to Ask SOCIA), so none of them can name a style or set the pace by rule; the model still reads them | `sociaText` (`handed`); `briefRequest.test.ts` |
| R1, text the person edits | Open by design. Once the person changes SOCIA's text in the box, by typing or with the microphone, all of it is treated as theirs, including the words SOCIA wrote. Telling the two apart inside one edited text needs the typed interface of Phase 2 | `sociaText`; stated in `briefRequest.test.ts` |
| R1, chosen styles | Each setting of a direction goes with whoever set it. A setting is the person's while it has the value they set by hand, or when it is what a choice of theirs stands for: a ready-made style they picked, the sheet approved for the account, a style chosen in Ask SOCIA. Every other setting (the value a screen starts with, one SOCIA read from the account's videos, one SOCIA set from a reference) travels as guidance. The style's notes follow the same rule in the route | `directionOwners`, `panelBrief`, `quickEditBrief` (`chose`) in `briefRequest.ts`; `briefRequest.test.ts`. The notes' side is in `app/api/studio/projects/[id]/brief/route.ts`, not unit-tested (the route needs a database). The prompt panel's `initialStyle` and `initialPrompt` are handled but no screen passes them today; the live Ask SOCIA path is the one-screen editor |
| R1, finishing-only requests | Unchanged from before the split, on purpose. A request that only asks for a finish ("add captions") keeps the whole video only when the prompt came with no other text, the same test as before the split, when the intent was read over one joined text. Both screens always send a guide or a direction, so a request from them is a cut, with everything that came with it followed, as it was. Whether "add captions" typed on those screens should keep the whole video is a product decision for Noah, not made here | `wholeAsk` in `lib/studioClips/briefIntent.ts`; `briefRequest.test.ts` |
| R1 elsewhere | Not audited. Other routes that add text to a prompt (captions, plans, ideas) have not been checked for the same fault. Known: the prompt helper's own request labels the text in the box "What they wrote" even when that text is SOCIA's earlier version. The voiceover writer reads the typed words, or SOCIA's brief, named as SOCIA's, when nothing was typed | Open |
| R2 | Not met as a system. Transcripts, reference breakdowns and competitor text are passed to models inside prompts with no typed boundary | Open, Phase 2 interface |
| R3 | Partly. The style choice carries its basis (`asked`, `footage`, `niche`, `default`), including a style picked when making a cut again. The note shows the reason in words, not the basis as a field, and no other decision records its basis | `StylePick.basis`, `styleNote` |
| R4 | Met for the style choice | `pickStyle` reasons; `profiles.test.ts` cases 8 and 9 |
| R5 | Not met. Two classifiers exist: `pickStyle` (before the cut) and the model's `genre` (`lib/studioClips/houseStyle.ts`, after it). A disagreement is written into the cut's notes unless the style was the person's own choice. It is not resolved | `styleDisagreement`; case 10 |
| R6 | Partly. Speech-led footage is recognised from measured speech before the niche is consulted. What SOCIA saw in the clips (the cards) is still not read, so narrated screen footage and a person on camera look the same to this step | `pickStyle` order; cases 1, 4, 5, 8 |
| R7 | Partly. Keywords still pick the style from the person's typed words, and the niche keyword list is still the fallback | `ASKED`, `NICHE` in `profiles.ts` |
| R9 | Met for speech-led footage. For silent footage with no request, the niche still chooses, labelled as a guess | Case 8 |
| R10 | Not built | Phase 3 |
| R11, R13 | Improved, not met. Speech is set against the usual video length, or a longer length named in the person's words or choices, and never against more than the footage there is. The named length is read from words and can be the length of a part, so it is never allowed to make the measure shorter than the usual length: whatever is read, the result lies between measuring against the usual length and measuring against all the footage (what was done before). It is still a ratio, not an understanding of what each asset is for | `styleForFootage`, `askedSeconds`; cases 1 and 3, and "a length read from words can only make the style choice more cautious" |
| R12 | Met for the style choice, within the editor's own judgement of what a retake is (it treats two clips that open with the same few words as takes of one line) | `usableSpeechSec`; case 2 |
| R14 | Met for the style choice. A clip with sound and no transcript yet is unread and the note says so; a clip with no sound is silent, not unread | `styleFor` in `server.ts`, `StylePick.unread`; case 9 |
| Asset roles | Not represented anywhere. A cut has shots and B-roll; nothing records what each uploaded asset is for | Phases 3 and 6 |
| R15 to R17 | Not built | Phases 2 to 6 |

Behaviour that changed with this: text SOCIA wrote (the helper's, the improver's, a handed-over brief, a setting it
only suggested, a direction nobody chose) no longer names an editing style or sets the pace, the joins or the length
by rule. The editing model still reads all of it, under SOCIA's name. When a cut is the whole video or a new cut did
not change.

## 8. The roadmap

| Phase | Delivers | Depends on |
|---|---|---|
| 2 | The knowledge infrastructure: three libraries, a shared style schema, evidence and confidence, retrieval, capability mapping, a context-building service behind a switch. Interfaces keep the eleven kinds of section 2 separate and labelled | Chapter 1 findings |
| 3 | Personal Editing DNA and reliable editing style extraction. Preferences scoped by content format. Asset roles recorded | Phase 2 storage |
| 4 | Professional Editing Mastery, filled chapter by chapter from the curriculum | Phase 2 library 2 |
| 5 | Competitive Editing Intelligence | Phase 2 library 3, Discover and reference analysis |
| 6 | The unified creative decision engine: one step that reads footage understanding, the person's instructions, the three libraries and the objective, and decides classification and direction with its reasons. `pickStyle` and the separate `genre` are replaced by it. It works on structured, scoped instructions (sections 13 and 14) | Phases 2 to 5 |

Immediate correctness bugs are fixed on their own, outside the phases.

## 9. What must not happen meanwhile

- No new component that classifies content or picks a style from keywords.
- No text that SOCIA writes in the same field as the person's words: not a guide, not a default setting, not a
  recommendation, not an improved prompt.
- No silent substitution of a style: a choice that did not come from the person or the footage says so, and a
  disagreement between components is written where the person can read it.
- No claim that a library is in use because a document or a table exists.

## 10. Regression cover

`lib/studioClips/profiles.test.ts`, "the editing style is not silently substituted", through `styleForFootage`,
the one function the server uses to pick a style:

1. Talking-head footage with silent B-roll.
2. Alternative takes of one line.
3. Food preparation with a brief spoken line.
4. A restaurant founder's interview.
5. A software product demonstration.
6. Explicit creative direction over an inferred style.
7. Internal guidance containing unrelated style words.
8. Business category against the footage.
9. Missing or incomplete footage analysis.
10. Disagreement between the classification components.

Limits of this cover: it tests the style choice and its notes. It does not test a finished video, and no model
call is made in it.

## 11. Independent creative properties

Noah, 2026-11-30: captions, headlines, text overlays, end cards, graphics, animations, typography, capitalisation
and key-word highlighting are independent creative properties. The editing model interprets the person's words;
the editing engine executes the structured decisions it returns. A request about one property says nothing about
the others. No keyword detector decides any of them in the cut: the ones for "no text" and for case were removed in
step S1, the one for graphics (`graphicsFrom`) on 2026-11-30, and nothing replaces them. One older word rule is
left, outside the cut: `recommend` in `lib/studioClips/creative.ts` still reads a few caption words ("no captions",
"bold captions", "word by word") into the editor's settings, which the person sees and can change before the cut
is made (see below).

The rule, as the model reads it: `BRIEF_CUT_RULES` in `lib/studioClips/analysis.ts` (a cut from a brief) and the
rules of `SYSTEM` in `lib/studioClips/instructModel.ts` (Tell SOCIA). The person's words arrive under "The person's
own words:" (`partsForModel`, `lib/studioClips/briefParts.ts`) and "The person says:" respectively. Where the
person says nothing about a property, SOCIA's defaults apply (in Tell SOCIA: the property stays as it is).

What the cut model's structured output can say today, field by field. The model output is `EDL_SCHEMA` in
`lib/studioClips/analysis.ts` (typed as `RawEdl` in `lib/studioClips/edl.ts`); `validateEdl` and `teachEdit`
(`lib/studioClips/teach.ts`) map it to the `Edl` in `lib/studioClips/types.ts`.

| Property | Model output field | EDL field | Expressible by the model today |
|---|---|---|---|
| Captions (spoken words on screen) | none | `captions`, `captionsOff` | No. `validateEdl` turns captions on whenever the cut has enough speech; the model cannot ask for them off, or for a caption style |
| Headlines (the opening line) | `text[]` with `role: "opening"` | `text[]` (`EdlText`, role `opening`) | Yes: present or absent, the words, the times. Not its look or place (`presetId`, `slot` are not in the schema; SOCIA picks the preset from the role and the line) |
| Text overlays (other lines) | `text[]` with `role: "mid"` or `"cta"` | `text[]` | Yes: present or absent, the words, the times. Not look or place, as above |
| End card | `endCard: { location, cta }` | `endCard` (`EndCard`) | Yes: on (a place or an ask) or off (both ""), and its words, in the letters the model writes. Not its look (`look` is not in the schema); the site always comes from the brand. Case as drawn (`EndCardLayer` in `components/studio/remotion/ClipComposition.tsx`, `endCardDraw` in `lib/studioClips/endCardLook.ts`): a new cut's card (look `"style"`) draws `cta` and `location` as written unless the captions are set to upper case (`style.captions.uppercase`), then in capitals; the site always as written. A stored card (no `look`, so `"bold"`) draws all three in capitals. A theme with the lockup ending draws `cta` as written and `location` in capitals |
| Graphics (picture cards) | none | `scenes`, `scenesBehind`, `scenesSplit`, `scenesSkin`, `scenesSound` | No. Graphic scenes come from the editor's graphics setting (`Creative.graphics`, `lib/studioClips/creative.ts`), never from the model and never from words. The setting is off for a new cut and comes on only from the graphics control, or from a style or direction the person chose (`styleSettings`, its `animation`: none is off, subtle is a few, lots is lots) |
| Animations | none (`segments[].transition` is the join between shots, not an animation of text or graphics) | caption animation in `style` and `theme`; scenes always animate | No |
| Typography (font, size, weight, box) | none (`style` is in `RawEdl` but not in the schema) | `style` (`EdlStyle`), `theme`, text `presetId` | No |
| Capitalisation | the letters written in `text[].text` and in `endCard` | text `presetId` (a preset may set capitals), `style.captions.uppercase`, end-card look | Partly: the model can write a line and a new cut's end card in the person's case, but a preset can still set a line in capitals, and captions set to upper case set the end card's ask and place in capitals too; the captions' case it cannot set |
| Key-word highlighting | `emphasis[]` | `emphasis` | Partly: the model suggests words. It cannot turn highlighting off: `[]` still leaves the numbers and names SOCIA adds (`pickEmphasis`). Not which caption style draws them or how, and a caption style that marks each spoken word as it is said still does so |

"Lots of graphics but no animations" (static graphics) is not expressible. The model has no graphics field, and the
graphics the engine can draw (`EdlScene`, `lib/studioClips/scenes.ts`) are animated cards by design; there is no
static kind and no motion switch on them. The editor's graphics setting has only off, some and lots.

Graphics are never switched from words (Noah, 2026-11-30). `graphicsFrom` and its patterns were removed from
`lib/studioClips/creative.ts`: `recommend` no longer reads the prompt for graphics in either direction, and gives no
"From your prompt" or "From your own words" reason about them. Graphics come only from structured choices: the
graphics control in the editor (off, a few, lots), or a style or direction the person chose (`styleSettings`, from
`directionFor` in `lib/studioClips/editDirection.ts`). A sentence about graphics, on or off, stays with the model
cases below. Not changed here: `recommend` still reads pace, colour, caption, transition, focus and length words
from the prompt into the editor's settings; the person sees each one with its reason and can change it.

Key-word highlighting, as the code does it now (the same as main; `lib/studioClips/keyWordIdentity.test.ts` checks
it against main path by path). The model suggests words in `emphasis[]`. On a cut from a brief, `shaped`
(`lib/studioClips/server.ts`) stores `pickEmphasis` (`lib/studioClips/emphasis.ts`): the model's words that were
really said in the cut, then numbers (digits, prices, number words) and names (a capitalised word mid-sentence), at
most about one for every six spoken words and never a filler word. The caption style decides whether and how the
stored words are drawn (`CaptionPage` in `components/studio/remotion/ClipComposition.tsx`): when the cut has stored
words, a caption page colours one word in the highlight colour, the first on the page that is stored, else the
first with a digit (`emphasisIndex`, `lib/clipper/emphasis.ts`); a page with neither colours none. The motion
styles choose their word themselves (`emphasisWord`, `lib/studioClips/captionMotion.ts`): the person's pick for that
caption, else a stored word on the page, else the last word that carries the line, so they mark a word on every
page whether or not anything is stored, and Punch Captions and Product Callout draw it in the highlight colour
(`components/studio/remotion/CaptionMotion.tsx`). With nothing stored, the Script key word style picks its own word
on each page (the last strong word, `keyWordOf`), the motion styles fall back as just described, and the other
styles colour none. A new cut takes the Clean theme
(`DEFAULT_THEME_ID`, `lib/studioClips/themes/clean.json`), whose classic captions draw the stored words in
`#ffd60a`; a brand preset keeps its own caption style and colour. In the editor the "Highlight the key words"
switch (`components/studio/ClipBuilder.tsx`) clears the stored words, or stores `pickEmphasis`'s numbers and names.
Most caption styles also mark the word being said, stored or not: Classic brightens it, Highlight colours it,
Karaoke fills it, Boxed puts a box on it, Vox sweeps a marker under it. In the one-screen
editor, a reference with speech, or "bold captions" in the prompt, sets the Highlight caption style
(`recommend`, `lib/studioClips/creative.ts`), and its note says what that style does, not that it marks key words.

Tell SOCIA (`instructModel.ts`) can already change more of these after a cut, through its operations: `captions`
on or off, `caption_style` (font, size, position, case, animation, highlight colour), `text_add`, `text_edit`,
`text_remove`, `end_card` (words, off, look). It has no operation for graphics.

Requirements for the later decision engine (Phase 6), from these gaps:

- G1. Captions on or off, and their style, as a decision the model can return for a cut.
- G2. The look and place of each headline and overlay (preset, slot) as model decisions, not only SOCIA's pick
  from the role.
- G3. The end card's look as a model decision.
- G4. Graphics as a model decision: none, some or many, and which kind.
- G5. Animation as its own property, separate from graphics: graphics that do not move, captions that do not
  animate, text that appears without an entrance. Static graphics need a static kind in the engine first.
- G6. Typography (font, weight, size, box) for captions, lines and the end card, each separately.
- G7. Capitalisation per element (captions, lines, end card) as a decision, and a preset that keeps the person's
  case when they asked for it.
- G8. Key-word highlighting on or off as a decision the model can return, separate from the caption style's own
  word marking. Today the model only suggests words; `pickEmphasis` adds numbers and names whatever it returns, and
  the caption style decides whether and how any of them are drawn (see above).

### Model evaluation cases

Status: prepared, NOT run. No model call has been made with these cases. Until they have been run and the results
recorded here, nobody may claim that natural-language instructions about these properties work (Noah, 2026-11-30:
"Do not claim that natural-language instructions work correctly until actual model execution has demonstrated it").

The cases: `lib/studioClips/evals/creativeProperties.cases.ts`, 38 of them. Noah's five ("No text, captions
please", "No text apart from the price", "I hate all caps", "Lots of graphics but no animations", "No captions"),
the 28 phrasings that broke the detectors across three reviews ("I hate all caps" is among them and is run once),
and five plain positives. Each case is the person's words, verbatim, and for each of the nine properties: whether
the words are about it, `expected` and `mustNot` statements checked by code against the cut model's structured
output (`text[]` roles, words and times against the segment order, `endCard`, `emphasis[]`, `notes`), or against
the cut made from it (`highlight-key-words` is scored on the words a new cut would colour: `shownKeyWords` runs the
answer through `shaped` and the new cut's Clean look), and
`notExpressible` with the reason from the table above where the output cannot say it. Captions, graphics,
animations and typography are never scored; capitalisation and highlighting are scored only on the part the output
carries. Where a reading had to be chosen (is the end card "text"? which is "the first clip"?), the case says so
in `reading`, for Noah to confirm.

Every case uses the same fixture (`lib/studioClips/evals/creativeProperties.ts`): three clips (the owner talking
with a price in his words, the pizza out of the oven, the shop sign), a pizza shop in Nashville, and SOCIA's guide
with account style lines written to tempt a misreading (all caps, a text box, a price on screen). Some cases add
settings the person chose with a ready-made style, or SOCIA's fuller version of the prompt. No frames are sent.

The test that runs now, with no model: `lib/studioClips/evals/creativeProperties.test.ts`. Through the real cut
path (`opportunityEdl` with a stand-in client) it checks, for every case, that the text handed to the model has the
person's words verbatim under "The person's own words:" and none of SOCIA's guidance, its fuller version or a
style's lines there; that `BRIEF_CUT_RULES` is sent; that no case is answered by keeping the whole video; and that
every case marks all nine properties and scores nothing the model cannot express.

The runner: `scripts/evals/creative-properties.ts`. It builds each request with the brief cut's own functions
(`partsForModel` through `briefText`, `opportunityFromBrief`, the editing style) and sends it with `opportunityEdl`,
which adds `BRIEF_CUT_RULES` and the cut prompt and picks the model with `modelFor("studio_edl")`, as
`buildFromBrief` does. It scores each answer, prints a table and writes the answers and scores to a JSON file.
It costs one model call per case (38 for all), on the key in `ANTHROPIC_API_KEY`, and needs Noah's approval to
spend the credits. It is not imported by any test and vitest excludes `scripts/evals/`.

```
# prints the case count, the call count and the model, then stops
ANTHROPIC_API_KEY=... npx tsx scripts/evals/creative-properties.ts --run-model --out docs/editor/evals/creative-properties-<date>.json
# makes the calls
ANTHROPIC_API_KEY=... npx tsx scripts/evals/creative-properties.ts --run-model --yes --out docs/editor/evals/creative-properties-<date>.json
# some cases only
... --run-model --yes --only no-text,noah-i-hate-all-caps --out <path>
```

Without `--run-model`, or without the key, or without `--out`, it stops before loading the model client. Without
`--yes` it only prints what it would spend. The model is whatever `ANTHROPIC_MODEL_STUDIO_EDL` (else
`ANTHROPIC_MODEL_FAST`) is set to where it runs; the result file records it. Three differences from a cut in the app:
no frames, no second call for a cut that came back too short, and no second call for an answer cut off at its limit.

Since P25 (2026-12-01) it runs under the spending guard it shares with the knowledge influence runner, and resumes:
`--estimate` measures every request with no key and no call; `--budget` (default $10) counts what the shared ledger
and its journal already hold and stops before a call that could pass it; each call is sent once, never retried;
every request, response, usage and cost goes to a journal beside the results as it returns, so a run started again
with the same `--out` never sends an answered call twice; `--rerun <id>` sends a failed or cut-off case again. Without
`--only` the cases run Noah's five first, then the five positives, then the 28. Details, the measured cost and the
proposed order for the approved $10: `docs/editing-knowledge/EVALUATIONS.md`.

Results: none yet. When it is run, record here the date, the model, the result file and the pass count per
property, and read the failures and the notes of every case, not only the table.

## 12. Key-word highlighting: decisions

Decided by Noah on 2026-12-01, after the inventory in [KEY_WORD_INVENTORY.md](KEY_WORD_INVENTORY.md). He accepted
the inventory as complete for its current purpose: no further review cycle of it, and no broad project to replace
keyword rules. Recorded, not
built: no code changes with this section, and default captions on main still colour a key word automatically, as
they did before PR #439. Building it is its own task and waits behind the Phase 2 work.

"The objective is not to remove keyword highlighting as a creative capability. The objective is to prevent
unnecessary automatic styling."

Requirements:

- K1. Default captions use clean white typography with no automatic coloured key word.
- K2. The Script style's gold word is an intentional part of that style.
- K3. The motion caption styles keep their intentional highlighting and animations.
- K4. Explicitly selecting a theme that includes highlighting counts as selecting a preset with highlighting.
- K5. Confirmed customer Editing DNA may turn highlighting on automatically.
- K6. Reference-based editing may reproduce highlighting when it suits the requested reference.
- K7. Explicit customer instructions override ordinary style preferences.
- K8. Existing saved projects keep their original appearance.
- K9. The "Bold key words" control is off by default. It is on only through an explicit selection, a selected
  preset or a confirmed saved preference.
- K10. An untouched system default is not an intentional customer selection. A setting that merely shows as
  selected because the system put it there is never read as evidence of what the customer prefers.

K10 is the same rule as R1 applied to settings: what SOCIA chose is SOCIA's, whoever's screen it sits on. PR #441
applied it to directions and suggested settings (`directionOwners`, `quickEditBrief`); it now holds for
highlighting too.

Not decided here, left for the task that builds this: how the highlight switch reads when a style colours a word
anyway, whether numbers and names are still coloured when the switch is on, whether the AI Clipper follows the same
rule, and the other open questions at the end of the inventory.

## 13. Instruction scope (a Phase 6 requirement)

Added by Noah on 2026-12-01. A requirement on the future creative decision engine, not something to build now.

From a customer's instruction SOCIA must eventually understand:

- S1. Which property they want changed.
- S2. Which operation they want performed.
- S3. Which clip, layer, section or element is affected.
- S4. When the instruction applies.
- S5. Whether it applies to the whole video or to a part.
- S6. Its exceptions and exclusions.
- S7. Which existing properties must stay as they are.

Today nothing represents scope. A request about a part is either read by the editing model from the person's words,
with no structured place to put the answer, or caught by a rule that applies it to the whole video. The known case
on main: the settings suggester turns "no captions in the intro" into captions off for the whole video
(`recommend()` in `lib/studioClips/creative.ts`; listed in the inventory under the known rules).

Future evaluation cases. They are kept as cases for the engine, to be run against a model when one can express
scope. No keyword detector is to be written for any of them:

| The customer says | Must hold |
|---|---|
| "No captions in the intro" | Captions stay on after the intro |
| "Use hard cuts during the montage" | Transitions outside the montage are not necessarily changed |
| "Highlight only the price" | No highlighting on unrelated words |
| "Cut every pause except the dramatic pause at the end" | The final pause stays |

They join the cases of section 11 as requirements. They are not in the runnable set there
(`lib/studioClips/evals/`), because the model's output has no field for a time range or an exception yet, so a run
could not score them.

Recorded on 2026-12-01, interim behaviour of the editing knowledge integration (PR #445), not built into any
detector. Noah: "unrelated typed instructions may weaken deterministic enforcement of saved highlighting preferences
because the editing model is responsible for interpreting instruction scope." With EDITING_KNOWLEDGE on, a brand's
saved "no highlighted key words" is enforced by the engine only when the brief has no text the person typed or
accepted; with any such text it is stated to the editing model, which decides (`keyWordsRule` in
`lib/editingKnowledge/personalize.ts`), so a typed instruction about the pacing also moves it from enforced to
model-interpreted. For this to stop being true, Phase 6 must know which property an instruction is about (S1), so a
saved preference for a property the instruction does not touch stays enforced.

## 14. Structured creative instructions (a Phase 6 requirement)

Added by Noah on 2026-12-01. An architectural requirement, not a request to implement Phase 6.

Phase 6 should support structured instructions, with properties such as these (his list; the meanings beside them
are SOCIA's reading, and the list is not closed):

| Property | Meaning |
|---|---|
| Target | The property or element it is about (section 11's properties, a clip, a layer) |
| Operation | What to do to it: add, remove, change, keep |
| Value | What to set it to, when the operation has one |
| Scope | The whole video or a part (S3, S5) |
| Time range | When it applies (S4) |
| Exceptions | What it leaves out (S6) |
| Priority | Its place in the order of R16 |
| Source | Who it came from: the customer's words, a control they set, a preset, Editing DNA, a reference, SOCIA |
| Confidence | How sure the reading is; a weak reading is said as weak (R4) |
| Execution capability | Whether the editor can do it, in full, in part or not at all (R17) |

How this meets what is already here: the source and the priority are sections 2 and 6; the capability is the map
Phase 2 builds; "which properties must stay as they are" (S7) is the absence of an instruction about them, which is
why section 11 says a request about one property says nothing about the others. The natural-language reading that
produces these instructions belongs to the editing model; the engine executes the structured result; controls the
customer sets are structured from the start and are enforced as they are.

What exists on main today towards it: the four parts of a brief keep the source
(`lib/studioClips/briefParts.ts`); the knowledge library has the types for a package whose items carry rank, evidence
and capability (`lib/editingKnowledge/types.ts`), with its storage, capability map and seed. Nothing on main builds
such a package yet (that is PR #444, open), and nothing carries scope, time range or exceptions.

## 15. Text background and shadow are separate

Decided by Noah on 2026-12-01, in his words:

- "The transparent text background with a soft shadow is approved as a readability default."
- "However, an explicit request for no shadow must remove the shadow independently of the background."

Where the editor stands on main. The two are not separate settings yet. The shadow is one option of the Text
background control: Soft shadow (no box, with the shadow), None (no box, no shadow), Outline, and three boxes
(`components/studio/ClipBuilder.tsx`). What a box does to the shadow depends on the kind of line. An ordinary text
line drawn with an outline or a shadow takes the box in their place, and a label keeps its own box
(`presetInStyle`, `lib/textPresets.ts`). A live-type line in a new cut loses the
shadow under None or the light box and keeps it under the dark and brand-colour boxes, and a stored cut's
live-type lines always keep it (`liveTypeLook`, `lib/studioClips/liveType.ts`). For captions, Caption edge has Soft
shadow, Outline and None; it is not offered while the caption box is on, and a caption in its box draws no shadow
(`captionEdgeChoice`, `captionEdgeDrawn`, `lib/studioClips/style.ts`). So there is no one setting that removes the
shadow in every case, and nothing stores "no shadow" as a choice of its own that holds when the background changes.

What is not built: a request for no shadow in the person's words reaching those settings is the editing model's
reading (section 11). In stored brand knowledge the shared style schema already has a shadow property beside the
background (`typography.shadow` and `typography.background`, `lib/editingKnowledge/style.ts`); applying it to a cut
belongs to the editor integration, which is not on main yet (PR #445, open).

## 16. Building first, evaluating at the end (2026-12-01)

Decided by Noah on 2026-12-01, in his words. The numbering is his.

**The strategy.** "We are changing the implementation and testing strategy. Proceed with Phase 3 implementation. We
will conduct comprehensive live model evaluations, production testing and rendered video quality evaluations after
all eight phases are implemented." "Phase 2's outstanding live acceptance requirements are deferred, not considered
passed."

**1. One style system.** "Preserve existing customer behavior until a customer confirms their new Personal Editing
DNA profile." "Once confirmed, use the new Personal Editing DNA system as the authoritative source of personal
editing preferences." "Do not maintain two competing style decision systems for the same editing request." "Do not
silently combine conflicting preferences." "Preserve backward compatibility for existing customers and projects."
"Document how existing observed preferences migrate into the new system." "Competitive recommendations must not
silently override confirmed personal preferences."

**2. Style discovery.** "Build upon the existing style discovery functionality rather than rebuilding it." It is to
gain: "Asynchronous background analysis. Actual progress reporting. Representative video sampling. Per-video
evidence. Structured editing observations. Confidence tracking. Content-format-specific preferences. Customer
confirmation and correction. Incremental analysis and caching."

**3. Media access.** "Use actual Instagram video footage when authorized and available. For TikTok, Facebook and
YouTube, use uploaded reference videos when actual audiovisual content cannot be retrieved through authorized
methods. Clearly distinguish metadata analysis from actual audiovisual analysis. Never fabricate editing
observations."

**4. Editor capabilities.** "For capabilities the current editor cannot execute, store the knowledge and mark the
capability as unsupported." "Maintain a consolidated editor capability backlog", with his ten items. "These
limitations must be addressed in the appropriate implementation phases before final acceptance of the complete
editor. Do not lose track of them simply because testing is deferred." The backlog is
`docs/editing-knowledge/EDITOR-CAPABILITY-BACKLOG.md`.

**5. Cost.** "Do not introduce a new customer credit charge yet. First build the analysis pipeline with proper cost
instrumentation." "Do not assume that deeper analysis will remain free permanently. We will determine customer
pricing after measuring actual costs."

**6. Testing through development.** Continue: "Automated unit tests. Integration tests. Database tests. Security and
authorization tests. Cross-account isolation tests. Regression tests. Independent code reviews. Build verification.
Local deterministic functionality tests." Defer to the final stage: "Paid live model evaluation campaigns.
Production account activation. Real customer footage evaluation. Comprehensive rendered video comparisons. Editing
quality benchmarks. Cross-brand personalization comparisons. Full end-to-end production acceptance." "If a later
phase depends on an earlier capability that cannot be adequately verified without a live test, report that
dependency and request approval for the smallest necessary test. Do not mark untested functionality as verified."

**7. The final evaluation.** "Preserve every deferred acceptance requirement from Phases 1 through 8." "Maintain a
centralized acceptance tracker", with his ten columns. It is `docs/editing-knowledge/ACCEPTANCE-TRACKER.md`.
"Keybits and Salvo's Pizza remain the designated real-world test businesses on separate SOCIA accounts."

**8. Production safety.** "Keep unfinished editing intelligence disabled for customers. Do not globally enable the
knowledge system. Do not modify existing customer preferences without approval. Do not create or replace my
Anthropic API key. The unresolved API funding issue can remain deferred until paid testing becomes necessary."

**9.** "Do not confuse implementation completion with final product acceptance."

What this changes in the roadmap of section 8. The phases keep their order and content. What changes is when each is
accepted: a phase is now built and covered by automated tests and independent review, its live, production and
rendered checks are written into the tracker as deferred, and the next phase may start. The complete roadmap, in Noah's words of 2026-12-01: "1. Editing Engine Fundamentals. 2. Knowledge Architecture.
3. Personal Editing DNA. 4. Professional Editing Mastery. 5. Competitive Editing Intelligence. 6. Unified Creative
Decision Engine. 7. Continuous Learning. 8. Evaluation and Optimization." Phase 8 is where the deferred checks are
run; its fourteen areas are quoted in `docs/editing-knowledge/ACCEPTANCE-TRACKER.md`. "I will provide the detailed
Phase 8 implementation brief when we reach that phase."

Added by Noah later on 2026-12-01, in his words:

- "The representative sampling strategy is approved, including limiting high-performing videos to approximately
  one-third of the sample."
- "Make sure customers can manually identify their preferred content formats and provide reference videos."
- "Confirmed content formats should take priority, but SOCIA should eventually be capable of suggesting formats
  based on actual audiovisual evidence for customer approval."
- "Do not permanently classify videos using unsupported assumptions."
- "Keep the Help Me Make a Video redesign as a separate workstream so it does not interfere with the personalized
  video editor architecture."

How the code holds the format decisions today. Which kinds of video a brand makes is the customer's to say: SOCIA's
read proposes kinds and the person keeps, renames or drops them. Which kind one video is records who said so.
`observed` is SOCIA's read: a suggestion, replaced by a newer read and withdrawn when the read no longer names it.
`customer` is a kind the customer set on that video. Listing a video for study never replaces it and cannot write
one (`lib/editingDna/store.ts` `listVideoForStudy` refuses to). The whole-row save (`saveVideo`) is not protected
in that way yet: it writes whatever kind and marks it is given. Nothing in the product calls either, and the write
that only the customer's action can make is owed with the routes, before any screen sets a kind. `unknown` is every
other video. The person keeping a kind is not taken as confirming which videos are of it, so no video's kind is
made the customer's on an assumption (`lib/editingDna/formats.ts`). Setting a kind on a video, approving a
suggestion and adding a reference video from a screen are not built yet.

One correction to what was put to Noah before this decision. He approved "the narrow improvement allowing end cards
to inherit the video's selected font where appropriate". That was already built: since PR #439 a card in the look
every new cut gets takes the video's font, case and text edge (`lib/studioClips/endCardLook.ts`). The capability
map still described the card as it was before; it is corrected in the same change as this section
(`lib/editingKnowledge/capabilities.ts`, `end_card_style`). Nothing further was built for it.

## 17. The decision record

Roadmap item 6a. The one description of the record; the code is `lib/creativeDecision/types.ts` (the type and its
schema) and `lib/creativeDecision/record.ts` (building and reading one). A cut carries it as `Edl.decision`
(`lib/studioClips/types.ts`), inside the cut's JSON in `studio_builds.edl`, so it needs no column and no SQL.

**What it holds** (`CutDecision`, version 1):

| Field | What it says |
|---|---|
| `version` | 1. A record of any other version reads as nothing |
| `madeBy` | `separate_readers`: made by today's code, where no one step decides, so the record is partial and says where. `decision_step`: made by the one decision step of section 8, Phase 6 |
| `inputs` | For each of instruction (the person's words and chosen settings), guidance (SOCIA's), footage, brand, the three libraries, objective, platform and capabilities: present with a count, absent (count 0), not read, or unknown. A count is never given for an input that was not read, so not read is never shown as zero. The unit is items of the editing context package, parts of the brief, or clips. `notRead` says why, where it is known: `off` (editing knowledge off for the brand), `timed_out` (retrieval took longer than the cut waits) or `failed` |
| `classification` | The classification that governs the cut (`edit_style`, `house_genre` or `content_format`), its value and its reader (`pick_style`, `model_genre`, `decision_step`, `person`); for `pick_style`, what it rested on (asked, footage, niche, default) |
| `otherClassifications` | What any other reader said of the same cut. Today the model's genre beside `pickStyle`'s style (R5) |
| `direction` | A creative direction as ids (`lib/studioClips/editDirection.ts`) and who chose it; null where none was recorded |
| `properties` | One entry for each decided property: its `path` in the style schema or a named execution step (`captions.edge`); the value chosen (`{ avoid }` where a rejection decided it); its source with provenance and rank on the ladder of `lib/editingKnowledge/conflicts.ts`; the rule that decided it; every source that said something else, with its rank, value and why it lost (`editor_cannot`, `rejected`, `lower_rank`, `same_rank_order`, or `unknown` where the record cannot say). Why is read from the ranks: a stronger source lost to a rejection, a weaker one to the stronger winner; only for a source at the winner's own rank, in a decision where a rejection struck something, is the decision's sentence read, and where its marks do not line up the answer is `unknown`; what the editor did with it; and SOCIA's own notes on it |
| `unsupported` | What was asked that the editor cannot do: the path, the capability it lacks, why (`editor_cannot`, `scope`, `no_field`) and who asked, by rank |
| `cost` | Model calls, tokens in and out, milliseconds. Each is absent until measured (roadmap 8c), never zero in its place. Where it is filled: `docs/editing-knowledge/EVALUATIONS.md`, "Cost and time on the record" |
| `editorRules` | The editor rules that applied to the cut, each with its provenance, why it applied and the finished cut's check against it. Only on a record the decision step wrote with a package read; absent on every other (section 18, "Editor rules on the record") |
| `plan` | The technique plan: the professional techniques chosen for this cut, each with its support level and fate, what was not chosen and why, and after the cut each planned technique's check. Ids, enums and counts only. Only on a record the decision step wrote with staged knowledge released (both switches on); absent on every other (section 19) |
| `truncated` | Present only where the record had to be cut down to fit its size limit (below) |

What the editor did with a decision (`execution`): `applied`, only where `personalizeEdl` reports the change (with the
field, before and after) or reports that the cut already had the value; `guidance`, read by the model only;
`unsupported`; `not_applied`; `elsewhere` (the brand's length, held where the cut is shaped, only on a post SOCIA suggested; on a cut
made from a brief it is `guidance`, and where the caller does not say which kind of cut it is, `not_recorded`); `omitted`, left out of what the
model read by the package's size limit (`pkg.budget.omitted`) or the knowledge block's (`contextBlock.ts` `omitted`:
the winning entry's own line and, where there were losers, the decision's line); `not_recorded`, where
`personalizeEdl` ran and said nothing of the path (it passes over `typography.outline`). Each skip sentence
`personalizeEdl` can write is sorted into one of these in `SKIP_SENTENCES`; `record.test.ts` reads them from
`personalize.ts` and fails on one that is not sorted. A sentence nobody sorted reads as `not_recorded`.

**What is never stored.**

- No words of the request: not the person's instruction or chosen settings, not SOCIA's fuller version or its
  guidance, not a transcript, the footage description, a reference's breakdown or the objective. Each input is
  counted, never quoted.
- No free text from a style value. Which strings are free text is read from the style schema itself
  (`lib/editingKnowledge/style.ts`), at any depth and in lists: every string that is not an enumerated word, a literal
  or a string held to a pattern (a hex colour). In the winner's value, every loser's value and inside `{ avoid }`, such
  a string is replaced by `{ text: true, chars: n }`. Enumerated words, numbers, booleans, hex colours and the
  editor's ids stay. A leaf added to the schema later is covered the day it is added.
- A cut's key words, which are said in its footage: the record holds how many (`{ keyWords: n }`); the words stay in
  the cut's `emphasis`. Any other editor value that is not a short id-like word is replaced as above.
- A source in words that is not one of SOCIA's own: `provenance.source` is kept only where it is a fixed source
  (`FIXED_SOURCES`: `DECISION_SOURCE` of `lib/editingDna/answers.ts`, the request, brand and platform sources of
  `retrieve.ts`, the saved and read styles of `existingStyle.ts`) or one built from ids and fixed words (a capability,
  a reference's source kind, a pattern's key, a `brand_detail` field). Any other becomes `source not kept`; a library
  entry is still found by its `entryId`.
- The `why` sentence of `conflicts.ts`, which names entries. What it adds, why each loser lost, is kept as `lost`.

`record.test.ts` places a marker at every free-text leaf the schema has, as a preference's, a technique's and a
reference's value, as a rejected value and in a source, and through real retrieval in a preference, a rejection and a
competitor's characteristics, and checks that no marker is in the record.

**Bounds.** Each value (`value`, a loser's `value`, `applied.from`, `applied.to`) is at most 2,000 characters of JSON;
a larger one is stored as `{ tooLarge: true }`. At most 200 properties, 50 losers a property, 10 notes of 600
characters, 50 unsupported asks with 20 askers each, 5 other classifications, 20 direction settings, 60 editor rules,
10 plan items (10 members and 10 rules each) and 60 unchosen techniques listed (all counted). A whole record is
at most 200,000 characters: `decisionRecordFrom` cuts a larger one down (losers first, then properties from the end)
and marks it `truncated`, and `readDecision` measures a stored record before it parses it, stopping as soon as the
limit is passed, and reads a larger one as nothing.

**Versioning.** `readDecision(raw)` returns the record, or null for a cut with none (every cut made before it was
written), one over the size limit, a malformed one or one of another version. It never throws, and a cut without the
field reads exactly as before. Inside version 1 the lists of words are open: an execution, a reason a loser lost, a
reader, a scheme, an unsupported reason, a unit, an input status or a not-read reason this code does not know reads as
`unknown`, and the rest of the record is read. A count that does not fit its status reads as unknown. A change that a
reader of version 1 would misread is version 2, with its own reader.

**Who writes it and who reads it.** The cut functions write it (section 18 says which, and which two carry none):
`buildFromBrief`, `buildOpportunity`, `regenerateBuild` and `wholeFromBrief` in `lib/studioClips/server.ts`, and
`saveBuildEdl` carries it through a person's save and never takes one from the browser. Its builders never throw: a
value out of range is read tolerantly (an unknown word as `unknown`, a version that is not a whole number left out, a
string over its length cut), a record that still does not parse is null, and every call site is guarded besides, so a
cut with no record is saved exactly as it would have been, with one log line that carries nothing of the cut. `decisionRecordFrom` builds the
record today's code can give from the package, the knowledge block's omissions, what `personalizeEdl` did and which
reader classified. The record is data about the cut: no screen shows it and no step reads it yet. The learning work
(roadmap 7a) joins it to post results by `properties[].path`; the evaluation work (8b, 8c) asserts on it and fills
`cost`. Both import `lib/creativeDecision/types.ts`, whose imports reach no server code
(`lib/creativeDecision/boundary.test.ts`).

## 18. The decision step as built

Roadmap items 6b to 6e. The one description of the step; the code is `lib/creativeDecision/decide.ts` (the step) and
`lib/creativeDecision/answer.ts` (what it takes from the model's answer).

**The record on every saved cut.** `buildFromBrief` and `buildOpportunity` write `Edl.decision` just before the insert,
from what they did (`personalized()` now returns what `personalizeEdl` changed and skipped). `saveBuildEdl` carries the
stored record through a person's save, like `voiceAuto`, and never takes one from the browser. A cut made again
(`regenerateBuild`) gets a record of what happened there: no library read, nothing personalised again, the earlier
record's classification where the style was kept (none where the earlier cut had no record), the person's where they
chose another style. The whole video finished as asked (`wholeFromBrief`) gets a record of the style's reader, with no
model and no library read. The two cuts a person makes by hand in the editor (`manualBuild`, `clipBuild`) carry none:
no reader decided anything there. On a cut from a brief the brand's confirmed length reads as guidance (the model read it),
because a brief cut is never held to it; the record works that out itself (section 17, `madeFrom`). Both build paths
pass the knowledge block's own omissions (`block`) and, where no package came, why: `off`, `timed_out` or `failed`
(`knowledgeForCut`'s `onNull`); a package read with nothing to show passes no reason.

**Where the reading of the person's words is asked for.** Inside the cut's own answer (the `decision` field), except
with `STUDIO_CRAFT` on as well: there it is sent in a small call of its own beside the cut, at the same time, with the
same rules and schema (`analysis.ts` `decisionApart`, `readDecision`; task `studio_decision`, Sonnet at low effort,
about one cent on the founder ad brief). The API compiles an answer's schema into a grammar with a size limit, and the
director's and the craft guide's fields alone sit right at it: measured 2026-12-20 with small probes, one more field
of any type went over, and the founder ad failed in production with "The compiled grammar is too large". If that call
fails the cut carries no `decision` field and the step reads the words with its own readers, as for any answer without
it. Noah chose the separate call over leaving the reading out (2026-12-20). `lib/studioClips/decisionApart.test.ts`
holds every switch combination to the largest answer that compiled.

**The switch.** A cut uses the step only when `CREATIVE_DECISION_ENGINE` is exactly `1` on the server AND the editing
knowledge rollout is on for the brand's owner: `decisionStepFor` in `lib/editingKnowledge/cut.ts` asks the same function
the package does (`editingKnowledgeFor` in `flag.ts`: `EDITING_KNOWLEDGE=1` and the owner on
`public.editing_knowledge_accounts`), read at the moment of use, no cache, no second list. So it can be on for the two
test accounts alone. With the setting anything but `1` nothing is read for it, not even the list. The check and
retrieval share one wait of 1.5 s (retrieval gets what the check left): slow or failing, the step is off for that cut
and the cut proceeds. If `decideCut` throws once the model has answered, the answer is shaped by the switch-off path and
the record (`madeBy: "separate_readers"`, pickStyle's classification) carries a `decision_step` entry saying the step
failed. If `executeDecided` throws, the cut was already shaped in the step's classification and personalised: the record
(`madeBy: "decision_step"`, that classification) says so, with nothing of the asks done and the `decision_step` failure
entry. Either way the record's classification is the one the cut carries (`editStyle`), and a cut is never lost to the
step. Set nowhere.

What the parity tests prove, and what rests on the code. `lib/studioClips/cutKnowledgeOn.parity.test.ts` proves, for one
fixture, that with editing knowledge on for a listed account and the setting off the model is sent main's params byte
for byte, its expected file written by running the same test in a worktree of main: Brand A's four confirmed
preferences, eight competitors' references, the lessons and the playbook set, a cut from a brief and a suggested post,
and a cut from a 2,000-character brief whose references the package's budget all removes (the case that failed with the
block change before it was put behind the step). The flag-off snapshot and the parity test of the model call prove the
same with editing knowledge off. For other inputs it rests on the code's structure: every change of this workstream to
what is sent is behind `decisionStepFor` (the request's new fields, the block's `namesBudgetCuts`, the answer's field,
the moved lessons and playbook, the style line) and none runs with it off. Off, a cut's model prompt, its number of model calls and the saved cut are what they were,
apart from the record: `lib/studioClips/decisionRecord.snapshot.test.ts` proves every row of the pinned flag-off
snapshot is the row before plus `edl.decision`, and the parity and key-word identity tests are unchanged.

**Decided in software.** Which style system governs the personal side (`lib/editingDna/cutAuthority.ts`, as before);
the footage measured (speech with retakes left out: `styleForFootage` with no words and no business type); whose words
may name a style (typed words only, R1); the order the one classification is taken in: a style the person chose by a
control, the person's typed words as the model read them, the footage measured as talk, the model's genre (its reading
of the frames), then the plain default (food and process), never the business type (R9); whether the model's genre
shapes the cut (`applyHouseStyle` runs on it only where it agrees with that classification or names a shape such as a
one-take skit and no style); the direction (the decided style's joins, speech and text, `EDIT_STYLES`); the length named
in the person's words or settings (`askedSeconds`); the rank of each property (`resolveConflicts`, the one ladder; the
person's words are rank 2, "explicit instruction for this project"); what the editor can execute.

**Taken from the model's answer.** The cut's one `studio_edl` call gains an optional field, sent only with the switch
on and only for a cut from a brief whose brief holds the person's words or settings: `decision: { style, asks[] }`.
`style` is the editing style the person's own words name (`process`, `talking`, `demo`, `energetic`, `calm`) or `none`;
each ask is `{ target, operation, scope, quote, fromSec?, toSec?, amount?, words? }`, with `target` one of captions, key_words,
graphics, headline, overlays, end_card, animation, typography, capitalisation, pace, transitions, length, other;
`operation` add, remove, change or keep; `scope` whole, range or element; `quote` the exact words of the person's that
ask for it. The model is told to read it from the person's own words only. The software does not trust that alone: an
ask is followed only when it is grounded, that is when its quote is found in the person's own typed words (the brief's
`prompt` only: never SOCIA's fuller version or guidance, the settings they chose, a transcript, a reference or the
playbook), compared after case, spacing and punctuation only, as whole words (`groundedIn`). This checks the model's
own citation; it is not a list of words. An ask with no quote, a paraphrase, or a quote from anywhere else changes
nothing in the cut and is recorded as `instruction.not_grounded`, with no source (it is not the person's instruction)
and the quote's length, never its words. A quote must also hold at least two words of the typed prompt: one word grounds
nothing (Rule B). A grounded quote proves the words are the person's, not that they ask for this; so what a grounded
ask may do is limited to what main already lets the model's reading do (below). Asks that do not parse are dropped and counted (`instruction.malformed`). A
style is taken only where the person typed words. Absent or malformed, each
part reads as not said (`readAnswer`), and today's readers decide it: pickStyle's style and the genre acted on as before
when the field is missing (so in that fallback the business type can decide the style, as it does today, and the record
says `pick_style` with its basis, `niche` included), the typed-word reading of pickStyle for the style alone when only the style is missing, and
today's key-words rule. No call is added, and no customer credit is charged. With both switches on (branch
`ws-exec`) each ask may also carry `set`: the look values the person's words name, as the editor's own ids (a caption
style, top/middle/bottom, a box on or off, a font, a dark or light text box or none, a shadow, a corner); the schema
(`DECISION_ANSWER_SCHEMA_LOOK`) and one added rule line (`DECISION_LOOK_RULES`) are sent only there, so the step-on,
staged-off request is byte for byte what it was (`cutKnowledgeOn.parity.test.ts`).

**What is done with the asks (6e): never more than main.** What decides each property on main today, for a new cut on
the server, and what a grounded ask may do with the step on:

| Property | What decides it on main | With the step on, a grounded ask |
|---|---|---|
| Captions on or off, whole video | The speech in the cut (`validateEdl` turns captions on when words are spoken; a reference with captions); afterwards only the editor's captions control. The model's answer has no field for it and no server reader reads the person's words for it | Changes nothing: recorded `not_applied` (Rule B) |
| Captions in part of the video | Nothing: no field | Recorded `unsupported`, `scope` |
| Key words on, or which words | The model's own marks (`emphasis[]` in its answer), through `pickEmphasis`, which adds numbers and names; a brand's stored "none" applied by `personalizeEdl` where `keyWordsRule` says `enforced` (no words of the person's in the brief), told to the model where it says `stated` | `add`: the cut's marks as they are (the switch-off path's) plus the words named. `change` ("only these"): what main computes had the model marked only the words named (`pickEmphasis`: those words, and the numbers and names main always adds). Over a stored preference (from the libraries, the brand's saved settings, or a rejection) only where `keyWordsRule` says `stated` (Rule A) |
| Key words off | The editor's highlight switch; a stored "none" with `keyWordsRule` `enforced`. The model cannot (numbers and names are added whatever it returns) | Changes nothing: recorded `not_applied` (Rule B); a stored "none" is acted on by main's rule, as main calls it |
| Key words in a time range | Nothing: marks are words, matched wherever said | Changes only marks said inside the range and nowhere else; every mark said outside it stays as the switch-off path has it. `add` adds the named words said only inside; `change` keeps inside only the named words and the numbers and names main always adds. A word said on both sides is left as it was. A range wholly past the end is `unsupported`, one past the end is held to it; taking marks off in a range changes nothing |
| Graphics none | The editor's graphics control (off for a new cut); no model field | Records that the cut has none (a new cut never has graphics) |
| Graphics some or many | The graphics control, or a style the person chose (in the browser) | Recorded `unsupported`, `no_field` |
| Caption style, place and box; font; text background; shadow (whole video) | The editor's Style tab controls, on any cut; a confirmed preference through `personalizeEdl`'s rules | Only with both switches on (the decision step and staged release, branch `ws-exec`): an ask whose target names the field and which carries the value (`answer.ts` `set`, the editor's own ids and words only) is decided on the ladder (`decide.ts` `askAt`: the person's words at rank 2 against the package's sources for the path) and, where it wins, applied by `personalizeEdl`'s existing rule at the instruction's rank (its `asks` option). Over a confirmed preference: the ladder's order, as the Style tab overrides a saved style on any cut. Not over a look the person chose (a reference, a ready-made style): `not_applied`. Another target than the field's: `not_applied`. Part of the video or one element: `unsupported`, `scope`. With either switch off, `set` is never asked for or read |
| (any look value above) | | Grounded only where the quote names both the setting and the value in the editor's own names (`LOOK_NAMES`: the labels the editor shows for each caption style, font, caption position, "Box behind captions", the text backgrounds "Dark box", "Light box", "Soft shadow", and each setting's own name, derived from those option definitions), and only for an ask to `change` or `add`. Otherwise nothing is set and the record has `instruction.not_grounded`, with no source and the reason. This checks the model's claim against the person's text with the editor's own names; it is not a reader of intent: the model still does the reading, and software only refuses a value the person's words do not contain. A value the editor calls "None" (a box or a shadow turned off) has no name to ground and is never set this way |
| Text in a corner | Nothing: the editor has no free position | Recorded `unsupported`, `editor_cannot`, capability `text_free_position`; the person's ask the loser, `editor_cannot` |

Rule A, stored preferences: the person's own typed words for this video are this video's instruction and rank above a
brand's stored preference (confirmed, or a rejection), the owner's order; but a reading of them overrides one only where
the words themselves carry it, and nothing else does. For key words, that is where main's own rule lets the person's
words decide this cut (`keyWordsRule` as `knowledgeForCut` calls it). For a look value (the rows above, both switches
on), that is where the quote, already found in what they typed, names both the setting and the value in the editor's
own names for them (`decide.ts` `setGrounded`, below) and the ask is to change or add it. Otherwise the preference stands, the ask is not applied, the ladder's own
winner is recorded, and the note says: "Not applied: a stored preference of the brand decides this, and main's own rule
for this cut does not let the person's words override it." Rule B, nothing stored in the way: an ask is followed only if
its quote is grounded and holds at least two words of the typed prompt, and only for what main's model answer could
already set or, since branch `ws-exec` with both switches on, what main's controls can set for that field through a rule
`personalizeEdl` already has, and only on a field the ask is about (its target); never more; otherwise: "Not applied: on main the editing model's answer cannot set this on a new cut (only a control or
SOCIA's own rule does), so a reading of the person's words does not either." The key-words ladder is obeyed: where its
winner is not the person's ask, the ask is not applied and the record says why. For key words the trust left in the
model's reading is main's: a grounded ask does only what main's model could do with the same words in its own answer.
For the classification it is not: with the step on, the answer's `style` (the model's reading of the person's typed
words) decides `editStyle`, where main uses its own reader of those words (pickStyle). Whether the model reads them
rightly is what the paid, deferred evaluation cases test (`lib/studioClips/evals/creativeProperties.cases.ts` and the
decision cases in `lib/studioClips/evals/`), not this code.

Every other ask: captions or anything else over a part, and any ask about one element, is recorded in `unsupported`
with reason `scope`; typography, capitalisation and animation (G5 to G7) carrying no look value the editor has a rule
for, with reason `no_field` (capitals: the editor's case control has no rule; animation and per-element typography: no field); lines, the ending, pace,
transitions and length as done by the model's own answer (`elsewhere`). The step does not change who acts on a stored
"no key words" from the model's reading (the S1 rule of section 13 is not built: it would trust the model's reading of
what the person's words are about).

**What retrieval is given (6d).** With the switch on, both build paths give retrieval a footage summary (counts, and
each clip's subject from its card; never a word of a transcript), the counts, and each clip's role as far as the cut
knows one for: `alternative_take` for a repeated take. Every other clip's role is not known and it is given none; no
clip is said to be `unused` unless something decided it. The account's lessons (`learnedText`) and the niche playbook (`playbookText`) become
data items of the package with their provenance (`brand` and `competitive` parts), shown under the block's data heading;
they are no longer sent as free text beside the block, except one the block left out for length, which is still sent as
before. Inside the block each is shortened: retrieval quotes at most 600 characters of it, and the block's data line
sends 130 characters of that, or up to 420 where the block has room (`LINE_MAX.data`), where it was sent whole before;
the record says each moved, with its length (`input.lessons`, `input.playbook`). The footage section of the package is filled from what was read; the classification and execution sections say
why they are empty (retrieval classifies nothing; what the editor did is on the record). The block names a section as
"Nothing retrieved" only when nothing was; one whose items the package's budget removed is named as left out for length
(only on a cut the step makes: off, the block is main's, word for word). A package that was read with nothing to show is
recorded as read (counts of 0), not as not read; why none came (`off`, `timed_out`, `failed`) is the first reason given,
and a retrieval that answers after the time limit changes nothing. Retrieval's 1.5 second limit
stands: if the package does not arrive, the cut is made without it and the record says the libraries were not read.

**What the record says.** Off: `madeBy: "separate_readers"`, the classification by `pick_style` with its basis, the
model's genre in `otherClassifications`, the package's decisions and what personalisation did with them, no direction.
On: `madeBy: "decision_step"`; the classification with its reader (`person`, `decision_step`, `model_genre`, or
`pick_style` where the answer had no reading); every other reader's classification kept in `otherClassifications`; a
`classification.edit_style` entry saying which rule decided it; a `classification.house_genre` entry saying whether the
genre shaped the cut; the direction as ids; each ask as an entry with its source (rank 2, the person's words as the
model read them), its losers from the package, what the editor did, and an `unsupported` entry where it was not done;
the length asked, as guidance. No words: an ask's words are counted, never stored.

**Editor rules on the record.** Library 2 holds the rules SOCIA's editor already applies (the house style's rules for
every genre and its sports montage genre, the pacing rules, the energetic, calm and dissolve rules of the editing
styles, the speech edit, the cut check, and since Phase 4 the shot sound, the action sound, the punch-ins, the text
fit, the takes and the text safe zone) as techniques marked `reach: "editor_rule"` (`lib/editingKnowledge/types.ts`
`TECHNIQUE_REACHES`; 24 in the seed). Retrieval holds them apart as soon as the library is read: they are in the
package's `editorRules` only, never in its items, decisions, evidence, budget or the knowledge block, and they lend no
style value (`lib/editingKnowledge/seed/editorRulesReach.test.ts` shows every evaluation case's block, model request
and package are byte for byte what they were without them). With the step on, the record's `editorRules` lists the ones
that applied to the finished cut by its own classification (`lib/creativeDecision/editorRules.ts` `RULE_SCOPES`, ids
only: the cut's house genre, its editing style, whether the clips it uses have speech; `applies: "unknown"` where the
speech was never transcribed, or where a rule has no scope there), each with its library provenance and the result of
`checkTechnique` on the finished cut in that function's words: `met` (a line measured and met, none not met), `not_met`,
`measured_not_judged` (a line read a number no source lets it judge) or `not_checkable`, with how many lines were met,
not met and not checkable. A check its line counts do not back reads as `unknown`, never `met`. It is a record of what
the editor's own rules did; it changes no cut, and no line's words, no measured value and no text of the cut is kept.
With the step off, or with no package, the field is absent. One held-back rule (`cuts-on-the-beat`) is not in the seed:
beat alignment runs in the editor once music is added, so no classification of the cut says whether it applied.

**Not built.** The browser's readers (`recommend` in `lib/studioClips/creative.ts`, `directionFor` in the prompt panel)
and the brief route's `wholeAsk` run before the cut, as before, with the switch on or off; their output reaches the cut
as the settings the person chose. The pace and join words read in `finishCut` (`paceAsked`, `decideJoins`) are kept: they
recognise an explicit instruction in the person's own words (R7). A cut made again does not use the step. Where the classification came from the model's genre, the cut's notes carry no
style sentence (no new customer-facing text was added; the house-style note says what the genre did). The kind of
video scopes retrieval only and is not stored in the record. No time range for captions, no static graphics, no
per-element typography or case. Nothing here has been run against a model: the answer's field, its rules and every
reading in it are untested until a paid evaluation (docs/editing-knowledge/EVALUATIONS.md), and nobody may claim
that the step reads instructions correctly before then.

## 19. The technique plan and the guide

Roadmap items 6b and 6d meeting Phase 4. The one description of the plan and the guide; the code is
`lib/creativeDecision/plan.ts` (`planTechniques`, `guideLine`, `planAfterCut`), wired in `lib/studioClips/server.ts`
(`techniquePlanFor`, `plannedRecord`) on both build paths.

**Why.** Professional knowledge reached a cut only through the knowledge block's 2,000 characters: measured, a request
for music on a restaurant cut found 7 eligible techniques and the block kept 1 (`lib/editingKnowledge/seed/stagedReach.test.ts`).
The plan chooses, for this cut, a few techniques worth acting on, from what retrieval already found and ranked, and says
what becomes of each. It is targeted retrieval's last step, not a second retrieval: no other store, registry, ladder or
model call.

**Only with both switches on.** The decision step (`decisionStepFor`: `CREATIVE_DECISION_ENGINE` exactly `1` and the
account on the editing knowledge rollout) AND staged release (`EDITING_KNOWLEDGE_STAGED` exactly `1`). Only then does
the cut ask retrieval for the plan's candidates (`RetrieveInput.plan`; the package's `planning`), make the plan, send
the guide, let the editor set what the plan executes, and record the plan. With either off, none of this runs: what the
model is sent and what is saved are main's, byte for byte (`lib/studioClips/cutKnowledgeOn.parity.test.ts`, two cases
whose expected files were written by main's own code before this change: staged on with the step off, and the step on
with staged off; the pinned flag-off and switch-off files are unchanged; `cutKnowledge.wiring.test.ts`, "the technique
plan").

**What it reads.** The package (its `planning` candidates and its `decisions`, the ladder's result over every source:
the person's instruction, the brand's preferences and rejections, techniques, references), the cut's classification as
ids (the style a rule decided before the model's answer, `styleBeforeCut`, null where none; the request's content
format, none on a real cut today), the footage counted (whether anything is said in it), whether an objective was given,
and whether the person chose this cut's look. No words. The objective and the person's words act only through
retrieval's own order, which they order and never select by (R7). The edit style is recorded with the plan; no
technique field names an edit style, so nothing else is read from it.

**How it chooses, in this order.**

1. Retrieval's one order of techniques: structured fit first (named by the person, the request's format and platform, a
   category asked for), then the brand's industry, the words shared with the request, confidence, id. A combination
   stands at its first member's place, ahead of it. A technique retrieval scored nothing for is not planned
   (`no_score`).
2. Eligibility. A technique whose category needs speech (`spoken_hooks`, `captions`: SOCIA's captions are made from the
   transcript) is not eligible on footage measured with no speech and none unread (`not_eligible`, `no_speech`). A
   combination is taken whole or not at all: every member eligible and retrieval returned it as a group (else
   `missing_member`, or `not_eligible`, `no_member_selected`); a member that is not eligible for this footage or lost on
   the ladder takes the combination with it.
3. Conflicts, by the one ladder (`conflicts.ts`; no second one). A technique every style value of which lost on the
   ladder, to the person's instruction, a confirmed preference, a rejection or a source before it, is `lost_conflict`,
   with the winner's library and rank. One that lost some values is planned for what it still holds, and the record
   counts the paths it lost (`lostPaths`). Two techniques that name each other in `conflicts` are settled by the two
   terms the ladder uses: the stronger rank, then the earlier place in retrieval's order (the one tie-break: the same
   total order `resolveConflicts` breaks ties by); a stronger one later in the order takes the earlier one's place. A
   combination competes at its own rank, with its members' conflicts; its `memberConflicts` hold inside it. Only items
   that would be sent conflict: one kept on the record only displaces nothing.
4. Caps (`PLAN_LIMITS`, one place): one combination; three techniques besides it, at most two of one category (so a
   request for one category gets more than one of its techniques, and a broad one is not crowded by one kind); three
   more kept on the record only. A combination's members do not count toward the technique caps (`over_cap`,
   `over_category_cap`).

**Fates.** Each chosen item has its derived support level (`deriveSupport`, the capability map) and one fate:

| Fate | When | What happens |
|---|---|---|
| `execute` | Fully or partially executable; not a hypothesis; and it won a path of `EXECUTE_PATHS` on the ladder where (a) no preference, brand setting, rejection or instruction spoke, (b) the person said nothing at all for this video (no typed words, no fuller version of them they accepted, no chosen setting, no chosen look), and (c) the cut's model has no field for it | `personalizeEdl` sets that value through its existing rule, recorded at the technique's own rank. It is also in the guide, said as "the editor may set its supported setting where nothing else has" |
| `guide` | Any support level but not supported, with a directive | Given to the model as one line of the guide |
| `record_only` | Not supported, or no directive could be written; for a combination, its own support not supported or any member not supported | Never sent, never claimed; recorded with the capabilities it lacks |

**Why the person must have said nothing, path by path** (`EXECUTE_PATHS` in `plan.ts` is the one list). A technique fills
a gap; it never rewrites what the person, the brand or the model decided. The paths a technique may ever set are the
text and caption look: `typography.background`, `typography.shadow`, `typography.font`, `captions.style`,
`captions.placement`, `captions.background`. None of them has a reader of the person's words on the server: the model's
answer has no field for them (its schema: segments, text lines, key words, genre, ending; no style), and the decision
step's asks about typography, capitalisation or animation are recorded `no_field` and set nothing. Only a control sets
them (a ready-made style, a reference, the editor's Style tab; a chosen look blocks execution). So what typed words or
chosen settings ask of them cannot be known, and any words or settings for this video block execution of all of them.
It follows that the decision step's grounded asks, which exist only for typed words, never meet an executed technique,
in any order of events, and a step whose answer fails changes nothing here. The key words (`captions.highlight`) are
never executed: the model's answer always carries them (a required field, its marks or none), main's `keyWordsRule` and
the step's key-word asks read the person's words for them, and `personalizeEdl` would pick words itself where the cut has
none; `personalizeEdl` also refuses the key words and the length for a technique whatever list it is given. A technique
that could have been executed and is given as guidance records why (`blocked`: `look_chosen`, `person_spoke`,
`hypothesis`, `model_field`, `preference`). Today that means a technique is executed only on a post SOCIA suggests (or
a cut from SOCIA's guidance alone).

A combination's members are recorded inside it with their own place in it (the role's order), support and fate; the
role's words stay in the library, found by the combination's id and version. A combination kept on the record only
sends none of its members.

**The guide.** A separate, labelled section of the cut's model request, after the knowledge block and before the
editing style and the brief (`AccountContext.techniqueGuide`, `analysis.ts` `techniqueGuideText`; absent, nothing is
added). The knowledge block is exactly what it was (`contextBlock.ts` is unchanged). Its heading says it is SOCIA's
professional guidance, not the person's request, and its first line that the person's own words and choices and the
brand's confirmed choices win over every line in it, and that a hypothesis is untested, never a rule. One line an
`execute` or `guide` item, in plan order: the id; its kind of knowledge (established principle, creative preference (a
professional's taste, not this brand's), platform recommendation, technical requirement, or hypothesis: a hypothesis by
kind or by evidence is said as a hypothesis whatever else it says); for `execute`, that the editor may set its
supported setting where nothing else has (true in every case: it sets it only where nothing of the person's, the
brand's or the model's did); one directive (its steps, as many whole steps as fit 150 characters, else the first sentence
of its description); its first "Avoid when" (90 characters); for a combination, "taken whole" and its members' roles in
order (60 characters each). Nothing else reaches it: no preference's words, no transcript, no reference, no editor rule
(a combination's `rules` are on the record only). Hard cap 1,200 characters (`PLAN_LIMITS.guideChars`, 60% of the
block's 2,000): a line that would pass it is left out whole, with its item (`over_guide_size`; an `execute` item whose
line does not fit is not executed either).

Measured (`lib/creativeDecision/plan.test.ts`, TEST Brand A's preferences, the whole seed, staged released): a cut from a
brief as `buildFromBrief` asks it, 3 items, 1,093 characters; a suggested post as `buildOpportunity` asks it, footage
with no speech, 2 items, 890; the targeted music request, 2 items, 986 (the block beside them: 1,965, 1,974, 1,927). The
largest measured adds about 274 input tokens at 4 characters a token, 547 at the runbook's worst case of 2. The bound is
the cap: 1,202 characters with the two line breaks that set it apart, at most 601 input tokens a send at 2 characters a
token, at most $0.0024 a send on `studio_edl`'s model (`claude-opus-5-5` since 2026-12-11, $4 a million input tokens,
`lib/aiSpend.ts`), and at most $0.0096 a cut where the prompt is sent four times (the answer cut off and asked again, then the floor's
second call). No call is added and no customer credit is charged.

**The record.** `edl.decision.plan` (`lib/creativeDecision/types.ts`): what the plan was made for (the style id or
null, the format or null, whether the footage has speech, whether an objective was given); each item with its id,
version, type, reach, category, rank, kind of knowledge, support, fate, place in the plan and in retrieval's order, the
capabilities it lacks, the paths it lost, and for `execute` how many paths it may set; a combination's members and the
rules it names (`held: true` for a held-back entry); the unchosen (up to 60, in retrieval's order) with their reason,
and for `lost_conflict` the technique it lost to or the library and rank of the source that won; counts by reason; the
guide's characters and items. After the cut (`planAfterCut`), each item, member and named editor rule is checked against
the finished cut with `checkTechnique`, in the editor rules' words (`met`, `not_met`, `measured_not_judged`,
`not_checkable`; never `met` without a measured line), and an `execute` item says what became of its paths, read from
the FINISHED cut (after `executeDecided`), never from what personalisation reported: `applied` (set for it, and the
cut still carries it), `unchanged` (the cut already had it), and each path not applied with why (`skipped_by_editor`,
`changed_after`, `not_run`) (`checked: true`). So the consolidated evaluation can compare what was planned with what the cut did. Ids, enums and
counts only: no line of any technique's text.

**Failure never costs a cut.** The plan and its checks run under the server's `safely`: a plan that throws is no plan
(no guide, nothing set, no plan on the record; the cut is the one made with no plan), and checks that throw leave the
plan on the record with `checked: false` and the cut exactly as with them (`cutKnowledge.wiring.test.ts`). A record the
schema refuses with the plan is written without it (`decidedRecord`). Where the decision step fails after the guide was
sent, the fallback record (made by the separate readers, with the step's failure entry) still holds the plan.

**Tests.** `lib/creativeDecision/plan.test.ts` (caps, a combination whole or not at all, conflicts by the ladder, a
preference or instruction above a technique, execution through `personalizeEdl`, hypotheses said as hypotheses, nothing
unsupported sent, the guide's cap and contents over real retrieval, the record, the measurements);
`lib/studioClips/cutKnowledge.wiring.test.ts` and `cutKnowledgeOn.parity.test.ts` (the real build paths, either switch
off byte for byte main's, failure); `lib/studioClips/evals/decisionEndToEnd.test.ts` (the third part: instruction over
preference over a planned technique over the competitor's Reel, a planned combination recorded whole with its roles and
its rules' checks, each planned technique's check on the record); the plan's evaluation cases
(`decisions.cases.ts` `PLAN_CASES`, scored with no model in `decisions.test.ts`, each statement shown to fail on a plan
changed to break it; a paid run, `scripts/evals/decision-cases.ts --plan`, adds whether the model followed the guide).

**After the answer (branch `ws-exec`).** The plan is made before the call and cannot see the person's look asks. After
the answer the same pure step is run again over the SAME package with the asks' decisions on the ladder
(`decide.ts` `decisionsAfterAsks`, `afterAsksEntry`; no second retrieval, no model call), and the record says how many
planned items lost a path to the asks or would not be planned (`plan.after_asks`). It changes no cut: the guide was
already sent, and no technique executes where the person typed words. Categories from the brief's chosen controls
were not built instead: they reach the server only as text.

**Not built, not known.** Whether the model follows the guide, and whether a cut is better for it, is untested: no paid
call was made, and nothing here may be claimed as an improvement before the consolidated testing stage
(`docs/editing-knowledge/CONSOLIDATED-TESTING.md`, step 6b). With the decision step a real cut names a content format
only from the kind of video the person chose, where it is named as a format (section 20); otherwise
format-scoped techniques reach a real cut's plan only by the person naming them. The edit style decided after the model's answer is
not read by the plan (it is made before the call). `execute` is shown in the unit tests (through `personalizeEdl`) and
in the end-to-end test (a released caption technique sets the caption slot on a cut from SOCIA's guidance alone, and the
finished cut carries it). A combination
kept on the record only does not take its members off the standalone list, so a member can appear twice on the record.

## 20. A live cut's request: its honest inputs, and the budget it carries

Roadmap item 6f (2026-12-07, branch `ws-inputs`). The one description of what a live cut's retrieval request is filled
with, and of the budget rule that comes with it; the code is `lib/editingKnowledge/cutInputs.ts` (`filledInputs`, pure),
`cut.ts` `requestFor` (shared by `knowledgeForCut` and the decision runner, `decisions.ts` `stepRequest`), `retrieve.ts`
(`RetrievalDeps.protectSupport`, `planBound`, `PROTECTED_PARTS`) and `removal.ts` (`protected`). Only a cut the decision
step makes fills anything (`decisionStepFor`: `CREATIVE_DECISION_ENGINE` exactly `1` and the account on the editing
knowledge rollout; both set nowhere): `buildFromBrief` passes `sources` (`sourcesOf`: the kind of video the person chose,
the Reel they started from, and, with no kind chosen, the format the brand's own studied videos give); since branch `ws-auto` (2026-12-10) a suggested post (`buildOpportunity`) passes `sources` too (only that last one: an `Opportunity` carries no platform, purpose or format), records the filled request, and takes the brand's confirmed look (`withBrandLook`) as a brief's cut does; it has no platform, so no destination zone. With the step off, or
with nothing filled (the step on, nothing chosen), the request, the loaders, the budget and the record are exactly as
before (`cutInputs.parity.test.ts`, written by main's code before the change; `cutKnowledgeOn.parity.test.ts`, whose
step-on file is unchanged). The record (`Edl.decision.request`, written only where a field was filled) names each field
with its source, as ids, counts and fixed words: never the objective's words.

| Field | Source | Mapping | Null when |
| --- | --- | --- | --- |
| `format` | the kind of video the person chose ("Kind of video", `cutKinds.ts` `chosenKind`; offered only where the confirmed profile governs and the brand has a preference for that kind); else (branch `ws-auto`) the brand's own studied videos (Personal Editing DNA, `cutKinds.ts` `dnaFormatFor`, only under `EDITING_DNA_KINDS` and the confirmed profile governing); else the clips' own cards (branch `ws-final-a`: with the step on for the account, the clip analysis that watches every clip, `analysis.ts` `clipCard`, also reads each clip's format in the same call; off, its request is byte for byte main's) | `KIND_FORMAT`: a kind whose key is one of the ten formats' own names in words ("talking head" is `talking_head`); any other kind, none; from the studied videos, `dnaFormat`: the kind a strict majority of the brand's kinded videos are, at least `DNA_MIN_VIDEOS` (3) of them, whose key is a format's name, source `dna_confirmed` where the brand also has a preference for that kind, else `dna_dominant`; never `talking_head` for footage with no speech; from the cards, `footageFormat`: the format a strict majority of the cut's clips were read as (a clip with no format counts as none), source `footage`, the same `talking_head` rule. A plan post's own `format` is its media type (Reel, carousel) and maps to none; footage facts alone never fill one | no such kind. Not from the footage measurements: footage measured as talk (`styleBeforeCut`) is not a person talking to camera (a voice-over over b-roll measures the same), and nothing the server holds before the model call establishes one (the clip card's `people` and `speech.present` say a person is in the clip and speech is heard, not that they speak to the lens; its `action` and `tags` are a model's words, and reading them would be a word list). Never from the niche (R9), the person's words or the model's answer |
| `platform` | the plan post the cut was started from (the Planner's "Open the editor" passes `plan` and `i` to the editor, which sends them to the brief route; the post is read from this brand's plan only with the step on; branch `ws-exec`) | `destinationOfPlanPost`: the plan's platform when it names one of the four exactly | not started from a plan post (an opportunity carries none, the brief has no destination control), or the post names no platform |
| `objective` | the same plan post's purpose (the pillar or priority it serves) | at most 200 characters (retrieval orders with its words and selects nothing, R7) | as `platform`; never inferred from the person's words |
| `referenceIds` | the brand's reference row for the public Reel the person started "make a video like this" from (the brief's Reel code); then (branch `ws-final-a`) the brand's rows for the videos added on My editing style (`referenceVideosServer.ts` `myStyleLinksFor`, only where the confirmed profile governs) | the row whose link is the Reel's rebuilt link, of this brand only; My editing style's by the link each keeps, newest first, at most `MY_STYLE_REFS` (3), sources `my_style` or `started_reel_and_my_style`. Both lend what a look saw as a chosen reference (`retrieve.ts` `lendChosen`, `chosenIds`): at the competitive rank, never a place any preference holds | no row yet (the first cut from a Reel: the row is written after it), another brand's row only, a file instead of a Reel, or no code; a My editing style link the brand's reference library holds no row for |
| `techniqueCategories` | none | none | always: a category both filters and selects every technique in it, so it would claim an ask the cut never made; the plan does the selecting |

**The budget a filled request carries.** Once a request names a format, the techniques made for it are selected (their
values go on the ladder) and, before this rule, filled the package's 4,000 characters ahead of what the cut is about.
The owner's order is the person's instruction, brand requirements, confirmed preferences, professional knowledge,
competitive patterns, and professional knowledge never displaces the footage, the brand, the person's preferences or
SOCIA's guidance for the cut. So a filled request carries, through the existing machinery (the one order, `removeFromBottom`,
`budget.omitted`, the inventory rows):
- **Techniques bounded by the plan.** Where the plan was asked for (staged knowledge released), retrieval asks the plan,
  once the ladder has run and the plan's candidates are known (both independent of the budget), which techniques it will
  send (`plan.ts` `sentIds`: `guide` and `execute` items, with a sent combination's members). Every other technique is set
  aside before the caps and the budget and counted (inventory D70); items kept on the plan's record only are named there
  by id, not carried. Their values were already weighed on the ladder, so no decision changes. Capability lines travel
  with their technique, so the package keeps exactly the lines of the techniques the plan sends. The plan the server makes
  afterwards over the same package chooses the same items (its choice reads only the candidates, the decisions, the
  editor rules and whether the footage has speech).
- **The order of importance, top never removed first** (`removal.ts` `protected` and `shed`, `retrieve.ts`
  `PROTECTED_PARTS`, `SHED_ORDER`; only on a filled request):
  1. the person's words and settings and the request's requirements (mandatory, as before);
  2. the brand's requirements and its confirmed preferences (the person's own confirmed choices; the block shows them
     first): never removed;
  3. the footage analysis; 4. the brand line with the account's lessons; 5. SOCIA's fuller version and guidance: kept
     ahead of everything below, each already bounded by its own quote limit (D60, D61; the industry line is quoted to
     120 characters on a filled request, so it cannot grow with the niche);
  6. everything unprotected, removed from the bottom of the one order: unprotected supporting text (data lines,
     patterns), hypotheses, competitive references, observed preferences, professional techniques.
- **When 1 to 5 alone exceed the budget**, the protected supporting sections are shed whole, section by section, from the
  bottom of that list: SOCIA's fuller version and guidance first, then the lessons, then the footage analysis; never a
  confirmed preference, a brand requirement, the industry line or the person's own parts. Each shed item is in
  `budget.omitted` (stage `budget`, left out for length). If 1, 2 and the industry line alone are still over, they are
  kept and the package says so (`overBudget`; `protectedChars` counts what is never removed).
- **Why SOCIA's guidance can go first without loss.** It is never a knowledge block line (`contextBlock.ts`: the
  person's words and SOCIA's guide are left out of the block on purpose). The model reads the fuller version and the
  guidance in the cut's own text, each under its own heading (`reference.ts` `briefText`, `partsForModel`, sent by
  `opportunityEdl`), whatever the package holds. Shedding it from the package takes away only its second, labelled copy
  (`lib/studioClips/cutInputs.budget.test.ts` runs the real `buildFromBrief` and shows the model request still carries
  it when the package shed it).
- **The block:** a protected package keeps its footage analysis and lessons lines with the requirements (priority 1), so
  no technique or competitor line displaces them; the confirmed preferences keep their priority 0. The industry line is
  never a block line.
- **The record:** on a filled request an input whose every item was left out for length is `left_out` (with how many),
  not `absent`, and one with some kept says how many more were left out (`leftOut`) (`record.ts` `withLeftOut`). Every
  other record, the step on with nothing filled included, keeps `absent`: so the pinned step-on rows are unchanged.

The review of 2026-12-07 found the first version of this rule inverted the hierarchy: SOCIA's guidance was never
removed, so at the real 4,000 budget with Brand A's four confirmed preferences, a 1,200-character prompt and every
protected section at its quote limit, all four preferences were left out and the guidance kept. Now all four are kept
(and shown in the block), the guidance is shed and recorded as left out for length, and the footage analysis and the
brand line stay (`cutInputs.test.ts`, "the review's scenario").

The started Reel's row is found among the brand's references as retrieval loads them: read once and handed to
retrieval; a failed read fails again inside retrieval, which says so. A chosen reference lends only as retrieval already
allows: at the competitive rank, below professional knowledge, every preference and the person's words; only what the
"as seen" stripping leaves; patterns still need `LEND_MIN_REFERENCES` (3) Reels. A started Reel's row holds its link
only, or what a scan's look saw (taken out before lending), so today it lends nothing in practice; and a cut started from
a Reel keeps that Reel's look (`lookKept`) either way (`cutInputs.test.ts`).

The request is made before the model's answer, so the answer's genre does not fill it. A second retrieval after the
answer could map the genre to a format where exact (`talking_head_reel` is `talking_head`); it would cost a second
retrieval inside the cut's 1.5 s wait and, to act on the cut, a second model call or the result used only by
personalisation and the plan's `execute`, not by the guide the model already read. Not built.

**Measured, with no model** (`lib/studioClips/evals/liveInputs.measure.test.ts`; both switches on; TEST Brand A's
preferences with one for its kind "talking head", the whole seed, the competitor Reel, a brief with SOCIA's fuller version
and guidance, talking footage). Before is today's step-on request.

| Cut | Format | Eligible | Selected | Techniques in the package | Planned / guided / executed | Guide (cap 1,200) | Block (cap 2,000) | Package (cap 4,000) | Left out for length, by section | Set aside (D70) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| kind "talking head": before | none | 178 | 0 | 5 | 6 / 3 / 0 | 1,047 | 1,993 | 3,910 | none | 0 |
| after | talking_head | 190 | 12 | 3 | 6 / 3 / 0 | 1,109 | 1,997 | 3,236 | none | 187 |
| kind "product demo", a plan post's platform and objective (given to the function; no cut path has one): before | none | 178 | 0 | 5 | 6 / 3 / 0 | 1,047 | 1,993 | 3,806 | none | 0 |
| after | product_demo | 190 | 12 | 3 | 6 / 3 / 0 | 1,154 | 1,996 | 2,810 | none | 187 |
| started from the competitor's Reel: before | none | 178 | 0 | 5 | 6 / 3 / 0 | 1,001 | 1,975 | 3,692 | none | 0 |
| after (the Reel lends one path, italics; the preferences win the rest) | none | 178 | 0 | 3 | 6 / 3 / 0 | 1,001 | 1,899 | 2,632 | none | 175 |
| nothing chosen: before and after, byte for byte | none | 178 | 0 | 5 | 6 / 3 / 0 | 1,047 | 1,993 | 3,806 | none | 0 |

Before this rule the talking-head cut lost 25 items for length (professional 12, capabilities 10, footage analysis 1,
brand 1, competitive 1) and the product-demo cut 20. "Selected": techniques whose values compete on the ladder. "Set
aside" counts every technique the plan does not send, the reference-only ones included (those were capped at 5 before).
"Executed" is 0 because each brief has typed words. Whether the model follows the guide better for it is for the
consolidated testing stage.
