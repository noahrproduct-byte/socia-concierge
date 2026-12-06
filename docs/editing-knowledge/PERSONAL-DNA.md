# Personal Editing DNA (Phase 3)

What is built so far, and the rules the rest of Phase 3 is built to. The brief is Noah's of 2026-12-01; his
decisions of the same day are in `docs/editor/CREATIVE_DECISIONS.md` section 16. Nothing here is switched on for
any customer.

The consolidated report the brief asks for (section 32), with every capability classified and what has not been
verified, is `PHASE-3-REPORT.md`.

## What this first change adds

Storage and rules only. No analysis runs yet, no screen exists, and no cut is made differently.

| Part | Where |
| --- | --- |
| A profile row per brand: the analysis run, its real progress, its sample, its measured cost, and whether the customer confirmed the profile | `supabase/editing-dna.sql` `editing_dna_profiles` |
| A row per studied video: what SOCIA could reach, what it measured, what it described, what it interpreted | `supabase/editing-dna.sql` `editing_dna_videos` |
| The shapes and their rules | `lib/editingDna/types.ts` |
| Data access, always by brand owner and brand | `lib/editingDna/store.ts` |
| The rule for which style system governs a cut | `lib/editingDna/authority.ts` |
| Reading that rule's inputs for one cut, and what a cut holds back until the profile is confirmed | `lib/editingDna/cutAuthority.ts` |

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

Counting a file once, an exclusion and a customer's mark all depend on seeing every row of the brand. So the store
reads a brand's rows whole, page by page in id order until a page comes back empty (`listVideos`, `evidenceVideos`
and the confirmation all use it), and a brand with more than 10,000 rows is not read in part: the read fails and
says so. An earlier version stopped at the first 500 rows without saying so, which could lose an exclusion on an
older row; a test now reads a brand of 1,207 rows whole, and then is refused one of more than 10,000.

## What SOCIA can reach, by platform

| Platform | Reached today | So the profile can hold |
| --- | --- | --- |
| Instagram | The account's own Reel files | Measurements, descriptions and interpretations from the picture and sound |
| Facebook, YouTube, TikTok | What the platform publishes about a post | The published length and the post's numbers only, unless the customer uploads the video |
| Uploads | The file | The same as Instagram |

A video SOCIA could not see holds no visual characteristic, no visual observation and no measurement of the file;
one it could not hear holds nothing heard. The store's schema refuses it for every field it has.

The database is a backstop for that one rule, for every writer. `supabase/editing-dna.sql` section 3 lists what it
checks, and it checks only this, in six columns of a video's row:

| Column | Checked by the database |
| --- | --- |
| availability | exactly five keys, each a boolean (the word "true" is not footage) |
| characteristics | keys among the twelve style sections, each an object; with no footage only `audio`, with nothing heard not that either; `audio` holds only its eight keys, each of its JSON type, and a listed word for energy, sound effects and voiceover |
| measurements | with no footage only the published length; the length, when present, a number not below 0 |
| observations | objects of only the five fields; kind and basis from the fixed lists; text a string; the two times numbers, the first not below 0 and the second not before it; no visual kind without footage, nothing heard without sound or a transcript |
| metrics | only views, likes, comments, shares and saves, each a number not below 0 |
| cost | only the known kinds, each a number not below 0 |

A test feeds it twenty-five ill-typed look-alikes and seven bad metrics, and each is refused.

The rule covers those columns and no others. The kind of video (`format`) is not covered: a row with no footage
may carry a kind, because a kind can come from the customer or from SOCIA's earlier read of the brand's Reels, and
`format_basis` says which.

Everything else is checked only by the store's schema (`lib/editingDna/types.ts`), which every write made through
the store passes. A writer that went round the store would not be held to it. That includes, and is not limited to:
the range or sign of a number the database only types (a tempo, a music volume, the upper bound of a time or a
length); that metrics are whole numbers and come with the date they were collected; that an observation's text is
not empty; the keys and values of measurements for a video SOCIA did see; the fields inside a style section other
than audio; and the profile's progress and sampling records beyond being objects. What nobody checks is free text:
the words of an observation, a label, a limitation or a genre's name could say something about the picture. Keeping
those honest is the job of the analyser that writes them, which is not built yet.

`METADATA_ONLY_UNKNOWN` lists, in words for the screen, what metadata alone cannot establish.

## Measured, described, interpreted

Every observation says how it is known. `measured`: counted by an analyser. `described`: what is visible or
audible, in words. `interpreted`: a reading of why. An interpretation is stored as its own basis and is never
treated as equally certain.

## Progress that is real

A run has the eight steps of the brief. The run that writes them is described under "A run"; this is the shape
it must write, which holds each step's state as written when the step really starts or ends. The shape refuses a step that runs or finishes before the steps ahead of it, a finished step with no end
time, a step that finished more than it had, and a skipped or failed step with no reason. "Ready for your review" is true only when the last step is done
and none is left open.

## Cost is measured before any price is set

No customer credit is charged for analysis. Each video and each run records what it cost by kind: retrieval,
processing, transcription, vision, profile generation, storage, and the part spent studying a video again. A kind
that was not measured is absent, never zero. `socia_dna_add_cost` adds a cost to the profile's total in one statement in the
database, so two writers that add together both count. A run does not use it: it writes its cost with the write that ends it (see "A run"). A test runs six at once on the test
database, which has one connection: it proves the adding is one statement, not how separate connections lock. No real figure exists yet, because no analysis runs.

## Security

Both tables are server only: row level security on, no policy, no privilege for a browser session. A customer
cannot mark their own profile confirmed, write evidence or change a cost from the browser. The server checks who
is asking and writes with the service role; the database also checks, for every writer, that a row names a brand
and the owner of that brand, and that a row never moves. Deleting a brand or an account deletes its profile and
its videos (both tested on the test database).

## Confirming a profile

A profile is confirmed by a named person, and only when there is something in it. Either a video SOCIA actually
read for the brand, in full or in part, that still counts as evidence by the one counting rule above (`countedRead`
in `lib/editingDna/evidence.ts`: a file the customer excluded under any post is out under every post), or an
editing preference the customer chose for the brand: active, stated by them, and not for one project only. A run that finished without reading a
video is not enough whatever its status, and an observation, an inference, a rejection or a one-project
instruction does not count. Never while a run is queued or under way, which the write itself checks again.
Asking never creates a profile, and confirming writes the confirmation and nothing else. Without this an empty profile could be confirmed and would take the brand's cuts away from its existing
style with nothing to replace it.

One limit: the confirmation looks at the evidence and then writes. A video excluded in the same instant is not
seen by that look. The write checks the run again, not the evidence. The customer can take a confirmation back.

## Order to run the SQL

`supabase/editing-dna.sql` after `editing-knowledge.sql`. It creates what is missing, changes nothing that exists
and is safe to run again over itself. It is written for a database that has never run any version of it: earlier
drafts lived only on this change's branch and its in-memory test databases, and none was applied anywhere. It is not needed on production until a later change reads these tables; nothing on main
reads them yet.

`supabase/editing-dna-feedback.sql` after `editing-dna.sql` and `studio.sql`. It adds one table
(`editing_dna_feedback`) and nothing else. Until it is run nothing is recorded and nothing breaks: a save of a cut
never waits on, or fails because of, that table. Not to be run until Personal Editing DNA is switched on for an
account.

## Choosing what to study

`lib/editingDna/sampling.ts` chooses about fifteen of a brand's videos, never more than twenty. In this order,
until the sample is full:

1. The customer's favourites that SOCIA can read, newest first. If there are more than one study holds, the newest
   are taken and each of the others says so.
2. One video of each kind the brand is known to make, the most common kind first, while it can come in. Kinds that
   could not are named in a note. This comes after the favourites, so it is not always every kind.
3. The most recent third, the third closest to the brand's usual, and the videos furthest above its usual. Room
   left over goes to more of the usual, then more of the recent.

Videos that did better than usual are limited to a third of the sample, whatever they are in it for. Once the
sample holds that many, another one is not taken as recent, for its kind or for anything else, so on an account
whose recent videos all beat its usual the sample is five of those and ten of the most recent that did not. Two things go past the
third, and the sample says so in a note when they do: the customer's own favourites, which are taken whatever they
did, and the last resort, when an account has no other video left to study and would otherwise be studied short
(twelve videos of which six did well are all studied).

Left out before that: a video the customer excluded, a collaborator's post, and, when SOCIA can read at least one
file, every video whose file it cannot read (a favourite among them says that it is a favourite and why it was
left out). Every choice carries its reasons and every video left out says why. The same videos give the same
sample in any order, and a video offered twice is one video: a mark on either copy counts.

"Better than usual" compares like with like. Each platform and each number (views, or interactions) has its own
usual, and a group with fewer than five numbers, or whose usual is zero, calls none of its videos better or worse.
A number the platform did not return is no number: likes and comments are added only when both came back.

`lib/editingDna/samplePlan.ts` turns the sample into rows, holding only what is known before a file is opened. The
numbers on a row are dated by when they were read from the platform (the Instagram sync's own time), not by when
the plan is made; with no such date they are not kept and the row says so. The customer's marks are read from the
brand's stored rows: a favourite, an exclusion (by file, as the evidence is counted, so an excluded upload also
keeps out the post that holds the same file), and a kind the customer set on a video. An id that two platforms
both use is taken once: by the platform the brand's stored row for that id already has, else in a fixed order of
platforms whatever order they are passed in. The post left out is named, and the store refuses to refresh a row
with another platform's post, so a row is not put together from two posts in one plan or across plans. A
row's class against its platform's usual can come from a number the row does not keep (a platform's total of
interactions, or numbers with no date); the row then says so.

`listVideoForStudy` in the store writes a planned row. It never overwrites anything read from the video, and it
takes the customer's marks from the row, never from the listing: it refuses a listing that marks a kind as the
customer's or that carries anything read from a file. A new post is inserted only if it still has no row. An
existing row is refreshed only if it is still the version that was read; if the customer or the analyser changed
it in between, it is read again and the refresh worked out afresh, four times at most, then given up with nothing
overwritten.

The kind of a video (`lib/editingDna/formats.ts`). Two things are kept apart. Which kinds a brand makes: SOCIA's
read proposes them and the person keeps, renames or drops them in Settings. Which kind one video is: only SOCIA's
read says that, so every kind it gives a video is stored as `observed`, a suggestion. The person keeping a kind
has not confirmed that a given video is of it. Once they have kept their kinds, a kind they dropped or renamed is
put on no video, and a later read can replace or withdraw an observed kind. A video's kind is the customer's only
when the customer sets it on that video (`setVideoKind`; see "The customer's own marks on a video"). A listing
never replaces such a kind and cannot write one, and neither can the whole-row save (`saveVideo`): it keeps a kind
the customer set and their favourite and added marks, and refuses to mark a kind as the customer's.

A listing with no kind withdraws an observed kind, because today an observed kind can only have come from the read
of the Reels that the listing carries. When kinds are suggested from the studied picture and sound, that rule has
to change with it, or a listing would withdraw what the analysis found.

`lib/editingDna/measure.ts` works a video's numbers out of what the existing cut detection reads. When only the
first seconds were scanned it says so and stretches nothing to the whole video. A file that reports something
outside what SOCIA records (a container's nominal 1,000 frames a second, a frame larger than any real one) loses
that one number, with the reason, and keeps the rest; it does not stop the video being measured.

Known limits of this part:

- None of it has run on a real account, and nothing calls it from the product yet.
- `saveVideo` saves a whole row. It keeps an exclusion, a stored fingerprint, a kind the customer set and their
  favourite and added marks, and nothing else of what was there. It reads the row and then writes it, so a mark
  the customer makes between those two moments can still be overwritten by it; nothing in the product calls
  `saveVideo` on a row a customer can reach (a run lists videos with `listVideoForStudy` and saves readings with
  `saveReading`, which are written on the version they read).
- A brand with more than 10,000 rows can be confirmed only on a preference the customer chose, because its videos
  cannot be read.
- A video is taken to have a readable file when Instagram gave a link on its media hosts (`cdninstagram.com`, `fbcdn.net`). Such a link can have
  expired; that is found only when the file is fetched.
- Posts are told apart by their own id within a brand. When two platforms use the same id for different posts, one
  keeps it: the platform of the row the brand already has for that id, else the first of Instagram, TikTok,
  YouTube, Facebook. The other post is left out and named in the sample's notes (the first five by name), though
  not in the record kept on the profile. The store refuses to refresh a row with a post from another platform.
  The ids in use today do not overlap.
- Style variety is not sampled: nothing measures a video's style before it is studied.

## Reading a video's file

`lib/editingDna/readFile.ts` fetches one video's file and measures it, with the tools the existing Reels read
already uses. No model is asked anything.

- Fetched only from an address it may read: by default Instagram's and Facebook's media hosts (`cdninstagram.com`
  and `fbcdn.net`, `lib/nicheScan/frames.ts`). No redirect is followed. At most 40 MB, never held whole when
  larger. The file lives in a private temporary folder for the length of the call and is removed before it returns.
- Only MP4 and MOV files that are not written in fragments are read. Such a file says how long each of its parts
  is and where its media lies, apart from the media itself, so before any tool is asked the file's own layout is
  checked (`mp4Layout` in `probe.ts`). A file is refused as not all there when its boxes do not account for every
  byte (the last one runs past the end, or bytes are left over), when it has no description of the whole video,
  when it has no media, or when its description points at media that is not in the file. A file is not read at
  all, whole or not, when it is written in fragments (a fragment box, or the mark inside the description that says
  fragments follow, which is there even when the file was cut before its first fragment), when its media is
  written as running "to the end of the file", or when it is a stream format: each of those, cut off part way,
  only looks shorter to every tool.
- The files Instagram gives for Reels are expected to be whole, unfragmented MP4. That has not been checked against
  a real file. If it is not so, those files will be refused with the reason, not misread.
- One picture is read: the first video stream that is not a cover image. Its size and rate are the ones stated, it
  is the one scanned for cuts, and its packets say where the picture ends. The first sound stream is the one
  listened to.
- What the file states about itself is given whenever the file opens: its length, and the frame's size and rate (a
  file stored sideways is given as it is shown).
