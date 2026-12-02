# Personal Editing DNA (Phase 3)

What is built so far, and the rules the rest of Phase 3 is built to. The brief is Noah's of 2026-12-01; his
decisions of the same day are in `docs/editor/CREATIVE_DECISIONS.md` section 16. Nothing here is switched on for
any customer.

## What this first change adds

Storage and rules only. No analysis runs yet, no screen exists, and no cut is made differently.

| Part | Where |
| --- | --- |
| A profile row per brand: the analysis run, its real progress, its sample, its measured cost, and whether the customer confirmed the profile | `supabase/editing-dna.sql` `editing_dna_profiles` |
| A row per studied video: what SOCIA could reach, what it measured, what it described, what it interpreted | `supabase/editing-dna.sql` `editing_dna_videos` |
| The shapes and their rules | `lib/editingDna/types.ts` |
| Data access, always by brand owner and brand | `lib/editingDna/store.ts` |
| The rule for which style system governs a cut | `lib/editingDna/authority.ts` |

The preferences themselves stay in `editing_preferences` (Phase 2), with their kind, confidence, evidence, formats,
versions and history. This change does not touch that table.

## One style system per cut

Today a cut made from a brief is styled by the sheet the owner approved, or else by the look read from the
account's Reels with the pace blended with its competitors' (`lib/studioClips/styleTemplates.ts`). That stays
exactly as it is for every customer until that customer confirms a profile. `styleAuthority` gives one answer:

| Switched on for the account | Profile | Governs |
| --- | --- | --- |
| no | any | the existing behaviour |
| yes | none, or not confirmed | the existing behaviour |
| yes | confirmed | Personal Editing DNA only |

"Switched on" is Phase 2's switch: the master setting and the account list (`lib/editingKnowledge/flag.ts`). The
function is built and tested; no cut calls it yet. When the editor integration lands, a cut for which Personal
Editing DNA governs will not also take the existing read: the two are never combined on one request.

## How the existing observed style moves into the new system

Nothing is copied or changed in a customer's saved data. There are three stored sources today, all on the brand's
own row (`brand_detail`):

| Existing source | What it is | How it is read into the profile |
| --- | --- | --- |
| `video.sheet` | The style sheet the owner read and approved in "Learn my style" | Already read at retrieval as the customer's own choice (kind explicit, confirmed), `lib/editingKnowledge/existingStyle.ts` |
| `video.brand` | The brand's video style an owner or Admin saved | The same: the customer's own choice |
| `videoStyle` | The look SOCIA read from the account's Reels | Confirmed only when its `confirmed_at` is set; otherwise an observation with the lower confidence of an observation |

The plan for the move, to be built with the profile screen:

1. When a brand's profile is first prepared, these are shown in it as they are read today: the two the customer
   chose as theirs, the Reels read as observed and not yet confirmed. `legacy_read_at` records when.
2. The customer confirms, corrects or rejects each one in the profile. Only then is a preference row written, by
   the customer's action, with its history. An observation never becomes a confirmed preference by itself (the
   database refuses it).
3. Competitors' pace, hooks and endings, which the existing read blends in, are not part of the personal profile.
   They stay competitive knowledge, ranked below the customer's confirmed preferences
   (`lib/editingKnowledge/types.ts` `CONFLICT_PRIORITY`).
4. When the customer confirms the profile, `styleAuthority` moves that brand to Personal Editing DNA. Taking the
   confirmation back returns it to the existing behaviour. The saved `brand_detail` values are left in place, so
   going back loses nothing.
5. A project made before the move keeps the look it was saved with: a stored cut is never restyled.

## Own videos, uploads and references are kept apart

A studied video has an origin: `connected` (fetched from the brand's connected account), `own_upload` (a video the
brand published, uploaded by the customer because the platform gives SOCIA no file), or `selected_reference` (a
video the customer picked as an example of the style they want). A reference is never counted as what the brand
does.

These videos have a table of their own and are not rows of `reference_videos`, because retrieval reads every row
there as a competitive reference.

Every post keeps its own row, whatever file it holds. The same video can be reached as an Instagram post and as an
upload, and both are stored with their own details and their own fingerprint. Nothing stored marks one of them as
"the duplicate", so there is no such mark to drift out of date.

A file is counted once when the evidence is read (`lib/editingDna/evidence.ts` `countedOnce`, used by
`evidenceVideos`). Within a class, the brand's own videos or the customer's references, rows that hold the same file
are one video, and the one that counts is the earliest stored, so the answer does not change when a later copy
arrives. If the customer excluded any post of a file, the file is out under every post. A file that is both the
brand's own video and a reference the customer picked counts once as each. A row whose file SOCIA has not had is
counted by itself: it cannot be known to be the same video as another. A save also returns the ids of the brand's
other rows holding the same file, so whoever studies a row can reuse what was read instead of reading the file
again. A save that does not know the file never erases a fingerprint already stored.

An earlier version of this change stored a duplicate mark and a unique index instead. Two reviews each found a way
for that mark to be lost; it was removed.

## What SOCIA can reach, by platform

| Platform | Reached today | So the profile can hold |
| --- | --- | --- |
| Instagram | The account's own Reel files | Measurements, descriptions and interpretations from the picture and sound |
| Facebook, YouTube, TikTok | What the platform publishes about a post | The published length and the post's numbers only, unless the customer uploads the video |
| Uploads | The file | The same as Instagram |

