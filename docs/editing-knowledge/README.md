# Editing knowledge: the three libraries

Phase 2 of the personalized editor (plan: `docs/plans/personalized-editor/phase-02-plan.md`).
This folder describes what is built. PR 1 builds the storage, the shared shapes and the data access.
PR 2 adds the seed and the capability map; PR 3 retrieval and conflict resolution.
PR 4 wires it into the AI editor, off by default: on only for an account on the editing knowledge account list while `EDITING_KNOWLEDGE=1` ("Rollout", below).

## The three libraries

| Library | Table | Owner | Who can reach it |
| --- | --- | --- | --- |
| 1 Personal Editing DNA | `editing_preferences` | one brand | the brand owner's session (own rows only) and SOCIA's server |
| 2 Professional Editing Mastery | `editing_techniques` | SOCIA, shared | SOCIA's server only |
| 3 Competitive Editing Intelligence | `reference_videos`, `edit_patterns` | one brand | references: owner's session and server; patterns: server only |

All four tables and `editing_knowledge_history` are in `supabase/editing-knowledge.sql` (which extends
`edit_patterns` from `supabase/edit-patterns.sql`). Code: `lib/editingKnowledge/`
(`style.ts`, `evidence.ts`, `types.ts`, `store.ts`).

- **Preferences** have a kind: `explicit` (the customer asked for it or confirmed it), `observed`
  (SOCIA saw it recur in the brand's content), `inferred` (SOCIA thinks so, not confirmed), `temporary`
  (one project, `project_id` set) and `rejected` (the customer dislikes it). Only explicit, temporary
  and rejected can have confidence `confirmed`. A preference's value is a `StyleSpec` holding only its
  own category. Empty `formats` or `platforms` means all.
- **Techniques** carry when to use them and when not, the capabilities they need, related and
  conflicting techniques, evaluation criteria, at least one source, and for hooks the parts of the hook
  (opening footage, spoken line, text, camera, sound, timing, contrast, expectation, payoff) and the
  techniques it combines with. Since 2026-12-07 a technique may also carry, all optional and stored
  together in the `detail` column: what kind of knowledge it is (`kind`: technical requirement,
  established principle, creative preference, platform recommendation, hypothesis), its creative
  rationale, the footage or context it requires, execution steps, timing notes, adjustable parameters,
  how it adapts by brand, audience, objective and platform, a stated support level, one basis per
  evaluation line (software, audiovisual, human), and a `combination` (below). A source may name its
  title, publisher, URL, section and date. See "Technique fields and combinations".
- **Reference videos** record what SOCIA can actually reach (`availability`: metadata, thumbnail,
  footage, audio, transcript), only the metrics that were really available, the account's baseline when
  there is one (median of its own posts, at least 5), the analysis status (`pending`, `processing`,
  `partial`, `completed`, `failed`, `unavailable`, `outdated`) and timestamped observations.
  Without footage a reference holds no visual observations or characteristics; without audio or a
  transcript, nothing heard. The store and the database both refuse it. One row per brand, platform and
  link, so a reference is never analysed twice.
- **Patterns** (`edit_patterns`) keep the facts (`observed`, `evidence`) apart from the possible reason
  (`explanation`, with `explanation_basis` that can never be `measured`), plus `contradictions` and the
  `reference_ids` they came from.

## Shared style schema

`lib/editingKnowledge/style.ts`, one zod schema with twelve sections: typography, captions, pacing,
shots, composition, transitions, audio, color, animation, storytelling, hooks, cta. Units are defined
once in the file header: time in seconds, ranges as `{min, max}`, canvas positions as fractions 0..1
from the top-left plus the editor's slot (top, middle, bottom), font size as a fraction of canvas height
(0.05 = 96 px at 1080x1920), colours `#RRGGBB`. A font records whether it is an `exact` match, an
`approximation` or `unknown`. Every object is strict: a description the editor could not turn into an
operation is refused. `STYLE_CAPABILITY` names the editor capability each style field needs.

Since Phase 3 two places are wider than one value for the whole video, all optional, so nothing stored before
reads differently: a look for each kind of on-screen text (`typography.headline`, `.supporting`, `.label`,
`.callToAction`, `.endCard`, `.animated`); the pace of
each third of a video (`pacing.opening`, `.middle`, `.ending`) and the spread of its shot lengths
(`pacing.shotLengthCv`). What the editor does with each is
in `PERSONAL-DNA.md`, "What a profile can hold, and what the editor does with it".

## Brand key

`workspace_id` (not null) is the brand, and `user_id` is the workspace owner (`lib/context.ts`
`ownerId`). Every brand has a workspace, default or not.

## Evidence and confidence

`lib/editingKnowledge/evidence.ts`. Evidence kinds, each with its meaning in code:
`confirmed_preference`, `measured`, `technical_fact`, `professional_principle`, `research`,
`statistical_association`, `inferred`, `hypothesis`, `missing`. A measurement and an explanation of it
are different kinds and are stored apart.

Confidence is a word, never a score:

- `confirmed`: the customer stated or confirmed it.
- `high`: for observations, seen in at least 5 videos from 3 accounts with 4 measured (the pattern
  library's rule, `lib/editPatterns/fromScan.ts`); for curated knowledge, reviewed and backed by a
  technical fact or a cited source.
- `medium`: for observations, at least 3 videos with 2 measured; for curated knowledge, an established
  principle without a measured source.
- `low`: fewer observations than medium, or one source.
- `unknown`: not enough to say.

## Versioning

Every update bumps `version` in the database (trigger `ek_b_version`) and writes the row as it was into
`editing_knowledge_history` with the kind of change (`create`, `update`, `deprecate`, `correct`,
`remove`, `override`), the reason and who made it. Creates and deletes of preferences, techniques and
references are recorded too; `edit_patterns` records its updates only, because the niche scan replaces a
brand's scan patterns wholesale on every run. The store asks for a reason on every change.

Who made it: an owner's own session is recorded as `auth.uid()`, always (a session cannot name someone
else). An invited Admin or Member acts through the service role, so the store names the signed-in person
(`viewerId` from the request context) in the row's `change_by` column on every write, and the history
records them. The column only describes the statement that wrote it: a BEFORE trigger clears it on every
insert and update, so no value is ever stored for a later write or delete to pick up, and in a
multi-row insert each row records its own person. A delete never reads `change_by`: the store removes a
reference through `socia_ek_remove_reference`, which sets the person for that one delete; a session is
recorded as itself whatever it passes. A service-role write or delete that names nobody (a job) is
recorded as `service`.

A pattern's history row carries its brand: `workspace_id`, or else the workspace its `scope` names
(`owner:workspace`, or the owner's id for the default brand; `socia_ek_pattern_workspace`). History of
preferences, references and patterns is read for one brand only. A pattern whose scope names no
workspace of its owner has no brand: its history keeps a null `workspace_id` and `listHistory` does not
return it (no reader needs it yet; a server-only path can be added when one does).

No silent downgrade: a trigger (`ek_a_no_downgrade`) refuses any update that turns an explicit,
rejected or confirmed preference into an observed or inferred one, for every role including SOCIA's
server. It judges the row and its history, so stepping down first (explicit, then temporary for a
project, then a lower confidence, then observed) is refused at the last step: once any version was
stated, no later version is observed or inferred. The store returns the same refusal with a clear
message. An observation is stored beside a confirmed preference, never over it.

An entry never moves to another owner or brand: the version trigger refuses a change of `id`,
`user_id` or `workspace_id`.

## Isolation

- Database: owner-only row policies on `editing_preferences` and `reference_videos` (select, insert,
  update, delete need `auth.uid() = user_id`), and the workspace guard trigger
  (`socia_guard_workspace_fk`) so a row may only name a workspace its owner owns. Techniques and history
  are revoked from `anon` and `authenticated`.
- Data access (`store.ts`): every per-brand query filters by `workspace_id` and by the owner's
  `user_id`, both taken from the request context, never from the request body. It uses the context's
  client, as every per-brand helper does: the owner's own session (so row policies apply as a second
  wall) or, for an invited Admin or Member, the service-role client acting as the owner. Techniques
  and history take the service-role client; a brand's history is read for that brand only.
- Two brands of the same owner: the store's `workspace_id` filter is the only wall between them, and
  it is tested (below). The database does not add a second wall here, on purpose:
  - The owner owns both workspaces, so a row policy cannot tell "W2's row" from "a row this person may
    reach"; the only thing that separates them is which brand is active, and that is request state
    (`profiles.active_workspace_id`, read per request in `lib/workspaces.ts` getActiveWorkspace), not a
    property of the session. A policy tied to it would break two tabs on two brands, and jobs that work
    across brands.
  - Invited Admins and Members, and jobs, use the service role, which bypasses row policies, so any
    policy would protect only the owner's own session, the case where both brands are theirs anyway.
  - Every per-brand table in SOCIA follows the same convention (owner-only policies plus the workspace
    guard, for example `supabase/intelligence.sql`); changing it for these two tables alone would make
    them the exception.
- Tests: `supabase/tests/editing-knowledge.test.ts` (PGlite with every migration): TEST Brand A and
  TEST Brand B each read only their own rows, through row policies and through the store; another
  customer cannot read, insert, update or delete them; anon and signed-in sessions cannot reach
  techniques or history. One owner with two brands (W1, W2): the owner's session, an invited Member and
  Admin of W1 (service client, as the app does) and a W1 job never list, read, change, deprecate,
  remove or read the history of W2's preferences, references or patterns. Each of the store's
  workspace filters was removed in turn and the tests failed every time.

## Order to run the SQL

The step-by-step guide (a read-only check before and after, the recorded starting point, a rollback
that removes only what the rollout created, and what each step locks):
`docs/editing-knowledge/PRODUCTION-ROLLOUT.md`.

After deploy, in the Supabase SQL editor: `edit-patterns.sql` (if it was never run), then
`editing-knowledge.sql`. Both are safe to re-run. They need the workspace and team files
(`workspaces.sql`, `team.sql`, `security-hardening.sql`), which production already has.

Then `editing-knowledge-seed.sql` (Library 2's first techniques), after `editing-knowledge.sql`, and only once the
code that reads its `reach` column is deployed: code from before it would read the editor rules as ordinary
techniques and list them in every cut's knowledge block. The code reads a database without the column as before.

Then `editing-knowledge-rollout.sql` (the account list, "Rollout" below), after `editing-knowledge.sql`. Safe to
re-run; it never touches the list's rows.

`editing-learning.sql` (dismissed proposals, "Learning: from edits and from results" below), after
`editing-dna.sql`. Safe to re-run. Until it is run, a proposal can be confirmed but dismissing one answers that
SOCIA couldn't save it.

On a database where `editing-knowledge.sql` was applied before this fix was merged (production is one: it was
applied by hand before 2026-12-01), also run `editing-knowledge-delete-fix.sql` once. It replaces one function. Before it, a brand or an account with any
editing preference or reference video could not be deleted: the record of each deleted row named the brand, which
was already gone, and the database refused the whole deletion. Now nothing is written to the history for a brand
that no longer exists (its history is deleted with it anyway), and every other change is recorded as before. The
file ends with one row that reads `fixed = true`. A database set up from the current `editing-knowledge.sql` does
not need it. Tests: `supabase/tests/editingKnowledgeDelete.test.ts`.

## Technique fields and combinations

The one description of these. The technique type is `techniqueInput` in `lib/editingKnowledge/types.ts`.

**Fields, and where the research format's fields live.** id, name, category, purpose, use when
(`useCases`), avoid when (`avoidCases`), complements (`related`), conflicts, common mistakes, evaluation
criteria and evidence strength (`confidence`) were already there. Added on 2026-12-07, each optional, so
every stored technique stays valid: `kind`, `rationale`, `requires`, `steps`, `timingNotes`, `parameters`,
`adapts` (`brand`, `audience`, `objective`, `platform`), `support` (`level`, `needs`), `evaluationBasis`
(one of `software`, `audiovisual`, `human` per evaluation line, the same length), `combination`; and on
a source (`evidence.ts`): `title`, `publisher`, `url`, `section`, `date`, with `note` the principle it
supports. They are stored together in `editing_techniques.detail` (jsonb), which
`supabase/editing-knowledge-seed.sql` adds: the store reads a database without the column as before (no
technique has these fields) and writes the column only for a technique that has one of them. Deploy the
code first, then run the seed SQL (the same order as `reach`).

**Support level.** `deriveSupport` (`lib/editingKnowledge/capabilities.ts`) reads it from the capability
map: `fully_executable` (every capability it needs is full), `partially_executable` (none missing, some
partial or not verified), `guidance_only` (it needs none), `not_supported` (one is missing). A stated
`support.level` may never claim more execution than the map allows; the schema refuses it.
`techniqueSupport` lists every technique with its derived level, its missing and its limited
capabilities (the editor capability mapping), and `capabilityBacklog` turns the missing ones into the
implementation backlog, most needed first.

**Hooks.** A hook (`hookSpec`) may name its own `kind` (one of `HOOK_KINDS`, and one its style lists),
the timing of each part where it differs (`partTiming`: footage, spoken, text, sound, camera), and
partners in `combinesWith` either as an id (as before) or as `{ id, role, order }`: the part the partner
supplies and where it comes. Partnership is mutual: a partner that is itself a hook lists the first one
back; a partner that is not a hook (a shot-selection technique) cannot, and is named one way.

**Combinations of techniques.** A named group of techniques that work together is itself a technique
entry with a `combination`: its `members` (each an existing technique, with the `role` it plays and its
`order`, equal orders landing together), when it is effective (`effectiveWhen`, with the entry's own use
and avoid cases), `memberConflicts` (a pair of members whose entries conflict, and why the combination
still holds them together: without it the pair is refused) and how to `adapt` it; its sources are its
evidence. It is stored, seeded, versioned and read like any technique (no second store).
`lib/editingKnowledge/combinations.ts` `combinationIssues` checks the library (members exist and are not
combinations themselves; no unexplained member conflict; hook partners exist and are mutual), and the
seed's test keeps it empty. Retrieval holds every combination apart as soon as the library is read
(inventory D68): it is never selected, named, listed, budgeted or sent, and lends no value. When every
member passed retrieval's filters for the request and at least one is selected, the package's
`combinations` holds it as a structured group (`CombinationGroup`: its members in order, each marked
selected or only eligible, with what makes it effective and its provenance); a package with none has no
such key. Nothing of a combination reaches the knowledge block. A hook combination is one of these: the
seed's two (`hero-shot-with-action-sound`, `hero-shot-with-premise-line`) are the pairings the existing
hook entries already named, each with the sources that put the two together.

A combination may also name `rules` (added 2026-12-07): editor rules (reach `editor_rule`) or held-back entries
(`seed/heldBack.ts`) it relies on that are not members, by id. They never count toward its eligibility, are never
sent and lend nothing; the group carries them (`CombinationGroup.rules`, only where there are any), and the decision
record lists them with the editor rule's check when the combination is planned (`docs/editor/CREATIVE_DECISIONS.md`
section 19). `combinationIssues` checks each exists: one the library holds must be an editor rule there; one it does not
hold must be held back, which the seed's test checks against `seed/heldBack.ts` (the store, which holds no held-back
entry and cannot read the seed's list, checks only those it holds). The seed names them in one table,
`seed/research/index.ts` `COMBINATION_RULES`: 16 of the research's combinations, each a rule its own `adapt` already
named in words, its seed version raised by one.

With the decision step on and staged knowledge released (both switches), a cut asks retrieval for the technique plan's
candidates (`RetrieveInput.plan`): the package then carries `planning`, every eligible technique in retrieval's one order
with its score terms, and every active combination with an eligible member. It changes nothing else in the package
(`lib/creativeDecision/plan.test.ts`), is never in its parts, the block or the budget, and is absent on every other
package. What the plan does with it is section 19 of `docs/editor/CREATIVE_DECISIONS.md`.

**Staged techniques.** A technique marked `reach: "staged"` is sourced and in the seed and the library like any other:
the admin inspector shows it, the coverage table marks it "(staged)", the support mapping, the combinations and the
checks read it, and evaluation cases can load it. It is not yet released to cuts. While the setting
`EDITING_KNOWLEDGE_STAGED` is not exactly "1" (`lib/editingKnowledge/stagedFlag.ts`; it is set nowhere), retrieval sets
every staged technique aside as soon as the library is read, before naming, selection, the knowledge block, the
budget and style lending (inventory D69), and the package's `staged` lists, by id only, those that would have been
eligible (active, in a category asked for, in scope for the request's format and platform), so a later evaluation can
see what would have been used. A combination with a staged member follows its members: it is not returned as a group
and is listed in `staged` when every member would have been eligible. With the setting "1", a staged technique is an
ordinary text technique in every respect (`lib/editingKnowledge/seed/stagedReach.test.ts` proves both: every pinned
influence case byte for byte the same with and without the staged entries while it is off, and a staged technique
selected and sent exactly as the same technique marked text while it is on). Releasing staged knowledge to cuts
belongs to the consolidated testing stage: it changes what a cut's model reads, so it needs the paid evaluation first.
SOCIA's own three are the judgements that, as ordinary entries, changed pinned cases (`no-setup-opening`,
`slow-push-or-hold`, `one-hue-one-accent`); the other 171 staged entries are the Phase 4 research's techniques, and its
36 combinations follow their staged members. With the setting on, a request for one category and one format gets that
category's techniques in scope, within the existing budgets (measured in `stagedReach.test.ts`: for music and a
restaurant cut, 7 eligible, 1 kept and 6 removed by the package budget and recorded, a 1927-character block against
the 2000 budget). Older code: code from before this branch reads `staged` as `text` and would
send it. The deploy-then-SQL order guarantees that cannot happen only while no older build reads the same database
after the seed SQL is run: a rolled-back deploy or an older preview pointed at production would send them, exactly as
it would read an `editor_rule` as text. So: deploy, then run the seed SQL, and do not roll the code back below this
branch afterwards without first deprecating the staged rows, the editor-rule rows and the combination rows: older code
reads all three as ordinary techniques and would send them in a cut's knowledge block.