- Everything else is given only when the tool finished cleanly and what it read covers the video:
  - A file whose picture cannot be decoded to the end (damaged, or cut off part way) is refused. Nothing is said
    about a picture SOCIA did not see whole.
  - Where the picture ends is read from its packets in a separate pass, to the frame. Cuts are given only when that
    could be read, and shot lengths are measured to there, not to the file's stated length.
  - "Covers the video" means stopping short of the stated length by no more than half a second, or 2% of a long
    video, which is what an ordinary file's sound and picture differ by. That decides only whether a reading is
    called whole; it never makes a number.
  - A picture that stops short by more than that makes the reading partial, and the reading says for how many
    seconds the shot lengths were measured.
  - The share of silence needs the video's stated length and sound that covers it. Sound that stops short, a video
    longer than 300 seconds, sound that failed or was stopped, or a video of unknown length gives no share, with
    the reason. The loudness goes with it in each of those cases, and the same note says so ("no share of silence
    and no loudness were measured"): the consolidated review of 2026-12-05 found the loudness dropped without a
    word.
  - "Covers" is checked both ways for the look and the sound. A picture or a sound that runs well past the length
    the video states (thirty seconds of picture in a file that states ten) is not measured as that video's: which
    of the two the video is cannot be told from the file, so the look, or the share of silence and the loudness,
    is left out with the reason. The pace already refused such a file (`pace.ts` `pictureRunsPast`). Seen only
    with a stand-in for the tool; no real file like that was made.
  - A scan of the picture that does not finish in 60 seconds gives no cuts.
- How the picture measures (`look.ts`, reader version 2). After the scan, two frames a second of the whole video
  are made small, 8 bits deep, and brought into one range and one colour matrix (the broadcast range and BT.709),
  and four numbers are the plain average over them: brightness (0 black to 1 white), contrast (how far apart a
  frame's dark and light parts are, 0 to 1), saturation (strength of colour, 0 grey to 1, where 1 is the
  strongest colour the range can hold and a pure red measures about 0.7) and warmth (red against blue, -1 to 1).
  They are kept together with how many frames they are the average of, or not at all. The four definitions are
  SOCIA's own: they say how the picture measures, not which grade, filter or preset was used, and every reading
  that has them says so.
  - Two files of the same picture that each say how they are stored (which range, which matrix) measure the
    same. A file that does not say is taken the way ffmpeg takes it (broadcast range, BT.601). Whether that is
    right for a given file cannot be checked from the file; where it is wrong (an untagged file stored with
    BT.709, which is common for HD video) its colours measure a little off: in one test a strength of colour of
    0.65 where the tagged file gave 0.68.
  - They are given only when three things hold, because an average over part of a video is not the video's: the
    video states its length; its picture runs to that length, by the allowance used everywhere else here (half a
    second, or 2% of a long video); and the pass finished cleanly with frames that cover the picture to its end.
    For that last one the last frame stands for the half second after it, and from there the same allowance
    applies: so the frames may stop about a second before the picture does in a short video, 1.7 seconds in one
    of a minute, 6.5 seconds in one of five minutes.
  - A picture shorter than the half second between two frames still gives its one frame.
  - Not measured, each with its own reason in the reading: an HDR file (PQ or HLG), whose values mean something
    else; a video that does not state its length; a picture that stops well short of the video's length (it is
    then not tried); a picture whose scan was stopped (not tried either); a pass that was stopped (30 seconds,
    or more printed than is kept); a pass that ended in an error; a pass that gave no frame it could read.
  - Known limits: the look pass decodes the whole picture as the scan does and has 30 seconds where the scan has
    60, so a video whose scan took longer than 30 seconds will usually lose its look, with the reason. When the
    picture starts later than the file does and the file has no edit list saying so, the frames counted include
    the first frame repeated for the gap before it (with an edit list, which is how such files are normally
    written, nothing is repeated).
  - Text and graphics on screen are part of the picture and are measured with it.
