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

No silent downgrade: a trigger (`ek_a_no_downgrade`) refuses any update that turns an explicit,
rejected or confirmed preference into an observed or inferred one, for every role including SOCIA's
server. The store returns the same refusal with a clear message. An observation is stored beside a
confirmed preference, never over it.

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
- Tests: `supabase/tests/editing-knowledge.test.ts` (PGlite with every migration): TEST Brand A and
  TEST Brand B each read only their own rows, through row policies and through the store; another
  customer cannot read, insert, update or delete them; anon and signed-in sessions cannot reach
  techniques or history.

## Order to run the SQL

After deploy, in the Supabase SQL editor: `edit-patterns.sql` (if it was never run), then
`editing-knowledge.sql`. Both are safe to re-run. They need the workspace and team files
(`workspaces.sql`, `team.sql`, `security-hardening.sql`), which production already has.

## Future (not built in PR 1)

- PR 2: the seed of curated techniques and the capability map (`capabilities.ts`).
- PR 3: retrieval (`retrieve.ts`), conflict resolution (`conflicts.ts`), relative performance
  (`performance.ts`), reading the existing style sheet and `videoStyle` as preferences. The conflict
  order is fixed in `types.ts` (`CONFLICT_PRIORITY`); the conflicts section of this file comes with it.
- PR 4: the context block, the editor wiring behind the flag, and the admin page.
- Later phases: style extraction, reference analysis jobs (statuses are ready; no job runs now) and
  learning from results.
