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
   chose is always kept).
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
4. **Industry and words only order, and only what lends nothing.** The brand's industry and the words a
   technique shares with the person's words, objective, industry and format order what is listed for
   reference, after the selected ones. A technique listed for those reasons alone is shown "Reference
   only", without its style values, and never reaches the decisions. The selected techniques, the
   preferences and the references that lend values are ordered without industry, words or a reference's
   relevance score, because that order breaks ties between values of the same rank (`conflicts.ts`): the
   industry never decides which value wins. The footage description, the audience, SOCIA's guidance and fuller
   version, transcripts and reference text order nothing and select nothing. Hard caps: 8 preferences, 5
   techniques, 5 references, 3 patterns; a character budget of 4,000 by default. Constraints are not
   capped.
5. **Values are decided before the budget.** Conflicts are resolved over everything the caps kept, so
   which value wins a style path never depends on room or on free-text words, and the budget never
   changes a decision (Noah, 2026-11-30).
6. **The budget removes the lowest priority first.** Kept whole and always: the person's words and
   settings, the project's instruction and this project's temporary preferences (rank
   `project_instruction`), the objective and the platform; constraints (capability limits,
   rejections, missing data) are outside the budget and never cut. If those items alone are over the
   budget they stay whole, `budget.overBudget` is true and a `missing_data` constraint says so. Then,
   each item whole or not at all: items whose value won a path together with ranked notes (a preference
   the person stated or confirmed that carries no style value, such as the style sheet's notes, placed at
   the rank its kind and confidence give it), then items whose value lost (or only agreed), each higher
   rank first and, within a rank, in the order conflicts break ties; once one does not fit nothing after
   it is kept, so a lower-ranked item never stays while a higher-ranked one goes.
   Supporting text with no value in the decisions (footage, transcript, brand fields, techniques and
   references shown for reference, patterns, then SOCIA's guidance last) fills what room is left, by part
   and entry id. A technique and its capability notes go together.
7. **What was left out is recorded.** `package.budget` holds `maxChars`, `chars`, `mandatoryChars`,
   `overBudget` and `omitted`: each item left out with its part, kind, entry id, source, rank (null for
   supporting text), role (`winning_value`, `losing_value`, `ranked_note`, `supporting`), the paths it
   won, its size and the reason (`budget`). A `maxChars` that is not a finite number of zero or more
   (NaN, negative, infinite) falls back to the default budget. A `missing_data` constraint says how many items were left out. Tests:
   `retrieveBudget.test.ts` (the reviewer's industry probe, every pair of adjacent ranks, a budget only the
   mandatory items fit, 400 seeded generated cases with style sheet notes and temporary preferences,
   shuffled loaders, the omission record, the two tie-breaking rules, ranked notes over supporting text,
   a temporary preference under a mandatory-only budget, and the budget guard).

   Known limit: words in free text still choose which supporting items fill the count caps (5 techniques
   listed for reference only, 5 references listed as data only, 3 patterns), because industry and shared
   words order those lists. That choice never sets a value and never touches a ranked item: the
   references and techniques that lend values, the preferences and the ranked notes are ordered without
   words.

What goes where (docs/editor/CREATIVE_DECISIONS.md section 2):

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
techniques plus the seed, 200 preferences, 300 references): 22 items, 3,288 characters, 3 to 5 ms on a
laptop run alone (about 35 ms with the whole suite running). Through the store on PGlite (44 entries): 21
items, 3,982 to 3,986 characters (the generated ids decide which data-only reference fits), about 5 ms.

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

## Future

- PR 4: the context block, the editor wiring behind the flag, and the admin page.
- Later phases: style extraction, reference analysis jobs (statuses are ready; no job runs now) and
  learning from results. Mandatory brand requirements need a place to be stored before rank 3 can win.
