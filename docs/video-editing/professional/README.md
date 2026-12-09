# Professional editing curriculum (Phase 4)

What a professional editor decides, category by category, for short vertical video made by small businesses and
creators, written from public professional sources in December 2026. It is internal documentation. **No prompt loads
it and nothing in it reaches a cut.** The library entries it describes are in SOCIA's Professional Editing Mastery
seed, staged: in the library, not released to cuts.

## The chapters

| Chapter | Categories | Research record |
| --- | --- | --- |
| [A: media, camera, colour, shot selection, quality control](a-media-camera-colour.md) | media_management, cinematography, color_grading, shot_selection, quality_control | `research/research-A.md` |
| [B: music and sound](b-music-and-sound.md) | music, audio_editing, sound_design, beat_sync, audio_hooks | `research/research-B.md`, `research/research-B2.md` (second pass) |
| [C: motion, type, captions, composition, transitions, timeline, fundamentals](c-motion-type-composition.md) | animation, typography, captions, composition, transitions, timeline, fundamentals | `research/research-C.md`, `research/research-C2.md` (second pass) |
| [D1: story, emotion, attention, retention, cutting, hooks](d1-story-emotion-pacing-hooks.md) | storytelling, emotion, attention, retention, cutting, visual_hooks, spoken_hooks, text_hooks | `research/research-D1.md` |
| [D2: social editing, platforms, formats, conversion, reference analysis](d2-social-platform-formats.md) | social_editing, platform, formats, conversion, reference_analysis | `research/research-D2.md` |

Research B2 (the second music and sound pass) was built into entries at the integration step
(`lib/editingKnowledge/seed/research/b2.ts`), and chapter B covers it.

## The research record

`research/` holds what each workstream opened and read, as committed files: the shared rules (`RESEARCH-FORMAT.md`),
the seven research files, and the builders' hand-over (`INTEGRATION-NOTES.md`). They are the repository record of every
published source an entry cites: the seed's test checks that each cited address appears in them.

## How the entries are sourced and staged

- **Only opened sources.** An entry cites only pages its research file records as opened and read, copied as the file
  gives them (title, publisher, address, section, date shown); a field the file does not give is left out, never filled
  in. A book is cited only for its well-known stated principle and is marked so. A page seen only in a search summary,
  one that would not load, or one with no publisher recorded is not cited. An entry left without a source was dropped
  by its builder (the hand-over lists them); one secondary article with no publisher recorded was taken off the entry
  citing it at integration (`seed/research/index.ts` `DROPPED_SOURCES`).
- **Kind and confidence no higher than the evidence.** A single practitioner, a vendor or a forum is weak; platform and
  ads figures are said to be ads guidance; contested figures are recorded with both sides and their dates, never one
  chosen. None of it is a universal rule: every technique says when to use it and when not.
- **What the editor does today stands.** Where a technique meets one of SOCIA's own editor rules, the entry says the
  editor's behaviour stands and records the technique as a preference a brand can state. No entry claims the editor
  does what it cannot: each entry's support level is derived from the capability map
  (`lib/editingKnowledge/capabilities.ts`), and a stated level may never claim more (`docs/editing-knowledge/CAPABILITY-BACKLOG.md`
  lists what is missing and what waits on it).
- **Staged.** Every research technique is `reach: "staged"` and every research combination follows its members.
  While the setting `EDITING_KNOWLEDGE_STAGED` is not exactly "1" (it is set nowhere), retrieval sets them aside before
  anything reaches a model; `lib/editingKnowledge/seed/stagedReach.test.ts` shows every pinned evaluation case's
  knowledge block and model request are byte for byte the same with and without them. With the setting on, retrieval
  is targeted: a request for one category and one format gets that category's techniques in scope, within the budgets.
- **Not reviewed by a person.** `reviewedAt` is null on every research entry.
- **One entry per technique.** Where two or more workstreams wrote the same technique (the J cut, the L cut, Murch's
  priority, the 180-degree line, reframing for vertical, sound off, the opening on mute, the text zone, music rights,
  eye trace, covering a jump cut, silence before the moment, a loop), `seed/research/index.ts` `RESEARCH_MERGES` makes
  one entry with every source and the union of the cases, and says why.

## Open items for the owner

- **The safe zone (built 2026-12-08).** One table, `lib/safeZones.ts`: organic keeps the editor's zone (no official
  organic, top or side figure exists); Meta ads use Meta's official bottom 35% (672 px of 1920; top and sides stay the
  editor's); TikTok and YouTube ads publish no figure, so the editor's zone stands there too. A cut stores `safeZone`
  only for a Meta ad; every saved cut has none and renders as before, and a cut with a hand-placed line is never
  stamped. The editor's overlay and text fit check read the cut's zone. Not yet reachable: nothing in a cut knows its
  destination or that it is an ad, so `withDestinationZone` waits for the cut path to pass one.
- **A brand look against "grade only to fix" (built 2026-12-08).** `lib/studioClips/brandLook.ts`: only a look the
  person stated and confirmed is applied, as the theme's grade over the corrected picture (contrast and saturation;
  brightness and a named grade are not applied). Observed or proposed looks, a project instruction, a look already
  chosen, and a different kind of video all leave the cut as it was; brands without a confirmed look keep
  `grade-only-to-fix`. Waits for one call in `lib/studioClips/server.ts` after `withDefaultTheme`.
- **Meta's music rule for business accounts.** Whether Meta gives business accounts fewer tracks for organic posts is
  not confirmed: the help page did not load and only a search snippet says so. No entry states it as fact; a person
  must open it signed in.
- **Releasing staged knowledge** to cuts belongs to the consolidated testing stage: it changes what a cut's model
  reads, so it needs the paid evaluation first.
- **Sources for entries sent as text.** The research names added sources for seed entries that are sent to the model
  as text (`selective-word-emphasis`, `shot-needs-a-reason`, `hard-cuts-by-default`, `burst-then-hold`,
  `sentence-whole-picture-over-voice`, `matched-before-after`, `talking-head-one-take`, `process-bookends`). They were
  not added, and no text entry changed at all (`seed/textEntriesPinned.test.ts` pins them to main): a text entry's
  seed version and content reach the model. Links from research entries to text entries (conflicts, hook partners)
  are one-sided for the same reason; the reverse links, and these sources, are added when staged knowledge is
  released, in the consolidated testing stage. The editor rules' added sources and conflicts are in.