## Library 2 seed

`lib/editingKnowledge/seed/techniques.ts` holds 270 entries: SOCIA's own 63 (below) and, since the Phase 4
integration step (2026-12-07), 207 from the Phase 4 research, all staged or combinations of staged members, added in
one place (`seed/research/index.ts`; the curriculum and the research record are in `docs/video-editing/professional/`,
whose README says how they are sourced, merged and staged). SOCIA's own 63 each cite where they
come from: Chapter 1 of the video editing course (PR #440), Noah's product decisions of
2026-11-29 (as product principles), the house style and editing styles, the 2026-11-11 edit and
food studies (`docs/studio/edit-references.md`), the niche playbook's hook rule and the brief's
Product Reveal example. Nothing in it is new knowledge. The 9 added on 2026-12-07 describe the
house style's genres and the editing styles that belong to one kind of video
(`lib/studioClips/houseStyle.ts`, `profiles.ts`), each scoped to its format; those files still
decide the cut. 18 more are editor rules (`reach: "editor_rule"`): the editor's rules for every cut,
its sports montage genre, and the styles it chooses, held apart by retrieval (inventory D67) and never
sent; `docs/editor/CREATIVE_DECISIONS.md` section 18, "Editor rules on the record", says what is done
with them. Phase 4 (2026-12-07) added 6 more editor rules read from the code that applies them to every
cut SOCIA makes (shots without words go quiet under a voice, the action's sound leads when nobody talks,
punch-ins on jump cuts, text fitted to its shot, one take of each line, text inside the platforms' clear
zone), 2 combinations and 3 staged judgements (above). 12 entries stay in `seed/heldBack.ts`, not in the
seed, each with its reason (the coverage table below lists them): applied only once music is on the cut,
applied after the cut is made, or about text outside a cut.

`supabase/editing-knowledge-seed.sql` is generated from it: change an entry, raise its
`seedVersion`, run `node scripts/editing-knowledge-seed.mjs` (Node 22.18+). Which rows the next run overwrites, what that
changes for a cut and why a rollback does not undo it: `PRODUCTION-ROLLOUT.md`, "What re-running the seed overwrites".
An entry sent as text is pinned to main (`seed/textEntriesPinned.test.ts`): a staged entry or a combination may name
one in `related`, `conflicts` or `combinesWith` without the text entry naming it back (`combinations.ts`
`oneSidedAllowed`); the reverse links are added to the text entries when staged knowledge is released, in the
consolidated testing stage. Between two entries of the same reach, and between text entries, links stay mutual. A test fails while
the file and the seed differ. The SQL overwrites a stored technique only when its seed version is
higher than the one it last took (`editing_techniques.seed_version`), so re-running changes
nothing, an admin's correction stays until the seed itself is revised, and a technique an admin
made outside the seed is never touched. A deprecation survives a seed revision: when a higher seed
version reaches a deprecated technique, its content is updated but its status stays `deprecated`
(the SQL keeps the stored status when it is `deprecated`). Raising an entry's seed version never
reactivates it; an admin does that through the store. Every overwrite is a new version with the old
one in the history.

## Professional library: what it covers

Every technique category in `TECHNIQUE_CATEGORIES`, from `techniqueCoverage()`
(`lib/editingKnowledge/seed/coverage.ts`). Each technique's measurable evaluation lines are checked on a
finished cut by `checkTechnique` (`lib/editingKnowledge/techniqueChecks.ts`); the others say why a cut
cannot settle them. A line is met only when what it is about is in the cut and was measured: shots that
can be measured (at least one, times that are numbers, each longer than 0 s), and as the line needs,
text lines, the clips given and transcribed, two shots, or a tempo. Anything missing makes the line not
checkable, with the reason. Only the ten lines in `MET_BY_ABSENCE` can be met by an absence ("at most
two text lines" with none; a prohibition with nothing to prohibit; three "at most N" lines of the Phase 4
research). Of the seed's 481 evaluation lines, 110 can be met on a cut, 2 are measured but never judged (a
sentence cut into at its start is not detected; no source gives a threshold for "shot lengths vary"), and
369 cannot be checked on any cut. Of the 13 held-back lines, 4 can be met and 9 cannot be checked. The
Phase 4 research entries hold 351 of the seed's lines: 50 can be met, 301 cannot be checked on any cut
(they are about what is seen and heard, or a person's judgement; `docs/editing-knowledge/EVALUATIONS.md`,
"Phase 8 criteria for subjective lines", groups them for the consolidated testing stage).

<!-- technique-coverage:start -->
<!-- Generated from lib/editingKnowledge/seed/coverage.ts. Do not edit by hand: UPDATE_COVERAGE_DOC=1 npx vitest run lib/editingKnowledge/seed/coverage.test.ts -->

30 categories: 30 covered by 270 seed entries, 0 with sourced entries held back from the seed, 0 with no source yet. 24 seed entries are editor rules (`reach: "editor_rule"`, in *italics* below): rules the editor already applies to every cut or by its own genre and editing style, held apart by retrieval and never sent to the model, and recorded on a cut's decision record when the decision step makes it. 38 seed entries are combinations of techniques (marked "(combination)": returned by retrieval as a structured group when its members are eligible, never sent as text). 174 seed entries are staged (`reach: "staged"`, marked "(staged)": in the library, not yet released to cuts; retrieval sets them aside until `EDITING_KNOWLEDGE_STAGED` is "1"). 12 entries are held back in all (`lib/editingKnowledge/seed/heldBack.ts`), for these reasons:

