# Acceptance tracker: the video editing system, Phases 1 to 8

The one place every acceptance requirement is kept, including the ones whose live checks are deferred. Noah,
2026-12-01: "Preserve every deferred acceptance requirement from Phases 1 through 8." "Do not mark untested
functionality as verified." "Do not confuse implementation completion with final product acceptance."

Rules for this file:

- A row is added when a phase's brief names a capability, and is never deleted. When something is built, its row
  is updated in the same pull request.
- "Implementation" is one of: not started, in progress, built, built in part, unsupported by the editor.
- "Automated tests" names the test file, or says none. A mocked test is named as mocked.
- "Live model" and "Rendered output" are: not needed, deferred, or done with the date and the evidence. Nothing is
  "done" here until it was really run.
- "Est. cost" is the estimated cost of the deferred evaluation in US dollars, or "not estimated".
- Keybits and Salvo's Pizza, on separate SOCIA accounts, are the test businesses for every live row.
- Statements about production in the Phase 1 and Phase 2 tables (what was applied, what the live site shows) come
  from Noah's own SQL results and a read-only look at the live site on 2026-12-01. They are recorded here, not
  established by any change to this file.

## Phase 1: instruction boundaries and editor text defaults

| Capability | Expected behaviour | Implementation | Automated tests | Live model | Rendered output | Known limitations | Dependencies | Est. cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Four-part brief (PR #441) | SOCIA's guidance is never read as the customer's request | built | `lib/studioClips/briefParts.test.ts`, `briefRequest.test.ts` | deferred: not seen on a real cut | deferred | Text the person edits is all treated as theirs | none | not estimated |
| Clean text defaults, endings follow the cut, font matching (PR #439) | New cuts: clean white text, no automatic opening line, ending in the cut's font | built | `lib/studioClips/defaultLook.test.ts`, `fontMatch.test.ts`, `keyWordIdentity.test.ts` | deferred | deferred: `docs` plan "editor-439-end-to-end-test", parts 1 to 4 | Automatic coloured key word still on main (decided, not built) | none | 5 AI-made videos on a test account |
| Natural-language creative instructions (38 cases) | "No text, captions please" and the other cases are read correctly by the model | cases built, not run | `lib/studioClips/evals/creativeProperties.test.ts` (shape only) | deferred: 38 calls, levels 3 and 6 | deferred | The model's output cannot express every property (static graphics) | API credit | inside the Phase 2 estimate below |

## Phase 2: the three editing knowledge libraries

Deferred on 2026-12-01, "not considered passed". Source: `docs/team/projects/P23-phase-2-report.md` in Noah's
working folder.

| Capability | Expected behaviour | Implementation | Automated tests | Live model | Rendered output | Known limitations | Dependencies | Est. cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Storage, history, no silent downgrade | A weaker observation never replaces a confirmed preference | built; applied on production | `supabase/tests/editing-knowledge.test.ts` | not needed | not needed | none known | none | 0 |
| Retrieval, conflicts, knowledge block | Every drop recorded; a lower-priority value never wins by size | built | `lib/editingKnowledge/retrieve*.test.ts`, `removal.test.ts`, `contextBlockForms.test.ts`, `productionLimits.test.ts` | deferred | not needed | A cut sends no format; nothing about the knowledge is stored on the cut | none | 0 |
| Personal preferences change a cut | Confirmed preferences set font, text background, caption style, placement, edge, key words | built | `lib/editingKnowledge/personalize.test.ts`, `lib/studioClips/cutKnowledge.wiring.test.ts` | deferred | deferred: two-brand test | Seven style paths only | account switched on | 2 to 6 AI-made videos |
| Professional knowledge influences the model | Relevant technique reaches the model and can change an appropriate decision | built (text to the model only) | `lib/studioClips/evals/knowledgeInfluence.test.ts` (shape only) | deferred: levels 1, 4 | not needed | Proven only by live evaluation | API credit | levels 1 to 5: $3.48 to $8.57, $8.95 at most |
| Competitive knowledge influences the model without overriding the customer | As above, and the customer's words win | built (text to the model only) | as above | deferred: levels 1, 2, 5 | not needed | The competitive case is gentler than the professional one | API credit | inside the figure above |
| Everything, level 6 | Remaining cases | cases built | as above | deferred | not needed | none | API credit | all levels: $5.11 to $12.59 |
| Account-by-account switch | On only for a listed account while the master switch is on | built; master switch off, list empty on production | `supabase/tests/editingKnowledgeRollout.test.ts`, `editingKnowledgeMembers.test.ts` | not needed | not needed | Listing covers every brand of the owner | Noah sets the switch and lists accounts | 0 |
| Deleting a brand or account that has editing knowledge | The brand and everything of it is removed | built: defect found 2026-12-01 (the history trigger wrote a row for a brand while it was being deleted, and the deletion failed) and fixed in PR #455, merged | `supabase/tests/editingKnowledgeDelete.test.ts`; with a profile and studied videos as well, `supabase/tests/editingDna.test.ts` | not needed | not needed | Noah ran `editing-knowledge-delete-fix.sql` on production on 2026-12-01 and, asked whether its last row read `fixed = true`, answered "yes". Not checked independently: the precheck and postcheck do not read function bodies | none | 0 |
| Admin page | Shows a brand's knowledge and what retrieval returned | built; seen on the live site read only | `lib/editingKnowledge/adminPage.test.ts` | not needed | not needed | Non-admin 404 not yet checked signed in | Keybits login | 0 |
| Two-brand end-to-end with a rendered video | Each brand gets its own preferences; explicit instruction overrides; no leak across accounts | plan written, not run | none | deferred | deferred | Keybits not identified; no test preferences approved | both accounts listed, footage | not estimated |

## Phase 3: Personal Editing DNA

The 28 tests of the brief, section 29. Brief: `docs/plans/phase-3-personal-editing-dna-brief.md` in Noah's working
folder.

| # | Capability | Expected behaviour | Implementation | Automated tests | Live model | Rendered output | Known limitations | Dependencies | Est. cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Authorized social media content retrieval | Own videos fetched only through authorised access | built in part: what each connected platform offers is read from data SOCIA already holds (Instagram with its file link, the others as published details only) and listed as rows; no file is fetched yet | `lib/editingDna/candidates.test.ts`, `samplePlan.test.ts` | not needed | not needed | Instagram only gives files. The readers for YouTube, Facebook and TikTok are not wired to the plan yet. A stored Instagram file link may have expired, which is found only when the file is fetched. Nothing calls this from the product yet | the analysis job | not estimated |
| 2 | Actual audiovisual analysis | Observations come from the picture and sound, never invented | built in part: one video's file is fetched (Instagram's and Facebook's media hosts only, at most 40 MB, no redirect followed), measured with the shipped ffmpeg and removed; only MP4 and MOV that are not written in fragments are read, and a file whose own layout says part of it is missing is refused before anything is measured; one picture per file (the first video stream); a file whose picture cannot be decoded to the end is refused; what the file states about itself (length, frame size and rate) is given when it opens, and everything measured only when the tool finished cleanly and what it read covers the video; the reading is kept on the video's row without touching the customer's marks. No model is asked anything, and nothing described or interpreted is written yet. A run that reads a brand's sample with progress counted from the rows exists as a library (`lib/editingDna/run.ts`) and is tested with a stand-in for the reader; no route or schedule calls it, so nothing in the product does | `lib/editingDna/readFile.test.ts` (real ffmpeg on clips made in the test), `probe.test.ts`, `fingerprint.test.ts`, `supabase/tests/editingDna.test.ts`, `supabase/tests/editingDnaRun.test.ts` | deferred | not needed | Never run on a real Instagram file. Whether someone speaks and whether music plays are not measured. Uploads are not read yet (no upload route) | the analysis job | not estimated |
| 3 | Metadata-only fallback | A video SOCIA could not see holds no visual fact, and the profile says what could not be read | built in part: storage refuses it | `lib/editingDna/types.test.ts`, `supabase/tests/editingDna.test.ts` | not needed | not needed | No screen says it yet | 3F | 0 |
| 4 | Representative video sampling | 10 to 20 videos, not only the most viewed; reasons recorded | built: about 15, at most 20. The customer's readable favourites first (the newest, when there are more than a study holds); then one of each known kind while there is room; then the most recent third, the third closest to usual, and the videos furthest above usual. Videos that did better than usual are at most a third of the sample whatever they are in it for (Noah, 2026-12-01: "The representative sampling strategy is approved, including limiting high-performing videos to approximately one-third of the sample."); only the customer's own favourites and an account with nothing else left to study go past that, and the sample then says so. Better than usual is judged within one platform and one number. Excluded videos and collaborators' posts out; every choice and every omission with its reason (a post left out because another platform's post has the same id is named in the sample's notes, though not in the record kept on the profile); the same sample whatever the order of videos or platforms, and a video offered twice is one video | `lib/editingDna/sampling.test.ts`, `samplePlan.test.ts`, `supabase/tests/editingDna.test.ts` | not needed | not needed | Not yet run on a real account. A favourite SOCIA cannot read, a favourite beyond what one study holds, and a kind that did not fit are left out and say so. Style variety is not sampled: nothing measures a video's style before it is studied | none | 0 |
| 5 | Typography recognition | Per purpose; closest supported font named as closest | not started | none | deferred | not needed | Editor has one font per video | 3C | not estimated |
| 6 | Caption style recognition | Position, size, words per group, highlighting, background | not started | none | deferred | not needed | none yet | 3C | not estimated |
| 7 | Pacing analysis | By part of the video, not one word | built in part: cut times, number of cuts, average, median and opening shot length, measured to where the picture really ends (read from its packets, to the frame); when the picture stops short of the stated length by more than half a second or 2%, the reading is partial and says for how many seconds | `lib/editingDna/measure.test.ts`, `readFile.test.ts` | not needed (measured) | not needed | Scene detection cannot tell a dissolve from a cut. Not yet split by part of the video. A scan that does not finish in 60 seconds measures no cut and says so | 3C | 0 |
| 8 | Visual composition analysis | Framing, movement, layouts; observation apart from interpretation | not started (the three bases are stored apart) | `lib/editingDna/types.test.ts` | deferred | not needed | Editor cannot execute most of it | 3C | not estimated |
| 9 | Audio and music analysis | Music presence, voice, level; a named song apart from an inferred style | built in part: whether the file has a sound track, and the share of the video that is silence, given only when the sound covers the video's stated length to within half a second or 2%, for videos of up to 300 seconds | `lib/editingDna/readFile.test.ts` | deferred | not needed | Speech and music are not measured: the existing estimates of them are likelihoods, so they are not written as measurements. No song is identified | 3C | not estimated |
| 10 | Hook editing analysis | First shot, first change, opening text and sound | not started | none | deferred | not needed | none yet | 3C, 3D | not estimated |
| 11 | Content-format identification | The customer's confirmed kinds first; SOCIA's are suggestions for approval; none invented or made permanent on an assumption | built in part: which kinds a brand makes is the customer's (kept, renamed or dropped in Settings); which kind one video is comes only from SOCIA's read of its Reels and is always stored as observed, a suggestion that a later read replaces or withdraws; once the customer has kept their kinds, one they dropped or renamed is put on no video; a listing for study never replaces a kind the customer set on a video and cannot write one | `lib/editingDna/formats.test.ts`, `samplePlan.test.ts`, `supabase/tests/editingDna.test.ts` | deferred | not needed | The customer cannot yet set a kind on one video, approve a suggestion or add a reference video from a screen. No screen sends a format with a cut. Suggesting kinds from the studied picture and sound is not built. An empty kept list cannot be told from one never looked at. The whole-row save (`saveVideo`) can still replace a customer's kind or write one for any caller: the customer-only write and a save that keeps the customer's marks are owed with the routes, before any screen sets a kind | 3E, 3F | not estimated |
| 12 | Pattern aggregation | One observation is not a preference | not started | none | not needed | not needed | none yet | 3D | 0 |
| 13 | Evidence and confidence tracking | "Observed in 12 of 15", with a confidence word | not started | none | not needed | not needed | Phase 2's confidence rule needs three accounts | 3D | 0 |
| 14 | Customer preference confirmation | Confirming makes it the customer's | built in part: the profile's confirmation, refused unless a video that still counts as evidence was actually read (a file excluded under any post does not count) or the customer chose a preference, and while a run is under way | `supabase/tests/editingDna.test.ts` | not needed | not needed | No screen; per-preference confirm not built | 3F | 0 |
| 15 | Customer preference rejection | A rejected value is not used | storage built in Phase 2; no screen | `lib/editingKnowledge/conflicts.test.ts` | not needed | not needed | none yet | 3F | 0 |
| 16 | Preference editing and persistence | Changes survive sessions, with history | storage built in Phase 2; no caller | `supabase/tests/editing-knowledge.test.ts` | not needed | deferred | none yet | 3F | 0 |
| 17 | Cold-start onboarding | Uploaded references and chosen styles, kept apart from observed patterns | built in part: a reference is stored apart from own videos | `supabase/tests/editingDna.test.ts` | not needed | not needed | No screen | 3F | 0 |
| 18 | Brand and account isolation | No brand reads or changes another's | built for the new tables | `supabase/tests/editingDna.test.ts` | not needed | deferred: Keybits and Salvo's Pizza | none known | none | 0 |
| 19 | Team-member authorization | Owner and Admin manage; a Member cannot | not started for Phase 3 routes (tables are server only) | `supabase/tests/editingDna.test.ts` (tables refuse every session) | not needed | not needed | Routes not built | 3F | 0 |
| 20 | Actual editor integration | Confirmed preferences become editor settings or timeline operations | not started beyond Phase 2's seven paths; the rule for which system governs is built | `lib/editingDna/authority.test.ts` | deferred | deferred | none yet | 3G | not estimated |
| 21 | Explicit instruction overrides | The current instruction beats a stored preference | Phase 2's priority order; not re-done | `lib/editingKnowledge/conflicts.test.ts` | deferred | deferred | Typed words about fonts or caption style do not override yet | 3G | not estimated |
| 22 | Editable timeline output | The cut stays editable | not started | none | not needed | deferred | none yet | 3G | 0 |
| 23 | Preview and export consistency | The export matches the preview | not started | none | not needed | deferred | Colour grade preview is an approximation | 3G, 3H | not estimated |
| 24 | Analysis caching | An unchanged video is not studied twice | built in part: one row per post; a save returns the brand's other rows holding the same file so its reading can be reused; a file held by several rows is counted once when the evidence is read, and a file excluded under one post is out under every post; a brand's rows are read whole or the read fails (more than 10,000 rows), never in part; listing a video for study never overwrites what was read from it; a later run does not read again a video that was read; a file fetched on the server gets the same fingerprint as the browser gives an upload of it, so the two are recognised as one file | `lib/editingDna/evidence.test.ts`, `supabase/tests/editingDna.test.ts` | not needed | not needed | No analyser yet, so nothing reuses a reading yet. `saveVideo` saves a whole row, so the analyser must write only what it read | 3C | 0 |
| 25 | Processing cost measurement | Cost recorded by kind, per video and per run | built in part: the record, and an atomic add so concurrent runs all count; reading a file records its measured seconds of work and bytes fetched, added to the video's own total; a failed read's cost is counted too; a run puts each try's cost on its progress before anything else is written about the file, and its cost goes onto the profile's total in the same write that ends the run | `lib/editingDna/types.test.ts`, `readFile.test.ts`, `supabase/tests/editingDna.test.ts`, `supabase/tests/editingDnaRun.test.ts` | deferred: real figures | not needed | No dollar figure: compute and transfer are measured in seconds and bytes only. A file read by a pick-up that then finds it has lost the run has its cost on the video's row and not on the run's total | 3C | not estimated |
| 26 | Failure recovery | A failed step says so and the run can resume | built in part: a file that cannot be read is a plain refusal with its reason, never an exception; the row records failed or unavailable with the reason, and a later failure leaves an earlier reading as it was; a pick-up that stops part way is carried on from the rows as they are; a start that stops before it has listed its sample is closed as failed and can be started again; a run not heard from for 280 seconds can be taken over; one that goes on too long is closed with what it read kept, even when its rows can no longer be read; a later run tries failed and unavailable files again | `lib/editingDna/readFile.test.ts`, `supabase/tests/editingDna.test.ts`, `supabase/tests/editingDnaRun.test.ts` | not needed | not needed | No route or schedule picks a run up yet | 3C | 0 |
| 27 | Unsupported capability reporting | What the editor cannot do is stored and reported, never claimed | Phase 2 map; backlog written | `lib/editingKnowledge/capabilities.test.ts` | not needed | not needed | none yet | 3D, 3G | 0 |
| 28 | Customer deletion and reset behaviour | Remove a reference, reset preferences, delete with the brand | built in part: remove and exclude a video; brand deletion cascades | `supabase/tests/editingDna.test.ts` | not needed | not needed | No reset of preferences; no screen | 3F | 0 |

Also deferred for Phase 3, from section 28 of the brief: the controlled comparison of identical footage across
Keybits and Salvo's Pizza, the separate real-world tests, and the Phase 2 video quality benchmark kept for
comparison.

## Phases 4 to 8

No detailed brief for these has been received yet. Their rows are added when each brief arrives.

The complete roadmap, as Noah gave it on 2026-12-01: "1. Editing Engine Fundamentals. 2. Knowledge Architecture.
3. Personal Editing DNA. 4. Professional Editing Mastery. 5. Competitive Editing Intelligence. 6. Unified Creative
Decision Engine. 7. Continuous Learning. 8. Evaluation and Optimization."

Phase 8, in his words, "will focus on evaluating and optimizing the complete video editing system, including:
Creative decision accuracy. Instruction adherence. Footage understanding. Personalized editing quality.
Professional editing quality. Competitive knowledge relevance. Editing operation accuracy. Preview and render
consistency. Automated quality review and correction. Processing speed. API costs and customer credit
consumption. Reliability and failure recovery. Real-world video quality benchmarks. Comprehensive end-to-end
acceptance." "I will provide the detailed Phase 8 implementation brief when we reach that phase." Every row
marked deferred in this file is evaluated there.

Requirements already known for later phases, kept here so they are not lost:

| Phase | Requirement | Source |
| --- | --- | --- |
| 6 | Instruction scope: which property, which element, when, global or local, exceptions, what stays unchanged | `CREATIVE_DECISIONS.md` section 13 |
| 6 | Structured creative instructions | `CREATIVE_DECISIONS.md` section 14 |
| 6 | `pickStyle` and the separate keyword readers replaced by one decision step | `CREATIVE_DECISIONS.md` section 8 |
| any | The editor capability backlog | `docs/editing-knowledge/EDITOR-CAPABILITY-BACKLOG.md` |
| 8 | One comprehensive evaluation and optimisation of the complete system on Keybits and Salvo's Pizza, covering his fourteen areas above | Noah, 2026-12-01 |