A video SOCIA could not see holds no visual characteristic, no visual observation and no measurement of the file;
one it could not hear holds nothing heard. The store's schema refuses it for every field it has.

The database refuses it too, for every writer, in the columns it checks. `supabase/editing-dna.sql` section 3 lists
them exactly: availability (five booleans), characteristics (only the twelve style sections, with no footage only
the audio section, and that typed key by key so no other field fits inside it at any depth), measurements (with no
footage only the published length), observations (exactly five fields, a kind and a basis from fixed lists, times
in order), metrics (only views, likes, comments, shares and saves, as numbers) and cost. It checks types as well as
values: footage that is the word "true" is not footage. So no structured field of a video's row can carry a visual
fact for a video SOCIA did not see. A test feeds it twenty-five ill-typed look-alikes and seven bad metrics, and
each is refused.

What the database does not check, and the store does: the fields inside a style section other than audio, and the
keys of measurements, for a video SOCIA did see; and the profile's progress and sampling records beyond being
objects. What nobody checks is free text: the words of an observation, a label, a limitation or a genre's name could
say something about the picture. Keeping those honest is the job of the analyser that writes them, which is not
built yet.

`METADATA_ONLY_UNKNOWN` lists, in words for the screen, what metadata alone cannot establish.

## Measured, described, interpreted

Every observation says how it is known. `measured`: counted by an analyser. `described`: what is visible or
audible, in words. `interpreted`: a reading of why. An interpretation is stored as its own basis and is never
treated as equally certain.

## Progress that is real

A run has the eight steps of the brief. The job that will write them is not built yet; what exists is the shape
it must write, which holds each step's state as written when the step really starts or ends. The shape refuses a step that runs or finishes before the steps ahead of it, a finished step with no end
time, a step that finished more than it had, and a skipped or failed step with no reason. "Ready for your review" is true only when the last step is done
and none is left open.

## Cost is measured before any price is set

No customer credit is charged for analysis. Each video and each run records what it cost by kind: retrieval,
processing, transcription, vision, profile generation, storage, and the part spent studying a video again. A kind
that was not measured is absent, never zero. A run's cost is added to the profile's total in one statement in the
database (`socia_dna_add_cost`), so two runs that finish together both count. A test runs six at once on the test
database, which has one connection: it proves the adding is one statement, not how separate connections lock. No real figure exists yet, because no analysis runs.

## Security

Both tables are server only: row level security on, no policy, no privilege for a browser session. A customer
cannot mark their own profile confirmed, write evidence or change a cost from the browser. The server checks who
is asking and writes with the service role; the database also checks, for every writer, that a row names a brand
and the owner of that brand, and that a row never moves. Deleting a brand or an account deletes its profile and
its videos (both tested on the test database).

## Confirming a profile

A profile is confirmed by a named person, and only when there is something in it. Either a video SOCIA actually
read for the brand (in full or in part, not excluded, not a duplicate), or an editing preference the customer
chose for the brand: active, stated by them, and not for one project only. A run that finished without reading a
video is not enough whatever its status, and an observation, an inference, a rejection or a one-project
instruction does not count. Never while a run is queued or under way, which the write itself checks again.
Asking never creates a profile, and confirming writes the confirmation and nothing else. Without this an empty profile could be confirmed and would take the brand's cuts away from its existing
style with nothing to replace it.

## Order to run the SQL

`supabase/editing-dna.sql` after `editing-knowledge.sql`. It creates what is missing, changes nothing that exists
and is safe to run again over itself. It is written for a database that has never run any version of it: earlier
drafts lived only on this change's branch and its in-memory test databases, and none was applied anywhere. It is not needed on production until a later change reads these tables; nothing on main
reads them yet.

## Choosing what to study

`lib/editingDna/sampling.ts` chooses about fifteen of a brand's videos, never more than twenty: the customer's
favourites, one of every kind of video the brand is known to make, then recent videos, videos that did about as
well as the brand's usual, and videos that did better, in thirds. Videos chosen only for doing well never fill
more than a third. A video the customer excluded and a collaborator's post are left out. Every choice carries its
reasons and every video left out says why; the same videos give the same sample in any order.

`lib/editingDna/samplePlan.ts` turns the sample into rows, holding only what is known before a file is opened.
`planVideo` lists a row without overwriting anything already read from that video, the customer's marks on it, or
a kind the customer set.

A video's kind is the customer's when they kept a kind of that name in Settings, a suggestion when only SOCIA's
read of the Reels names it, and unknown otherwise (`lib/editingDna/formats.ts`). Nothing here classifies a video.

`lib/editingDna/measure.ts` works a video's numbers out of what the existing cut detection reads. When only the
first seconds were scanned it says so and stretches nothing to the whole video.

None of this has run on a real account, and nothing calls it from the product yet.

## Not built yet

The analysis job, pattern aggregation, the confidence rule for one brand's own videos, format-specific
preferences, the routes and the screen, the editor integration, and feedback recording. The acceptance tracker
(`ACCEPTANCE-TRACKER.md`) has the state of each of the brief's 28 tests.