- Applied in the editor once music is on the cut (a track, its tempo or a reference's music), not when the cut is made, and no classification of the cut (genre, editing style, speech) says whether it applies, so it cannot be recorded as an editor rule that applied. (`cuts-land-on-musical-moments`, `cuts-on-the-beat`, `music-ducks-under-speech`, `music-levels-by-speech`, `music-starts-on-lift`)
- Applied by the editor after the cut is made (a tool the person uses, the browser's look at the finished cut, or the export), so the cut's decision record cannot say it applied. (`caption-motion-in-emphasis-out`, `even-speech-level`, `grade-only-to-fix`, `inspect-the-render`, `text-clear-of-the-face`)
- A rule SOCIA keeps for text it writes outside a cut (video ideas, plans, fixes); it is not about a cut. (`filming-direction-names-spot-and-camera`, `native-text-voice`)

"No source yet" means no entry has been written from a source in the repository or a recorded decision of the owner's, so there is none and none is invented. It does not mean the editor does nothing there: the sources read so far are the house style, the editing styles, the pacing rules, the cut check, the speech edit, and (Phase 4, 2026-12-07) the music, sound, caption motion, takes, text placement, colour correction, render check, punch-in and idea-writing code with the studies behind them.

| Category | Coverage | Seed entries | Held back |
| --- | --- | --- | --- |
| fundamentals | covered (3 entries) | `captions-vs-onscreen-text`, `cut-on-the-thought` (staged), `give-the-viewer-what-they-need-before-they-ask` (staged) |  |
| media_management | covered (11 entries, 1 of them an editor rule) | `choosing-between-takes` (combination), `clean-ingest` (combination), `duplicate-moments-play-once` (staged), `footage-rights-check` (staged), `log-before-cutting` (staged), `normalise-mixed-sources` (staged), *`one-take-per-line`*, `organise-b-roll-against-the-script` (staged), `pick-the-take-by-delivery` (staged), `proxies-only-when-playback-needs` (staged), `unique-clip-identity` (staged) |  |
| timeline | covered (5 entries, 1 of them an editor rule) | `anchor-overlays-to-their-shot` (staged), `change-one-element`, `j-cut-leads-the-next-shot` (staged), `keep-the-way-back` (staged), *`text-starts-and-ends-with-its-shot`* |  |
| cutting | covered (10 entries, 5 of them editor rules) | *`calm-premium-long-shots`*, *`cut-on-action`*, `demo-steps-held`, *`energetic-quick-cuts`*, `hold-wide-shots-longer` (staged), *`opener-on-the-action`*, `rule-of-six-priority` (staged), `sentence-whole-picture-over-voice`, *`short-form-average-cut`*, `vary-shot-length` (staged) |  |
| shot_selection | covered (6 entries) | `b-roll-that-works` (combination), `cutaway-adds-information` (staged), `emotion-before-continuity` (staged), `one-action-shown-whole`, `product-detail-moment` (combination), `shot-needs-a-reason` |  |
| composition | covered (9 entries) | `eyes-on-the-upper-third` (staged), `fit-with-bars-when-the-crop-loses-the-shot` (staged), `layers-direct-the-eye` (staged), `lead-room-follows-the-gaze` (staged), `one-focal-point-per-moment` (staged), `punch-in-purpose` (staged), `subject-and-text-share-the-frame` (combination), `text-clear-of-captions`, `thirds-then-break-on-purpose` (staged) | `text-clear-of-the-face` |
| typography | covered (15 entries, 2 of them editor rules) | `calm-colour-pairs` (staged), `caps-for-short-text-with-letterspacing` (staged), `clean-default-text`, `legible-type-kit` (combination), `one-or-two-typefaces-by-role` (staged), `open-leading-and-no-justification` (staged), `per-line-text-box`, `readable-text-stack` (combination), `reading-rate-budget` (staged), *`short-text-lines`*, `size-and-weight-tested-on-the-device` (staged), `text-contrast-over-footage` (staged), *`text-time-to-read`*, `two-level-text-hierarchy` (staged), `two-text-moments-at-most` |  |
| captions | covered (14 entries) | `caption-line-breaks-by-phrase` (staged), `caption-minimum-time-and-audio-alignment` (staged), `caption-pages-mid-frame`, `caption-pages-respect-the-cut` (staged), `caption-style-independent`, `captions-never-block-faces-or-featured-text` (staged), `captions-present-in-sync-and-complete` (staged), `check-auto-captions-for-meaning-flips` (staged), `edit-captions-by-deletion-not-rewording` (staged), `mixed-case-for-sentences` (staged), `non-speech-sound-and-speakers` (staged), `numbers-consistent-in-captions` (staged), `selective-word-emphasis`, `sound-off-caption-stack` (combination) |  |
| audio_editing | covered (8 entries, 1 of them an editor rule) | `breaths-reduced-not-removed` (staged), `clean-speech-bed` (combination), `dialogue-edit-points-crossfaded` (staged), `dialogue-room-tone-under-joins` (staged), `l-cut-voice-carries-over` (staged), `loudness-for-phones-and-platforms` (staged), *`speech-pauses-tightened`*, `split-edit-flow` (combination) | `even-speech-level` |
| music | covered (10 entries) | `brand-safe-trend-sound` (combination), `music-chosen-by-mood-then-tempo` (staged), `music-complements-or-contrasts-picture` (staged), `music-ends-on-its-own-ending` (staged), `music-energy-follows-song-parts` (staged), `music-fits-and-finishes` (combination), `music-no-lyrics-under-speech` (staged), `music-or-no-music` (staged), `music-rights-by-platform` (staged), `music-trimmed-at-bar-boundaries` (staged) | `music-ducks-under-speech`, `music-levels-by-speech`, `music-starts-on-lift` |
| beat_sync | covered (5 entries) | `calm-pace-cuts-on-bars` (staged), `cut-to-beat-vs-action-vs-sentence` (staged), `deliberate-off-beat-moment` (staged), `grid-for-the-feel` (combination), `text-lands-on-beat-markers` (staged) | `cuts-land-on-musical-moments`, `cuts-on-the-beat` |
| sound_design | covered (6 entries, 2 of them editor rules) | *`action-sound-leads`*, `ambience-keeps-the-place` (staged), `mix-priority-one-lead-sound` (staged), `sound-effects-help-or-cheapen` (staged), `space-around-the-payoff` (combination), *`voice-first-quiet-b-roll`* |  |
| transitions | covered (6 entries, 1 of them an editor rule) | *`dissolve-only-without-speech`*, `hard-cuts-by-default`, `join-with-meaning` (combination), `match-cut-on-a-real-match` (staged), `smash-cut-needs-contrast-and-context` (staged), `transition-chosen-for-meaning` (staged) |  |
| animation | covered (15 entries) | `anticipation-before-emphasis` (staged), `callout-or-zoom-to-explain` (staged), `duration-scales-with-distance-and-size` (staged), `ease-never-linear` (staged), `entrance-decelerates-exit-accelerates` (staged), `exits-shorter-than-entrances` (staged), `flash-rate-limit` (staged), `kinetic-type-follows-the-speech` (staged), `limit-large-and-sustained-motion` (staged), `motion-has-a-job` (staged), `motion-that-settles` (combination), `one-thing-moves-at-a-time` (staged), `quiet-or-expressive-motion-tier` (staged), `screen-demo-that-explains` (combination), `speed-ramp-eased-not-stepped` (staged) | `caption-motion-in-emphasis-out` |
| cinematography | covered (17 entries, 1 of them an editor rule) | `camera-angle-carries-meaning` (staged), `cut-to-a-different-angle-or-size` (staged), `keep-screen-direction` (staged), `match-eyelines-and-looks` (staged), `moving-without-drift` (combination), *`punch-in-for-variety`*, `reframe-horizontal-for-vertical` (staged), `screen-recording-clean-then-guide` (staged), `shot-size-matches-purpose` (staged), `shot-size-variety-in-sequence` (staged), `shutter-and-motion-look-awareness` (staged), `slow-push-or-hold` (staged), `stabilise-only-when-it-helps` (staged), `stock-footage-blends-and-is-cleared` (staged), `the-vertical-frame` (combination), `trim-the-shaky-parts-first` (staged), `vertical-composition-for-the-feed` (staged) | `filming-direction-names-spot-and-camera` |
| color_grading | covered (11 entries) | `correct-before-grade` (staged), `correct-match-look-deliver` (combination), `hdr-iphone-footage-deliberate-conversion` (staged), `keep-delivery-in-range` (staged), `look-serves-the-brand-mood` (staged), `match-shots-to-a-home-base` (staged), `neutral-white-balance-first` (staged), `one-hue-one-accent` (staged), `set-exposure-and-levels-by-scope` (staged), `skin-on-the-skin-line` (staged), `technical-transform-before-creative-look` (staged) | `grade-only-to-fix` |
| visual_hooks | covered (8 entries) | `demonstration-hook` (staged), `emotional-face-hook` (staged), `hero-shot-first`, `hero-shot-with-action-sound` (combination), `hook-works-without-sound` (staged), `matched-before-after`, `result-first-transformation-hook` (staged), `result-first-with-a-question` (combination) |  |
| spoken_hooks | covered (5 entries) | `no-setup-opening` (staged), `spoken-line-matches-picture` (staged), `story-hook` (staged), `strongest-line-first`, `talking-head-covered` (combination) |  |
| text_hooks | covered (6 entries) | `curiosity-gap-hook` (staged), `hero-shot-with-premise-line` (combination), `no-automatic-opening-headline`, `pov-premise-line`, `question-hook`, `text-states-the-proposition` (staged) |  |
| audio_hooks | covered (3 entries) | `audio-led-opening` (staged), `sound-led-hook` (combination), `sound-of-the-action` |  |
| storytelling | covered (18 entries, 2 of them editor rules) | `build-to-the-reveal` (combination), `delayed-reveal-with-clues` (staged), `emotional-arc-moves` (staged), *`end-on-the-payoff`*, `ending-answers-the-opening` (staged), *`ending-room-to-land`*, `one-idea-per-video` (staged), `one-turn-anecdote` (staged), `open-loop-to-the-reveal` (combination), `problem-solution-shape` (staged), `problem-to-proof` (combination), `process-bookends`, `product-reveal`, `setup-and-payoff-shape` (staged), `show-cause-before-effect` (staged), `transformation-shape` (staged), `transformation-told-result-first` (combination), `two-act-story` |  |
| retention | covered (10 entries, 3 of them editor rules) | `burst-then-hold`, `fast-then-hold` (combination), *`fewer-segments-hold-longer`*, `hook-opening-promise-and-proof` (staged), *`no-shot-drags`*, *`one-hero-hold`*, `pace-from-content` (staged), `payoff-placement` (staged), `re-hook-at-the-lull` (staged), `speed-up-toward-the-climax` (staged) |  |
| attention | covered (8 entries, 1 of them an editor rule) | `break-at-event-boundaries` (staged), `edit-rate-raises-arousal` (staged), `emphasis-on-a-key-line` (combination), `eye-trace-continuity` (staged), *`hook-inside-three-seconds`*, `steer-attention-with-direction` (staged), `uncluttered-frame-for-the-point` (staged), `visible-or-invisible-cut` (staged) |  |
| emotion | covered (7 entries) | `a-feeling-held` (combination), `bigger-face-for-the-feeling` (staged), `hold-the-feeling-moment` (staged), `reaction-shot-carries-the-feeling` (staged), `restrained-transitions-for-feeling` (staged), `shot-before-a-face-sets-the-reading` (staged), `silence-at-the-feeling` (staged) |  |
| formats | covered (11 entries, 1 of them an editor rule) | `day-in-the-life-sequence` (staged), `food-reel-text-led`, `food-reel-two-second-beat`, `format-choice-by-objective` (staged), `one-take-skit`, `product-a-or-b`, `product-demo-in-use` (staged), `screen-demo-zoom-fade`, *`sports-montage-build`*, `talking-head-one-take`, `testimonial-customer-voice` (staged) |  |
| social_editing | covered (9 entries) | `first-frame-and-cover` (staged), `hold-attention-after-hook` (staged), `loop-or-clean-end` (staged), `native-sound-and-captions` (staged), `native-talking-head-pack` (combination), `one-master-checks-per-platform` (staged), `platform-native-elements` (staged), `social-native-vs-polished` (staged), `trend-as-template-not-copy` (staged) | `native-text-voice` |
| platform | covered (9 entries, 1 of them an editor rule) | `aspect-and-resolution-floor` (staged), `cross-posting-pack` (combination), `downrank-and-exclusion-map` (staged), `first-seconds-by-platform` (staged), `length-targets-by-platform` (staged), `measure-what-the-platform-counts` (staged), `no-foreign-watermark-and-originality` (staged), `safe-zone-by-platform-ui` (staged), *`safe-zone-for-text`* |  |
| conversion | covered (10 entries, 1 of them an editor rule) | *`ask-in-post-caption`*, `ask-placement-by-objective` (staged), `brand-presence-early-but-capped` (staged), `dont-interrupt-the-payoff` (staged), `ending-follows-brand`, `offer-and-link-handoff` (staged), `product-in-use-pack` (combination), `proof-placement` (staged), `proof-to-ask-pack` (combination), `show-product-more-than-once` (staged) |  |
| reference_analysis | covered (8 entries) | `keep-adapt-replace-table` (staged), `niche-repeated-opening-lines`, `originality-contribution-test` (staged), `reference-adaptation-pack` (combination), `reference-hook-anatomy` (staged), `reference-shot-log` (staged), `separate-structure-from-expression` (staged), `structured-font-matching` |  |
| quality_control | covered (7 entries, 1 of them an editor rule) | `av-sync-on-the-file` (staged), `check-export-spec-against-platform` (staged), `check-the-export-not-the-preview` (staged), *`clean-cut-no-glitches`*, `full-watch-of-the-export` (staged), `release-check` (combination), `text-on-a-phone-and-safe-zone` (staged) | `inspect-the-render` |
<!-- technique-coverage:end -->

## Capability map

`lib/editingKnowledge/capabilities.ts` says what the editor can really do, from the Chapter 1
audit and the code at `ce233cce` (each entry has a `path:line`): `full`, `partial` (with its
limit), `none`, or `verify` (code exists, not checked). `canExecute(technique)` gathers the
capabilities a technique lists plus those its style needs (`STYLE_CAPABILITY`) and sorts them into
missing (the technique must not be promised), partial and verify (promised only with the limit
said). An id the map does not know counts as missing.

## Whether Libraries 2 and 3 influence a cut

Prepared, not run: `EVALUATIONS.md` in this folder (paired cases with and without the knowledge, the
spending guard, resuming, the measured cost and the proposed order for the approved $10).

## Retrieval

`lib/editingKnowledge/retrieve.ts`, `retrieveEditingContext(input, deps)`. One call gathers what the
three libraries know for one edit, for one brand, as a labelled package (`EditingContextPackage` in
`types.ts`). Deterministic: no AI call, no vector store, no new service. The libraries are small, so
structured filters in TypeScript are enough. Nothing classifies content or picks a style from keywords
(docs/editor/CREATIVE_DECISIONS.md R7, R9 and section 9).

1. **Filters decide what can apply.** Every per-brand row must belong to the requested brand (the
   store filters by workspace and owner; retrieval drops any row of another brand again). Preferences
   and techniques: active; scoped to formats or platforms only when the request names one of them (with
   no format in the request, everything made for particular formats is left out and a `missing_data`
   constraint says the format is unknown, counting every kind it left out; the same for the platform);
   techniques in the asked categories; temporary preferences only for their own project. Everything these
   filters drop is in `package.filtered` (below). References: not outdated, not made in another format (a reference the person
   chose is always kept). Patterns: the brand's own or SOCIA's study, for the request's platform or any;
   the industry orders them and filters none.
2. **Only a selected technique lends style values.** A technique is selected by structured fit: made
   for the format the request (or footage understanding) names, made for the request's platform, in a
   technique category the caller asked for. Or the person's
   own words (`brief.prompt`, `brief.chosen`) name it: its whole name or its id as words ("product
   reveal", "hero shot first"), two words at least, as a phrase. That is the narrow R7 case of
   recognising an explicit instruction; near words ("reveal the product") are not naming it, and a
   named technique applies whatever its format scope because the person asked for it. Only a selected
   technique's style values become decision candidates. The objective is free text the request carries
   (labelled inferred, confidence unknown), not the person's words, so its words never select a technique.
3. **Only a chosen or same-format reference lends style values.** A reference lends its characteristics
   only when the person chose it for this project (`referenceIds`), or when its format is known and is
   the request's known format. Every other reference, and every unchosen one when the format is unknown,
   is listed as data without values, and its `why` says so.
4. **Industry and words only order, and only supporting text.** The brand's industry and the words a
   technique, reference or pattern shares with the person's words, objective, industry and format order
   supporting text: techniques listed for reference only (shown "Reference only", without their style
   values, never in the decisions), references listed as data, patterns. They filter nothing: every
   technique and pattern the structured filters let in is retrieved. The footage description, the
   audience, SOCIA's guidance and fuller version, transcripts and reference text order nothing and select
   nothing.

### One pipeline: retrieve, resolve, then remove (Noah, 2026-11-30)

`retrieveEditingContext` runs three stages in this order, and nothing is removed before the last one.

1. **Retrieve everything relevant.** Structured filters only (above): brand, status, format, platform,
   what the person chose or named, category, project. No caps, no cuts.
2. **Resolve conflicts over the full retrieved set** (`conflicts.ts`). Which value wins a style path never
   depends on room, caps or free-text words, and removal never changes a decision.
3. **Remove, in one place.** `lib/editingKnowledge/removal.ts` `removeFromBottom` is the only code that
   removes a retrieved item. It receives every unit (an item with what travels with it: a technique's
   capability notes, a pattern's explanation) in one total order, strongest first, and removes strictly
   from the bottom.

The total order:

- **Rank first, by what the item is** (its source and confirmation, never its words), on the ladder
  below. **One rank per item:** the rank an item has for removal is the rank its value competes at in
  the conflicts, and `removeFromBottom` refuses a unit where the two differ. This video's instructions
  (the person's words and settings, `projectOverrides`, temporary preferences for this project) and the
  request's requirements (objective, platform) are mandatory and sit at the top (`project_instruction`).
  Every preference ranks by kind and confidence, with or without a value (a confirmed preference and its
  notes rank `confirmed_preference`). A selected technique ranks by its evidence; a reference in the
  request's format with characteristics ranks `competitive_pattern`. A chosen reference and a named
  technique: see below. Everything else is supporting text, below every rank.
- **Then a pinned tie term:** mandatory first, then what the person chose or named, then the library
  (request, preferences, references, techniques, patterns), then a structured order inside the library (preferences: made for this format
  first, newer first; techniques: named, then format, platform, category fit, then confidence; references:
  chosen, same format, same platform, footage reachable, performance, address). The same place in the
  order is each value's tie-break in the conflicts, so removal and conflicts break ties the same way.
- **Then the id.**

**A chosen reference and a named technique (2026-11-30, step 1 of the PR #444 fix).** Until d8bcd721 they
ranked `project_instruction` for removal while their values competed lower, and a winner was lifted to
the level of what it beat before removal. That let an observed preference or a professional principle
that beat a chosen reference stay while a confirmed preference and a named technique went. Now each has
one rank, the rank the conflict rules already give its kind's values:

- A reference the person chose ranks `competitive_pattern`, with or without usable characteristics. Its
  values are SOCIA's reading of someone else's video, not the person's words (PR #441's rule: what the
  person chose is theirs; what SOCIA reads out of it is SOCIA's reading). With no characteristics it
  takes the rank a reference carries, not a lower one, because it is still a reference they chose.
- A technique the person named ranks by its evidence, as any selected technique: `professional_principle`,
  or `hypothesis` when its evidence is only a hypothesis or inferred. With no value, the same rank.
- That they chose or named it is recorded (the item's `why`, the reference's text) and is the first part
  of the tie term after mandatory: it comes before every unchosen item of its rank, in the conflicts and
  for removal (a named hypothesis technique comes before an inferred preference; a chosen reference before
  an unchosen one). It is never supporting text and never removed by a count cap; only the budget removes
  it, after everything below it.
- Both are the more cautious reading. Ranking them higher than their values would put the item and its
  value on two rungs, which is what broke the hierarchy; ranking the person's choice as
  `project_instruction` would treat SOCIA's reading of a video as the person's instruction.

Because a value competes at its item's rank and the conflicts break ties by the same order, a winner
always stands before every item whose value it beat. Removing from the bottom then never keeps a losing
value while its winner goes, and nothing has to be lifted or moved.

- **Supporting text** comes last, by part (footage, transcript, brand fields, techniques for reference,
  references and patterns as data, SOCIA's guidance last). Only here may free text order things: industry
  and shared words order the reference-only techniques, data-only references and patterns among
  themselves. That decides which supporting items fill the room that is left; it never touches a ranked
  item or a value.

Removal, in two stages:

- **Count caps** (`RETRIEVAL_CAPS`), on supporting text only: 5 techniques listed for reference only, 5
  references listed as data only, 3 patterns, the lowest in the order going first. Nothing with a rank is
  capped: preferences, selected or named techniques, chosen or lending references give way only to the
  budget.
- **The character budget** (4,000 by default): units go one at a time from the bottom of the order until
  the rest fits. Mandatory units are never removed; if they alone are over the budget they stay whole,
  `budget.overBudget` is true and a `missing_data` constraint says so. Constraints (capability limits,
  rejections, missing data) are outside the budget and never cut.
- **A filled request** (a cut the decision step makes whose request names a format, platform, objective or
  chosen reference; `docs/editor/CREATIVE_DECISIONS.md` section 20 is the one explanation): the brand's
  requirements and confirmed preferences are never removed, the footage analysis, the brand line and
  SOCIA's guidance are kept ahead of everything unprotected and shed whole, guidance first, only when the
  protected parts alone exceed the budget (`budget.protectedChars` counts what is never removed; the check
  exempts protected items while kept), and with the technique plan asked for, the techniques it will not
  send are set aside before the caps and the budget (D70). Every other request is budgeted exactly as above.

The function then checks, and throws if broken: no kept item has a real rank below a removed item's (any
kind, value or not, winner or loser, chosen or not); no mandatory item was removed; no path is won by a
kept value that ranks below a removed item's value for that path.

**What was left out is recorded.** `package.budget` holds `maxChars`, `invalidMaxChars`, `chars`,
`mandatoryChars`, `overBudget` and `omitted`: each item removed, with its part, kind, entry id, source,
its real rank (null for supporting text), role (`winning_value`, `losing_value`, `ranked_note` for a
ranked item with no value in the decisions, `supporting`, `attached` for notes that travel with an item),
the paths it won, its size, the `stage` (`cap` or `budget`) and the `reason` in words. Constraints say
how many records each stage left out. A `maxChars` that is not a finite number of zero or more (NaN,
negative, infinite) falls back to the default, and the package says so: `budget.invalidMaxChars` holds
what was given and a `missing_data` constraint names it.

**Nothing ranked is shortened (2026-11-30, step 2 of the PR #444 fix).** Removal is the only way a ranked
item loses text, and it takes the whole item, on the record. Until d8bcd721 the text of a ranked item was
cut silently (a confirmed style sheet's notes to 300 characters, the objective to 300). Now kept whole:

- the objective (free text the caller puts in the request, labelled inferred; not the person's words), however long;
- every preference's text, the style sheet's notes too, and this project's temporary preferences;
- a selected or named technique's description, every reason to avoid it (not only the first), its
  capability notes and its `unsupported_capability` constraint text;
- a chosen reference, or one that lends its values: every observation SOCIA could see or hear (not only
  four), each quoted whole, and every limitation whole.

The person's words, their settings and `projectOverrides` were already whole. The person's words and
settings are quoted losslessly as a JSON string (`retrieve.ts` `quoteWhole`): every character survives, line
breaks as `\n` and quote marks as `\"`, so the quote cannot be closed early and nothing of theirs is
rewritten. Other quoted text (observations, the audience, the footage summary, a transcript, SOCIA's
guidance, a pattern's explanation) still collapses runs of white space and turns `"` into `'`; that changes no
word.

Text may still be shortened only inside supporting items, which have no rank (all in `retrieve.ts`):

- the audience, quoted to 200 characters (brand fields item);
- the footage summary, to 500; the transcript, to 600 (`TRANSCRIPT_MAX`);
- SOCIA's fuller version (`brief.expanded`) and SOCIA's guidance (`brief.guide`), to 600 each;
- a technique listed for reference only: description to 180, only its first reason to avoid it, to 100,
  capability notes to 220 and its constraint text to 200;
- a reference listed as data only: at most four observations (`OBSERVATIONS_PER_REFERENCE`), each to
  160, limitations to 160 each;
- a pattern: facts to 360, first limitation to 160, explanation to 240.

Text is also bounded before retrieval sees it, by what stores it (the style sheet keeps notes of up to 200
characters each, `lib/studioClips/style.ts`); retrieval keeps what is stored.

**A chosen reference never vanishes.** A `referenceIds` entry that retrieval cannot use (its analysis is
outdated, no row with that id belongs to this brand, or the references could not be read) becomes a
`missing_data` constraint naming the choice and why it could not be used (`provenance.library`
`references`, `entryId` the id). Constraints are never cut. Another brand's row is not read: it is named
by the id the person sent, like an unknown one.

**The evidence list follows rank.** `package.evidence` is capped at `RETRIEVAL_CAPS.evidence` (20)
distinct sources of kept preferences and techniques, taken in the same total order removal uses, so a
higher-ranked item's sources are never capped while a lower-ranked item's are listed.

Tests: `retrieveRemoval.test.ts` regressions 12 (a 461-character confirmed sheet note, a long objective,
a long selected technique and chosen reference, kept whole; a data-only reference still shortened), 13
(an outdated chosen reference, an unknown id, another brand's id, an unreadable library) and 14 (a named
technique's evidence ahead of 25 inferred preferences'); the 600-case property also checks that every
kept ranked item holds its source texts whole and the objective is whole.

**Deterministic.** The same input gives the same package whatever order the loaders return rows in: every
order ends with an id. No free-text word (industry, objective, audience, footage summary, guide, fuller
version) changes which ranked item is kept or which value wins.

Known effect: because removal takes strictly from the bottom, a large supporting item low in the order
does not let smaller ones below it stay; the budget removes everything below it first. And the order is
fixed before the conflicts, so at one rank an entry whose value the customer rejected can come before the
entry that won that path and stay while the winner goes; the decision and the `avoid` constraint still
say it lost.

Tests: `retrieveBudget.test.ts` (the reviewer's industry probe, every pair of adjacent ranks, a budget
only the mandatory items fit, 400 seeded generated cases with style sheet notes and temporary
preferences, shuffled loaders, the omission record, the two tie-breaking rules, ranked notes over
supporting text, a temporary preference under a mandatory-only budget, and the budget guard).

### What was dropped before the conflicts is recorded (2026-11-30, step 2 of the inventory fix)

Noah's rule: from the moment an item is loaded, it either reaches the package or it has a record saying
which stage dropped it and why. `package.filtered` (`FilterReport` in `types.ts`) is that record, the
sibling of `budget.omitted` (which starts at removal, after the conflicts):

- `filtered.items`: `FilteredItem` (the four Personal Editing DNA inventories D62, D63, D64 and D65 are counted in
  `filtered.counts` and never named here), one per item of this brand that the person stated, chose, named or
  confirmed (explicit, temporary for this project and confirmed preferences and the style sheet's notes,
  rejections, `projectOverrides`, chosen references, named techniques, the approved or confirmed existing
  style), and every ranked preference SOCIA holds (observed, inferred) that a scope or category filter
  dropped. Each has `inventory` (the id below), `stage` (`load` or `filter`), `library`, `kind`, `entryId`,
  `name`, its real `rank` (the rank it would have competed at; a rejection's is `confirmed_preference`, the
  rank it strikes at) and the `reason`. Where the person needs to see it in the editor's context too, a
  constraint says it (named techniques, chosen references, the existing style, a bare instruction, broken
  `projectOverrides`; rejections as `avoid`).
- `filtered.counts`: `FilteredCount`, for material with no rank of the person's own and for rows that are
  not this brand's to name: `inventory`, `stage`, `library`, `what`, `reason`, `count` (null when the number
  cannot be known: a library that could not be read, a row cap hit).
- Never named, by design (privacy): rows of another brand or owner and temporary preferences of another
  project. At most they are counted. Another brand's chosen reference id is named only by the id the person
  sent, as an unknown one is.

Choices made here (each says why):

- **Format or platform scope the request does not name (D35, D36, D41, D42): left out, with a record, for
  every kind.** Stated, temporary, confirmed, observed, inferred preferences and rejections all go the same
  way: out of the decisions, into `filtered.items` with their rank and a reason naming their scope ("applies
  to talking head only and the request named no format", or "this request is for cinematic"). Keeping them
  with the scope stated would let a value made for another kind of video decide a path for this one, which
  R10 forbids. The "format is unknown" constraint now counts every kind it left out (techniques, each
  preference kind, rejections), and a "platform is unknown" constraint does the same for platforms. A
  rejection left out because the request named no format (or platform) still stands as an `avoid`
  constraint with its scope stated, because the video may be one of those formats; it decides no path. (What a
  rejection says at one of the nine places for what a look saw is not part of that constraint: it was taken out
  in stage 1, D64.) A
  rejection scoped to a format other than the request's known one only has its record: it does not apply.
- **A brand's own kind of video (D66): left out with a record and nothing else.** A preference whose `formats` hold
  one `kind:<key>` entry (`kindScope.ts`) applies only on a cut whose request names that exact key, where it is
  weighed like a format-scoped preference on a cut for its format (at the same rank it comes first). On any other
  cut it is recorded in `filtered.items` and adds nothing: unlike D35 a kind-scoped rejection is never an `avoid`,
  and nothing says a kind is unknown, so a cut that names no kind is exactly what it would be without the kind's
  preferences. The kind's name and key are never in an item, a reason or the block (a cut names a kind only from
  the brief's "Kind of video" chooser; where a kind's own entry wins at the same rank, the decision's rule says so as
  "this cut's kind of video"). It neither carries a part of
  the captions as seen nor stands a brand-wide part aside (`conflicts.ts` `carriedFrom`). The step, what is built
  and what follows: `PERSONAL-DNA.md`, "Patterns by kind of video".
- **Category filters (D37, D40)** drop the person's preference or named technique with a record (and, for a
  named technique, a constraint): the caller asked for other sections.
- **Named techniques (D8, D39, D40).** Naming is checked before status and category. The store loader for
  retrieval now reads deprecated techniques too (`storeDeps`, `listTechniques(svc, { includeDeprecated:
  true })`), and retrieval's own status filter drops them: the smallest change that lets a deprecated
  technique the person names be seen, with no second query and no change to `listTechniques` for its other
  callers. A named technique that is deprecated or outside the requested categories gets a
  `named_technique` record with its rank and a `missing_data` constraint. A technique that is not in the
  library at all cannot be named (naming matches a loaded technique's name or id), and when the library
  cannot be read the D1 constraint says nothing from it is in the package.
- **References (D7).** The loader for retrieval reads outdated references too (`includeOutdated: true`), so a
  chosen outdated reference says "its analysis is outdated", not "no reference with this id". The
  reachable-claims constraint of a chosen reference (D49) already stood whether or not the unit is kept,
  because a chosen reference always has a rank.
- **Loader caps (D9, D16, D17).** D16's cap of 40 scan patterns is gone: every scan pattern of the brand
  reaches retrieval, the platform filter runs, and `removeFromBottom` caps patterns at 3 in the one order,
  each removal in `budget.omitted`. D9 stays the API's row cap (`API_ROW_CAP`, 1000, Supabase's default):
  a read that returns that many rows gets a constraint and a count with `count: null` (how many lay past it
  cannot be known without a second count query; none of these libraries is near it). D17 is counted: the
  study Reels of a study pattern's niches beyond the top 5 by likes (`lib/editPatterns/seed.ts`
  `studyEvidenceLeftOut`, carried on each study pattern as `evidenceLeftOut`).
- **No brand in the context (D2, D5, D10, D11).** `storeDeps` throws for the per-brand loaders instead of
  returning nothing, so the package says each library could not be read (D1). `listPreferences` and
  `listReferences` are unchanged for their other callers.
- **Existing style (D18 to D28, B1 to B3).** `existingStyle.ts` `readExistingStyle` returns each value it did
  not translate as an `ExistingDrop` (inventory id, field, whether the person set or confirmed it, what,
  why); `existingStylePreferences` is unchanged for its callers. A confirmed one is a `filtered.items`
  record at `confirmed_preference` and a `missing_data` constraint; one SOCIA only read is counted. The
  editor font `kaushan` now translates (category `script`). B3: a brand video style field the stored style
  lacks (sanitizeStyle fills a default) is no longer carried as the person's confirmed choice; it is left
  out of the value and the name, and counted.
- **A bare instruction with a brief (D31)**: a `missing_data` constraint and a record say it was ignored
  because the brief was given.
- **Order.** `filtered.items`, `filtered.counts` and the constraints made in stage 1 do not depend on the order the
  loaders return rows in: preferences and techniques are filtered in id order and the records are sorted at the end.
- **Patterns are not on the ladder.** Code and header now agree: patterns lend no style value and are
  supporting text (below every rank); `competitive_pattern` (rank 7) is a reference that lends values. The
  header of `conflicts.ts` said "reference videos and patterns"; it was fixed, not the code, because a
  pattern carries no value to compete with and ranking it would change what removal keeps.

Tests: `retrieveAccounting.test.ts` (regressions 1a to 1f, a test per recording place, and a 520-case property from
the loaders to the package: every loaded item is kept, omitted, filtered with its real rank, or counted, and the
counts reconcile per library) and `supabase/tests/editingKnowledgeAccounting.test.ts` (the same through the store
loaders on PGlite: a deprecated named technique, an outdated chosen reference, the pattern cap after the platform
filter, a context with no brand).

### Every place something is dropped or shortened before the conflicts (inventory at 32d860e0)

Built from the code at `32d860e0`, not from the description above: every `filter`, `slice`, `continue`,
early `return`, `find`, `Set`/`Map`, `short`/`quote`, `safeParse` and SQL `.eq` on the retrieval path
(`retrieve.ts` up to line 682, where stage 2 starts; the `store.ts` loaders `listPreferences`,
`listReferences`, `listTechniques`; `patternStore.ts`; `existingStyle.ts`; `performance.ts`;
`capabilities.ts`; `lib/editPatterns/seed.ts`). Nothing in this list reaches `budget.omitted`: that
record starts at stage 3. The ids are stable so tests can name them; a fix keeps its id and changes the
"record" column. The "Record today" column is the state at 32d860e0; "Record now" is what each place
records after the fix (`items`: `package.filtered.items`; `counts`: `package.filtered.counts`).

Stage: **load** (a loader or what it calls) or **filter** (retrieval's stage 1, including the text an item
is built with). Record today: **constraint** (a constraint names it), **text** (said inside the item's
own text or `why`), **nothing**.

Kinds: stated (explicit preference), temporary, confirmed (confirmed preference and the sheet's notes),
observed/inferred, rejection, projectOverrides, chosen ref, lending ref, data-only ref, named tech,
selected tech, ref-only tech, pattern, evidence.

| Id | Where | Stage | What it drops | Kinds it can affect | Record today | Record now |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | retrieve.ts:373-378 | load | A library whose loader throws: all of it | every kind from that library | constraint | constraint; counts (count null); a chosen reference also an item (D1) |
| D2 | store.ts:175 (brand() :51-53) | load | No workspace or owner in the context: every preference, with no error | stated, temporary, confirmed, observed/inferred, rejection | nothing | `storeDeps` throws for no brand: constraint and count as D1 |
| D3 | store.ts:176 `.eq(user_id)`, `.eq(workspace_id)` | load | Preferences of another owner or brand (isolation, intended) | all preference kinds | nothing | out of scope by design: another brand's or owner's rows are never read or named |
| D4 | store.ts:178 `.eq(status, active)` | load | Deprecated and removed preferences | all preference kinds, rejections too | nothing | out of scope by design: a deprecated, superseded or removed preference is withdrawn (the history keeps who and why); not read |
| D5 | store.ts:270 (brand() :51-53) | load | No workspace or owner: every reference, with no error | chosen ref, lending ref, data-only ref | chosen: constraint (as "no reference with this id"); others: nothing | as D2 |
| D6 | store.ts:271 `.eq(user_id)`, `.eq(workspace_id)` | load | References of another owner or brand (intended) | chosen ref, data-only ref | chosen: constraint; others: nothing | chosen: constraint and item (by the id sent); others: out of scope (another brand, never read) |
| D7 | store.ts:278 | load | Outdated references, before retrieval sees them. A chosen outdated reference is named with the wrong reason ("no reference with this id"): the outdated reason at retrieve.ts:500 cannot be reached through `storeDeps` | chosen ref, lending ref, data-only ref | chosen: constraint, wrong reason; others: nothing | loader returns outdated rows; retrieval drops them (stage filter): chosen: constraint with the outdated reason and item; others: counts |
| D8 | store.ts:342 `.eq(status, active)` | load | Deprecated techniques, also one the person names | named tech, selected tech, ref-only tech | nothing | no longer drops: the retrieval loader reads deprecated techniques; D39 records them |
| D9 | store.ts:179, :275, :343; patternStore.ts:50 | load | No `.limit`/`.range`, so the API's own row cap applies (Supabase default 1000; not set in this repo, not checked on the project). Past it: the oldest preferences (`updated_at` desc), oldest references (`discovered_at` desc), last techniques by id, oldest patterns | every kind | nothing | constraint and counts (count null) when a read returns `API_ROW_CAP` (1000) rows |
| D10 | retrieve.ts:204 | load | No workspace or owner: the brand's existing style | confirmed, stated, observed | nothing | `storeDeps` throws: constraint and count as D1 |
| D11 | retrieve.ts:205, :208 `.eq(id)`, `.eq(owner_id)` | load | Workspace row not found for this owner: the existing style | confirmed, stated, observed | nothing | `storeDeps` throws ("workspace was not found for its owner"): constraint and count as D1 |
| D12 | retrieve.ts:209-213 | load | Default brand: the workspace row's `brand_detail` is not read, the profile's is (the brandWorkspace seam, intended) | confirmed, stated, observed | nothing | out of scope: not a drop, the default brand's style is read where it lives (brandWorkspace seam) |
| D13 | patternStore.ts:49 | load | No pattern scope: every scan pattern (study patterns stay) | pattern | nothing | counts (`knownGaps`, count null) |
| D14 | patternStore.ts:50 `.eq(scope)` | load | Patterns of other scopes (intended) | pattern | nothing | out of scope by design: other scopes are other brands' niche data |
| D15 | patternStore.ts:53 | load | Rows stored for another brand; with no brand id, every branded row | pattern | nothing | out of scope by design: another brand's rows, dropped in the loader, never named |
| D16 | patternStore.ts:54 (`MAX_SCANNED` :28) | load | All but the 40 newest scan patterns, before the platform filter (D47), so the request's platform can get fewer than 40 of its own | pattern | nothing | cap removed: every scan pattern reaches retrieval; after the platform filter removal.ts caps patterns at 3, each in `budget.omitted` |
| D17 | lib/editPatterns/seed.ts:84-86 | load | Study pattern evidence: only rows of its niches with a URL, top 5 by likes (two genres have no niches, so no evidence, yet confidence stays medium) | pattern, evidence | nothing | counts (study Reels past the top 5, summed over study patterns); confidence unchanged |
| D18 | existingStyle.ts:89 | load | A sheet `sanitizeSheet` rejects: every sheet preference and the notes | confirmed | nothing | constraint and item (confirmed) |
| D19 | existingStyle.ts:96 | load | A sheet direction key or value not in `DIRECTION_OPTIONS`: dropped, not even carried as words (a known option with no schema place is kept as words, :99) | confirmed | nothing | constraint and item (confirmed) |
| D20 | existingStyle.ts:58-60 (used :98, :144, :146, :191, :195, :199, :207) | load | A translated value the strict schema refuses, or an empty one: the whole preference (the sheet falls back to words at :99) | stated, confirmed, observed | sheet: text; others: nothing | sheet: text (words); brand video style: constraint and item; videoStyle pacing out of bounds: counts |
| D21 | existingStyle.ts:143-144 | load | A brand font with no entry in `EDITOR_FONT_CATEGORY` (today `kaushan`, an editor font): the font is left out of the typography value; the name still says the font | stated, confirmed | nothing | `kaushan` translated (script); any other unmapped font: constraint and item |
| D22 | existingStyle.ts:145-150 | load | Brand caption position `lower` (no slot), and brand style fields never translated: caption size, highlight, animation, accent (except as an accent text box) | stated, confirmed | nothing | constraint and item: position lower; the set fields not translated (size, highlight, animation, accent) in one |
| D23 | existingStyle.ts:177 | load | A `videoStyle` `readSavedStyle` refuses (not version 1, no `read_at`, ...): every preference read from it | confirmed, stated, observed | nothing | with `confirmed_at`: constraint and item; else counts |
| D24 | existingStyle.ts:191 | load | A read text colour that is not `#RRGGBB` (and a font missing from `READ_FONT`, which covers every font today) | confirmed, observed | nothing | confirmed: constraint and item; else counts |
| D25 | existingStyle.ts:194 | load | Palette colours that are not `#RRGGBB`, and all past 8; the evidence note counts the kept ones | confirmed, observed | nothing | confirmed: constraint and item; else counts |
| D26 | existingStyle.ts:172-173, :198-200 | load | No logo spot: no preference; left or right of a logo spot (`top-left` becomes `top`) | confirmed, observed | nothing | side lost or no slot: confirmed: constraint and item; else counts (no spot is no value, not a drop) |
| D27 | existingStyle.ts:205-207 | load | Measured pacing that is not a number, negative cuts, zero seconds; values rounded to 0.1 | observed | nothing | counts |
| D28 | existingStyle.ts:175-213 | load | `videoStyle` fields never read: identity background, accent, key, characters, stage, formats, logo `what`; structure; its own `limitations`; measured palette swatches, competitors, voice | confirmed, observed | nothing | identity fields: confirmed: constraint and item, else counts; structure, limitations, swatches, competitors, voice: counts |
| D29 | existingStyle.ts:263-269, :275 | filter | A pattern's facts leave out `heroHoldSec`, hooks, on-screen text, text share, asks and notes; its evidence list becomes counts; its contradictions a count | pattern, evidence | nothing | out of scope: patterns are supporting text with no rank; their text is shortened as D59 says |
| D30 | retrieve.ts:361-363 | filter | An `instruction` with no brief | the request's bare instruction | constraint | constraint and item |
| D31 | retrieve.ts:361 | filter | An `instruction` sent with a brief: ignored | the request's bare instruction | nothing | constraint and item |
| D32 | retrieve.ts:402 | filter | Library preferences of another brand or not active (second wall over D3, D4) | all preference kinds | nothing | counts (another brand; not active) |
| D33 | retrieve.ts:406 | filter | Existing-style preferences whose workspace is not `brandId` (all of them when the context's brand and `brandId` differ) | confirmed, stated, observed | nothing | counts (never named) |
| D34 | retrieve.ts:412 | filter | Temporary preferences when the request has no project, or for another project | temporary | nothing | counts (never named) |
| D35 | retrieve.ts:411-414 | filter | Format-scoped preferences: all when the format is unknown, other formats' when it is known. A format-scoped rejection goes too, so its `avoid` constraint is not made. D39's constraint does not count these | all preference kinds, rejections too | nothing | item for every kind, with rank; format-unknown constraint counts every kind; a rejection with no format named also an `avoid` constraint with its scope |
| D36 | retrieve.ts:415 | filter | Platform-scoped preferences, all when the platform is unknown (the header says "the same holds for platforms"; no constraint says so) | all preference kinds, rejections too | nothing | as D35, with a platform-unknown constraint |
| D37 | retrieve.ts:416 | filter | Preferences outside `styleCategories` (a preference with no category, such as the sheet's notes, always passes) | all preference kinds, rejections too | nothing | item with rank |
| D38 | retrieve.ts:420-422, :524 | filter | Rejections leave the item list (they become rejections); a rejection with no value is dropped entirely. Stored rows always have a value (store.ts:74 `?? {}`), so only an injected loader reaches the drop | rejection | nothing | no longer dropped: an `avoid` constraint naming it, deciding no path |
| D39 | retrieve.ts:436 | filter | Techniques not active, checked before naming, so a named one goes too (second wall over D8) | named tech, selected tech, ref-only tech | nothing | named: item and constraint (naming checked first); others: counts |
| D40 | retrieve.ts:437 | filter | Techniques outside `techniqueCategories`, checked before naming, so a named one goes too | named tech, selected tech, ref-only tech | nothing | named: item and constraint (naming checked first); others: counts |
| D41 | retrieve.ts:441, :462-464 | filter | Unnamed format-scoped techniques. Counted only when the format is unknown, and the constraint counts techniques only (not D35, D36, D42) | selected tech, ref-only tech | format unknown: constraint (a count); format known: nothing | counts; format-unknown constraint counts every kind (D35 too) |
| D42 | retrieve.ts:442 | filter | Unnamed platform-scoped techniques, all when the platform is unknown | selected tech, ref-only tech | nothing | counts; platform-unknown constraint |
| D43 | retrieve.ts:454 | filter | A technique's shared words in its `why`, after 6 | selected tech, ref-only tech, named tech | nothing | out of scope: every shared word orders (`words`); only the explanation in `why` lists six |
| D44 | retrieve.ts:470 | filter | References of another brand or outdated (second wall over D6, D7) | chosen ref, lending ref, data-only ref | chosen: constraint (:495-506); others: nothing | chosen: constraint and item; others: counts (another brand never named) |
| D45 | retrieve.ts:471 | filter | Unchosen references whose known format is not the request's known format | lending ref, data-only ref | nothing | counts |
| D46 | retrieve.ts:512 | filter | Patterns of another brand (second wall over D15) | pattern | nothing | counts (never named) |
| D47 | retrieve.ts:513 | filter | Patterns for another platform. Study patterns are all `instagram`, so a TikTok, YouTube or Facebook request gets none | pattern | nothing | counts |
| D48 | retrieve.ts:552-559 | filter | `projectOverrides` the schema refuses: the whole object, every path, for one bad path | projectOverrides | constraint (names the bad paths) | constraint and item (rank project_instruction); the whole object is still refused |
| D49 | retrieve.ts:325-340 | filter | A reference's characteristics and observations it could not have seen or heard (no footage: every section but audio, pacing and hooks too) | chosen ref, lending ref, data-only ref | constraint (:644), kept only when the unit is ranked or kept (:732) | unchanged: a chosen reference always has a rank, so its constraint stands whether or not it is kept |
| D50 | retrieve.ts:604 | filter | A reference-only technique's style values | ref-only tech | text (`why`, :455) | text (unchanged) |
| D51 | retrieve.ts:620 | filter | A selected or named technique the editor cannot carry out: its values are not a candidate | selected tech, named tech | constraint (`unsupported_capability`, :610) | constraint (unchanged) |
| D52 | retrieve.ts:629, :639-641 | filter | A data-only reference's characteristics: not lent and not written anywhere in its text | data-only ref | text (`why`) | text (unchanged) |
| D53 | retrieve.ts:627; performance.ts:79-85 | filter | A stored baseline under 5 posts or with a zero median | chosen ref, lending ref, data-only ref | text (performance line) | text (unchanged) |
| D54 | performance.ts:114-123 | filter | The performance line leaves out likes, comments, shares, saves, the publish date, a fresh metrics date and the relevance | chosen ref, lending ref, data-only ref | nothing | out of scope: the metrics are SOCIA's reading of someone else's video, not the person's; the line carries relative performance |
| D55 | retrieve.ts:580 | filter | A preference's platform scope is not in its text (format scope is) | all preference kinds | nothing | fixed: a preference's text says its platform scope |
| D56 | retrieve.ts:601 | filter | Every technique's text: purpose, use cases, examples, mistakes, evaluation, hook parts, related and conflicting techniques are not in the package | named tech, selected tech, ref-only tech | nothing | out of scope: the item carries name, description and avoid cases; the rest stays in the library by id and version, nothing the person stated |
| D57 | retrieve.ts:599-601, :609-610 | filter | Reference-only technique shortened: description 180, first avoid case only at 100, capability notes 220, constraint text 200 | ref-only tech | nothing | supporting text shortening, documented above |
| D58 | retrieve.ts:633, :637 | filter | Data-only reference shortened: 4 observations, each 160; limitations 160 each | data-only ref | nothing | supporting text shortening, documented above |
| D59 | retrieve.ts:660, :663 | filter | Pattern shortened: explanation 240, facts 360, first limitation only at 160 | pattern | nothing | supporting text shortening, documented above |
| D60 | retrieve.ts:569 | filter | Audience quoted to 200 | brand fields (supporting) | nothing | supporting text shortening, documented above |
| D61 | retrieve.ts:668-671 | filter | Footage summary 500, transcript 600, SOCIA's fuller version 600, SOCIA's guidance 600 | supporting text | nothing | supporting text shortening, documented above |
| D62 | cut.ts `holdingBack`, with `lib/editingDna/cutAuthority.ts` `HELD_UNTIL_CONFIRMED` | load | Preferences made in My Editing Style (Personal Editing DNA), on a cut made under the existing behaviour: the customer has not confirmed the brand's editing profile | all preference kinds made there, rejections too | did not exist | counts (a count and the reason; never named). Not dropped once the profile is confirmed |
| D63 | cut.ts `holdingBack` (marks), with `lib/editingDna/cutAuthority.ts` `SET_ASIDE` and `holdBackFor` | load | Preferences the customer set aside in My Editing Style (taken out, or replaced by a copy that is still in use), on a cut governed by the confirmed profile | any preference that stands outside the profile | did not exist | counts (a count and the reason; never named). Not dropped under the existing behaviour: there the marks are not read and the preferences are read as before |
| D64 | retrieve.ts (stage 1, before the brand's preferences are listed), with `conflicts.ts` `withoutSeen` | filter | What a preference, or a request's project settings, says at a place that holds what was SEEN or HEARD in the brand's own videos (`style.ts` `FOUND_LEAVES`, Personal Editing DNA; the four for what was heard: `PERSONAL-DNA.md`, "Heard in a brand's videos: counted and shown"): the whole preference where it says nothing else and no part of it is carried (D65), that part of it otherwise. (A preference that says nothing else and has a part carried is in no D64 count: it is used, for the carried part only.) | all preference kinds, rejections too | did not exist | counts (a count and the reason; never named). Nothing of it reaches an item, a decision, a constraint or the block in a look's words, so a confirmed one costs a cut no room (three parts of the captions as seen are carried into the editor's own places: D65) |
| D65 | retrieve.ts (stage 1, with D64), with `conflicts.ts` `carriedFrom` and `existingStyle.ts` `savedOnCaptions` | filter | The parts of a stated, confirmed preference's captions as seen (a "no", SOCIA's own note and one project's instruction are not counted here: nothing is ever carried from them) (`captions.seen`) that name one of the editor's own choices exactly; no other part of what was seen is counted here (`conflicts.ts` `SEEN_IN_EDITOR_TERMS`: the caption box, the slot, key words): carried into `captions.background`, `captions.placement` and `captions.highlight`, or not carried, for one of three reasons: something already speaks to that setting (the same preference; another preference of the brand, one project's only on that project's cuts; this project's settings; a newer answer about what was seen); the brand has a caption setting or any note on its approved style sheet saved for its videos (a note stops every part, whatever it is about, because nothing reads its words: it is not said to speak to the setting); or what the brand saved could not be read, or the detail a loader gave was another brand's | explicit, confirmed preferences only | did not exist | counts (two counts, carried and not carried, each with the reason; never named; zero counts are not recorded). A carried part is then a value of the preference at the editor's own place, weighed and applied like any confirmed preference for that setting. The count is taken before the format, platform, project and style-category filters, so a part of a preference for some kinds of video is counted as carried and then used only on a cut for them. For a preference that says nothing but what was seen, the package's record of evidence holds a fixed sentence in place of its own note, which lists the look's words |
| D66 | retrieve.ts `prefApplies` (stage 1, before the format and platform scopes), with `kindScope.ts` | filter | A preference for one of the brand's own kinds of video (`formats` holding exactly one `kind:<key>` entry): left out unless the request names that exact key (`EditingContextRequest.kind`; passed only by `buildFromBrief`, from the brief's "Kind of video" chooser: `lib/editingDna/cutKinds.ts`). A malformed or mixed kind scope never applies | all preference kinds, rejections too | did not exist | item with its real rank, like D35, and nothing else: no `avoid` constraint for a rejection and no "kind unknown" constraint. The reason never names the kind or its key |
| D67 | retrieve.ts (as soon as the techniques are read, before every other filter) | filter | Techniques marked `reach: "editor_rule"` (`types.ts` `TECHNIQUE_REACHES`): rules the editor already applies. Held apart in the package's `editorRules` (active ones only; a deprecated one is counted under D39), never named, selected, listed, budgeted or sent, and lending no value; counted in `stats.considered` as rows read | editor rules | did not exist | counts; the active ones listed in `editorRules` for the decision record (`lib/creativeDecision/editorRules.ts`) |
| D68 | retrieve.ts (as soon as the techniques are read, with D67) | filter | Techniques that are a combination of techniques (`types.ts` `combinationSpec`): held apart, never named, selected, listed, budgeted or sent, lending no value; counted in `stats.considered` as rows read (a deprecated one under D39) | combinations | did not exist | counts; an active one whose members are all eligible for the request, one selected, is returned in `combinations` as a structured group ("Technique fields and combinations") |
| D69 | retrieve.ts (as soon as the techniques are read, with D67 and D68), with `stagedFlag.ts` | filter | Techniques marked `reach: "staged"` while `EDITING_KNOWLEDGE_STAGED` is not exactly "1": set aside before naming, selection, the knowledge block, the budget and style lending; counted in `stats.considered` as rows read (a deprecated one under D39). With the setting "1" this row does not apply: they are text techniques | staged techniques | did not exist | counts; the ids of those that would have been eligible (and of combinations with a staged member whose members all would have been) in the package's `staged` |
| D70 | retrieve.ts (after the conflicts, before the caps and the budget), with `RetrievalDeps.planBound` (`cut.ts` `requestFor`) and `lib/creativeDecision/plan.ts` `sentIds` | filter | On a cut the decision step makes whose request was filled (`docs/editor/CREATIVE_DECISIONS.md` section 20) and with the technique plan asked for: every technique the plan does not send (`guide` or `execute`), set aside with its capability lines; its values were already weighed on the ladder, and the plan's record names those it kept on the record only | techniques, selected or listed for reference | did not exist | counts |

Called by `existingStyle.ts` from outside `lib/editingKnowledge` and `lib/editPatterns` (bounds what
retrieval reads; ids for tests too):

| Id | Where | Stage | What it does | Kinds | Record today | Record now |
| --- | --- | --- | --- | --- | --- | --- |
| B1 | lib/studioClips/style.ts:166 | load | Sheet direction: keys and values must match `^[a-z]{2,16}$`; at most 12 | confirmed | nothing | constraint and item |
| B2 | lib/studioClips/style.ts:161, :167 | load | Sheet notes: each cut to 200, empty ones removed, at most 8 | confirmed | nothing | constraint and item (notes past the 8th, notes over 200) |
| B3 | lib/studioClips/style.ts:181-199 | load | Brand style: a missing or invalid field is replaced by a default, which existingStyle then carries as explicit, confirmed (not a drop: a substitution) | stated, confirmed | nothing | a defaulted field (nothing stored) is not carried as the person's: left out of the value and the name, counted; a value the person stored that `sanitizeStyle` refuses: constraint and item, by field (2026-12-01); a style that is not an object: constraint and item |
| B4 | lib/videoStyle.ts:270-274 | load | `readSavedStyle`: the shape check behind D23 | confirmed, observed | nothing | as D23; an identity it lets through that is not a set of fields: named (confirmed) or counted (2026-12-01); a truthy `confirmed_at` that is not a date: the style is confirmed (as in the app) and a confirmed record says its date could not be read |
| B5 | lib/studioClips/style.ts `sanitizeSheet`; existingStyle.ts `readExistingStyle` | load | "Cut every pause" that is not true or false; a field a sheet does not have; `brand_detail.video` that is not an object (2026-12-01) | confirmed | nothing (the reader threw or dropped it) | constraint and item |

Not in this list because they come at or after the conflicts: `retrieve.ts:688` (the conflicts' input:
units with a candidate and a style; a candidate always has one), `conflicts.ts`, `removal.ts` (count caps,
budget), `retrieve.ts:732` (which constraints stay), `:738`, the evidence cap (`:746-755`) and assets passed
as id and role only (`:775`).

### What goes where

From docs/editor/CREATIVE_DECISIONS.md section 2:

| Input | Package part | Kind |
| --- | --- | --- |
| `brief.prompt` (the person's words) | `customer_instructions` | `customer_instruction` |
| `brief.chosen` (settings the person chose) | `customer_instructions`, labelled as settings | `customer_instruction` |
| `projectOverrides` (structured by the caller) | `customer_instructions`, "For this project only" | `customer_instruction` |
| `brief.expanded`, `brief.guide` (SOCIA's) | `socia_guidance` | `internal_guidance` |
| `instruction` without `brief` (author unknown) | not used; a `missing_data` constraint says so | |
| footage summary, transcript | `footage_analysis`, `dialogue`, quoted | `data` |
| industry, audience | `brand` | `data` |
| preferences, incl. the existing style | `personal_dna` | `preference` |
| techniques | `professional` | `technique` |
| references, patterns, explanations | `competitive`, quoted | `data` |
| objective, platform | `business_objectives`, `platform_requirements` | `requirement` |
| what a technique needs that the editor lacks | `capabilities` | `capability` |

`BriefParts` is defined locally with the same shape as `lib/studioClips/briefParts.ts` (PR #441, not
merged). Words from SOCIA's guidance never order retrieval. `brief.prompt` is the only way in for the
person's words: a bare `instruction` has no author, so it is never carried as theirs. Nothing reads words into a style: an explicit
instruction for this project arrives already structured as `projectOverrides`. The content format comes
from the request (or footage understanding, passed in by the caller); the brand's industry informs
relevance and never sets the format. Asset roles are passed through and counted nowhere, so alternative
takes add no weight.

The five decision sections are always present. Phase 2 fills `creativeDirection` (personal,
professional and competitive items) and `businessObjective` (passed through); `footageUnderstanding`,
`contentClassification` and `editingExecution` are empty with the reason.

`stats` records `latencyMs`, `considered` (entries examined), `returned` (items in the package) and
`chars` (their text). Measured in `retrieve.test.ts` test L against 1,025 entries (500 synthetic
techniques plus the seed, 200 preferences, 300 references): 32 items, 3,815 characters, about 3 ms on a
laptop run alone (2026-11-30, after step 2 of the PR #444 fix: ranked items are no longer shortened, so
fewer fit the default budget; it was 33 items, 3,618 characters). Through the store on PGlite (44
entries): 19 items, 3,616 characters, about 4 ms (was 20 items, 3,971).

A library that cannot be read is a `missing_data` constraint, never an empty silence. `storeDeps(ctx,
svc, { patternScope })` builds the loaders over the store; tests pass their own. Its `brand_detail`
loader follows the `brandWorkspace` seam of `lib/context.ts`: a default brand's style is the owner's
`profiles.brand_detail`, a second brand's is its workspace row's.

### Existing style, read not copied

`lib/editingKnowledge/existingStyle.ts` reads the brand's existing style from `brand_detail` at
retrieval time, without writing it to `editing_preferences`:

- `video.sheet`: the style sheet the person approved (a sheet is only saved on approval). Its direction
  choices are translated field to field (pace calm = rhythm slow, transitions cuts = hard cuts, minimal);
  choices with no place in the schema (music mood, what leads) and the notes are carried as words.
- `video.brand.style`: the brand's video style, saved by an owner or Admin (text box, font, caption style).
- `videoStyle`: the look read from the account's own Reels. Its identity (font, text colour, palette,
  logo) is confirmed only once `confirmed_at` is set; its measured pacing stays an observation.

A style the person approved (the sheet, the brand video style) or confirmed (`videoStyle` with
`confirmed_at`) is kind `explicit`, confidence `confirmed` (brief section 4: "directly requested or
confirmed it"). What SOCIA only read (an unconfirmed `videoStyle`, the measured pacing) is kind `observed`
with the observation rule's lower confidence. The provenance names the field
(`brand_detail.video.sheet.direction.pace`).

#### Saved styles of any shape (2026-12-01, the narrow fix to the reader)

Until 4f60bb46 a saved style of a shape the reader did not expect made retrieval throw: `readSavedStyle`
(`lib/videoStyle.ts`) checks only the version, `read_at`, that there is an identity and a list of sources, and
the reader then called list and text methods on the identity's fields (a palette that is a string, a logo spot
that is a number, formats that are not a list, a source that is null, a sheet choice named `constructor`).
`existingStyle.ts` now checks each field before it uses it and never throws:

- **Field by field.** A field of a shape the reader does not expect is an `ExistingDrop` by name (palette and
  formats not a list, logo or logo spot not words, type not words, an identity that is not a set of fields, sheet
  choices or notes that are not a set or a list, a note that is not words, "cut every pause" that is not true or
  false, a field a sheet or the editor's style does not have, `brand_detail.video` or `video.brand` not an object).
  The rest of the style is still read. Lookups by stored words use own properties only.
- **Invalid values the owner stored** in the brand video style (any field `sanitizeStyle` refuses: font, accent,
  text box, caption position, size, box, capitals, style, highlight, animation, caption font, caption edge,
  "same as the text") are each recorded by name (B3), so retrieval names them in `package.filtered` at
  `confirmed_preference` with the reason and a constraint, as for every other confirmed drop.
- **Defaults.** Only a field the person stored nothing in (absent, or null) is "a default nobody chose" and is
  counted. A value they stored that the editor refused is theirs and is named (above), never counted as a default.
- **The words about the type.** When no typography value survives (font and text colour both unusable), a
  non-empty `identity.type` is kept as the text of the same ranked item (`brand_detail.videoStyle.identity.type`,
  no style value, confirmed when the style is confirmed), not lost.
- **Fields the reader knows and did not translate** are named too: caption font, caption edge (its own record,
  `brand_detail.video.brand.style.captions.textBox`, so personalisation can respect it; PR #445), "same as the text",
  the read font's name, and any identity field the reader does not know, and anything in a logo besides its spot and
  what it is.
- **The text box "None" says no shadow.** A saved brand video style's text box `plain` (the Style tab's "None": no
  box, no outline, no shadow) is translated to no background and `typography.shadow: false`, in the same item, rank
  and provenance as the style's font (`brand_detail.video.brand.style.text`). `none` (the Style tab's "Soft shadow")
  stays no background, with the shadow left to the default.
- **Confirmed means what the app means.** The app shows a video style as saved when `confirmed_at` is any truthy value
  (`components/brand/VideoStyleCard.tsx`, `lib/videoStyleLoad.ts`), and the reader decides it the same way
  (`existingStyle.ts appConfirmed`). The date is an ISO date and time as stored, or a plain ISO date ("2026-11-01"),
  taken as that day at 00:00 UTC. A truthy value with no readable date (`true`, `1`, an object, other words, a day
  that does not exist) still confirms the style; no date is made up for it, and a confirmed record (B4,
  `brand_detail.videoStyle.confirmed_at`) says the confirmation date could not be read. An empty string, `0`, `false`
  and null confirm nothing, as in the app.
- **The brand video style preset** (`video.brand`) holds its style and the frame size it was saved at. A stored size
  that is not one of the editor's sizes (`lib/studioClips/types.ts ASPECTS`) and any other field of the preset are
  confirmed records by name (B3).
- **Measurements of a shape the reader does not expect** (`measured` or `measured.own` not a set of named
  measurements) are counted (D27) like the other malformed measurements: they are SOCIA's reading, not the person's.
- **Record names have a length limit.** A stored key shown in a record's name or field is kept as it is up to 120
  characters and shortened past that (`shown`), and a record's name past 300 characters is shortened, saying how long
  it was (`named`), so a huge stored key or a long list cannot bloat the package. The full path stays in `fields` for
  the accounting tests.
- **The call site** (`retrieve.ts`, `readExistingStyle`): if the reader throws all the same, retrieval goes on
  without the existing style and says so (a `missing_data` constraint and a D1 count with `count: null`), exactly as
  for a library that could not be read. Reason: before, the reader ran outside `load()`'s try/catch, so one bad field
  failed the whole request. Test: `existingStyleReader.test.ts` section 5 makes the reader throw (it fails without
  the guard).
- `ExistingPreference.fields` and `ExistingDrop.fields` list the stored fields each one accounts for. They are for
  the accounting tests and are not put in the package.

Every case in `existingStyleCompatCases.ts` (the well-formed saved styles of the existing tests, under four requests,
with and without competing preferences) gives exactly the package acdc58a0's code made for it:
`existingStyleCompat.snapshot.json` holds those packages, captured by running acdc58a0 on a scratch copy, and
`existingStyleReader.test.ts` section 8 asserts equality. This is not exact backward compatibility for every
well-formed style. What differs: a video style format's name is now readable in the D28 record (acdc58a0 wrote
`formats [object Object]`); fields acdc58a0 dropped with no record are now named (the read font's name, caption font,
caption edge, "same as the text", identity and logo fields the reader does not know, a preset field other than style
and size); a saved text box `plain` is now translated (no background and no shadow) where acdc58a0 recorded it as
untranslated (no case in `existingStyleCompatCases.ts` has one, so the snapshot did not change); and a `confirmed_at`
that is truthy but not words now confirms the style, as in the app (above).

Tests: `lib/editingKnowledge/existingStyleReader.test.ts` (the review's reproductions; 640 generated malformed
`brand_detail`s, each field of `video.sheet`, `video.brand` and `videoStyle` in turn, where every stored field the
person set is accounted for and every confirmed record reaches `package.filtered` with its rank and a constraint;
200 cases at 8 budgets from 0 to 1e9 with a saved style present, checking that removal never lets a lower-ranked
value stay or win over a higher one; the snapshot) and `supabase/tests/editingKnowledgeSavedStyle.test.ts` (a
confirmed video style with a string palette on a real profile, beside a stored explicit preference).

Known limits, left as they are by this fix:

- **A confirmed video style with no readable date** (`confirmed_at` truthy but not a date) is confirmed with no
  `confirmedAt`, so it loses a same-rank tie-break to a dated preference.

- **The sheet's approval date.** `sanitizeSheet` (`lib/studioClips/style.ts:170`) dates a sheet with no valid
  `at` now, so the evidence and the source say "approved" today and the package changes from run to run. Fixing it
  is more than one line in the reader, so it was left.
- **Saved templates** (`video.templates`) are not read and not recorded. The brand video style's size
  (`video.brand.width`, `height`) is not a style value; a size that is one of the editor's sizes is not recorded (one
  that is not is, above).
- **Superseded or removed preferences** are counted (D32), not named.
- **The rank question** (where a chosen reference and a named technique rank) is open, above.
- **The pattern store's other-brand rows** are dropped in the loader (D15) and counted, never named.
- **What SOCIA only read** (an unconfirmed video style, the measurements) that is malformed is counted with its
  reason, as before, not named or put in a constraint: it is not the person's.
- `identity.fontMatch` is SOCIA's own record (worked out again from the read) and is not read or recorded. A
  sheet's `sources` are its record, not a choice, and are not recorded.

Patterns come from `lib/editingKnowledge/patternStore.ts` `loadBrandPatterns` (the brand's scan
patterns and the study patterns). It reads the Phase 2 columns (`id`, `workspace_id`, `contradictions`,
`explanation`, `explanation_basis`), keeps only rows stored for no brand or for this brand (a scope can
hold another of the owner's brands' rows), and throws on a read error so the package says so.
`lib/editPatterns/store.ts` `loadPatterns` is unchanged for its own callers. Each becomes an observed-facts item and, when there is one, a separate explanation item
labelled as a hypothesis that does not show cause. An explanation stored as "measured" is read as a
hypothesis.

### Relative performance

`lib/editingKnowledge/performance.ts`. Absolute numbers, relative performance, engagement and recency are
separate fields. The baseline is the `lib/postResults.ts` rule: the median of the account's own posts,
at least `MIN_SAMPLE` (5). Above the usual from 1.3 times, below it under 0.7 (the thresholds of
`lib/postVerdicts.ts`). Without a baseline the class is `unknown` and the limitation is stated. Every
performance line ends with "How a video performed does not show that any editing choice in it caused the
result."

## Competitive library: where references and patterns come from

Phase 5, items 5a to 5d (2026-12-07). This section is the one explanation; the code comments point here.

### Before the knowledge switch is set for any account

Nothing below is written for an account the editing knowledge switch is off for, which is every account today. Before
the switch is set for one (`editing_knowledge_accounts`, with `EDITING_KNOWLEDGE=1`), the privacy page must first say
what is kept about other accounts' Reels; that is the owner's decision, and `app/privacy/page.tsx` is not changed here
(the sentence proposed for it is in `ACCEPTANCE-TRACKER.md`, row 5d). Today it says "Each new research run replaces
the last playbook and patterns", which stays true of the scan with the switch off. With the switch on, this is what
is kept:

- **What, per Reel** (a `reference_videos` row for the brand): the public link, always rebuilt as
  `instagram.com/reel/<code>/` from the Reel's own code (`source_ref`, "instagram CODE"); when it was published; its
  published views, likes and comments with the date they were read; its multiple of the account's usual (in a
  limitation line); the pace ffmpeg measured; and the schema's own enumerated values, each marked "described" (a
  model's reading). The brand's own niche is the row's `industry`. Never the account's handle or display name, the
  words on screen, the caption, or any of a model's free-text descriptions: that wording stays only in the playbook,
  which the next research run replaces. (Until 2026-12-07 the scan kept the handle; it no longer does. A row written
  before then, which exists only where the switch was on for an account, still holds it in `account_handle`; retrieval
  never prints it (`retrieve.ts` names no reference of these three sources by its account, whatever the row holds).
  Proposed, not run, to clear such rows: `update public.reference_videos set account_handle = null, account_name =
  null where source in ('competitor', 'discover', 'user_selected') and (account_handle is not null or account_name is
  not null);`. The update itself writes a history copy, and the earlier copies keep the handle until the brand is
  deleted: see the history point below.)
- **How long** (`references/save.ts` `RETENTION`, the one statement in code):
  - a niche scan's references (source `competitor`): until the brand's next scan that finishes with the switch on,
    which removes the earlier ones not in it after saving its new patterns (the weekly refresh starts one for a
    playbook older than a week);
  - a trend watch's (source `discover`): until the brand's next trend watch run with the switch on, which removes the
    earlier ones not in it (only when all of its own were written, so a failing run never empties them);
  - a started Reel's (source `user_selected`): at most 30 days from when it was saved, and only the brand's newest 10.
    The 30 days do not wait for another write: the niche scan's scheduled job (`app/api/jobs/niche-scan`, every two
    minutes by `supabase/niche-scan-cron.sql`; the sweep at most once an hour in a server process) removes every
    brand's started Reels older than 30 days whatever the switch says (`save.ts` `sweepOldStartedReferences`, from
    `run.ts` `closeStale`). The newest 10 is applied when a brand's next reference is written with the switch on. If
    that scheduled job is not running in production, a started Reel is removed the next time SOCIA writes a reference
    for the brand, and no later than when the brand is deleted.
  A brand whose scans and runs stop keeps their last references until the brand is deleted. If the switch is later
  turned off for the account, nothing removes what is already there; a write with the switch off neither writes nor
  removes. One row per Reel per brand: a Reel a second source meets is the row the first source wrote, kept under
  that source's rule. So a Reel the scan wrote first and a person then starts from stays the scan's reference and goes
  when the scan replaces it, not after 30 days; a Reel a person started from first stays theirs and goes after 30 days,
  even if a later scan or trend watch meets it.
- **A person in a brand.** A started Reel is written for the brand of the request: an owner's own session, or for an
  invited Admin or Member the service-role client acting for the owner (`lib/context.ts`), recorded in the history as
  that person. A Member's is saved like the owner's (`supabase/tests/editingKnowledgeReferences.test.ts`).
- **A copy in the history table.** Every insert, update and delete of a `reference_videos` row also writes a full
  copy of the row to `editing_knowledge_history` (Phase 2's triggers, "Versioning" above). Those copies are not
  removed with the row and nothing prunes them: they are kept with the brand until the brand is deleted (the history
  row's `workspace_id` cascades). Proposed, not run, to prune them with the row's own retention: `delete from
  public.editing_knowledge_history where library = 'references' and changed_at < now() - interval '30 days' and not
  exists (select 1 from public.reference_videos r where r.id::text = entry_id);` (copies of references removed more
  than 30 days ago). It is the owner's decision; it also removes the record of who removed them.
- **A competitor look** (5d, below): kept once per Reel in `video_observations` under `ig:<code>`, shared by every
  brand, holding nothing about any brand; it has no retention of its own and is kept until SOCIA removes it.
- **YouTube:** no YouTube Short is kept as a reference. YouTube's developer policies have rules on refreshing or
  deleting other channels' data that nothing in the repo addresses yet; until they are checked, the mapper gives no
  reference for a Short. (A Short still counts in the scan's patterns, as on main, with no reference id.)

### Sources

Only data SOCIA already holds. Nothing new is fetched, collected or asked of a model to write a reference.
`lib/editingKnowledge/references/map.ts` maps each source (pure); `references/save.ts` is the one writer, through
`store.ts` `saveReference`.

| Source | `source` | What it gives | `availability` |
|---|---|---|---|
| Niche scan, a studied Instagram Reel (`WatchedReel`) | `competitor` | Published numbers; pace measured by ffmpeg (when the file was read); hook kind, ask kind and words on screen or not, as a model read them (only when frames inside the video were read) | metadata; thumbnail when a model saw the cover; footage when the pace was measured or frames were read |
| Trend watch (`reel_watches`, `Watch`) | `discover` | Words on screen or not, and how many people, as a model saw them | footage only (no numbers, no cover) |
| "Make a video like this" (the brief's Reel code) | `user_selected` | Its link only; nothing seen (the editor reads it in the person's browser, and what the browser sends is not taken as a fact about the Reel) | nothing: `metadata` false, status `pending`, a limitation says only the link is held |

**Wired.** All three, each asking the switch exactly as a cut does (`flag.ts` `editingKnowledgeFor`: the server's
master setting, then the brand owner on the account list, read at the moment of the write; off when anything cannot be
read), and each best effort: it never throws into its caller, returns by its own deadline (every database call raced
against it, a late answer ignored, never awaited) and counts what it wrote, failed and skipped.
- The niche scan: `lib/nicheScan/run.ts`, in its write step. Off, the scan writes and removes no reference and saves its patterns exactly as it did before: a pattern's sources (the Reels it was counted from and the ones that went against it) are stored with it only for an account the switch is on for. On,
  it saves the studied Reels as the brand's references, saves its patterns naming them, then removes the brand's
  earlier scan references and its started Reels past their time. All of this shares one 15 s deadline
  (`SCAN_REFERENCES.budgetMs`) inside the write step's 70 s (`STEP_MS.write`). What the deadline cuts short is done by
  the next scan.
- The trend watch: `lib/trendWatchServer.ts` `keepAsReferences`, at the end of each run for a brand that reached the
  ranking (whether or not it watched anything new): the brand's niche Reels that already have a finished watch, in its
  ranking order, at most 20 (`WATCH_REFERENCES`), within 10 s. With `EDITING_KNOWLEDGE` not 1 it returns before
  reading anything. The run's own result and log line are unchanged apart from the count it adds to the log.
- "Make a video like this": `app/api/studio/projects/[id]/brief/route.ts`, after a cut is made from a reference with
  an Instagram Reel code (Discover's hand-over or a pasted Reel link), scheduled after the answer is sent
  (`lib/background.ts`), for the request's own brand and person (never a brand named in the body), within 10 s. With
  `EDITING_KNOWLEDGE` not 1 nothing is scheduled.

**What a reference holds (5b).**
- Measured, `basis: "measured"`: `pacing.durationSec`, `avgShotSec` (mean over the measured window, at most 30 s),
  `cutsPerMin`, `openingShotSec` (the first cut), `shotLengthCv`, and one `shot` observation per measured shot. A
  number that is not usable (not a number, negative, beyond an hour, a first cut after the measured length) drops
  that value only, never the Reel and its published numbers.
- A model's reading of frames, marked "described" and said in `limitations`: `hooks.kinds: ["text"]` when the hook's
  words are words read on screen; `cta.kind` when the ask's words were read on screen (send to = share, tag and comment
  for = comment, follow, visit, save); a fixed "words on screen" observation. A match needs at least 4 letters or
  digits and whole words (`map.ts` `wordsOnScreen`), so a hook of emoji or punctuation, or one letter, never counts. A
  hook or ask from the caption alone is not the video's and is not kept.

**What a reference never holds.** Anything heard (SOCIA gets no audio of other accounts' videos). A visual value
without footage: a cover-only or caption-only read keeps numbers only, and the database refuses otherwise
(`reference_videos_metadata_only_check`). A content `format`: a Reel format is not one of the schema's formats, and a
reference with a format lends its values to cuts in that format (retrieval rule 3), so these references reach a cut
only as data. A performance class or baseline: these sources keep the multiple but not the account's sample size, so
`performance` stays `unknown`.

**Brand and isolation.** A reference belongs to the brand whose scan produced it (owner and workspace of the scan's
job). The job writes with the service role, which the database's workspace guard lets through, so the switch check
and the writer both check that the workspace is the owner's and save nothing otherwise. A brand with no workspace gets
none. The same public Reel met by two brands is two rows, one each; one brand's scan never removes another's. Held by
`supabase/tests/editingKnowledgeReferences.test.ts`.

**Patterns say where they come from (5c).** `lib/editPatterns/fromScan.ts`. Which patterns a scan makes is unchanged
(the playbook's rule: 2 Reels from 2 accounts), because `edit_patterns` are read by live features with no switch. The
competitive library is stricter: `patternStore.ts` `loadBrandPatterns` (retrieval, behind the knowledge switch) leaves
out a scan pattern counted from fewer than 3 Reels (`LEND_MIN_REFERENCES`, by `observed.reels`), as too thin to give a
cut. Every pattern carries:
- `reference_ids`: the brand's reference ids of the Reels it was counted from, the agreeing ones first, then those
  that went against it (a Reel with no reference, because the switch is off, it is a Short or its save failed, is
  counted but has no id);
- how many agree: `observed.reels`, with `evidence` (top 6) and `observed.medianMultiplier`;
- `contradictions`: every Reel of the same format that did worse than its account's usual, each with its multiple.
Relative performance is the multiple on each piece of evidence and contradiction (views or likes against the
account's own median; `null` without one). `patternStore.ts` reads `reference_ids` onto the pattern for the decision
step and puts it in no text; a database without the column is read without it. An id has no foreign key: the scan
removes the last scan's references only after its new patterns are saved, so a saved pattern does not name a removed
one; if a pattern save fails, the old references stay until a scan saves both. A reader still takes an id with no row
as a reference that was replaced. Retrieval's pattern line is unchanged except that a pattern with contradictions
gains its count (" N videos went against it."), as Phase 2 already wrote it. Before `editing-knowledge.sql` has added
the columns, patterns are saved without them.

**A competitor video's look (5d).** `references/look.ts` (the guarded look), `references/scanLook.ts` (its one
caller), `references/lookMap.ts` (what is put on the reference). The typography and composition of a public Reel are
read from the shared per-video store (`lib/videoObservations`) under its public key `ig:<short code>`: looked at once,
by whichever brand meets it first, and read by every brand after; the row holds what was seen and nothing about any
brand. A paid look goes only through the study's guarded path (`lookWithStills`), with the guards fixed in `look.ts`:
`EDITING_DNA_LOOK=1` on the server, today's automatic-job AI ceiling (`lib/jobBudget.ts`, job `competitor-look`, its
cost added to the day's job total, nothing charged to the customer), and at most 10 cents a video by its estimate. A
caller can only tighten them. One look asks for every look kind still open (typography, composition, techniques,
colour) in one call, as a study's look does; 5d reads typography and composition.
- **Where it is called, and why there.** Only the niche scan, after its references are saved. A look needs stills from
  the Reel's own file, taken by SOCIA's server, and a measurement of the video to choose the frames from; the scan
  studies and measures the Reels and knows each one's account. Frames a browser sent ("make a video like this") are
  never used: what is kept under a public key is read by every brand. The trend watch pays for its own, different
  reading (`reel_watches`: a few frames described in words), not a look, so there is nothing of it to reuse and it
  calls no look.
- **The job's state is untrusted.** `intelligence_jobs.result` is written by the server, but the owner's own session
  can update that row (`supabase/intelligence.sql`), so nothing in it decides what is looked at, under which key, or
  how many are paid (`scanLook.ts` header):
  - which Reels: the brand's competitor references in the database, read again at each step;
  - which file: `look.ts` `resolveReelFile`, from Instagram's own answer for the account, read at that moment (a fresh
    Business Discovery read, never a saved copy): the post whose link has the Reel's code, its video on Instagram's
    servers. `lookAtCompetitorReel` takes only a file `resolveReelFile` made (held in a module-private set) and takes
    the stills from it itself; no link from the state, a browser or a customer-writable table is ever read. The state
    gives only the account to ask Instagram about (a wrong one gives no file) and the scan's measurement (which can
    only move the moments taken from the real file; the estimate still caps the cost);
  - how many: before each paid look, `reserveLook` takes one from the server's own counters (`api_rate_counters`,
    through `rateHit`): at most 6 for the job (`SCAN_LOOKS.max`), 12 for the brand a UTC day, 24 for the account a UTC
    day; a counter that cannot be read refuses. A reset of the state's own count, or a new job the owner's session
    inserts, still meets the brand's and the account's day;
  - the state's own part (`result.look`: the codes done this job and the counts) is read through a strict schema;
    anything else in it ends the looks and the scan finishes.
- **When.** With the look setting off (every server) the scan begins no look and ends as before. With it on and the
  switch on, the write step marks the job (`result.look`) and stays in its write phase; each further step takes the
  brand's references not yet done while it has time for Instagram's answer, stills and a look (10 s, 12 s and 25 s),
  reads the switch again, and counts each Reel's outcome in `result.look.reasons` (`look_seen`, `cap`,
  `not_resolved`, `mapped`, `unchanged` and the others). A Reel already on record is read and not paid for again, and
  no counter is used for it. On the job's last allowed slice the looks are left, so the scan still ends done. Only the
  write phase acts on `result.look` (`lib/nicheScan/lookStep.test.ts`).
- **What the reference gains.** `captions.seen`, `typography.<kind>Seen` and `composition.seen` (the style schema's "as
  seen" places, which `retrieve.ts` `reachable` takes out of any reference's lendable style through the same
  `withoutSeen` a preference goes through, so they never lend a value to a cut; held by
  `retrieveCompetitorRefs.test.ts`), only the look's own enumerated words, colours and editor font names;
  one observation per kind of text and one for framing, marked `described`, saying how many frames it rests on and
  the model's confidence, beginning "Look:"; and a limitation line that a model looked at still frames, not measured.
  A later look replaces these, never anything else. A reference SOCIA had only the link of gains footage and becomes
  partial.
- **Real looks are paid and deferred:** no server has the setting on, and the look has been run only with stand-ins
  (runbook step 8).

**What a chosen reference lends from a look (5b/17, branch `ws-reflearn`).** Only on a cut the decision step makes
(`RetrievalDeps.lendChosen`, set beside `protectSupport` in `cut.ts` `requestFor`), and only for the Reel the person
started "make a video like this" from (source `user_selected`, sent as a request `referenceIds`), the parts of a look
whose word names an editor choice exactly are mapped onto that choice (`references/chosenLend.ts` `seenLendable`):
caption position top, middle or bottom to `captions.placement`; letter case upper or lower to `captions.case`; framing
to `shots.framing`. Each is lent only where the look left its observation with a confidence, which the item's `why`
repeats, and never where the reference already holds that place. It ranks `competitive_pattern`, so every preference
and the person's words win. A niche scan's or a trend watch's row lends nothing new; a look's description with no
exact choice (mixed case, extreme wide, weight, typeface) lends nothing. A look holds no caption style family, hooks,
transitions or audio, so none is mapped. Where 3 or more chosen references agree (`LEND_MIN_REFERENCES`),
`lib/editingLearning/fromReferences.ts` makes a proposal the person confirms or dismisses; nothing changes a preference.

## Conflicts

`lib/editingKnowledge/conflicts.ts`. Every source that carries a style value is a candidate with a rank
on the ladder (`CONFLICT_PRIORITY` in `types.ts`, brief section 15), strongest first:

1. Security, technical feasibility and authorised capabilities (the capability map).
2. Explicit instructions for this project: `projectOverrides` and temporary preferences for this project.
3. Mandatory brand requirements (none are stored yet in Phase 2; the rank is kept).
4. Confirmed preferences: stated by the customer, or approved (the style sheet, a confirmed video style).
5. Professional principles: Library 2 techniques (a technique whose evidence is only a hypothesis ranks 8).
6. Observed preferences.
7. Competitive patterns: the characteristics of reference videos that lend values. Patterns from
   `edit_patterns` are not on the ladder: they lend no style value and are listed as supporting text.
8. Unconfirmed hypotheses, including inferred preferences.

Conflicts are resolved one style path at a time (`pacing.rhythm`, `typography.background`), so a
project can change the pace and keep the brand's text look. Each path records the winner, the losers
that said something else, the rule and why (`StyleDecision`), so the editor can explain the choice.
At the same rank the entry scoped to this format comes first, then the newer one.

- A path whose editor capability is `none` (for example `typography.position`, no free text position)
  has no winner: the decision names the capability and a constraint says it cannot be set. (The nine places that
  hold what a look at a brand's videos saw, Personal Editing DNA, never get that far: what a preference says there
  is taken out in stage 1, inventory D64, so they have no decision and no constraint. Three parts of the captions as seen are first carried into the caption box, slot and key words, only where every condition in row D65 holds, and are decided there.)
- A technique the editor cannot carry out (`canExecute` finds a missing capability) is shown, marked
  "Not executable", lends no style value, and adds an `unsupported_capability` constraint.
- A rejected preference is not a candidate. It becomes an `avoid` constraint, and every weaker
  candidate with the rejected value loses to it. (Except what it says at one of the nine places for what a look
  saw: that is taken out first, D64, and a rejection that says only that becomes nothing.) An explicit instruction for this project still wins.
- A reference SOCIA could not see contributes no visual value, whatever its record claims; a
  `missing_data` constraint says so.

The brief's two examples, as tests:

- The customer asked for clean white text with no background (a confirmed preference); a competitor's
  reference uses black caption boxes. `typography.background` goes to the customer's `{kind: "none"}`
  by rule 4, the reference's box is listed as the loser (`retrieve.test.ts` test E, and through the
  store in `supabase/tests/editingKnowledgeRetrieve.test.ts`).
- The customer usually prefers slow cinematic editing but asks for a fast promotional video for this
  project. `pacing.rhythm` goes to `fast` by rule 2 for this project; the next project is slow again
  (`retrieve.test.ts` test F).

## Rollout: account by account (P25.1, 2026-12-01)

Noah: "a narrow account-specific rollout mechanism", "Do not enable the feature globally." One function answers
whether the AI editor reads the editing knowledge for a cut: `lib/editingKnowledge/flag.ts` `editingKnowledgeFor(svc,
{ ownerId, wsId })`. `cut.ts` `knowledgeForCut` calls it for both build paths (`lib/studioClips/server.ts`
`buildFromBrief`, `buildOpportunity`), and the admin page shows its answer for the brand inspected. It is on only when
both hold:

1. **The master switch**, `EDITING_KNOWLEDGE=1` on the server. Kept, and now a master kill switch: it can no longer turn
   the system on for every customer by itself. Off, nothing runs, not even the list check, so a cut is byte for byte
   what it was (the parity and flag-off snapshot tests are unchanged).
2. **The brand's owner is on the account list**, `public.editing_knowledge_accounts`
   (`supabase/editing-knowledge-rollout.sql`): one row per account (`user_id`, an `auth.users` id, plus an optional
   `note` and `added_at`). Read with the service role on every cut, no cache.

The account is the workspace owner as the database records it (`workspaces.owner_id`), read in the same check. The
cut's owner (`lib/context.ts` `ownerId`, the workspace owner, never a value from the request) must match it, or it is
off. So a team member in a listed owner's brand gets it, the same person in an unlisted owner's brand does not (even if
they are listed as an account of their own), and a listed id put next to another account's brand gets nothing.
Anything that cannot be read (no service-role key, an unknown brand, a read error) is off; errors are logged. Every
brand of a listed account is on; each brand still gets only its own knowledge (the store's workspace filter, unchanged).

A cut with no active workspace is off even for a listed owner (no brand, so `editingKnowledgeFor` answers `no_brand`; `supabase/tests/editingKnowledgeMembers.test.ts`).

**Why a table and not the existing switches.** Looked at first:

- `profiles.entitlement_overrides` (grant-only, per person): a customer cannot write it (the
  `socia_protect_plan_columns` trigger refuses it, tested here too) but can read their own, and using it would make
  editing knowledge a plan feature (`FeatureKey`, `FEATURE_MIN_PLAN`, upgrade prompts, the cumulative plans rule),
  which it is not.
- `plan_config_overrides`: per plan, readable by every signed-in person; a grant there would turn it on for a whole
  plan, which is the global switch Noah ruled out.
- `ADMIN_EMAILS` (`lib/admin.ts`): an env var keyed by email, so every change needs a redeploy, and it means
  "may open admin pages", not "try this feature".

A one-column list with no policy is the smallest thing that is account-specific, server-only and changeable without
a redeploy. No admin screen edits it: Noah changes it in the SQL editor. Not a feature management platform.

**Who can reach the list.** Row level security on, no policy, `revoke all` from `public`, `anon` and `authenticated`,
`grant select, insert, update, delete` to `service_role`. No customer session can read it, add itself, change or
empty it (`supabase/tests/editingKnowledgeRollout.test.ts`).

**Turning it on and off, and how fast:**

| What | How | Takes effect |
| --- | --- | --- |
| Enable one account | `insert into public.editing_knowledge_accounts (user_id, note) values ('<account id>', 'test account') on conflict (user_id) do nothing;` (and `EDITING_KNOWLEDGE=1` on the server, once) | the account's next cut |
| Disable one account | `delete from public.editing_knowledge_accounts where user_id = '<account id>';` | the next cut |
| Off for everyone, no redeploy | `delete from public.editing_knowledge_accounts;` | the next cut |
| Off for everyone, master | remove `EDITING_KNOWLEDGE` (or set it to anything but `1`) in the server's environment and redeploy | after the redeploy, minutes |
| The creative decision step (roadmap 6b to 6e, `docs/editor/CREATIVE_DECISIONS.md` section 18) | `CREATIVE_DECISION_ENGINE=1` in the server's environment, read at the moment of use (anything else, or unset, is off; set nowhere), and only for an account the editing knowledge is on for: the same master switch and account list as above, through `editingKnowledgeFor` (`lib/editingKnowledge/cut.ts` `decisionStepFor`). Adding or removing an account row turns it on or off for that account's next cut | the setting after a redeploy; an account row on the next cut |

A cut already past the check keeps what it read. The account id is the `auth.users` id (Supabase: Authentication,
Users, or `select id from auth.users where email = '<email>'`).

Tests: `lib/editingKnowledge/flag.test.ts` (off by default with no read, master alone turns nothing on, enabled
account in both brands, an account not listed while another is, team members, a listed id with another account's
brand, fails closed, the kill switches; `knowledgeForCut` reads no library for a disabled account and each brand gets
only its own); `supabase/tests/editingKnowledgeRollout.test.ts` (the same on the real migrations, the table's row
level security against every session, re-running the file keeps its rows, two brands of the listed owner through
the store, an Admin of W1, the admin page's answer); `lib/studioClips/cutKnowledge.wiring.test.ts` (an account not
listed, with the master switch on and another account listed, gets the flag-off snapshot exactly).

## The AI editor (PR 4), behind the rollout

Off unless the brand's owner is on the account list and the server has `EDITING_KNOWLEDGE=1` ("Rollout", above).
Off, the editing model is sent byte for byte what it was sent before
(`lib/studioClips/opportunityEdl.parity.test.ts`), and the two cut functions send and save exactly
what they did before (`lib/studioClips/cutKnowledge.wiring.test.ts`); both snapshots were taken from the
code before the integration.

- `cut.ts` `knowledgeForCut`: called by the two cut functions in `lib/studioClips/server.ts`
  (`buildFromBrief`, `buildOpportunity`), not by `accountContext`, which every Studio route shares and
  which does not know the request. The brand is the caller's workspace. The brief goes as its parts
  (R1): `brief.prompt` is only what the person typed; the brief route appends SOCIA's style lines to
  the prompt before the cut, so it hands them over apart (`briefKnowledgeParts`): a ready-made style
  the person picked or the sheet they approved as `chosen`, a style SOCIA read from the account as
  `guide`. A caller that cannot tell passes nothing and the whole text goes as `guide`. A cut from a
  suggested post sends no brief. No format is assumed (no screen sends one; with the decision step a
  cut fills it only from the sources in `docs/editor/CREATIVE_DECISIONS.md` section 20; the niche is the
  industry and only orders). The pattern scope is the brand's niche scan scope (`nicheScopeId`), so the
  brand's scan patterns are read (`patternStore.ts`). The existing style is the `brand_detail` the cut
  already read (profile for a default brand). A failure, or no answer within 1.5 s
  (`CUT_RETRIEVAL_TIMEOUT_MS`), is logged and the cut is made without knowledge.
  Known limit until PR #441 merges: the text the screens send as the prompt can still hold a direction
  or guide the screen added; the route cannot separate it, so it reaches retrieval as typed.
- `contextBlock.ts` `editingContextBlock`: the package as a block of at most 2,000 characters (`BLOCK_MAX`, read by
  the cut as `cut.ts` `CUT_LIMITS.blockChars` beside the package budget `CUT_LIMITS.packageChars`; the TEST brands'
  blocks measure 1,878 to 1,996). **The margin is thin.** Brand A with a chosen reference, measured as the
  demonstration builds it (`aiEditor.test.ts` "Brand A's confirmed light box beats its competitor's black box": the
  cut's request with `referenceIds: [REF_A]`, the brief `FIXTURE_BRIEF`, both TEST brands' rows, the key-words rule
  the cut uses, `BLOCK_MAX`), is 1,985 of 2,000 characters on 2026-12-01, with its resolved conflict line kept. About
  15 characters of added copy (the introduction, the key-words line, a preference's line) will drop that conflict line
  and fail the demonstration: that is the test doing its job, not a reason to raise the limit. **The 2,000 is an interim context budget, approved for Phase 2 only** (Noah,
  2026-12-01, raised from 1,500): it is not a way to scale knowledge. The scaling answer is retrieval and ranking (what
  the package keeps, by rank), not a larger block. Lines go from the bottom of the block's priority order and, once a
  line does not fit, no lower-priority line is kept (before 2026-12-01 a shorter lower line could be, a priority
  inversion `productionLimits.test.ts` reproduces); each line left out is recorded with its stage, priority and reason
  (`contextBlock` `omitted`, each with where it came from) and counted in the block. On a real cut the record travels
  beside the package's own records: `knowledgeForCut` returns it as `CutKnowledge.blockRecord` (kept and omitted
  lines), and the admin view lists the omitted lines in its "Left out" section. Nothing is stored on the saved cut
  (the package is not either), and with the switch off nothing is computed. The introduction says who handles key
  words (`INTRO`: the model marks them; `INTRO_NO_KEY_WORDS`: the editor removes them as the brand set none), and
  the key-words line, when the model is the one to follow it, goes before every other line; if even it cannot fit,
  the record says so. `productionLimits.test.ts` pins Noah's five points at the production limits. Its own
  section of the cut's text (`AccountContext.knowledge`, `analysis.ts` `knowledgeText`), after the
  account's lines and before the editing style and the brief. Labelled sections per library, provenance
  on every line, outside material quoted in a data section, the five decision sections named, what did
  not fit named with its count. The person's words and SOCIA's guide for the cut are not repeated in it.
- `personalize.ts` `personalizeEdl`: after the theme, applies only decisions the person confirmed
  (confirmed preference or this project's instruction) through fields the capability map marks full:
  `style.textBox`, `style.font`, `style.captions.preset`, `style.captions.position`,
  `style.captions.box`, `style.captions.textBox` (the caption edge, for the shadow only); and key words in the highlight colour (`emphasis`, `style.captions.highlight`),
  the supported part of the partial `caption_word_highlight`. Pace, transitions and the rest are listed
  as skipped. Not run when the person chose the cut's look (a reference video, a ready-made style): their
  choice for this cut outranks the brand's standing preferences (rule 2 over 4), and the editor's look
  cannot be put back into the shared schema without loss, so it is kept rather than passed to retrieval
  as overrides; the model still reads the brand's knowledge, and the package records the choice as the
  person's setting. A "make it again" keeps the cut's look and is not personalised again. One note on
  the cut says what changed, in the editor's own names (font and caption style labels, the Style tab's
  text background names), no ids or colour codes.
  - **"No background" maps to "Soft shadow", on purpose.** A confirmed `typography.background` of kind `none`
    becomes the editor's `none` text box, which the Style tab shows as "Soft shadow": no box, with a soft shadow
    for readability. That is the owner's approved default (Noah, 2026-12-01: "The transparent text background
    with a soft shadow is approved as a readability default"), so it is not a mistranslation and should not be
    flagged. The `plain` box ("None": no shadow, no outline) is set only by an explicit "no shadow", below.
  - **The shadow is independent of the background** (Noah, 2026-12-01: "an explicit request for no shadow must
    remove the shadow independently of the background"). The shared schema holds it apart
    (`typography.shadow`, `style.ts`), so a confirmed `shadow: false` sets the editor's own no-shadow choices
    whatever the background is: Text background "None" (`style.textBox` `plain`) where the lines have the soft
    shadow, and Caption edge "None" (`style.captions.textBox` `plain`) where the captions have it. For ordinary
    text lines a filled box (Dark box, Light box, Brand colour) draws no soft shadow (`lib/textPresets.ts`
    `presetInStyle`), nor does the caption box or an outline (`style.ts` `captionEdgeDrawn`), so they stay. Live-type
    lines are different: `lib/studioClips/liveType.ts` `liveTypeLook` keeps the soft shadow under the Dark box and
    the Brand colour box (only "None" and the Light box drop it), so "no shadow" with one of those boxes leaves the
    live-type lines' shadow in place (known limit, below). `shadow: true` brings the soft shadow back where the
    lines or captions had none; the editor has no setting for a shadow behind a filled box, so that is skipped
    with the reason. The note names only what changed, and on what: "the soft shadow removed from the text lines",
    "... from the captions" or "... from the text lines and the captions". Tests:
    `lib/editingKnowledge/personalize.test.ts`, `lib/studioClips/cutKnowledge.wiring.test.ts`. The captions schema
    has no shadow or edge of its own; `typography.shadow` covers both, with this scope:
    - **What the person saved for the captions stands.** The saved-style reader reads the brand video style's text box
      "None" (the lines' field, `EdlStyle.textBox`) as `shadow: false` in its text item (`existingStyle.ts`
      `BRAND_TEXT_ID`), and the captions' own saved edge (`captions.textBox`) as a D22 record of its own
      (`BRAND_CAPTION_EDGE_ID`), since the schema has no place for it. Personalisation reads both from the package by
      entry id. The saved caption edge (Soft shadow, Outline, None) is applied to the cut's captions at the saved
      style's rank and recorded as a change with its source (`personalize.ts` `CAPTION_EDGE_STEP`, the value carried
      in the record's `editorValue`); where it draws nothing (a caption style that draws its own edge, or the caption
      box on) it is recorded as not applied, and why. When a look was chosen for the cut (a reference video or a
      chosen style), personalisation does not run and none of this is applied; the package's own record of the saved
      edge therefore promises nothing about a cut. Known limit: a cut keeps the changes that were made (in its
      note) but not the reasons for steps that were not applied (`skipped`); those exist only while the cut is being
      built and in tests. A no-shadow from the lines' text box applies to the lines only
      when a caption edge was saved, and to both when none was (the captions follow the lines). A general "no shadow" (any other source) applies to both
      unless the saved caption edge ranks as high or higher (equal rank: the more specific caption edge stands); this
      project's instruction outranks it. A part not applied is in `skipped` with the reason.
  - **Known limits of "no shadow"**: fixed shadows the setting does not reach stay: the end card's location line
    (`components/studio/remotion/ClipComposition.tsx:335`), the lower thirds (`:712`, `:740`), the Cinematic Title
    motion caption (`components/studio/remotion/CaptionMotion.tsx:270`), and live-type lines on a Dark or Brand
    colour box (`lib/studioClips/liveType.ts:36`).
  - **Key words: the person's words before the brand's "none"** (Noah, 2026-12-01). A brand's confirmed
    `captions.highlight {mode:"none"}` is decided in one place from the brief's parts (`personalize.ts`
    `keyWordsRule`, read by `cut.ts`, so both build paths follow it): when the person typed or accepted text for
    this video (`prompt` or `expanded`), the block tells the model the brand prefers none and to mark some only if
    the person's own words ask (`contextBlock.ts` `KEY_WORDS_LINE`), and the editor keeps whatever the model marks;
    with no such text (a cut from Content Yield, or chosen settings only) the editor removes the cut's key words.
    No words are read for this (no keyword detector). Which of the two happened is in `CutKnowledge.keyWords` and
    `Personalized.keyWords`, and a stated one is in `skipped` with its reason; the admin view says which, from what
    was typed. The note says "no key words highlighted" only when the editor removed them.
  - **Known limit: key words and unrelated typed instructions (interim, a Phase 6 requirement).** When a brief has any text the
    person typed or accepted (`prompt` or `expanded`), a saved "no highlighted key words" preference is stated to the
    editing model rather than enforced by the engine (`personalize.ts` `keyWordsRule`). So a typed instruction about
    something else, the pacing say, also moves that preference from enforced to model-interpreted: the model is
    responsible for reading what the instruction is about. Until instruction scope exists
    (`docs/editor/CREATIVE_DECISIONS.md` section 13), this is the interim behaviour. No keyword detector is used for it.
- Admin page `app/(app)/admin/editing-knowledge` (`admin.ts`): the master switch, and for the brand inspected whether
  a cut there reads the knowledge and why (`editingKnowledgeFor`) and whether its owner is on the list; techniques
  with versions and history, the capability map, one brand by workspace id, and the retrieval debug view (query string: workspace,
  format, platform, objective, prompt). The request is built with the cut's own `cutRequest`, with the
  brand's niche as industry and its niche scan scope, so the page shows what a cut gets; what the
  admin types goes as `brief.prompt`. Read only, service role after the admin check.

## Learning: from edits and from results

Roadmap items 7a to 7c (`lib/editingLearning/*`). This section is the one description of what they do; the files'
headers point here. Nothing in it changes a preference or a cut without the customer's own confirmation, and
nothing in it calls a model.

**From edits (7b, `fromEdits.ts`).** What is counted is what `lib/editingDna/feedbackStore.ts` records today: one row
for each thing a person changed by hand on one making of one cut, from what to what (net rows only). The rule
(`EDIT_RULE`, held in `fromEdits.test.ts`):

1. Only cuts SOCIA made count (`cut_by` "socia"). A cut is one cut (its id) however many times SOCIA made it again
   or it was saved, read in its latest state: the rows of the latest making it was changed by hand in.
2. The cuts a thing could have been changed on are the cuts SOCIA made that the person changed something on by hand
   and that have the thing (a recorded change of it, or the cut as stored now has it: a style set, a highlight colour
   set, more than one shot; `words.ts HAD_WORDS`). A cut whose stored version cannot be read cannot be checked: where
   one falls among the cuts that would be counted, nothing is proposed for that thing. A cut nobody changed anything
   on is not counted: whether it was opened at all is not recorded.
3. For each thing, the last 10 such cuts, newest first by the person's latest change. Each cut counts once, however
   many saves changed it: the newest weigh no more than the old.
4. The same change (the thing set to the same value) is proposed when it was made on at least 3 of those cuts and on
   at least 3 in 5 of them.
5. Only a value the shared style schema has a place for is proposed (`editValues.ts styleValueOf`, the translation
   `existingStyle.ts` uses for the brand's saved video style and no looser). Not translated: the caption size, the
   highlight colour, captions placed "lower", captions following the video's font, and every thing with no style
   path (captions shown, the opening shot, the number of shots).
6. A dismissed proposal is not offered again for the same value (`editing_learning_dismissed`,
   `supabase/editing-learning.sql`).

The proposal says what was counted. Where the counted cuts are simply the last ones changed by hand: "You changed
where the captions sit to the top in 4 of the last 5 cuts you changed by hand". Where a newer cut changed by hand
was passed over for not having the thing: "... in 3 of the last 3 cuts you changed by hand that had a style set".
The saved preference's name carries the same words ("Where the captions sit: the top (4 of the last 5 cuts you
changed by hand)"). It also says what SOCIA had set, the style value it would set and what the editor would do with it (`supportLevel.ts findingLevel`).
It is shown on My editing style under "From your own edits" and answered through `app/api/editing-dna/learned`:
confirm (saved with `decisions.ts addPreference`: owner and Admins only, a Member refused; staged until the profile
is confirmed like every answer; refused where it would contradict or repeat a preference of the customer's own,
naming it; the counts are kept in its name) or "Do not offer this again", which is permanent for that value. A proposal is worked out again from the rows when it is
answered: the request names it by key and never carries a value.

**Remember this (7c, `remember.ts`, `app/api/editing-dna/learned/remember`).** The editor calls
`POST /api/editing-dna/learned/remember { kind, buildId, scope: "brand" | "project", value }` after it has saved the
cut. What is saved is read from the cut as stored, for the brand the gate resolved; `value` (required, the editor is
the only caller) is the value the person was shown, as the cut stores it, and where the stored value is no longer
that one nothing is saved ("Where the captions sit changed after you were asked, so nothing was saved. Save and
choose again."). For the brand: `addPreference`, the same
rules. For this project only: a project instruction (kind "temporary", the cut's project) under the brand's decision
lock, refused where an instruction of the customer's own for that project already says something about the same
thing; it is not checked against the brand's preferences, because a project instruction outranks them on that
project's cuts by design. Both carry a `DECISION_SOURCE` source, so no cut reads them before the profile is
confirmed. The answer's `said` gives the true level (`supportLevel.ts`): a field no rule sets from a preference is
saved and says it is guidance or kept, never "applied". The request's shape is `rememberRequest.ts REMEMBER_BODY`,
which the route validates with and the editor builds its request from.

In the editor (`components/studio/RememberPrompt.tsx`, decided in `rememberPrompt.ts`): opening a cut asks the gate
Settings uses for My editing style (`lib/editingDna/page.ts editingStyleLinked`: switched on for the account, the
owner or an Admin) and whether the editing style is confirmed (`rememberGate.ts`; off where either cannot be read in
1.5 seconds). Where that is off nothing is drawn, and the cut's load carries no `remember` key. Otherwise a save that
names things changed by hand (the same `byHand` the hand-edit record uses, so never SOCIA's own changes) is answered
with what of them the route can keep (`rememberOffer.ts`: the thing changed and `styleValueOf` keeps its value), after
the same account check (`editingStyleLinked`, asked only when there is something to offer, "no" on a failure or after
1.5 seconds). The choices wait while the editor saves or the cut has unsaved changes to the thing ("Save your changes
first. What is remembered is the cut as saved."). One quiet prompt at a time names what is
saved (`rememberedName`), its level and what the route will say it does, for a confirmed style or not, before the
person chooses "For this brand", "For this project only" or "Not now". With a tool panel open it is first in the panel's
flow under the panel's head, brought into the panel's view (the panel lies over the page below 1100px); with none open
it is under the editor's head. A polite live region reads it out, and the route's answer. Not now, or an answer, is not offered again
for that value while the editor is open. A later save that leaves the thing at another value drops or replaces the
offer, because the route reads the stored value. Nothing is said to be saved until the route answers; its refusal is
shown in its own words. Built and tested with stand-ins and on the studio lab (`/dev/studio-lab?screen=editor-loaded&remember=1`);
not yet seen by a customer, and not run against a real account.

**From results (7a, `fromResults.ts`).** A published post's result (`lib/postResults.ts`, settled by
`learn.ts settled`, unchanged) is joined to the decision record of the cut it came from (`edl.decision`, read with
`readDecision`). A cut with no record, or one that does not read, is skipped and counted as "no record". Until the
decision step writes records every cut is one of those, and the section says so where it shows anything. The rule
is the lessons rule of `learn.ts`, unchanged: at least `MIN_SETTLED` (3) settled posts with a record; for one
decision (a path and a value the record says was applied) at least `MIN_GROUP` (2) posts with it and 2 without;
the two medians differ by at least `LESSON_RATIO` (1.25 times); under `SMALL_SAMPLE` (8) it is marked a small
sample. A value holding a free-text marker (`{ text: true, chars }`) or `{ tooLarge: true }` is a value that is not
kept and is never compared or shown; nor is a decision given as guidance only. The output is evidence with
`source: "results"` (`PatternSource`) and, through `asEvidence`, a `statistical_association`. The words say these
posts did better or worse than usual, with both groups' numbers and sizes, and that this does not show the choice
caused it. It changes no cut. The free-text lessons the cut model is given today (`learnedText`) are untouched.

**Never automatic.** No proposal, result or remembered change sets a preference or changes a cut by itself. A
preference is made only by the customer's yes (or their "remember this"), and is then staged like every other
answer. A result is shown, not applied.

**Not built.** Learning that changes a cut without the customer. Anything shown to work on real posts (roadmap 7d):
it needs settled posts from cuts that carry a decision record, which cannot exist before the decision step is on
for an account. Results as a pattern in the pattern library (the evidence is
ready to cite; nothing writes a "results" pattern yet).

## Open questions for Noah

- **Where does a chosen reference rank, and a named technique?** (2026-11-30, PR #444 fix step 1.) Taken:
  the rank of their kind (`competitive_pattern`; the technique's evidence rank), chosen or named first
  within it. This is the cautious choice. The alternative is a higher rung for the person's choice
  itself (for example `confirmed_preference` for a chosen reference with its values competing there too),
  which would let a competitor's look beat an observed preference or a professional principle because
  the person picked the video. Decide whether choosing or naming should lift the item, and to which rung.

## Future

- Later phases: style extraction, reference analysis jobs (statuses are ready; no job runs now) and
  learning from results. Mandatory brand requirements need a place to be stored before rank 3 can win.
- Known limit of the block's fuller lines (P25.5, `contextBlock.ts` "Lines in full where there is room"): lines grow
  only after the kept lines are chosen, so a kept line of a lower priority (a constraint) keeps the room it was chosen
  with while a higher-priority technique line can stay cut mid-statement. Seen in the evaluation's production case
  (`docs/editing-knowledge/EVALUATIONS.md`, case 16). Left for a later phase; not redesigned.
