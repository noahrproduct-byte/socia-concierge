# Editing knowledge: the three libraries

Phase 2 of the personalized editor (plan: `docs/plans/personalized-editor/phase-02-plan.md`).
This folder describes what is built. PR 1 builds the storage, the shared shapes and the data access.
PR 2 adds the seed and the capability map; PR 3 retrieval and conflict resolution.
Nothing here is read by the AI editor yet (PR 4 wires it in behind `EDITING_KNOWLEDGE=1`).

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
  techniques it combines with.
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

After deploy, in the Supabase SQL editor: `edit-patterns.sql` (if it was never run), then
`editing-knowledge.sql`. Both are safe to re-run. They need the workspace and team files
(`workspaces.sql`, `team.sql`, `security-hardening.sql`), which production already has.

Then `editing-knowledge-seed.sql` (Library 2's first techniques), after `editing-knowledge.sql`.

## Library 2 seed

`lib/editingKnowledge/seed/techniques.ts` holds SOCIA's first 25 techniques, each citing where it
comes from: Chapter 1 of the video editing course (PR #440), Noah's product decisions of
2026-11-29 (as product principles), the house style and editing styles, the 2026-11-11 edit and
food studies (`docs/studio/edit-references.md`), the niche playbook's hook rule and the brief's
Product Reveal example. Nothing in it is new knowledge.

`supabase/editing-knowledge-seed.sql` is generated from it: change an entry, raise its
`seedVersion`, run `node scripts/editing-knowledge-seed.mjs` (Node 22.18+). A test fails while
the file and the seed differ. The SQL overwrites a stored technique only when its seed version is
higher than the one it last took (`editing_techniques.seed_version`), so re-running changes
nothing, an admin's correction stays until the seed itself is revised, and a technique an admin
made outside the seed is never touched. A deprecation survives a seed revision: when a higher seed
version reaches a deprecated technique, its content is updated but its status stays `deprecated`
(the SQL keeps the stored status when it is `deprecated`). Raising an entry's seed version never
reactivates it; an admin does that through the store. Every overwrite is a new version with the old
one in the history.

## Capability map

`lib/editingKnowledge/capabilities.ts` says what the editor can really do, from the Chapter 1
audit and the code at `ce233cce` (each entry has a `path:line`): `full`, `partial` (with its
limit), `none`, or `verify` (code exists, not checked). `canExecute(technique)` gathers the
capabilities a technique lists plus those its style needs (`STYLE_CAPABILITY`) and sorts them into
missing (the technique must not be promised), partial and verify (promised only with the limit
said). An id the map does not know counts as missing.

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
   constraint says the format is unknown); techniques in the asked categories; temporary preferences only
   for their own project. References: not outdated, not made in another format (a reference the person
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

- the objective (the person's own text for this request), however long;
- every preference's text, the style sheet's notes too, and this project's temporary preferences;
- a selected or named technique's description, every reason to avoid it (not only the first), its
  capability notes and its `unsupported_capability` constraint text;
- a chosen reference, or one that lends its values: every observation SOCIA could see or hear (not only
  four), each quoted whole, and every limitation whole.

The person's words, their settings and `projectOverrides` were already whole. Quoting collapses runs of
white space and turns `"` into `'` (so a quote cannot be closed early); that changes no word.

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

### Every place something is dropped or shortened before the conflicts (inventory at 32d860e0)

Built from the code at `32d860e0`, not from the description above: every `filter`, `slice`, `continue`,
early `return`, `find`, `Set`/`Map`, `short`/`quote`, `safeParse` and SQL `.eq` on the retrieval path
(`retrieve.ts` up to line 682, where stage 2 starts; the `store.ts` loaders `listPreferences`,
`listReferences`, `listTechniques`; `patternStore.ts`; `existingStyle.ts`; `performance.ts`;
`capabilities.ts`; `lib/editPatterns/seed.ts`). Nothing in this list reaches `budget.omitted`: that
record starts at stage 3. The ids are stable so tests can name them; a fix keeps its id and changes the
"record" column.

Stage: **load** (a loader or what it calls) or **filter** (retrieval's stage 1, including the text an item
is built with). Record today: **constraint** (a constraint names it), **text** (said inside the item's
own text or `why`), **nothing**.

Kinds: stated (explicit preference), temporary, confirmed (confirmed preference and the sheet's notes),
observed/inferred, rejection, projectOverrides, chosen ref, lending ref, data-only ref, named tech,
selected tech, ref-only tech, pattern, evidence.

| Id | Where | Stage | What it drops | Kinds it can affect | Record today |
| --- | --- | --- | --- | --- | --- |
| D1 | retrieve.ts:373-378 | load | A library whose loader throws: all of it | every kind from that library | constraint |
| D2 | store.ts:175 (brand() :51-53) | load | No workspace or owner in the context: every preference, with no error | stated, temporary, confirmed, observed/inferred, rejection | nothing |
| D3 | store.ts:176 `.eq(user_id)`, `.eq(workspace_id)` | load | Preferences of another owner or brand (isolation, intended) | all preference kinds | nothing |
| D4 | store.ts:178 `.eq(status, active)` | load | Deprecated and removed preferences | all preference kinds, rejections too | nothing |
| D5 | store.ts:270 (brand() :51-53) | load | No workspace or owner: every reference, with no error | chosen ref, lending ref, data-only ref | chosen: constraint (as "no reference with this id"); others: nothing |
| D6 | store.ts:271 `.eq(user_id)`, `.eq(workspace_id)` | load | References of another owner or brand (intended) | chosen ref, data-only ref | chosen: constraint; others: nothing |
| D7 | store.ts:278 | load | Outdated references, before retrieval sees them. A chosen outdated reference is named with the wrong reason ("no reference with this id"): the outdated reason at retrieve.ts:500 cannot be reached through `storeDeps` | chosen ref, lending ref, data-only ref | chosen: constraint, wrong reason; others: nothing |
| D8 | store.ts:342 `.eq(status, active)` | load | Deprecated techniques, also one the person names | named tech, selected tech, ref-only tech | nothing |
| D9 | store.ts:179, :275, :343; patternStore.ts:50 | load | No `.limit`/`.range`, so the API's own row cap applies (Supabase default 1000; not set in this repo, not checked on the project). Past it: the oldest preferences (`updated_at` desc), oldest references (`discovered_at` desc), last techniques by id, oldest patterns | every kind | nothing |
| D10 | retrieve.ts:204 | load | No workspace or owner: the brand's existing style | confirmed, stated, observed | nothing |
| D11 | retrieve.ts:205, :208 `.eq(id)`, `.eq(owner_id)` | load | Workspace row not found for this owner: the existing style | confirmed, stated, observed | nothing |
| D12 | retrieve.ts:209-213 | load | Default brand: the workspace row's `brand_detail` is not read, the profile's is (the brandWorkspace seam, intended) | confirmed, stated, observed | nothing |
| D13 | patternStore.ts:49 | load | No pattern scope: every scan pattern (study patterns stay) | pattern | nothing |
| D14 | patternStore.ts:50 `.eq(scope)` | load | Patterns of other scopes (intended) | pattern | nothing |
| D15 | patternStore.ts:53 | load | Rows stored for another brand; with no brand id, every branded row | pattern | nothing |
| D16 | patternStore.ts:54 (`MAX_SCANNED` :28) | load | All but the 40 newest scan patterns, before the platform filter (D47), so the request's platform can get fewer than 40 of its own | pattern | nothing |
| D17 | lib/editPatterns/seed.ts:84-86 | load | Study pattern evidence: only rows of its niches with a URL, top 5 by likes (two genres have no niches, so no evidence, yet confidence stays medium) | pattern, evidence | nothing |
| D18 | existingStyle.ts:89 | load | A sheet `sanitizeSheet` rejects: every sheet preference and the notes | confirmed | nothing |
| D19 | existingStyle.ts:96 | load | A sheet direction key or value not in `DIRECTION_OPTIONS`: dropped, not even carried as words (a known option with no schema place is kept as words, :99) | confirmed | nothing |
| D20 | existingStyle.ts:58-60 (used :98, :144, :146, :191, :195, :199, :207) | load | A translated value the strict schema refuses, or an empty one: the whole preference (the sheet falls back to words at :99) | stated, confirmed, observed | sheet: text; others: nothing |
| D21 | existingStyle.ts:143-144 | load | A brand font with no entry in `EDITOR_FONT_CATEGORY` (today `kaushan`, an editor font): the font is left out of the typography value; the name still says the font | stated, confirmed | nothing |
| D22 | existingStyle.ts:145-150 | load | Brand caption position `lower` (no slot), and brand style fields never translated: caption size, highlight, animation, accent (except as an accent text box) | stated, confirmed | nothing |
| D23 | existingStyle.ts:177 | load | A `videoStyle` `readSavedStyle` refuses (not version 1, no `read_at`, ...): every preference read from it | confirmed, stated, observed | nothing |
| D24 | existingStyle.ts:191 | load | A read text colour that is not `#RRGGBB` (and a font missing from `READ_FONT`, which covers every font today) | confirmed, observed | nothing |
| D25 | existingStyle.ts:194 | load | Palette colours that are not `#RRGGBB`, and all past 8; the evidence note counts the kept ones | confirmed, observed | nothing |
| D26 | existingStyle.ts:172-173, :198-200 | load | No logo spot: no preference; left or right of a logo spot (`top-left` becomes `top`) | confirmed, observed | nothing |
| D27 | existingStyle.ts:205-207 | load | Measured pacing that is not a number, negative cuts, zero seconds; values rounded to 0.1 | observed | nothing |
| D28 | existingStyle.ts:175-213 | load | `videoStyle` fields never read: identity background, accent, key, characters, stage, formats, logo `what`; structure; its own `limitations`; measured palette swatches, competitors, voice | confirmed, observed | nothing |
| D29 | existingStyle.ts:263-269, :275 | filter | A pattern's facts leave out `heroHoldSec`, hooks, on-screen text, text share, asks and notes; its evidence list becomes counts; its contradictions a count | pattern, evidence | nothing |
| D30 | retrieve.ts:361-363 | filter | An `instruction` with no brief | the request's bare instruction | constraint |
| D31 | retrieve.ts:361 | filter | An `instruction` sent with a brief: ignored | the request's bare instruction | nothing |
| D32 | retrieve.ts:402 | filter | Library preferences of another brand or not active (second wall over D3, D4) | all preference kinds | nothing |
| D33 | retrieve.ts:406 | filter | Existing-style preferences whose workspace is not `brandId` (all of them when the context's brand and `brandId` differ) | confirmed, stated, observed | nothing |
| D34 | retrieve.ts:412 | filter | Temporary preferences when the request has no project, or for another project | temporary | nothing |
| D35 | retrieve.ts:411-414 | filter | Format-scoped preferences: all when the format is unknown, other formats' when it is known. A format-scoped rejection goes too, so its `avoid` constraint is not made. D39's constraint does not count these | all preference kinds, rejections too | nothing |
| D36 | retrieve.ts:415 | filter | Platform-scoped preferences, all when the platform is unknown (the header says "the same holds for platforms"; no constraint says so) | all preference kinds, rejections too | nothing |
| D37 | retrieve.ts:416 | filter | Preferences outside `styleCategories` (a preference with no category, such as the sheet's notes, always passes) | all preference kinds, rejections too | nothing |
| D38 | retrieve.ts:420-422, :524 | filter | Rejections leave the item list (they become rejections); a rejection with no value is dropped entirely. Stored rows always have a value (store.ts:74 `?? {}`), so only an injected loader reaches the drop | rejection | nothing |
| D39 | retrieve.ts:436 | filter | Techniques not active, checked before naming, so a named one goes too (second wall over D8) | named tech, selected tech, ref-only tech | nothing |
| D40 | retrieve.ts:437 | filter | Techniques outside `techniqueCategories`, checked before naming, so a named one goes too | named tech, selected tech, ref-only tech | nothing |
| D41 | retrieve.ts:441, :462-464 | filter | Unnamed format-scoped techniques. Counted only when the format is unknown, and the constraint counts techniques only (not D35, D36, D42) | selected tech, ref-only tech | format unknown: constraint (a count); format known: nothing |
| D42 | retrieve.ts:442 | filter | Unnamed platform-scoped techniques, all when the platform is unknown | selected tech, ref-only tech | nothing |
| D43 | retrieve.ts:454 | filter | A technique's shared words in its `why`, after 6 | selected tech, ref-only tech, named tech | nothing |
| D44 | retrieve.ts:470 | filter | References of another brand or outdated (second wall over D6, D7) | chosen ref, lending ref, data-only ref | chosen: constraint (:495-506); others: nothing |
| D45 | retrieve.ts:471 | filter | Unchosen references whose known format is not the request's known format | lending ref, data-only ref | nothing |
| D46 | retrieve.ts:512 | filter | Patterns of another brand (second wall over D15) | pattern | nothing |
| D47 | retrieve.ts:513 | filter | Patterns for another platform. Study patterns are all `instagram`, so a TikTok, YouTube or Facebook request gets none | pattern | nothing |
| D48 | retrieve.ts:552-559 | filter | `projectOverrides` the schema refuses: the whole object, every path, for one bad path | projectOverrides | constraint (names the bad paths) |
| D49 | retrieve.ts:325-340 | filter | A reference's characteristics and observations it could not have seen or heard (no footage: every section but audio, pacing and hooks too) | chosen ref, lending ref, data-only ref | constraint (:644), kept only when the unit is ranked or kept (:732) |
| D50 | retrieve.ts:604 | filter | A reference-only technique's style values | ref-only tech | text (`why`, :455) |
| D51 | retrieve.ts:620 | filter | A selected or named technique the editor cannot carry out: its values are not a candidate | selected tech, named tech | constraint (`unsupported_capability`, :610) |
| D52 | retrieve.ts:629, :639-641 | filter | A data-only reference's characteristics: not lent and not written anywhere in its text | data-only ref | text (`why`) |
| D53 | retrieve.ts:627; performance.ts:79-85 | filter | A stored baseline under 5 posts or with a zero median | chosen ref, lending ref, data-only ref | text (performance line) |
| D54 | performance.ts:114-123 | filter | The performance line leaves out likes, comments, shares, saves, the publish date, a fresh metrics date and the relevance | chosen ref, lending ref, data-only ref | nothing |
| D55 | retrieve.ts:580 | filter | A preference's platform scope is not in its text (format scope is) | all preference kinds | nothing |
| D56 | retrieve.ts:601 | filter | Every technique's text: purpose, use cases, examples, mistakes, evaluation, hook parts, related and conflicting techniques are not in the package | named tech, selected tech, ref-only tech | nothing |
| D57 | retrieve.ts:599-601, :609-610 | filter | Reference-only technique shortened: description 180, first avoid case only at 100, capability notes 220, constraint text 200 | ref-only tech | nothing |
| D58 | retrieve.ts:633, :637 | filter | Data-only reference shortened: 4 observations, each 160; limitations 160 each | data-only ref | nothing |
| D59 | retrieve.ts:660, :663 | filter | Pattern shortened: explanation 240, facts 360, first limitation only at 160 | pattern | nothing |
| D60 | retrieve.ts:569 | filter | Audience quoted to 200 | brand fields (supporting) | nothing |
| D61 | retrieve.ts:668-671 | filter | Footage summary 500, transcript 600, SOCIA's fuller version 600, SOCIA's guidance 600 | supporting text | nothing |

Called by `existingStyle.ts` from outside `lib/editingKnowledge` and `lib/editPatterns` (bounds what
retrieval reads; ids for tests too):

| Id | Where | Stage | What it does | Kinds | Record today |
| --- | --- | --- | --- | --- | --- |
| B1 | lib/studioClips/style.ts:166 | load | Sheet direction: keys and values must match `^[a-z]{2,16}$`; at most 12 | confirmed | nothing |
| B2 | lib/studioClips/style.ts:161, :167 | load | Sheet notes: each cut to 200, empty ones removed, at most 8 | confirmed | nothing |
| B3 | lib/studioClips/style.ts:181-199 | load | Brand style: a missing or invalid field is replaced by a default, which existingStyle then carries as explicit, confirmed (not a drop: a substitution) | stated, confirmed | nothing |
| B4 | lib/videoStyle.ts:270-274 | load | `readSavedStyle`: the shape check behind D23 | confirmed, observed | nothing |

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

## Conflicts

`lib/editingKnowledge/conflicts.ts`. Every source that carries a style value is a candidate with a rank
on the ladder (`CONFLICT_PRIORITY` in `types.ts`, brief section 15), strongest first:

1. Security, technical feasibility and authorised capabilities (the capability map).
2. Explicit instructions for this project: `projectOverrides` and temporary preferences for this project.
3. Mandatory brand requirements (none are stored yet in Phase 2; the rank is kept).
4. Confirmed preferences: stated by the customer, or approved (the style sheet, a confirmed video style).
5. Professional principles: Library 2 techniques (a technique whose evidence is only a hypothesis ranks 8).
6. Observed preferences.
7. Competitive patterns: the characteristics of reference videos.
8. Unconfirmed hypotheses, including inferred preferences.

Conflicts are resolved one style path at a time (`pacing.rhythm`, `typography.background`), so a
project can change the pace and keep the brand's text look. Each path records the winner, the losers
that said something else, the rule and why (`StyleDecision`), so the editor can explain the choice.
At the same rank the entry scoped to this format comes first, then the newer one.

- A path whose editor capability is `none` (for example `typography.position`, no free text position)
  has no winner: the decision names the capability and a constraint says it cannot be set.
- A technique the editor cannot carry out (`canExecute` finds a missing capability) is shown, marked
  "Not executable", lends no style value, and adds an `unsupported_capability` constraint.
- A rejected preference is not a candidate. It becomes an `avoid` constraint, and every weaker
  candidate with the rejected value loses to it. An explicit instruction for this project still wins.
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

## Open questions for Noah

- **Where does a chosen reference rank, and a named technique?** (2026-11-30, PR #444 fix step 1.) Taken:
  the rank of their kind (`competitive_pattern`; the technique's evidence rank), chosen or named first
  within it. This is the cautious choice. The alternative is a higher rung for the person's choice
  itself (for example `confirmed_preference` for a chosen reference with its values competing there too),
  which would let a competitor's look beat an observed preference or a professional principle because
  the person picked the video. Decide whether choosing or naming should lift the item, and to which rung.

## Future

- PR 4: the context block, the editor wiring behind the flag, and the admin page.
- Later phases: style extraction, reference analysis jobs (statuses are ready; no job runs now) and
  learning from results. Mandatory brand requirements need a place to be stored before rank 3 can win.
