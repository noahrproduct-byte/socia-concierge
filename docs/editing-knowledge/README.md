# Editing knowledge: the three libraries

Phase 2 of the personalized editor (plan: `docs/plans/personalized-editor/phase-02-plan.md`).
This folder describes what is built. PR 1 builds the storage, the shared shapes and the data access.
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

## Future

- PR 2 (this): the seed and the capability map, above.
- PR 3: retrieval (`retrieve.ts`), conflict resolution (`conflicts.ts`), relative performance
  (`performance.ts`), reading the existing style sheet and `videoStyle` as preferences. The conflict
  order is fixed in `types.ts` (`CONFLICT_PRIORITY`); the conflicts section of this file comes with it.
- PR 4: the context block, the editor wiring behind the flag, and the admin page.
- Later phases: style extraction, reference analysis jobs (statuses are ready; no job runs now) and
  learning from results.