- How loud the sound is (`look.ts`): the integrated loudness in LUFS and the true peak in dBFS, measured by the
  broadcast standard EBU R 128 (ffmpeg's `ebur128`) on the file's own sound. Given under the same conditions as
  the share of silence (sound that covers the video, up to 300 seconds) and only when the pass finished cleanly
  and printed a summary. The measure works on stretches of 0.4 seconds: sound shorter than that, or with nothing
  loud enough in it, has no loudness, and the reading says it is one of those two without claiming which. The
  loudness range is not kept: over a video this short it rests on too few stretches of sound to mean anything.
  A true peak outside what is recorded is left out and the reading says so.
- The look and the loudness are stored on the video's row. Patterns across a brand's videos are made from them
  (see "What has a pattern" below), and those are what the My editing style screen shows; one video's own
  numbers are not shown anywhere. The sentences a reading carries about them (what the four numbers are; why
  one was not measured) are among the video's notes, which the screen does show on each video's row. A row read
  by reader version 1 does not have them; nothing reads a video again because the reader changed.
- Not measured: whether someone speaks and whether music plays. The existing estimates of those are likelihoods,
  so they are not written into the measured numbers. Every reading says so.
- A reading is `completed` only when it holds the cuts and shot lengths to the end of the picture and, unless the
  file has no sound track, the share of silence (`wholeReading` in `measure.ts`). Anything less is `partial`. The
  frame's size and rate are not part of that: a file may not state them. Neither are the look and the loudness,
  which were added later: a reading without them is still `completed`, and its notes say why they are missing.
  The store refuses `completed` for a reading that is not whole.
- A file that cannot be fetched, is too large, is not MP4 or MOV, holds no picture or cannot be decoded is a plain
  refusal with its reason and with what the try cost. So is a tool that cannot be run. Nothing throws.
- What it cost is measured, not estimated: seconds of work and bytes fetched. No dollar figure is made from them.

The fingerprint is worked out exactly as the browser works it out for an upload (`lib/editingDna/fingerprint.ts`,
held against the browser's function in a test), so the same file reached as an Instagram post and as an upload is
recognised as one file.

`saveReading` in the store keeps a reading on the row the video already has. It writes the analysis status and
version, when the file was read, the fingerprint, what SOCIA had of the file, the measurements, what could not be
measured, and the cost, added to the row's own. The customer's marks, the kind, the sample's reasons and the
post's numbers stay. Characteristics and observations already on the row stay only when the row already holds
this very file's fingerprint. If it holds another, or none, they are cleared, because they describe something
this reading did not see. It writes only if the row is still the version it read, trying four times, so a mark set
while a file is being read is kept and a cost is never counted twice. `saveReadFailure` records a file that could
not be read. A row that was already read keeps its reading, and the cost of the failed try is still added.

A row's limitations have two authors. The listing writes its own notes about the post's numbers; a reading writes
what it could not measure. Each replaces only its own. A listing writes nothing else there, on a new row or an old
one, and its notes only on a row that holds no numbers. The note about a class is not taken on trust: a class with
no numbers behind it on the row always carries one, and a row with no class carries none. The note about numbers
that came with no date is taken from the listing, which is the only one that knows numbers arrived and were
dropped. A post's numbers, their date, its class against its
platform's usual and those notes go together: a listing that brings numbers replaces all of them; one that brings
none leaves a row that holds numbers exactly as it was, so a class is never re-drawn from numbers that are not on
the row beside numbers that are.

Known limits of this part:

- It has never read a real Instagram file. The tests read clips made from test patterns with the same ffmpeg the
  product ships.
- No job runs it and no route ships ffmpeg for it yet (`next.config.mjs` lists the routes that do), so nothing in
  the product calls it.
- Uploads are not read: there is no upload route for a brand's own videos or references yet.
- The cut scan here reads the whole file at full size; the niche scan's reads the first 30 seconds at a lower
  size with a slightly different threshold. The two can count cuts differently for the same file.

## A run

`lib/editingDna/run.ts` is the run that studies a brand's sample. It takes what the brand's connections already
hold, a reader for one file and a way to find a video's file, so it is the same whoever starts it. Two routes
call it, both only for an account the switch is on for (see "Starting and picking up a run").

- There is no job table. The brand's profile row is the run (status, progress, sample, when it started and ended,
  what went wrong) and the brand's video rows are its work list: a video still to read is `pending`.
- `startRun` takes the run, chooses the sample, puts the sample on record, lists each chosen video as a row and
  leaves the run waiting. It studies at most 60 videos, which is what the record on the profile can name, whatever
  is asked for. A row whose last read failed, or whose file was unavailable, is put back in line; a row that was
  read is not read again.
- `runSlice` picks the run up, reads up to four files, saves each reading as soon as it has it, and leaves the run
  waiting again or ends it.
- Who holds a run: it is `running` and was heard from within 280 seconds. A run that is `queued` is held by nobody.
  Taking a run, and every write to it after that, lands only if the profile is still the version that writer last
  wrote. So two pick-ups at the same moment cannot both have it, and one that was too slow and lost the run stops
  writing to it.
- The run's chosen videos are named on the record by id and platform. A row is a chosen video's only when it is
  that post; a row another platform holds under the same id is not read.
- The work list is read again before every file. A video the customer has excluded by then is not fetched, and
  leaves the run's counts. A video excluded while its own file is being read has had that file fetched already:
  nothing read from it is kept, and what the try cost is still counted. That is held by the save itself, which
  refuses to write to a video the customer has taken out, on the row as it stands at the moment of the write.
- Progress is a count of rows, taken when it is written: videos found, videos listed, videos no longer waiting,
  files whose sound was read. Finding patterns is done at the end of a run, in the brand's rows as they then stand
  (see "Patterns in a brand's own videos"), and the step says what it found then; with no video read it is written
  as skipped, saying so. The steps this build cannot do yet (building the profile, preparing recommendations, the
  review) are written as skipped with that reason, never as done, and nothing is called ready for review.
- A file that cannot be read is recorded on its row with the reason and what the try cost, and the run goes on. So
  is a reader or a look-up that throws. When the reading tool is not there at all, the run stops and the videos
  stay waiting: none is called unreadable.
- How a run ended is told from the videos it chose that are still in the profile. A video the customer has since
  taken out counts for nothing, read or not. `completed` only when every one of them has a row that was read whole,
  `failed` when none of them was read (saying whether none is left in the profile or none of those left could be
  read), `partial` otherwise. A chosen video that could not be listed has no row, so it keeps a run from being
  called completed. A run with no file it can open (no videos, or platforms that give none) ends at once as
  `failed`, saying which. A run whose chosen videos were all read before ends at once too, as its rows stand.

What a crash leaves, and who clears it. A process can stop at any line. What it leaves is a run still `running`
that nobody is working on, and once 280 seconds have passed the next pick-up or the next start takes it. A test
stops the process at each of the 18 writes of a three-video start and its one pick-up, one after the other, and
checks that the run still ends, that its footage step then counts exactly the rows there are, and that no cost is
counted twice. It does not stop inside a second pick-up, a stop, or a run being closed as too long:

- A start that died before it had listed its sample: the run is closed as `failed`, saying so, with the step it
  stopped in written as failed. It can then be started again.
- A pick-up that died part way: the next pick-up carries on from the rows as they are.
- A run picked up sixteen times without ending, or begun more than six hours ago: the next pick-up closes it, with
  what it read kept. This is decided before the rows are read, so a run whose rows can no longer be read is still
  closed in the end. A start may replace such a run, and closes it first.

What a run cost. Each try at a file adds what it measured to the run's progress before anything else is written
about that file, so a try whose reading was then lost is still counted. The run's cost goes onto the profile's
total in the same write that ends the run: either the run ended and its cost is on the total, or neither happened.
`socia_dna_add_cost` in the database is not used by a run; it stays for a writer that does not hold the profile.
A total has no upper bound on any kind, in the store as in the database: one reading has limits, and a brand's
total over years must not run into them.

Known limits of this part:

- It has run only in tests, with a stand-in for the reader.
- A pick-up that finds, when it goes to record a file's cost, that it has lost the run still saves the reading on
  the video's row (the file was read), but that one file's cost is then on the row and not on the run's total.
- The protection against two writers is a write on a known version, not a lock, and the tests run on one
  connection.
- Only Instagram videos have a file to find. Uploads have no route yet.

## Starting and picking up a run

Two routes, and one schedule. Nothing in the product's screens links to either route yet.

| What | Where | Who |
| --- | --- | --- |
| How a brand's study stands, and starting it | `app/api/editing-dna/run` (GET, POST) | The brand's owner and Admins, signed in, for an account the switch is on for |
| Picking waiting runs up | `app/api/jobs/editing-dna` | The scheduler only (the cron secret) |
| The schedule, every two minutes | `supabase/editing-dna-cron.sql` | Run by Noah, not yet |

The switch is Phase 2's account switch (`lib/editingKnowledge/flag.ts`): the master setting on the server and the
brand's owner on the account list. On production today the master setting is off and the list is empty, so:

- `app/api/editing-dna/run` answers 401, "Not signed in.", to someone who is not signed in, as every route of the
  app does, so a signed-out caller can tell the address exists. To everyone signed in it answers 404, "Not found.",
  whatever their role. For an account that is switched on, a Member is refused (403); the owner and Admins may see
  the study and start it.
- `app/api/jobs/editing-dna` reads no table and answers `{ "off": true }`.

With the switch on:

- Starting a run reads no file. It lists the brand's videos to study from the brand's Instagram media, then asks
  the job to pick the run up. A person may start one six times an hour at most.
- The brand's media is loaded the way the rest of the product loads it (`lib/instagramSync.ts` `getIgSnapshot`), at
  a start and at every pick-up, and that loader writes as it always does: every load notes the day's follower
  count if the day has none yet, and when what SOCIA holds is old it reads the account from Instagram again, which
  rewrites what SOCIA holds of the account (its profile and posts), its daily numbers and its Reels' history.
  This happens only for an account that is switched on.
- What that loader hands back is used only when it is this brand's and whole. It looks the connection up again
  itself, and when that look-up fails it falls back to the owner's active account, which can be another brand's:
  media that is not from the account this brand's own connection names is refused as "could not be loaded". So is
  an empty list of posts for an account that has posts.
- "Instagram is not connected" and "the media could not be loaded" are kept apart. Not connected: a start ends at
  once saying there are no videos to study, and a pick-up records each waiting Instagram video as unavailable
  because Instagram is no longer connected. A post that is not among the posts SOCIA holds any more (it holds an
  account's newest 50, so a post can leave that list while a run waits) is recorded as that, and a post held with
  no file SOCIA may read as that: three different notes. Could not be loaded (the connection or the media could not be read, this time): a start is refused with
  nothing started and says so (503), and a pick-up marks no video and writes no reason about any file. That
  pick-up is still counted, so a run whose media never loads is stopped in the end as one that went on too long,
  with its videos still waiting.
- Time. The job's route may run 300 seconds. One file's timed steps can take up to 195 seconds (the fetch 20,
  opening it 20, the scan 60, the packet list 20, the look 30, the listen 30, the loudness 15). So the job begins
  no file, and picks up no run, after the first 75 seconds of a call: a file begun at the last allowed moment
  still ends with 30 seconds to spare. The time the switch and the media take is counted in those 75 seconds; a
  brand whose turn comes with none left is left waiting, untouched. The load of the media is not timed by the
  job: one begun just inside the 75 seconds that then hangs on Instagram can run past the route's limit. Nothing of a run is half written when
  that happens, and the run is picked up again. The job picks up at most three
  waiting runs a call. A run is waiting when it is queued, or running and not heard from for 280 seconds.
- The job first reads which runs are waiting, from the profiles' own rows. Then the switch is asked again for
  every such brand, at every pick-up, before any of that brand's videos, media or files is read. A brand whose
  account is no longer switched on, or is paused by a plan change, has its run stopped, saying so, with what it
  read kept. A switch that cannot be read counts as off.
- One brand's trouble is that brand's alone: it is reported in the server's log and the next brand is picked up.
- Nothing the database or the store answered is written where a person is shown it. A start that cannot read the
  brand's rows ends the run with a plain sentence, and a reading that cannot be kept is recorded on its video in
  plain words; what was answered goes to the server's log.
- What a person is shown (`lib/editingDna/runView.ts`) is the stored progress in words: the eight steps with their
  counts and notes, when the run started and ended, why it stopped if it did, and how many videos were looked at
  and chosen. It adds no number of its own and leaves out what the run cost.

Before this is switched on for any account, in this order:

1. `supabase/editing-dna.sql` run on production (the two tables). Until then a start fails with "couldn't start"
   and the job finds no runs.
2. This change deployed, so the job's route ships the reading tool (`next.config.mjs`).
3. `supabase/editing-dna-cron.sql` run, with the cron secret filled in.
4. The privacy policy read against what is now kept: per-video measurements of a brand's own Reels, kept with the
   brand and deleted with it. No new service and no new permission is used.
5. One real Reel read, to learn whether Instagram's files pass the reader's layout check at all.

Known limits of this part:

- Neither route has been called on a deployed server, and the job has never run on a schedule. Whether the reading
  tool is shipped with the job's route can only be seen on a deployment.
- The My editing style screen calls the start route and shows the progress (see "The My editing style screen").
  It has not been used signed in on a real account.
- The check that Instagram is connected asks for the brand's own connection by its brand and its paused mark. On
  a database where `instagram_connections` lacks either column, the check fails, every start answers "could not
  load", and every run ends as one that went on too long. Whether production has both columns was not looked at.
- If the master setting is turned off while runs are under way, they stay as they are, waiting, until it is on
  again: the job reads nothing while it is off, so it does not stop them either.
- The job reads only Instagram. A brand with no Instagram connected gets a run that ends at once, saying there are
  no videos to study.

## What a profile can hold, and what the editor does with it

A brand's preferences are Phase 2's rows (`editing_preferences`), each holding a piece of the shared style schema
(`lib/editingKnowledge/style.ts`). Nothing here adds a second place for them.

**Wider in two places (brief sections 9 and 11).** All optional: a preference or a video stored before
reads exactly as it did. No SQL changes: for a preference the database checks that the value is an object and the
category one of the twelve, and for a studied video it checks the names of the sections, the fields of the sound
section, and that a video SOCIA did not see claims nothing visual. The fields inside a visual section are checked
by the schema in code, for every write made through the store.

| What | Where in the schema | Defined as |
| --- | --- | --- |
| A look for each kind of on-screen text | `typography.headline`, `.supporting`, `.label`, `.callToAction`, `.endCard`, `.animated` | The same fields as the look of all text (font, size, colour, case, alignment, background, italic, underline, outline, shadow, letter spacing, line height, animation), without a place. A look that says nothing is refused. Captions keep their own section |
| The pace of each part of a video | `pacing.opening`, `.middle`, `.ending` | A part is a third of the video's length. Each holds an average shot length, cuts a minute, or a word (slow, steady, fast) |
| How even the cutting is | `pacing.shotLengthCv` | The standard deviation of a video's shot lengths divided by their mean. 0 is every shot the same length |

Nothing fills these yet. No analyser writes them and no screen lets a person state them: the per-video
measurements that exist (cut times, shot lengths) are not yet split by part, and no model reads a video's text.
They are the places the next parts write to.

A video's structure (brief section 17) keeps the one place it had, the sentence in `storytelling.structure`. An
ordered list of beats was considered and left out: it would be a second place for the same fact, and nothing in
the resolver decides between two places that hold one fact.

Where a kind of text sits is not part of its look and has no new field: the slot of all text is `typography.slot`
and the call to action's is `cta.placement`, as before, and a second place for either would let a brand hold two
answers to one question with nothing deciding between them. So there is no place for where headlines, supporting
text or labels sit apart from other text. A look for one kind of text and the look of all text are not that case:
one is the general answer and the other the answer for one kind.

What the schema still has no place for, by brief section: how long a caption stays and whether captions show over
B-roll, the number of caption lines, and whether a brand uses captions at all (10); pauses, and when B-roll, zooms
and emphasis fall against the speech (11); negative space, visual balance and split-screen layouts as a stored
choice (12); where in a video a transition is used (13); whether music is present at all, as a field, and
ambience (14: the schema holds music's genres, tempo, energy, level and whether it ducks under speech); dominant colours other than the brand's own, as a field (15: colour is held as brand colours, a
grade in words and three adjustments); a hook's opening movement, opening captions and opening music, as fields
(16: hooks are held as kinds and styles, and the first shot's length under pacing). Key-word highlighting exists
for captions only, not for other on-screen text (9).

**What the editor does with each piece (`lib/editingDna/support.ts`).** One mark for each path of the schema, read
from what the decision system already does, never kept beside it: the rules that set a cut
(`lib/editingKnowledge/personalize.ts`), the resolver's list of what the editor cannot do
(`lib/editingKnowledge/conflicts.ts`) and the capability map they both read. A test holds every mark against
those three, and holds six paths, at least one of each mark, against a cut made from fixtures.

A mark for an operation the editor has only in part carries what part is missing, in the capability map's own
words. That is true of the marks. It is not true of what the editing model is sent: the knowledge block
(`lib/editingKnowledge/contextBlock.ts`) lists a decided preference without the limits of a partial capability.
That is how Phase 2 was built, and this change does not touch it.

| Mark | What it means | Paths, of 84 |
| --- | --- | --- |
| Set by rule | A rule reads it to set an editor field from a confirmed preference | 8: the font, text background and shadow of all text; caption style, placement, background and key words; and the outline of all text, which is read only as part of the text background's rule and sets nothing by itself |
| Editor only | The editor has the operation, in whole or in part, or has code for it that has not been checked; no rule sets it from a preference | 20: among them shot lengths and cuts a minute for the whole video and for each part, preferred transitions, music level, the colour grade (in part), speed ramps and beat sync (not checked) |
| Unsupported | The editor does not have the operation. The preference is kept, nothing wins for it on a cut, the editing model is told it cannot be set, and the record of what was and was not set on the cut says the editor cannot | 7: free text position, and a look set field by field for each of the six kinds of text |
| Not recorded | The capability map names no editor operation for it, so SOCIA cannot say the editor does it | 49: among them text size, colour and case, shot types, composition, music style, hooks and structure, and the five measured ranges added for patterns in the picture and the sound (the picture's brightness, contrast, strength of colour and colour balance, and the sound's loudness): the editor has no setting that aims at a measured value |

A mark is about the path, not about one value: a rule can still skip a value the editor has no setting for (a
font that is not one of the editor's), and says so on the cut.

These marks are of a path. A rule sets a cut only from a preference the customer stated or confirmed, for the
brand or for one project (`personalize.ts`), so the mark of one preference or one pattern also depends on who
holds the value (`supportFor`):

- At a path with a rule, what SOCIA observed or inferred, what the customer rejected and a measured pattern are
  marked editor only, each with its own reason in words.
- One project's instruction keeps the path's mark and says, at every path, that it is that project's only: "set
  on that project's cuts only" where a rule sets the path, "read for that project's cuts only" elsewhere.
- Otherwise the mark is the path's own.

A rejection sets nothing. On a cut it applies to (one made for a format or platform decides a path only on
cuts known to be for it: `README.md`, the format filters), the editing model is told to avoid the value, and a source of the same or lower priority that says the
same thing is not used. The second review of this part found one case where that was false in Phase 2's rules:
with "no text background" stated, an outline the customer had rejected was read as an outline they had confirmed
whenever the rejection was all that was left at the path, and the outline was switched on. Fixed here in
`personalize.ts`: a path decided by a rejection (`conflicts.ts` `decidedByRejection`) is never read as a value
and is skipped with its own reason. A test holds this at every path a rule sets or reads.

Editor only and not recorded are not personalisation. A preference at either mark can reach the editing model as
knowledge; no editor setting is made from it. The brief's words: "Do not treat adding a brand description to a
model prompt as completed personalization."

One entry was added to the capability map for this: `text_look_per_purpose`, "none". It is the setting of one
kind of text's look field by field: a font, size, colour, case, background or animation that a brand names for
its headlines, its labels, its calls to action or its end card. The editor has no field for any of these. What it
does have is a different thing with its own entries: a line's look can be picked whole from the locked presets
(`text_preset`, full), which differ from each other in size, colours, box and, for some, font; and the end card
can match the video or be bold capitals (`end_card_style`, partial). A preference for a look set field by field
is therefore decided by rule 1 of the existing ladder, as free text position already is: nothing wins, the
editing model is told it cannot be set, and the cut's record says so. A test reads what the model is sent for a
confirmed headline look and a confirmed end card look and holds it to that. This was read in the editor's code;
no cut was rendered to show it. The entry also adds one row to the capability table on the admin page.

Not done here: no mark is shown to anyone yet (there is no screen), nothing new is set on a cut, and the
capability map's other entries were not read again against today's editor (`ACCEPTANCE-TRACKER.md`, Phase 2).

## Patterns in a brand's own videos

What a brand's videos have in common, with the evidence for it (`lib/editingDna/patterns.ts`, `pace.ts`; brief
section 19). The brief's example is the shape: "Observed in 12 of 15 analyzed talking-head videos. Confidence:
High. Status: Observed, not yet confirmed."

**Nothing is stored.** A pattern is worked out from the brand's video rows as they stand whenever it is asked for
(`brandPatterns` in `store.ts`). Taking a video out of the profile changes the counts the next time they are asked
for, and nothing kept can drift from its evidence. A pattern is not a preference: it writes nothing to
`editing_preferences`, reaches no cut and no model, and becomes a preference only when the customer answers it
on the My editing style screen (`decisions.ts`, below), which shows each pattern of the brand as a whole with the
two answers.

**What has a pattern.** Thirteen measures, all from what a file reading measures:

- eight of length and pace: the video's length, the average shot length, the first shot's length, cuts a minute
  over the whole video, cuts a minute in each third, and the spread of shot lengths;
- four of the picture (`look.ts`), each on a scale of 100: its brightness (0 black, 100 white), its contrast (0
  flat, 100 the widest there is), the strength of its colour (0 grey; a pure red is about 72) and its colour
  balance (below 0 is cooler, above 0 is warmer);
- one of the sound: its loudness in LUFS.

The strength of colour has no top that a picture reaches. Its scale ends at the corner of the colour square,
where no colour is: measured with the reader's own filter, a pure red is 72, a pure green or magenta 84, a pure
blue or yellow 71, and the oranges between red and yellow just under 60. An earlier wording called 100 "the strongest colour there is", which
was false; the sentence a person reads now gives the red and claims no top. The colour balance does not reach
its ends either (a pure red is 62, a pure cyan -62), and its sentence claims none: it says below 0 is cooler
and above 0 is warmer, because a green picture also measures a little below 0 and is not blue. "LUFS" is the
unit's own name and is kept: the finding's sentence says what it is ("the standard measure of loudness"), and
every place it appears says which way is louder. The finding's name is kept short on purpose: it becomes the
name of the preference an answer makes, and a long one pushed a rejected range's numbers off the end of the line
the editing model is given (found in review; `modelLines.test.ts` now holds every finding to it).

Every sentence about the picture says what its numbers mean, and none names a grade, a filter or a preset: these
are measurements of how the picture comes out. A video with no measured picture or sound (one read before they
were measured, or one whose reading says why it has none) is simply not counted for them; when fewer than three
videos have them, the result says so once for the picture's four and once for the loudness, and does not say
why. Nothing about typography, captions,
transitions, music, hooks or structure is measured from a file. None of them has a pattern and none is invented;
every result says what patterns are found in.

To hold what a customer confirms, the shared style schema has five new places (`lib/editingKnowledge/style.ts`):
`color.pictureBrightness`, `color.pictureContrast`, `color.pictureSaturation`, `color.pictureWarmth` and
`audio.loudnessLufs`, each a range. They say where a picture or a sound ends up; the schema's older
`color.brightness`, `contrast` and `saturation` say how far to push one, and `color.grade` names a look in
words. The editor has no setting that aims at a measured value, so all five are marked "not recorded": a
confirmed one reaches the editing model as guidance and sets nothing.

**A measured range beside a preference that says the same thing another way is not compared with it.** A brand
can hold "bright, punchy colour" (`color.grade`) or a push of the saturation, and then confirm a measured
strength of colour of 10 to 15. No rule can say whether those disagree, and none tries: the two are different
places in the schema, Phase 2's resolver compares values only at the same place, and an answer is not refused
(`collidesWith` in `answers.ts` is about the same place too). Both are kept and both reach the editing model.
What is done instead, so that this is not silent (`MEASURED_LEAVES` in `style.ts` names which places sit beside
which):

- the person is told before they act: under a finding about the picture before they answer it, under the form
  that adds a range by hand before they add one, and on the row of a range they hold, the screen names the
  brand's stored preferences that speak about the same thing and says SOCIA does not check whether they agree
  (`besideMeasured` in `answers.ts`, `besideWords` in `words.ts`, the view's `beside`). Under a finding the
  person cannot say yes to, the line about what saying yes would do is not shown;
- the editing model is told on the line itself: a measured place of the picture is written with what its number
  is and "not checked on a cut or against a grade or adjustment" (`contextBlock.ts`), and a range with an end
  below zero is written "-9 to -3", not "-9--3". The words claim no more than that: at its own place a measured
  range is ranked against every other source like any value, and the block may name it as the one that won.
  Loudness has nothing beside it, so its words are only "not checked on a cut".

Limits of that: only stored preferences are seen, so a look saved in the brand's video style (read when a cut is
made, `lib/editingKnowledge/existingStyle.ts`) is not named on the screen; a rejected range reaches the model as
something to avoid with its numbers and without those words; a preference that holds several values (none is
made by answering a finding; the routes accept one) is written with every value first and the explaining words
after, so where its line is cut for length it is those words that go; the screen's own lines (the note, and a
kind's "differs in") are worded in tested code but no test draws the screen; and which of two disagreeing
wishes a cut follows is left to the editing model. The editor's own colour settings are made from `color.grade` and the adjustments
as before, never from a measured range.

**The pace of one video by part** (`pace.ts`). A part is a third of the video's length. Cuts a minute in a part is
the number of cuts that fall in it over the part's length; a cut on the line between two parts belongs to the
later, worked out in whole hundredths of a second (the precision a reading keeps), so a cut exactly on a line is
on it. The spread is the standard deviation of all the shot lengths (not of a sample of them) over their mean.
The cuts are the reading's own. A file's picture and its stated length ordinarily differ by a little (half a
second, or 2% of a long video, the same line the reader draws): within that, a cut after the stated length still
counts, in the last part, and the shots run from cut to cut and from the last cut to the stated length, so the
little of the picture past the stated length is left out of the spread. Past that line (a cut that late, or shot
lengths that add up to that much more than the stated length) the stated length is not the length of the picture
the cuts were found in, and nothing about pace is stated for the video; its average and first shot length, which
the reading measured to the picture's end, still count. Not stated: anything by part for a video whose picture was not scanned to
its end, or that is shorter than 6 seconds; a spread for fewer than 3 shots; anything by part, or a spread, for a
video with more cuts than a reading keeps one by one (over 2,000: only cuts a minute is stated); and no word such
as slow or fast, because a word needs a line drawn somewhere and these are numbers.

**The rule, for one measure.**

- The videos counted are the brand's own, each file once, none the customer took out, and only those whose file
  SOCIA read (`evidence.ts`). A file stored under two posts is one video, with the measurements of one reading of
  it, chosen the same way whatever order the rows come in: a whole reading before a partial one, then the row
  stored first. References the customer picked are not the brand's work and are not counted.
- With nothing to count, the result says which it is: none of the brand's own videos has been read, or every one
  that was read has been taken out of the profile.
- Fewer than 3 measured videos: no pattern, and the result says for which measure. The brief: "SOCIA should not
  turn a single observation into a permanent editing preference."
- The usual value is the middle one (the median). A video agrees when its value is near enough to it, either
  way. For the length and the pace, near enough is within a quarter of the middle value. A quarter of a number
  means nothing on a fixed scale that can sit at or below zero, so the picture's measures and the loudness each
  have a fixed distance instead: 10 for brightness and contrast, 5 for the strength of colour, 3 for the colour
  balance, 2 LU for loudness. The range that is stated is that range to two places, rounded inward (the low end
  up, the high end down) and kept inside the measure's own scale, and a video agrees when it is inside the range
  as stated, ends included. So no video outside it is ever counted, and the count always matches the range a
  person reads.
- "N of M videos": M had the measure, N of them agree. The videos that agree and the ones that do not are named,
  so each can be looked at.
- Fewer than three in five agreeing: there is no usual value. The pattern says the measure varies, gives the
  lowest and the highest, says how many videos are inside the same stated range, and suggests no preference. The brief: "Preserve uncertainty rather than manufacturing
  consistency."
- Confidence is a word from the counts. High: at least 8 measured videos and at least three in four agreeing.
  Medium: at least 5 measured videos and a usual value. Low: fewer videos, or no usual value. It says how many
  videos agree out of how many, nothing about how good the style is.
- Recency is shown beside the count, not folded into it: of the newest third (rounded up) of the measured videos
  that have a date, by the moment each was published, how many agree. With fewer than three dated videos nothing is said.
- A usual range the style schema has no room for (a video hours long) is still reported, and suggests no
  preference.

The numbers in the rule (a quarter, the five fixed distances, three, three in five, five, eight, three in four, six
seconds) are SOCIA's own.
They are stated in the code and here, and they were not tuned on real accounts: whether they call the right things
"usual" for Keybits and Salvo's Pizza is for the Phase 8 evaluation.

One thing here is narrower than a plain reading of "a video the customer took out is out": taking out a row
that is a reference does not take out the brand's own row of the same file, and the other way round. A file can
be both an example the customer picked and the brand's own post, and the two are counted apart (`evidence.ts`,
part 1). Whether that is what Noah wants is his to say.

Of the things the brief asks aggregation to consider (frequency, consistency, recency, number of examples,
content format, contradictory examples, customer feedback, analysis reliability): frequency, consistency, the
number of examples and the contradicting videos are in every pattern; recency is shown; reliability is handled by
leaving a video whose picture was not scanned to its end out of every measure of pace (its length still counts).
Content format is considered by working the same patterns out for each kind of video (the next section).
Customer feedback is not considered yet: what a person changes by hand is recorded (see "What a person changes
by hand, kept as evidence") and nothing reads it.

## Patterns by kind of video

The same aggregation, for the brand as a whole and for each kind of video its rows name
(`lib/editingDna/kindPatterns.ts`, `brandPatternsByKind` in `store.ts`; brief section 18). Worked out when asked
for, never stored, reaching no cut, like the brand's patterns.

Nothing is classified here. A video's kind is whatever its row already holds, and the row says on whose word:
`customer` when the customer said this video is of this kind, `observed` when SOCIA's read grouped it there, which
is a suggestion. A kind is the customer's only where they set it on that video ("The customer's own marks on a
video"); listing a video for study never marks one as theirs.

- The videos are the same evidence as the brand's patterns: each file once, read, none excluded. A video counts
  in one kind and in the brand as a whole; a video with no kind counts in the whole only, and the result says how
  many those are. The brand as a whole here is exactly the brand's own patterns, notes included.
- A file stored under several posts is one video with one kind, chosen the same way whatever order the rows come
  in: a kind the customer set on any of its posts comes before one SOCIA suggested, and among those the post
  stored first. The customer's word about a video is not lost because it sits on another post of the same file.
  Only the brand's own posts are looked at; a reference's kind is not the brand's.
- Each kind's result says how many of its videos the customer put there and how many SOCIA's read grouped there.
  A kind resting only on SOCIA's grouping says so in its first note and is never shown as the customer's.
- Names that differ only in capitals, spacing or the way an accent is written are one kind. It is shown under one
  spelling, single-spaced, chosen the same way whatever order the rows come in: the customer's own when they named
  any video of it, else SOCIA's, and among those the spelling on the post stored first. That is the post that
  carries the name; for a file stored under several posts it need not be the file's first post. Names that only
  look alike (a different letter, a character that cannot be seen) are different kinds.
- A kind is aggregated by the same rule as the whole brand. With too few measured videos for any pattern it has
  none of its own and says, in one sentence, that the brand as a whole is what there is for it. The brief: "If the system cannot reliably
  determine a content format, use the business-wide profile."
- Where a kind and the brand as a whole both have a usual value for a measure and the two ranges do not meet, the
  kind is said to differ there. That is the only comparison made; nothing is said about why. The brand as a whole
  includes the kind's own videos, so a kind that is a large part of the brand can still differ from it: "differs"
  says only that the two stated ranges do not meet.

Not done here: a kind's patterns are not preferences and are tied to no format of the style schema (its ten
fixed formats and a brand's own kinds are still two different lists); no screen shows them.

## Seeing a brand's profile

`GET app/api/editing-dna/profile` gives the brand's owner or an Admin the profile as a screen would show it
(`lib/editingDna/profileView.ts`). It only reads: nothing is written, no file is fetched and no model is called.
The My editing style screen loads it again after every change.

Who may ask is decided in one place for every Personal Editing DNA route (`lib/editingDna/routeGate.ts`), in this
order: not signed in, 401; signed in on an account the switch is off for, 404 "Not found." whatever the role,
before any Personal Editing DNA table is read (the 404 is the route's own JSON, not the app's page for an address
that does not exist, so the two can be told apart); switched on and a Member, 403, before anything of the profile
is read. The brand is the one the server resolved for the person; nothing in a request can
name another owner or brand. On production today the answer is 401 or 404 for everyone.

What is shown:

- How the study stands (the run's own view) and when the customer confirmed the profile, if they have. When a
  study ended is the run's `finishedAt` and nowhere else. It is empty while a study is under way, including a
  second study of a brand studied before: a new run clears the earlier end time, and the earlier study's videos
  and patterns stay shown, so a screen reads "a study is under way" from the run and never "not studied yet" from
  an empty time.
- Five counts of the video rows shown, each row once: the brand's own, references, read (in whole or in part,
  own and reference alike, taken out or not; a row read by an older reader is not counted), taken out, and
  counted. Only "counted" says how much evidence the patterns rest on: the brand's own videos, read, not taken
  out, each file once.
- Every video row of the brand, newest first: whose it is (the brand's own, or a reference the customer picked),
  how far SOCIA got with it, whether the customer took it out, its kind and on whose word, why the sample took it,
  its length, and what could not be read or measured, in words.
- The patterns in the brand's own videos, as a whole and by kind, each marked observed, with its count, the videos
  that agree and differ, and what the editor does with that part of a profile today. A pattern is never marked
  as set by rule: it is not a preference and reaches no cut.
- The preferences the brand holds (Phase 2's rows that are active), kept apart by standing: stated by the
  customer, rejected by the customer, observed or inferred by SOCIA, or for one project only. Each carries what the
  editor does with each part of it today as that preference: only what the customer stated, for the brand or for one project, is marked as set by
  rule, and one project's instruction says it is set on that project's cuts only.

What is left out: what a run cost, who owns a row, who took a video out, a file's fingerprint, row versions, a
post's numbers, which project a one-project instruction belongs to, and where a piece of evidence points inside
SOCIA.

Known limits of the view and its route:

- It holds codes as well as words. Why the sample took a video, what SOCIA had of it, a preference's value and a
  pattern's numbers are the stored ones; only a video's state has a label. The screen has to word the rest.
- A brand with more than 10,000 video rows is not shown in part: the route answers 422 and does not say to try
  again. Any other failed load is 502 with a fixed sentence; the reason goes to the server log only.
- The brand's preferences are read in one query without paging (Phase 2's `listPreferences`), so a brand with
  more preferences than the database returns in one answer would be shown short with nothing saying so. Not
  changed here.
- Loading is limited to 600 an hour for each person, counted after the gate.
- Not reachable today: if the earliest post of a file were unread while a later post of it was read, a pattern
  would name the unread row as its evidence. No writer makes such a pair.

Not done here: visual previews; a single preference's history.

## The customer's own marks on a video

`PATCH app/api/editing-dna/videos/[id]` lets the brand's owner or an Admin make one mark on one video of the
brand, behind the same gate as the other routes. The My editing style screen calls it.

| Mark | What it does | Stored by |
| --- | --- | --- |
| `excluded` true or false | Takes the video out of the profile's evidence, or puts it back. What SOCIA read stays, so it is not read again; it is only not counted. A run under way stops reading it. Taking out a video that is already out keeps who took it out first and when | `setVideoExcluded` |
| `kind` a name, or null | Says what kind of video this is, as the customer's own word, replacing SOCIA's suggestion. Null takes their word back and leaves the row with no kind until they or a new read give it one | `setVideoKind` |
| `favorite` true or false | Marks the video as one the customer likes. Among the videos the next sample is offered, favourites are taken first; the limits are below. It says nothing about how the video did | `setVideoFavorite` |

What a favourite does and does not do (`sampling.ts`, `samplePlan.ts`):

- **A sample is made from what the connected account offers at that moment, and from nothing else.** For
  Instagram that is the latest sync: one page of up to 50 of the account's posts (`lib/instagramSync.ts`). A
  favourite on a video that is no longer among them is not considered at all, and nothing records that it was
  left out. As a brand posts more, its older favourites drop out of reach this way. This is the limit most
  likely to be met.
- Among the videos offered, the customer's favourites are taken first, newest first. If there are more than one
  study holds, the newest are taken and the rest are told why.
- A favourite whose file SOCIA may not read is not taken while other videos can be read; one the customer also
  took out is not taken; and one posted by another account the brand collaborated with is not taken, as for any
  such post. Each says why in the sample's record, which keeps the first 200 such reasons.
- Only a favourite on a video of the connected account is counted. A reference or an uploaded video can carry the
  mark, and the route answers as if it worked, but no sample acts on it. Nothing creates such rows yet.

About a kind:

- The name is kept as the customer wrote it, in the form the patterns group by: one way of writing each accent,
  the ends trimmed, runs of spaces made one, and control characters taken as spaces. Nothing else is changed; a
  joiner inside an emoji or inside a word stays.
- It must show something and be 1 to 80 characters, counted as the database counts them (code points, so an
  emoji made of several joined parts counts each part). A name of only white space, control characters or
  characters drawn as nothing is refused. A name that is refused gets the store's own sentence back.
- The row is written each time, whether or not the name differs from the one it had.
- Clearing a kind clears the row. Where the same file sits under another post that still has a kind, the patterns
  by kind go on grouping that file under the other post's kind (`kindPatterns.ts`).

- One change a request. A request that names a brand, an owner or any other field is refused; the brand is the one
  the server resolved, and a video of another brand is "not found".
- These are the only writes that mark a kind as the customer's or set a favourite. A save of what SOCIA knows
  about a post keeps them and cannot make them.
- A favourite is written on the version of the row that was read, so a mark made while something else changes the
  row is neither lost nor undoes that change. A kind and an exclusion are single writes of their own columns.
- 240 changes an hour per person. A request from another site is refused, after the switch has been asked: to an
  account the feature is off for the route answers "Not found." whatever else is wrong with the request.
- What comes back is the video as the profile shows it, with nothing of cost, owners, fingerprints or versions.

Not done here: a customer cannot yet add a video of their own or a reference (uploads), or remove a row.

## The customer's decisions

Three routes, behind the same gate as the others, for the brand's owner and Admins. The My editing style screen
calls four of the seven actions below: confirm and reject what SOCIA found, reset a preference, and confirm or
take back the profile. Adding a preference of any shape and changing one's name or value have no form. What has a
form is narrower, and has its own two requests (below, "A range set by hand").

| What | Route | What it does |
| --- | --- | --- |
| Confirm what SOCIA found | `POST app/api/editing-dna/preferences` `{ "confirm": path }` | The pattern at that style path becomes the customer's stated preference |
| Reject it | the same, `{ "reject": path }` | Its value is kept as something the customer does not want |
| Add a preference of their own | the same, `{ "add": { category, name, value } }` | A stated preference for the whole brand, checked by the style schema |
| Change one | `PATCH app/api/editing-dna/preferences/[id]` `{ name, value }` | Changes its name, its value or both |
| Reset one | `DELETE app/api/editing-dna/preferences/[id]` | It is no longer used; its history stays |
| Confirm the profile | `POST app/api/editing-dna/confirm` | Records that the customer confirmed it, and when |
| Take that back | `DELETE app/api/editing-dna/confirm` | Clears the confirmation; preferences and videos are not touched |

Every decision is kept as one of Phase 2's preferences of the brand (`lib/editingDna/decisions.ts` on
`lib/editingKnowledge/store.ts`). There is no second place for them, and the history of every change, with who
made it, is Phase 2's own.

- **The value of a confirmed or rejected pattern is never taken from the request.** It is worked out again from
  the brand's videos at that moment, and the count it had then is kept with it as evidence ("Videos run 15 to 25
  seconds in 5 of 5 videos. That was the count when this was confirmed.").
- **Only what the videos agree on can be answered.** Where there is no usual value there is nothing to confirm or
  reject, and the route says so.
- **Only the brand as a whole.** A pattern of one kind of video cannot be confirmed yet: a brand's own kinds and
  the style schema's ten formats are two different lists, and nothing ties one to the other.
- **An answer is a preference made by answering.** The customer's answer to a pattern is a preference whose source
  says it was confirmed or rejected in My Editing Style, for the whole brand, that speaks to exactly that style
  path and nothing else (`lib/editingDna/answers.ts`). A preference the customer added or changed by hand is
  theirs and is not an answer, whatever it is about: it is never shown as "you confirmed what SOCIA found", and
  no answer ever replaces it.
- **A second answer to the same pattern changes the first**, and only that.
- **An answer is about the value the pattern had then.** The profile says, for each pattern, whether the answer it
  has is about the value it has now (`matches`). When a brand's videos change, an old answer is shown as given
  about another value, never as an answer to the new one; answering again moves that same answer.
- **Nothing of the customer's own is contradicted or repeated silently.** A decision is refused, naming the
  customer's preference it collides with (`answers.ts` `collidesWith`), in three cases, for confirming, adding
  and changing alike:
  - *Wanted and not wanted.* The test is the one Phase 2's resolver uses on a cut (`conflicts.ts`
    `hasRejected`): a stated value that has a rejected value, meaning every key the rejection names. A stated
    "20 to 30 cuts a minute, fast" has a rejected "20 to 30 cuts a minute", and the resolver would strike it. This
    counts wherever the two can meet on one video: both for the whole brand, one for the whole brand and one for a
    format or platform, or both for the same format.
  - *Two stated values for one thing*, for exactly the same videos. A value for one format beside a value for the
    whole brand is not a collision: the format's own value comes first on that format, by design.
  - *The same rejection twice*, for exactly the same videos.

  So the customer cannot confirm what SOCIA found while they hold their own value for the same thing, or reject it
  while they hold a value that has it. What clears it depends on what theirs is. Where theirs is a stated value,
  confirming needs it removed: changing its numbers does not help, because two stated values for one thing are
  refused whatever the numbers. Where theirs is a rejection of that very value (an answered "no" whose numbers
  were changed by hand, say), changing or removing it both work. To reject, changing or removing theirs both
  work. Removing works in every case, so that is what the refusal and the screen name, and neither says "change".
  The view carries the same test for each finding (`own` on a pattern, `profileView.ts`), so the screen does not
  offer an answer that would be refused and says which answer is missing and why (`ownBlocksWords`: it speaks
  only of an answer the screen would otherwise offer, so it never contradicts a button that is there). A finding
  counts as waiting for an answer while the screen offers at least one (`awaitsAnswer`). Rejecting what SOCIA found beside a
  value of their own that does not have it is allowed: the two say different things. One project's instruction is
  never part of this.
- **Two answers arriving together.** Each can be written before either sees the other. Every answer ends by
  looking again and keeping the one written last; the other is no longer used and its history says why. Until
  then, where a brand holds a stated and a rejected answer for the same value, the profile shows the rejection,
  because that is the one a cut obeys (Phase 2's resolver strikes the stated one).
- **Changing a preference.** Setting the value of something SOCIA observed or inferred makes it the customer's:
  stated, confirmed, and it says it was made theirs here. A new name alone renames it and leaves it SOCIA's.
  Setting the value of an answer makes it a preference the customer wrote by hand, so it stops being the
  pattern's answer. Anything else that was already the customer's keeps where it came from. A rejection stays a
  rejection. A preference that belongs to one project is not changed here.
- **Every decision is a person's.** A caller that names no one is refused.
- 120 decisions an hour per person. A request from another site is refused, after the switch has been asked (an
  account that is off is answered "Not found." first, on every route here: `confirm`, `preferences`,
  `preferences/[id]`, `videos/[id]` and `run`). A request that names a brand,
  an owner, a kind, a confidence or any other field is refused, on every one of these routes; confirming the
  profile and taking that back take no fields at all.
- What a person is told when something cannot be done is one of the store's own fixed sentences, or a rule of the
  style schema about the value they sent, without the field's name in front. Nothing the database said is passed
  on.

What a decision does to a cut is not decided here: see "One style system for a cut" below. In short, nothing
made through these routes is read by a cut until the customer has confirmed the profile, and nothing a cut
already reads is changed or removed through them before then unless the request says "now" (see "Staged until
the profile is confirmed").

Not done here: nothing by kind of video; no "reset everything" in one step; the Phase 2 resolver's
handling of a rejected pace was not checked again. Two decisions for one brand are not made at the same moment
(since part 13a's second review every decision on this page holds the brand's one lock: see "One decision at a
time", below), so two answers to one pattern, or two adds of the same thing, no longer both get through; the
code that keeps one answer after each answer is still there as a second line. The collision check looks at the customer's own
preferences as they are when a decision is made; it does not look again when something else changes them later
(a preference stated in the editor through Phase 2's own store is not checked against these). The customer's
own preferences are the stated and rejected ones; what SOCIA observed or inferred is never a collision.


### A range set by hand

Brief section 21 asks that a customer can "modify a preference" and "add a preference manually". What the screen
offers for that is one thing: a range of numbers for something SOCIA measures in a video (`ownRange.ts`,
`rangeWords.ts`). That is exactly what a finding can be about, so a customer with no study yet, or one who
disagrees with what was found, can say "my videos run 15 to 25 seconds" themselves. Text, captions and looks are
chosen where they already are (the brand's video style and the editor); a second set of controls for them is not
made here.

- **Adding** (`addRange`; `POST /api/editing-dna/preferences {"addRange": {path, min, max}}`). The request names
  what the range is about and two numbers. The server builds the style value and the name from the measure; a
  request supplies neither. The name is the one the form lists ("Video length"), so the row reads as what was
  picked. The result is a preference the customer added by hand like any other: stated, "Added in My Editing
  Style". Where they already hold one of their own about the same thing it is refused with what will work:
  "Change that one's numbers instead." when theirs is a stated range the screen can change, "Remove that one
  first." when the screen cannot change it or when theirs is a "no" to that very range (changing a rejection's
  numbers leaves a rejection, never the range they asked to add). A finding about a thing they set by hand cannot then be said yes to until theirs is removed (see
  "Nothing of the customer's own is contradicted or repeated silently" above).
- **Changing the numbers** (`changeRange`; `PATCH /api/editing-dna/preferences/<id> {"range": {min, max}}`). Only
  for a preference that is the customer's own, was made in My Editing Style, and holds exactly one range at one
  measure's place. What it is about cannot be changed, only its numbers. An answer to a finding whose numbers
  are changed becomes a preference written by hand ("Changed in My Editing Style") and is no longer an answer; a
  rejection stays a rejection.
- **The numbers** are kept to two places. A missing number, something typed that is not a number, a first number
  above the second, and numbers the style schema has no room for are each refused with a sentence that says what
  to do; the limits in that sentence ("Video length can be from 0 to 3600 seconds.") are read from the schema
  itself by trying numbers against it (`limitsOf` on `endsBy`), so they cannot drift from it; each limit stated is
  a number that was itself tried and kept, and a measure whose limit is not found is not offered at all rather
  than given a guessed one. The screen checks the same things with the same
  sentences before asking (`readRange`), and the server checks again.
- **Typed numbers.** A comma is read as a decimal point only where it cannot be a thousands separator ("1,5").
  "1,200" is refused ("Write each number plainly, like 1200 or 1.5.") and never saved as 1.2. A point is always
  the decimal point, so "1.200" is 1.2: someone who writes a point between thousands is not caught.
- **Errors belong to their fields.** A refusal from the screen's own check marks the field or fields it is about
  as invalid and is read out with them (`aria-invalid`, `aria-describedby`), and it goes away when a field it is
  about is retyped, another thing is picked or the change is cancelled. A refusal from the server about the whole action
  (the customer already has one; signed out) is said under the form.
- **One scale is explained.** "How even the cutting is" runs the other way from its name (0 is every shot the
  same length), so the line under its fields says so (`rangeNote` in `words.ts`).

**Nothing here changes a cut before the profile is confirmed.** A range added on the screen carries a source
that a cut does not read until then (`HELD_UNTIL_CONFIRMED` in `cutAuthority.ts`). The numbers of any preference
that holds one range can be changed, whoever holds it: one made on the screen is changed where it is, and one a
cut already reads (the customer's from somewhere else, or something SOCIA noticed) gets a copy that takes its
place when the profile is confirmed (see "Staged until the profile is confirmed", next). The older requests
(`add`, and `PATCH` with a name or value) follow the same rule and still have no form.

**What the editor does with a range, and how a person is told** (the consolidated review of 2026-12-05 found the
form let a person believe the editor would cut to their numbers). None of the thirteen things has an editor
setting. A range for any of them is guidance for the editing model once the profile is confirmed, and no cut is
checked against it. For length and pace there is more to say, because after the model proposes a cut the editor
reshapes it whatever a preference says. A cut SOCIA makes passes through several steps
(`lib/studioClips/server.ts`: `shaped` and `paced`, `edlWithFloor`, and for a cut made from a brief `fillCut`
and `finishCut`):

- the house style (`houseStyle.ts`) joins a one-take skit's pieces into one shot where they follow on in one
  clip, and trims a cut that has a kind and was made without the person's own prompt, reference or voiceover to
  its kind's usual length;
- the pacing pass (`pacing.ts` `applyPacing`) shortens shots that drag. Its own limits are 5 seconds for a shot
  with no speech and 10 for one with speech (12 either way for a one-take skit, 9 with no speech for a matched
  before and after), stopping at the end of a word or at a pause, which can be a little later; the editing style
  changes none of them;
- pieces of one continuous take are joined back into one shot (`teach.ts` `joinContinuous`);
- a cut that comes out very short is asked for again, longer (`edlWithFloor`), and a cut made from a brief is
  filled out: a clip that was left out is added, and shots run on into their clips, which takes a shot past the
  pacing pass's limit (`reference.ts` `fillCut`).

So no final number can be promised for a shot or for a cut, and none is. **Two earlier versions of the sentence
did promise one, and both were wrong.** The first named limits read from the editing styles' own pacing tables
("an opening shot at most 3 to 6 seconds, depending on the editing style"), which the pacing pass does not use;
the first review of this fix found that by running the pass. The second named the pass's own limits as "at
most"; the second review found those false for real cuts by running the steps that come after the pass (a first
shot paced to 5 seconds and then filled to 7.5), and found two more claims that were not always so (a one-take
skit is one shot only when its pieces follow on; a short cut is lengthened, which the sentence about length did
not say).

What a person is told now (`EDITOR_ACTS` in `ownRange.ts`) is what the editor does and what follows for them:
for the measures of pace, "the editor then shapes the cut by rules of its own: it shortens shots that drag,
joins pieces of one continuous take into one shot, and can run a shot on or add a clip to fill out a short cut.
So a cut can come out outside these numbers."; for length, that it can fill out a short cut with more of the
person's footage and trims a long one to its kind's usual length when they gave no prompt, reference or
voiceover. `editorLimits.test.ts` shows the editor doing each of those things by running its own functions, and
holds the pacing pass's limits (as this section states them) to the pass. Not shown by a test, because it needs
the model: that a very short cut is asked for again. The sentence is shown in the open: under the form's numbers before a range is added, on the row of every preference that holds a range,
and under "In the editor today" for a finding. Its first words fit where it is said, because the three differ:
the form says "A range set here is guidance ... under your confirmed editing style"; a finding says "If you say
this is your style, it is guidance ..." (a finding nobody has answered is read by no cut); a row says "It is
guidance for the editing model when SOCIA makes a new cut" and leaves the "when" to the row's own standing line,
since a row can be a preference the customer already had, which a cut reads today; a finding the customer has
already said is their style says it as a fact ("It is guidance ... under your confirmed editing style"), and a
finding they cannot say yes to (a preference of their own stands in the way) says "A range for this is guidance
...", with nothing about what saying yes would do. A row
that is no longer read (set aside under a confirmed profile) does not show it. Nor does a row the sentence would
be false for: a rejection (the model is told to avoid it), a preference for some kinds of video or platforms
(no cut reads it today), one project's instruction, or SOCIA's own note. Each of those keeps the line it had
(`effectHolds` in `profileView.ts`). No sentence says the range tells the model "how your
videos measure": a range typed by hand was not measured from anybody's videos. It never says "yet": no setting
is planned in the code.

A length of 0 to 0 seconds describes nothing and is refused, by the form and again by the server (`rangeWords.ts`
`describesNothing`); 0 stays a real answer for the things where it is one (no cuts in a minute, shots all one
length, a black picture). The loudness can still be typed up to 5 LUFS: that is the top of the scale the
measurement itself is kept on (`measurements`), and a hand-typed range is held to the same scale and no other. The
profile being able to keep a range is not the editor acting on it (Noah: "Do not present a preference as
supported simply because the profile can store it").

Not verified: no action has been seen to succeed in a browser (the screen was looked at signed out, from a
fixture, where every request is refused); no test draws the screen. What the screen sends is built by two
functions the routes' tests also send (`addRangeBody`, `changeRangeBody`), so the screen and the routes cannot
name a request differently; the rest of the wiring rests on that look and on the type check. One known gap in
it: if a save works and reading the profile back then fails, the form keeps what was typed and the page says it
may not show the latest state; pressing Save or Add again is then refused (the numbers are already there).

## The My editing style screen

`/settings/editing-style` (`app/(app)/settings/editing-style/page.tsx`, `components/editingStyle/EditingStyle.tsx`)
is where the brand's owner or an Admin sees the profile and answers it. It is the first slice of the brief's
section 21. It adds no route and stores nothing of its own.

Who gets it is the routes' own gate, read as data (`lib/editingDna/page.ts` on `routeGate.ts` `dnaAccess`): signed
out, to sign in; not switched on for the brand's account, the page does not exist (404) whoever asks; a Member,
one sentence saying who can open it and nothing of the profile; the owner or an Admin, the screen. Settings links
to it only where the same two things hold (`page.ts` `editingStyleLinked`), and asking never holds Settings up:
with the server's setting off nothing is read, and with it on a switch that fails or does not answer within 1.5
seconds is no link. On production today nobody is shown the link or the page.

What is on it, all of it the profile view as the server gave it (`profileView.ts`):

- **The title's one line** says how things stand in the brand's own numbers: not studied, studying (videos read
  so far), the last study's problem, how many things are waiting for an answer, or when the style was confirmed.
- **A study** is started from the page. While it runs the page reads the status route every 5 seconds while the
  tab is visible (one question at a time) and shows the run's own steps, states, counts and notes. Nothing about
  progress is made up; the title's count is of videos "gone through", since the step counts the ones it could not
  read too. The page promises to show progress only where it is in fact following the study. When the status cannot be read, the study's card says so and that what it shows may be out
  of date, until a read works again.
- **What SOCIA found:** each pattern with its sentence and how consistent it is, two answers ("That is my style",
  "Not my style") that can be changed, a line saying so when the customer's answer was given about a different
  value (the videos have changed since), and "Why SOCIA says this": the rule behind the consistency word, what was
  measured, the videos that agree and differ (linked), and what the editor does with it today. Patterns by kind of
  video are shown and cannot be answered. What SOCIA does not measure yet is said in the view's own notes.
- **Your preferences:** grouped by standing (what you said, what you do not want, what SOCIA noticed, for one
  project), each value in words, where it came from, what the editor does with it, and Remove behind a dialog
  that states the consequence. A preference made on this page before the profile is confirmed says "Not used
  until you confirm your editing style", on the row and in front of what the editor will do with it (the view's
  `madeHere`; see "One style system for a cut"). A preference from anywhere else that is simply in use has no
  such line; one that is set aside or replaced says how it stands (see "Staged until the profile is confirmed").
- **Videos:** every row with how far SOCIA got, why the sample took it, what could not be read, and three marks:
  its kind, a favourite (the brand's own videos only), and taking it out or putting it back. A kind SOCIA
  suggested becomes the customer's by "Use this name". A kind that could not be saved does not stay in the field:
  the field goes back to what is stored and the reason is shown on the row.
- **Confirming** is offered on the terms the server confirms on, with what it changes stated first; once
  confirmed, "Stop using it" with its consequence, which stays on the page while a study runs.

How it behaves:

- Every control calls a route and then loads the stored profile again, so the screen shows what is stored. The
  answer to an action, success or refusal, is shown beside the control that was used. A refusal is the route's
  own sentence; a signed-out answer says nothing was changed; a route's bare "Not found." (the feature is no
  longer switched on for the account) is said in words (`words.ts` `callError`). A change that got no answer the
  page can read (the request failed on the way, the server failed without a sentence) is not said to have been
  made or not made: the page says it is not known and to load the page again. A failed read says nothing about
  a change.
- Codes are worded in one place (`lib/editingDna/words.ts`): why the sample took a video, how consistent a
  pattern is, a stored style value, and what the editor does with a thing. That last sentence is made from the
  support mark (`support.ts`: its level for who holds the value, and how a rule uses the path) and is written to
  be true of every value and every cut, which is why it says little:
  - where a rule stands behind the path and the customer stated the value: "SOCIA's editor has a setting for
    this. When SOCIA makes a new cut this applies to, it sets that setting from this as far as the editor's own
    choices allow: all of it, part of it or none of it, depending on the value and on the cut. What is not set is
    kept as guidance." Two earlier wordings tried to summarise the rules ("on each new cut", "where it has a
    setting that matches the value exactly") and each was false for some value: the rules
    (`lib/editingKnowledge/personalize.ts`) set an exact font and not a near one, a text background only where
    it is one of the editor's, a caption box on or off whatever its colour, a caption position's slot and not its
    exact place, "no key words" only on a cut the person typed nothing for, and a soft shadow depending on the
    cut's text background. The page does not work out what happens to one stored value on one cut;
  - a text outline is read only together with the text background and says it sets nothing by itself;
  - a font the editor only has something near to is shown as "the nearest of the editor's fonts", and any font
    match that is not exact is marked "not set automatically";
  - "a new cut this applies to", never "each new cut": a preference for some kinds of video or some platforms
    is read only for a request that names one of them, and its row says that limit (`words.ts` `scopeWords`);
  - "guidance" is what reaches the editing model as knowledge and sets nothing by itself.
  A pattern's sentence answers "if you make this your style". It is given the pattern's own mark, which is right
  while no measured pattern sits on a path a rule sets (true today, and a test fails if that changes).
- Every date on the screen is said in one time zone, the reader's own as their browser last reported it (UTC
  when none is stored), chosen on the server and used by the browser too, so the two never show different days.
- A brand with more videos than are read at once (10,000) gets a page that says so. It is not told to load the
  page again.
- The page adds no number, score or prediction of its own.
- Its sentences say "a new cut", which is exact: a cut made from a brief or from one of SOCIA's suggestions reads
  the brand's preferences; making an existing cut again does not (see "One style system for a cut").

Not done here: forms to add or change a preference of any other shape than a range (see "A range set by hand");
anything about typography, captions, visuals, music,
transitions or hooks (nothing measures them); visual previews; answers by kind of video; a cold start from uploads
or chosen references; a link from the video editor. Checked in a browser from a fixture only (five states, 1440 and
375 wide, light and dark, keyboard, a refused action); never signed in on a real account, so no action has been
seen to succeed in a browser. The screen has no rendering test.

## One style system for a cut

Noah, 2026-12-01: "Preserve existing customer behavior until a customer confirms their new Personal Editing DNA
profile. Once confirmed, use the new Personal Editing DNA system as the authoritative source of personal editing
preferences. Do not maintain two competing style decision systems for the same editing request."

Which of the two governs is decided once for each cut (`lib/editingDna/cutAuthority.ts` `personalStyleFor`, on the
rule in `authority.ts`) and that one answer is handed to every part of the cut that needs it: by the brief route
to the build, or by the build itself for a cut made from one of SOCIA's suggestions.

| | The existing behaviour | The confirmed profile governs |
| --- | --- | --- |
| When | The account is not switched on, or the brand has no profile, or the customer has not confirmed it, or anything needed to tell could not be read | The account is switched on, the brand has a profile and the customer confirmed it |
| The preferences made in My Editing Style: an answer to what SOCIA found, one added there, and one of SOCIA's or an answer whose value was set there (their source is one of the four sentences in `answers.ts`) | Not read by the cut. The cut's record counts them and says why (inventory D62 in the knowledge package's counts) | Read like any other preference of the brand, by Phase 2's one resolver and rules |
| The look SOCIA read from the account's Reels by itself, while nobody has saved it (the brand's Video style card still says SOCIA read it) | Used as before, as SOCIA's guidance and as the cut's starting look | Not handed to the cut as guidance or as its starting look, and the editor's style panel does not show it as the style in force (`cutAuthority.ts` `ownLookFor`). Phase 2's knowledge still lists it as something SOCIA observed or inferred (its pacing as observed, the rest as inferred), below everything the customer stated, as on any account the knowledge system is on for |
| What a person chose: a ready-made style, the sheet the owner approved, the brand's saved look, a video style the owner or an Admin saved | Used as before | Used as before |
| Every other preference of the brand (Phase 2's: stated in the editor, read from the approved sheet) | Read as before | Read as before |

So there is one decision system on a cut either way: Phase 2's resolver and rules. What changes with the
customer's confirmation is which personal sources it is given. Nothing is combined silently: under the existing
behaviour the profile's preferences are left out and counted; once the profile governs, a read of the Reels that
nobody saved is left out.

- With the switch off, nothing of Personal Editing DNA is read to find that out. This is every account on
  production today, so no cut changes.
- A brand that has made nothing in My Editing Style is sent the same text and gets the same cut under either,
  apart from a read of its Reels that nobody saved.
- A preference is told apart by where it was stated (its `source`, one of the four fixed sentences in
  `answers.ts`). A preference SOCIA held whose value the customer sets in My Editing Style becomes one of these,
  so until the profile is confirmed it is held back like the rest, and the value SOCIA held before is no longer
  read either.
- **Not held back: a preference the customer already had from somewhere else** (stated in the editor, for
  example). It keeps its source, so a change to its name or value made in My Editing Style, or its removal there,
  takes effect on the next cut whether or not the profile is confirmed, exactly as if it had been changed where it
  was stated. Holding it back instead would take a preference the customer already relies on away from their cuts.
- Taking the confirmation back returns the brand to the existing behaviour at the next cut.
- **Asking never waits long.** The decision has the same time limit as the cut's own knowledge (1.5 seconds). A
  database that does not answer in time is "the existing behaviour", with that reason. With the server's setting
  off nothing is read and the server's own access is not even made. With it on, asking reads the brand's owner and the account list for every cut and every
  load of the editor's style panel, and the profile as well on listed accounts.
- **What the editor's style panel says.** With no ready-made style, no approved sheet and no saved look, the
  panel says SOCIA is still learning the account's style and uses its own. Once the profile governs that would be
  false, so it says "Your confirmed editing style is on." and nothing more: there is no screen to send the person
  to at this point of the work. The sentence is chosen by one tested function
  (`lib/studioClips/styleInForce.ts`), the route says which system governs whether or not there is an approved
  sheet, and the panel reads the style again from the server after a sheet is saved or removed.
- **A cut that gets no knowledge.** The cut's knowledge has its own time limit and can fail to load. Under the
  existing behaviour such a cut still gets the look read from the Reels through the brief. Once the profile
  governs, a cut whose knowledge did not load gets neither the profile's preferences nor the unsaved look: it is
  made from the brief and the editor's defaults. The same holds if the account is taken off the list between the
  route's decision and the cut's own check of the switch.
- **"Make it again" reads no stored preferences at all**, under either: it keeps the look the cut had and the
  brief it was made from (`regenerateBuild`). That was so before Phase 3 and is not changed here.
- The package's own count of preferences it considered leaves out the ones held back; they are in the D62 count.
- If the preferences cannot be read, the cut says the library could not be read, as before; it does not say that
  none were held back.

Not done here: no confirmed preference sets anything the Phase 2 rules did not already set (the eight paths in
"What a profile can hold"); the editor's own screens do not say which system governed a cut; an edit made by hand
in the editor after the cut is not looked at; nothing was rendered, and no cut was made on a real account.

## What a person changes by hand, kept as evidence

Brief section 25: "Record meaningful customer feedback that can support future learning... A single manual change
does not necessarily represent a permanent preference... Do not implement uncontrolled automatic preference
changes."

When a person saves their own edit in the video editor, SOCIA keeps what that save changed in the things the
editor says they changed by hand (`lib/editingDna/feedback.ts`, `feedbackStore.ts`, table `editing_dna_feedback`). Only for a brand whose account
Personal Editing DNA is switched on for: with the server's setting off, which is every account today, nothing is
read or written.

- **What is recorded, and how the editor decides.** Many things save a cut through the same route (`PATCH
  app/api/studio/builds/[id]`), and most are SOCIA saving a cut it worked out itself: Help me make a video, the
  automatic text and fix step, a storyboard, a batch. Recording those as a person's change would make up an
  observation. So a step is written only for a thing the save names as changed by the person's own hand
  (`byHand`, a list), and only the video editor's own save sends that list
  (`components/studio/ClipBuilder.tsx`):
  - the editor lists a thing when the person used that thing's own control since the last save: the font, text
    background and brand colour controls; each caption control (style, font, position, size, highlight colour,
    the way captions come in); the captions switch; a transition picked for one join or for all; and, for the
    opening shot, the length and the number of shots together, removing, moving, splitting or trimming a shot;
  - it sends no list at all when anything else that can move those things went into the same unsaved edit:
    something SOCIA worked out (a theme given to an old cut on opening it, captions switched on when the words
    arrive, an answer applied from Ask SOCIA, a theme or a saved look applied whole, the theme's own re-cut,
    cuts moved onto the beat, anything from the Finish panel including "Cut the pauses", a clip swapped in at
    the moment SOCIA picked, a draft brought back from an earlier visit), or an undo or a redo, which bring
    back whatever was there before. The save it makes by itself after colouring a cut names nothing.
  So the records are fewer than the changes people make. The editor fails towards silence: a control it does
  not list costs a record. **What this cannot rule out:** (a) it is the editor's own bookkeeping, read by eye,
  with no test that draws the editor; a source of change added to the editor later and not counted would let a
  thing the person also touched be recorded with that change inside it; (b) picking a caption style, or a
  transition for every join, is one hand choice that is recorded as that one thing only, though the style
  brings its own face and position with it; (c) "before" is the cut as stored when the save arrived, not the
  cut the editor opened, so if someone else saved the same thing in between, the step runs from their value to
  this person's; (d) a request written by hand could name things, which is a customer's own data about their
  own cut. Nothing reads these rows to decide anything.
- **Two cases the consolidated review of 2026-12-05 found, both fixed.** Captions switched off by hand were kept
  as "no words to caption": the editor turns captions off by clearing them and setting an off mark, and the
  reading looked only at whether captions were there. It now reads on, off, or nothing to caption
  (`feedback.ts` `captions_shown`), and the test builds the state the editor's own switch makes. And adding a
  voiceover (by hand or automatically) switches captions on as SOCIA's own step: it now counts as something SOCIA
  worked out, so a save that carries it sends no list and the change is not put in the person's name. The second
  is in the editor's file, which no test draws; it was read by eye.
- **What is compared is a fixed list of fourteen things the editor has a setting for:** the font, the captions'
  font, the text background, the brand colour, the caption style, position, size, highlight colour and the way
  captions come in, whether captions are shown, the transitions (counted by kind), the opening shot, the cut's
  length and its number of shots. Anything else a person changes is not recorded, and is not said to be unchanged.
- **What a record is:** one row for each thing on one making of one cut, with the thing's state before the
  earliest recorded save that changed it and its state after the latest, as the editor holds them; the times of
  those two saves; how many recorded saves changed it; who made the cut (SOCIA, or the person's own edit); and
  which making of the cut it was (a cut SOCIA made again starts a new record; the earlier one stays). Where a
  save that was not recorded changed the thing in between, the row still runs from the first recorded state to
  the last: it says where the thing stood before and after the person's hand edits, not that every step between
  was theirs. A thing put back where it started keeps its row, marked as not changed in the end (`net` false),
  and is left out of what a reader is given.
- **Who made the change is not kept.** No row names a person on the brand's team. (An earlier draft kept "who
  changed it" and overwrote it with whoever saved last, which put one person's change in another's name.)
- **Saves recorded at the same moment or out of order end at the same row.** Each save's step is written with
  one statement carrying the time the cut was saved with, and the row merges it itself in the database
  (`socia_dna_feedback_merge`): the earlier "from" of the two and the later "to". Nothing is read before writing.
  Of two saves with the same time to the millisecond, the one recorded first stands at that end; the times are
  the app server's own clocks, so two servers a few milliseconds apart could order two near-simultaneous saves
  wrongly.
- **No reason is guessed and nothing is concluded.** A row says "the font on this cut went from Montserrat to
  Anton". It does not say the brand prefers Anton.
- **Nothing reads these rows to set or change a preference.** There is no path from this table to the preference
  store. It is evidence for a later analysis, which is not built.
- **The save comes first.** Recording happens after the cut is saved and never fails it; whatever goes wrong
  goes to the server log only. With the server's setting off it reads nothing and does not even make the
  server's own access; with it on it keeps a save waiting 1.5 seconds at most (the limit a cut's own knowledge
  has). A recorder that ran out of time may still finish afterwards, even after a later save's recorder, and the
  row comes out the same; if it never finishes, that save's step is missing.
- **Server only.** Row level security is on with no policy, and neither browser role holds any privilege on the
  table. A row names the brand, its owner and a cut of that same brand (checked in the database), cannot be moved
  or rewritten except by a step, and goes when its cut, its brand or its owner goes.

Not done here: nothing shows these rows to anyone (no route reads them); "remember this" (saving a change as a
stated preference) is not built; rejecting a cut SOCIA made, or asking for another, is not recorded as such (a new
making only starts a new record); changes to on-screen text lines, single captions, sound levels, music, B-roll,
colour corrections and graphic scenes are not on the list; what a person asks the editor for in words, and what
SOCIA then changes, is not recorded. The editor's list has no test that draws the editor (the test runner does
not draw React components): what is tested is that the route and the recorder write only the things a save
names.

Privacy: the privacy policy (`/privacy`) does not mention this table yet and has to before the table is used for
any customer. What it will need to say: SOCIA keeps a record of settings changed by hand on a cut (which setting,
its value before and after, when), for as long as the cut exists, for the brand's own editing style; no person is
named in it.

### Staged until the profile is confirmed

Noah, 2026-12-05: "Changes made while preparing an unconfirmed Personal Editing DNA profile must remain staged
until the customer confirms the profile. Do not allow profile preparation to silently change existing editing
behavior. Once a profile is confirmed, customers should be able to modify individual preferences and apply them
by explicitly saving the changes, without reconfirming the entire profile. Changes should affect future editing
decisions, not retroactively modify existing projects. If a customer intentionally modifies an existing active
preference independently of their new profile, clearly communicate that this changes their current editing
behavior."

Until part 13a two things on the screen broke that: removing a preference the customer already had stopped the
next cut reading it, and giving a value to something SOCIA noticed took it away from the cut. Both are staged
now, and so is every other change to a preference a cut already reads.

**The rule** (`staging.ts`, `decisions.ts`). A brand's preferences fall in two groups by where they were made:

- *made in My Editing Style* (an answer, a range added, a changed copy): their source is one of the screen's own
  four, and a cut under the existing behaviour does not read them. Changing or removing one changes nothing
  before the profile is confirmed, and after it is the customer's explicit save.
- *standing outside the profile* (`outsideProfile`: the customer's from the editor, something SOCIA noticed): a
  cut reads them today. **Nothing on the screen changes or removes one of these.** Instead:
  - taking one out writes a mark, "set aside" (`editing_dna_set_aside`, `supabase/editing-dna-staging.sql`);
  - changing its name or value makes a copy in My Editing Style with the change, and marks the original as
    replaced by that copy. Something SOCIA noticed is only ever changed this way and only by giving it a value
    (a new name alone is refused: a name is not a decision about a value); the copy is the customer's own.

**When a mark takes effect** is decided where a cut decides what to read, and nowhere else
(`cutAuthority.ts` `holdBackFor`, on `lib/editingKnowledge/cut.ts` `holdingBack`, inventory D63):

- under the existing behaviour (no confirmed profile) the marks are not read at all, and the made-here
  preferences are held back as before. The cut is given what it was given before, word for word
  (`supabase/tests/editingDnaStaging.test.ts` compares the whole block);
- once the confirmed profile governs, the cut reads the made-here preferences and leaves unread every preference
  a mark in force names. A "replaced" mark is in force only while its replacement is still one of the brand's
  preferences, so removing the copy brings the original back by itself;
- taking the confirmation back returns every cut to the first case. Nothing was done to any original, so there is
  nothing to undo;
- if the marks cannot be read while the profile governs, the cut is not made with half a profile: it is made
  under the existing behaviour, with the reason recorded.

So staged changes apply together at confirmation, a change saved after confirmation applies to the next cut
without confirming again, and no existing cut is touched (a cut is made once; making it again is a new cut).

**Doing it now.** A request may say `"now": true` for the customer's own preference: remove it now, or change it
where it is. That changes what the next cut reads whether or not the profile is confirmed. The screen offers it
only where staging would otherwise hold the change back ("Remove now" on a preference of the customer's own set
to be taken out; "Save and use now" beside Save), and asks first with the sentence "This changes how SOCIA edits
this brand's videos from the next cut on, before you have confirmed your editing style." It is never how
something SOCIA noticed is changed or removed: both are refused with a sentence, and the row does not offer them.

**One project's instruction is not part of this.** A preference made for one project is read by that project's
cuts today. It is neither removed nor changed from the brand's editing style, staged or now: both are refused
("This preference belongs to one project and is changed there."), so no project already made is touched from
here.

**Nothing is put back beside something that contradicts it.** While a preference is set aside, a new one about
the same thing can be made (decisions are checked against what stands). So:

- "Keep it" is refused while another of the customer's own, made since, could not hold beside it (the test every
  decision uses, `collidesWith`): that one is removed first;
- a copy that took a preference's place stays about the same thing: giving it a value about something else is
  refused, so the original is never left set aside for something its replacement no longer says;
- removing a copy brings its original back by itself, and is refused while the original would then stand beside
  another preference that contradicts it (a "no" to the very value it holds, say).

**One decision at a time.** Every decision this page can make (an answer, a preference added, changed, taken
out or kept) reads how the brand's preferences and marks stand and then writes on what it read. The second
review of this part ran two at the same moment and each wrote on a reading the other had already changed: two
changes that met over a mark left by a removed copy made two copies, and a "Keep it" that arrived while a
replacement was being made left the original and its copy both in use. So every decision now holds the brand's
one lock from its first read to its last write (`decisions.ts` `oneAtATime`; `store.ts` `takeDecisionLock`; the
table `editing_dna_decision_lock`). Taking the lock is an insert, which one of two requests can do; the other is
answered "This brand's editing style was being changed at the same moment. Nothing was changed; try again." and
changes nothing. The lock is given back whatever happened, by the token that took it. One left by a request
that died is taken over after 30 seconds, by naming the very lock that was read, so of two requests that find it
only one takes it. Another brand, the same owner's included, is not held up. The lock orders the decisions made
on this page only: a preference written through Phase 2's own store (the editor) does not take it.

**A step that fails, and the second line.** Changing a preference a cut reads takes three writes with no
transaction across them: the original is set aside by an insert (the table holds one mark for one preference);
then the copy is made; then the mark is told which copy took the original's place. If the copy cannot be made
the mark is taken back and nothing changed. If the last write fails the copy is removed and then the mark is
taken back, in that order, and nothing changed; the answer says so. If a step back fails too, the original is
left set aside (with its copy in use, where the copy could not be removed), the answer says only part was saved
or that the preference is now set to be taken out, and the screen shows the original with the way to keep it. At
every one of those moments a cut under a confirmed profile reads at most one of the two.

Behind the lock, each write to a mark also names the mark it was decided on, so that a request which did get
past a lock (one taken over from a request that was only slow, not dead) still cannot undo another's work:
clearing a mark left by a removed copy takes only the mark that names that copy; "Keep it" and a step back take
only a plain mark; the third write changes only a plain mark. Both of the reviewer's cases are run in the tests
with the lock taken away, and end with one value for the cut.

**What that second line does not cover.** It holds for a half-finished step and for two requests about the same
preference. It does not hold for a different decision that meets one of these with the lock away: a range added
for the same thing between the moment a preference is set aside and the moment its replacement is made sees
nothing in its way, and is made, so two stated values would be in use (the second review of part 13b ran exactly
that). Only the lock stops it. An earlier wording here said the order of the writes never leaves two values when
two requests meet; that was more than the code does.

Known limit: a lock is taken over after 30 seconds whether its holder died or is only slow. A decision is a
handful of short reads and writes; one that slow has not been seen and cannot be ruled out.

**What a person sees** (`profileView.ts` `stage`, `setAside`, `replaces`; `words.ts` `stageWords`, `rowActions`):
each preference says how it stands ("Not used until you confirm your editing style.", "Still used on this brand's
videos today. It stops being used when you confirm your editing style.", "No longer used."), with what takes its
place where something does. A preference set to be taken out offers "Keep it" (the mark is deleted); one that was
replaced offers nothing, because keeping it beside its replacement would be two values for one thing: its
replacement is what is changed or removed. A preference that is set aside under a confirmed profile says "No
longer used." and does not go on to say what the editor does with it today (no cut reads it). A decision is checked against the preferences that stand, not against
one that is set aside.

**History.** An original is never written to, so its history holds nothing from staging. A copy has its own
history from the moment it is made. The mark says which replaced which and who did it; a mark that is taken back
is deleted and leaves no record, which is a known limit.

**Rollout.** `supabase/editing-dna-staging.sql` must be run after `editing-knowledge.sql` and `editing-dna.sql`
before any account is switched on: the screen and the profile route read the marks and do not load without the
marks' table, and no decision on the page can be made without the lock's table (each is refused with the
database's error, and nothing is written). It has not been run on any database a customer uses.

Not built: staging for the customer's marks on a video (taking a video out of the profile changes patterns,
which reach no cut by themselves). Not verified: no action has been seen to succeed in a browser.

### A finding that conflicts with the customer's own preference (part 13b)

Noah, 2026-12-05: "When SOCIA discovers a preference that conflicts with an existing customer preference, allow
the customer to resolve the conflict directly. Show the existing preference and the discovered preference.
Provide three options: Keep my preference. Use discovered style. Customize. The customer should not need to
manually delete an existing preference before accepting a new one. Require explicit approval before replacing a
customer-confirmed preference. Preserve preference history and use the existing resolver."

**What "conflicts" means.** The test every decision already uses (`collidesWith` in `answers.ts`, which is what
Phase 2's resolver would do with the two on a cut): saying the finding is the customer's style would be refused
for a preference of their own that is not an earlier answer to that finding. That is a stated value for the same
thing for the same videos (two stated values for one thing), or a rejection of the very value SOCIA found. No
second test was written. Until this part the screen said "Remove yours if you want to say that instead".

**What the screen shows** (`Conflict` in `EditingStyle.tsx`; the view's `own`, `found` and `kept`): one sentence
that says which preference stands in the way; the two side by side ("Your preference" with its value in words,
"What SOCIA found" with the finding's own sentence); and three buttons with the names Noah gave them. Such a
finding counts as waiting for the customer until they have chosen (`awaitsAnswer`).

- **Keep my preference** (`keepMine`). No preference is written, changed or removed, and nothing a cut reads
  changes. What is written is one row saying the customer chose this for this finding as it stands
  (`editing_dna_kept`: the path, their preference, what SOCIA had found). The screen then says "You chose to
  keep your own preference" and stops counting the finding as waiting. The row holds only while that preference
  is still the one in the way and the finding still has that value: if what SOCIA finds changes, or the
  customer's preference is another one, the question is asked again. No cut reads the row.
- **Use discovered style** (`adoptDiscovered`). Asked first, in a dialog whose title names the preference that is
  replaced ("Replace "..." with what SOCIA found?") and whose body says what happens to it. Then what SOCIA found
  becomes the customer's answer (value and count worked out at that moment, never taken from the request) and
  takes the place of their preference by the staging rule of part 13a (`inPlaceOf`, shared with a change of
  numbers): one a cut reads today is not touched, it is marked as replaced, stays in use until the editing style
  is confirmed, and comes back by itself if the new one is removed; one made on this page is removed, with its
  history kept and the reason written there. The request names the preference by its id, and is refused if that
  is no longer the one in the way ("Your preferences have changed since this was shown"): the approval is for
  the preference the customer was shown, not for whichever stands there now.
- **Customize** (`customizeOver`). The range form opens under the finding with SOCIA's two numbers filled in;
  the customer changes what they want changed and saves, and is asked the same way ("Replace "..." with 18 to 28
  seconds?"). Their numbers become a preference they wrote by hand (not an answer to the finding), in the place
  of their old one by the same rule, and the choice is recorded so the finding stops waiting.

Each of the three is one decision under the brand's lock, which is what keeps another decision from meeting it;
its writes follow the order that keeps a half-finished step, or a second request about the same preference, from
leaving two values in use (see "One decision at a time", and what that second line does not cover). The plain answer ("That is my style" sent without
naming a preference) is still refused where something of the customer's stands in the way: nothing is replaced
without the customer naming what is replaced.

**Two cases found while building it.** A preference of the customer's own that already says what SOCIA found
(a stated value both answers would be refused for) is agreement, not a conflict: the screen says "Your own
preference already says this, so there is nothing to answer" and the finding is not counted as waiting
(`ownAgrees`). And a preference that is replaced may itself have taken the place of one a cut reads (the copy a
change of numbers makes): when it goes, that original must not come back beside the new one, so its mark is
told the new one stands in its place now (`repointReplaced`), before the copy is removed. If that cannot be
written, nothing is changed.

**What the first review of this part found, and what was done.**

- A preference can say more than one thing ("50 to 70 seconds, 5 to 8 cuts a minute"). Putting something in its
  place replaces the whole preference, so the rest of what it says stops being used with it, and the question
  asked first did not say so. It does now: the view gives what else the preference says (`own.rest`), the block
  shows every line of it, and the question lists what goes with it ("It also says other things, and they go with
  it: ..."). The other parts are not carried over into a new preference: that would make two rows out of one
  and leave the original with nothing to come back as.
- "Already says this" was worked out from which answers the brand as a whole would refuse, so with two
  preferences in the way it could be said of one that says something else. It is asked of that very preference
  now (`own.agrees`).
- Where two of the customer's preferences stand in the way, replacing the one shown is refused for the other.
  The screen is told there is another (`own.also`), offers only "Keep my preference", and says what clears it.
- A preference limited to some kinds of video or platforms says so beside its value, and the question says that
  what takes its place is for every video of the brand.
- With the lock taken away, two replacements of one preference made on this page could both go through: once
  the first had removed it, nothing refused the second's mark. The database now makes no mark for a preference
  that is no longer in use (the trigger in `editing-dna-staging.sql`), so the second request is refused and
  makes nothing.
- The sentence about a choice already made no longer says "you": another person on the team may have made it.

**What the second review of this part found, and what was done.**

- What a preference says INSIDE the thing a finding is about was not listed. A third's pace holds a rhythm, an
  average shot length and cuts a minute at one place in the style, so a preference about the opening's rhythm
  stands in the way of what SOCIA found about the opening's cuts a minute, and is replaced whole. The question
  now lists it ("Pace of the opening third: rhythm slow") with everything else the preference says
  (`restInside` in `profileView.ts`). The sentence above the two sides no longer calls theirs "about this": it
  says a preference of theirs stands where SOCIA found something, and the two cannot both be kept.
- Where another of the customer's preferences also stood in the way, "Customize" was hidden and said to be
  impossible, though the server takes the customer's own numbers when the other one is a rejection of what
  SOCIA found. The view now says what the other one is (`own.also` with its standing): beside a rejection,
  "Customize" is offered and the sentence says so; beside another stated value, only keeping is, because two
  stated values for one thing are never kept. The sentence names no count.
- Which of two preferences was shown depended on the order they were made in, so one that agrees with SOCIA
  could be shown as "already says this" while another contradicted it. The one shown is now one that says
  something else, where there is one, and nothing is called settled while another stands in the way. The
  approval may name any preference that is in the way, not only the first one the server meets.
- The claim about two requests meeting was corrected (above, "What that second line does not cover").

**Limits.** The three are offered where saying yes is refused. Where only "not my style" is refused (theirs
says the same thing for some kinds of video), the older sentence is still shown. "Customize" makes one range, for
the thing the finding is about; it cannot change the other things a preference says. The choice of "Keep my preference" is not written into the
preference's own history (the preference is not touched); it is one row that is replaced by a later choice and
removed with the preference. A kind's own finding cannot be answered at all yet, so it has no three-way choice
either. Not verified: no action has been seen to succeed in a browser; the block was looked at from a fixture.

## Not built yet

Anything a model describes or interprets, patterns in anything but length, pace, how the picture measures and
how loud the sound is, preferences by kind of video (only the patterns by kind exist), the rest of the My editing
style screen (forms for anything but a range, previews, a cold start from uploads), confirmed preferences setting
more of a cut than Phase 2's rules
already set, and anything that reads the feedback kept from hand edits ("remember this", a view of it, any
analysis of it). The acceptance tracker
(`ACCEPTANCE-TRACKER.md`) has the state of each of the brief's 28 tests.
