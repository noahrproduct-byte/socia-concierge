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
- Whether someone likely speaks and whether music likely plays (reader version 4). These are not measurements:
  they are the judgements of two detectors SOCIA already had, run on the same 16 kHz sound the share of silence is
  measured from, with no model and nothing paid. They are kept beside the measurements under names that say what
  they are: `speechLikely` with `speechGlideShare` (the share of the sound's 10 ms frames the speech detector found
  to be a short gliding pitch, which is what it decides from), and `musicLikely` with `musicScore` (the music
  detector's score, 0 to 1, likely from 0.5). Each pair is kept whole or not at all, and only beside a share of
  silence, so only for sound that covers the video: the four notes that say the sound did not cover the video (too long,
  shorter than the video, past its stated length, no length known) now also say "speech and music were not
  judged". (Where the sound could not be read at all, the note says nothing about it was measured.) The schema refuses a pair that breaks its detector's own
  rule, with one thing to know: the speech detector decides on the share as it worked it out, and the share kept
  is rounded to two places, so a share just under the line is kept as 0.08 beside "not likely". The answer kept is
  the detector's; the number beside it does not always give that answer back. (Music's score is rounded before
  the detector decides, so its pair always agrees.) A video whose row says SOCIA did not have its sound cannot hold them (both in SOCIA's code; the
  database's own check does not look at these keys). The schema's old `speechShare`
  and `musicPresent` were removed: nothing ever wrote them, and they named as measured what nothing here measures.
  - The speech detector (`lib/voiceRead.ts`) follows how a voice's pitch moves: a speaking voice glides in short
    runs, held notes do not. Its own record: its line was set on 57 real clips, where it found 30 of 31 voices and
    took none of 26 others (music, singing, room noise, silence) for one; the line was chosen on those same clips,
    so it is expected to do a little worse on new ones; the one it missed was a quiet narration, so it errs toward
    "no voice". Its line is a share of the whole sound, so a voice in a small part of a long video can be missed.
    Elsewhere SOCIA uses it on the first 45 seconds of a Reel (`lib/videoStyleLoad.ts`); here it hears the whole
    sound, up to 300 seconds, and how its line holds over longer sound is not known. So no figure of how often it is
    right is known for this use, and the note a reading carries (which a customer can be shown on the video's row)
    gives none, and says nothing of which way the detector errs (that too comes from the record): it says that
    this is a likelihood and not a measurement, that how often it is right over a whole video is not known, and
    that a voice in a small part of a long video can be missed, which follows from the rule itself. Sound under a second is not given to the detector at all (under about half a second it answers "no
    voice" without examining anything), and the reading says the sound was too short.
  - The music detector (`lib/audio/features.ts`) scores how steady a beat is, how little the sound stops and how
    tonal it is. No accuracy is known for it: nothing in the code or here records one. A steady tonal sound that
    barely stops, such as a held tone, scores as music (the tests show a plain 220 Hz tone does). Every reading
    that has the judgement says so in a note.
  - Time. The music detector is part of the arithmetic the reader already did on the sound. The speech detector is
    slower, so it runs in what is left of the listen's own 30 seconds after the sound is decoded: it is not begun
    with less than a second left, and it stops, keeping nothing about speech, when the 30 seconds are used up. Each
    of those is said in the reading. The stop is at the detector's next check, so the listen can run past its 30
    seconds by the gap between two checks (about a tenth of a second on a quiet machine, more on a busy one), which
    the job's own margin covers. Measured on this machine with
    the shipped ffmpeg on made-up sound: see "Speech and music across a brand's videos" below.
  - Neither is part of whether a reading is `completed`.
- Where the text over the picture likely changes inside a shot (reader version 5): a likelihood, kept as
  `likelyTextChanges` and used only by the frame plan. See "Text that changes inside a shot" below.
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
- Uploads are not read: there is no upload route for a brand's own videos or references yet. A reference is added by its link and kept as its identifier only (`lib/editingDna/referenceVideos.ts`); nothing is read from it.
- The cut scan here reads the whole file at full size; the niche scan's reads the first 30 seconds at a lower
  size with a slightly different threshold. The two can count cuts differently for the same file.

## Dissolves: changes of shot the scene score does not see (`lib/editingDna/blends.ts`)

**Why.** The reader found a change of shot only where the picture changes all at once: ffmpeg's scene score
over 0.3 between two frames. An edit that mixes its shots into one another has no such frame. On Noah's own
hand-cut reel (13 seconds, at least five shots, 2026-12-05) the highest score between two frames was 0.10, and
the reader measured **0 cuts**: one shot of 13 seconds. The score between neighbouring frames cannot tell a
dissolve from movement either: on that reel the camera's movement in the first shot scores as high as its
dissolves do.

**How it is told.** A dissolve is what it is: for its length, every frame is a mix of the picture before it and
the picture after it, with more of the second in each frame. So for each moment, with A the frame about 0.27
seconds before and B the frame about 0.27 seconds after (three frames each way at the slowest rates, which is a
little more):

- A and B are different pictures: far apart, different all over the frame (at least three in five of the small
  squares it is cut into), and not the same picture made brighter or darker;
- every frame between them is close to a mix of the two (the share of B that best explains it is found, and no
  more than 30% of the frame's change is left unexplained);
- the share rises from frame to frame, over several frames, not in one (one frame is a cut);
- the moments that pass, taken together as one change, still pass as a whole; one such mix (a dissolve, or one
  fade of a dip) lasts no longer than 1.6 seconds; and before it and after it the picture changes from frame to
  frame much less than inside it.

A camera that moves, a zoom, something crossing the picture: the frames between are not a mix of the two ends.
A dip through black or white between two pictures is found as one change, however long the dark lasts, as long
as every frame between its two fades is flat (one colour, no picture); its length is the whole of it, kept up to
10 seconds. A fade in from black at the start, or out to black at the end, is not a change of shot and is not
counted. A title or a graphic fading in over less than about three fifths of the frame leaves the rest of the
picture as it was, and is not counted either; one that covers more than that is counted, because the picture has
all but been replaced.

**What the reader does.** After the scan for cuts, in what is left of the scan's own time (so a read can take no
longer than before; the reader times the scan with a clock that only goes forward), the picture is decoded once more as small grey
frames (32 by 56, at the picture's own rate held between 8 and 30 a second, 30 when the rate is not known) and
looked through. Each dissolve becomes a change of shot at its middle: it is in
`cutTimes` with the cuts, so the number of shots, the shot lengths and every measure of pace count it, and it is
named in `blendTimes` with about how long it takes in `blendSec`. The frame plan takes no still inside one where
there is a moment just outside it to take instead (the dissolves the reader gives are always apart from one
another, because two that touch or have a tenth of a second or less between them are kept as one change; so
there is): the shot after a dissolve is looked at once its own picture has arrived, and a moment that falls
inside one, the video's first moment included, is moved to just after it. The video's last moment is taken
whatever is there. Dissolves came with reader version 3 (the version is now 5: 4 added whether speech and music
are likely, 5 where the text over the picture likely changes inside a shot); a row read by an older reader shows as
outdated for its technical measurements (`capabilities.ts`).

`blendTimes` is present, even when empty, only when dissolves were looked for and the changes of shot are kept
one by one. It is left out, with the reason
among the reading's limitations, for a video longer than 180 seconds, when the scan left less than 3 seconds, or
when the pass did not finish or did not reach the end of the picture. Then the cuts are kept as before.

**On the one real edit.** The same reel now measures three changes of shot, at about 9.7, 10.8 and 11.7
seconds: four shots where it measured one. Looking at its frames, there are more: two dissolves inside a shot of
a moving hand, and a soft change at about 4.2 seconds, are not found. So this is better than "0 cuts" and still
short of the edit.

**What it does not find, and does not claim to.**

- A dissolve between two shots that both move a lot: the movement is the part a mix does not explain.
- A wipe, a slide, a push, a whip pan, a zoom transition: none is a mix of two pictures.
- A dissolve that takes longer than about a second and a half.
- A dissolve between two dark pictures, or two with little contrast: the two must differ by enough to tell a
  mix from noise.
- A dissolve between two pictures that are alike over two fifths of the frame or more (the rule that keeps a
  title fading in from being counted).
- Slow changes that run straight into one another with no moment of rest between: a picture that never settles
  is taken for movement. (Two short ones that are found with no rest between them are kept as one change.)
- What kind of transition it is. A time and a rough length are all that is kept, and the length can come out
  short when the pictures move. A cut with two or three frames blended by the camera or the encoder is kept as a
  very short blend: it is still one change of shot.

The thresholds are SOCIA's own. They were set on that one real reel and on clips made for the purpose (dissolves
of three lengths, a cut, a pan, a zoom, a push-in, a wipe, a slide, a change of brightness, fades, dips). They
were not tuned on a customer's videos, and how often real footage gives a false dissolve is not known.

## Text that changes inside a shot (`lib/editingDna/textChanges.ts`)

This is the one place this pass is explained; the header of `textChanges.ts` holds the numbers, what its tests hold,
and what is known to be wrong.

**What and why.** From reader version 5 the reader keeps `likelyTextChanges`: moments where text laid over the
picture likely appears, goes or is replaced while a shot goes on, as judged from the picture alone, with no reading
of letters and no known accuracy. The frame plan uses them to take a frame just after each, because a look at the
stills is what finds the text on screen and such a change has no change of shot to be caught by. Nothing else uses
them, and a customer never sees them.

**The rule.** Sharp strokes that hold still while the picture under them does whatever it does, appearing or going
densely along a line, at moments not near a cut or a dissolve the reader found and not explained as a change of the
whole picture or of its light. The header says it in full.

**Known to be wrong**, in short (numbers in the header): a dim or a flash of the whole picture over moving footage
with a caption held is reported as a change (a fade to black at the end of a reel over moving footage gives a false
change); a change of light on part of a still picture is refused only sometimes; text fading in or out over five
frames or more over a slow pan of a smooth picture is often missed; a missed cut between two similar soft pictures
with a caption in the second is reported; heavy grain misses an appearing caption (found in 8 of 12 tries at 16 grey levels, in none at 20); a fade out is
given when it begins, and text going in the last half second is given early. It cannot tell edit text from text in
the scene.

**What a wrong answer costs.** A false change costs at most one frame of the look's plan; a missed one leaves the
plan as it was before this pass (see "Which frames").

**In the reader.** It runs after the pass for dissolves, only when that pass ran, in what is left of the scan's own
time limit, and its search stops when that time is used up, so no read takes longer than before. Videos up to 180
seconds and of one second or more. `likelyTextChanges` is present (even empty) only when it was looked for, and is
kept only beside cut times kept one by one; the store refuses a list out of order or with a change at a change of
shot. When it was not done, the reading says so in one short line under the video; when it was done, nothing is
added to the video's notes (a standing sentence under every video would ask nothing of the customer). A video read
before version 5 is not read again for it; its plan says that new text inside a shot can be missed.

**Time.** Measured on this Mac with other work running: the search takes about 12 ms for each second of video
(0.2 s for 15 s, 0.4 s for 30 s, 0.7 to 0.8 s for 60 s, 2.1 to 2.4 s for 180 s; a reviewer under heavier load saw
5 s for 180 s), plus the decode that makes its small frames (0.35 to 0.6 s on the 13 second reel). A study of 60
videos of about 30 seconds spends under a minute on it in all. The result is kept with the video's measurements and
reused by every later look and plan. The small frames are a second decode of the picture after the dissolve pass's.
One ffmpeg run could feed both (two outputs), but it is not done: the two passes differ in rate and size, each now has
its own time limit taken from what is left (one run would have to share one limit and one failure), and the dissolve
pass's arguments and results are held by its own tests; that is more than a small, safe change.

**On the one real reel** (Noah's hand cut, 13.2 seconds, 2026-12-06): given 0.5, 4 and 4.5 (the first caption
appearing, given at half a second because it came earlier; the first caption going and the second coming, which also
sit on a soft change of shot the reader does not find). Not given: the second caption going at 9.33, 0.16 seconds
before a dissolve, and the end card, which comes with a dissolve (the shot's own frame shows it). Nothing that is not
a change of text was given. The frames these add show nothing the plan had not already seen on this reel. One reel
proves little.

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
measurements that exist (cut times, shot lengths) are not yet split by part, and what a model's look at a video's text keeps (part 14, below, behind a setting that is off) is not written here.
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
choice in the editor's terms (12; a split-screen layout that was seen can be kept in a look's words, see the end
of this paragraph); where in a video a transition is used (13); whether music is present at all, as a field, and
ambience (14: the schema holds music's genres, tempo, energy, level and whether it ducks under speech); dominant colours other than the brand's own, as a field in the editor's terms (15: colour is held as brand
colours, a grade in words and three adjustments); a hook's opening movement, opening captions and opening music, as fields
(16: hooks are held as kinds and styles, and the first shot's length under pacing). Key-word highlighting exists
for captions only, not for other on-screen text (9). Since the nine places for what a look saw were added, three
of these can be kept in a look's own words there and nowhere else: a layout that was seen
(`composition.treatmentSeen`), the picture's main colour (`color.seen`), and how key words stand out in each
kind of text (`typography.headlineSeen` and the rest). No cut uses those places (see "Findings from what a look
saw"; the one place of the nine a cut uses in part is the captions', `captions.seen`).

**What the editor does with each piece (`lib/editingDna/support.ts`).** One mark for each path of the schema, read
from what the decision system already does, never kept beside it: the rules that set a cut
(`lib/editingKnowledge/personalize.ts`), the resolver's list of what the editor cannot do
(`lib/editingKnowledge/conflicts.ts`) and the capability map they both read. A test holds every mark against
those three, and holds six paths, at least one of each mark, against a cut made from fixtures.

A mark for an operation the editor has only in part carries what part is missing, in the capability map's own
words. That is true of the marks. It is not true of what the editing model is sent: the knowledge block
(`lib/editingKnowledge/contextBlock.ts`) lists a decided preference without the limits of a partial capability.
That is how Phase 2 was built, and this change does not touch it.

| Mark | What it means | Paths, of 97 |
| --- | --- | --- |
| Set by rule | A rule reads it to set an editor field from a confirmed preference | 10: the font, text background and shadow of all text; caption style, placement, background and key words; the outline of all text, which is read only as part of the text background's rule and sets nothing by itself; the video's length, in part, which is held where the cut is shaped and not by the rules that set the look (see "A confirmed length holds a cut's length"); and the captions as seen in the brand's own videos, in part: three of its parts are carried into the caption background, placement and key words and set by their rules, and no capability stands for the place itself (see "The captions as seen, carried into the editor's settings") |
| Editor only | The editor has the operation, in whole or in part, or has code for it that has not been checked; no rule sets it from a preference | 20: among them shot lengths and cuts a minute for the whole video and for each part, preferred transitions, music level, the colour grade (in part), speed ramps and beat sync (not checked) |
| Unsupported | The editor does not have the operation. The preference is kept, nothing wins for it on a cut, the editing model is told it cannot be set, and the record of what was and was not set on the cut says the editor cannot. (For the places that hold what a look saw, less still: nothing of the preference reaches a cut at all, so there is nothing to win, tell or record.) | 19: free text position, a look set field by field for each of the six kinds of text, eight of the nine places that hold what a look at the brand's own videos saw, in the look's own words (all but the captions'; see "Findings from what a look saw"), and the four places for what was heard (see "Heard in a brand's videos: counted and shown") |
| Not recorded | The capability map names no editor operation for it, so SOCIA cannot say the editor does it | 48: among them text size, colour and case, shot types, composition, music style, hooks and structure, and the five measured ranges added for patterns in the picture and the sound (the picture's brightness, contrast, strength of colour and colour balance, and the sound's loudness): the editor has no setting that aims at a measured value |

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
- One path is the exception to all three: the captions as seen (`captions.seen`). A rule sets it in part, but only
  from what the customer stated and confirmed, by carrying parts of it into other places (see "The captions as
  seen, carried into the editor's settings"). Held any other way (rejected, observed, inferred, one project's
  instruction) it reaches no cut in any form, so its mark is unsupported, as for the other eight places that hold
  what a look saw. And a stated value there none of which would be carried is marked unsupported too.

A rejection sets nothing. On a cut it applies to (one made for a format or platform decides a path only on
cuts known to be for it: `README.md`, the format filters), the editing model is told to avoid the value, and a source of the same or lower priority that says the
same thing is not used. (One exception: a rejection at one of the nine places that hold what a look saw, the captions' among them, reaches no
cut in any form and is not told to the model; see "Findings from what a look saw".) The second review of this part found one case where that was false in Phase 2's rules:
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

Not done here (as this part was built; the marks have since been shown on the My editing style screen as the four
levels, below): no mark was shown to anyone, nothing new is set on a cut, and the
capability map's other entries were not read again against today's editor (`ACCEPTANCE-TRACKER.md`, Phase 2).

### The four levels a customer is told (`lib/editingDna/supportLevel.ts`)

Noah, 2026-12-05: "SOCIA's knowledge system must not be limited by the current capabilities of its video editor.
Allow customers to confirm discovered preferences even when the current editing engine cannot execute them.
Clearly distinguish: Supported and directly applied. Partially supported. Used as creative guidance. Learned and
saved, but not yet supported by the editor."

The marks above are technical. What the customer is told is one of four levels, worked out from the mark of each
path a value speaks to (`levelOfMark`), for who holds the value (`supportFor`):

| Level | Label | Worked out from | What a cut is given (held on a real cut) |
| --- | --- | --- | --- |
| `applied` | Supported and directly applied | Set by rule, the rule using the whole path | The preference wins its path's decision and a rule sets the editor's field from it, as far as the value is one of the editor's own choices and the person did not choose a look for the cut |
| `partly` | Partially supported | Set by rule, the rule setting only part of the path (`RULE_SETS_ONLY`, `INSIDE_SUPPORTED_PART`), or reading it only with another path (the text outline) | A rule sets the part named in the sentence (for the video's length, where the cut is shaped: `personalize.ts` skips it and says so); the whole value is also a line of the knowledge the editing model is given. The captions as seen are the exception to the second half: the parts a look's word names an editor choice for are set by the rules of the caption background, placement and key words, as those settings, and the rest of what was seen is given to nobody |
| `guidance` | Used as creative guidance | Editor only or not recorded | The preference wins its path's decision and is a line of the knowledge the editing model is given; no rule sets anything from it (`personalize.ts` skips it) |
| `saved` | Learned and saved, but not yet supported by the editor | Unsupported (`blockedPath`) | At free text position and the six looks for each kind of text: nothing wins the path (the winner is the editor's capability, with no value), no rule sets it, and the preference's own line in the knowledge block names the path as one the editor cannot do without giving its value. At the eight places for what a look saw other than the captions': the preference is taken out before the cut's knowledge is put together, so the path has no decision, no line and no rule. (The captions as seen are at this level too whenever nothing of the value would be carried: see "The captions as seen, carried into the editor's settings") |

At the schema's 97 paths, a preference the customer stated is at `applied` at 4 (the font, text background and
shadow of all text; caption style), at `partly` at 6 (the text outline; caption placement, key words and
background; the video's length; the captions as seen), at `saved` at 19 (free text position, the six looks for each kind of text,
the eight places for what a look saw other than the captions', and the four for what was heard) and
at `guidance` at the other 68. Those are the levels of the paths. The captions as seen are the one path whose level is read from the
value and the brand as well: `saved` where nothing of the value would be carried on a cut. `supportLevel.test.ts` puts a stated preference at every one of the 97 paths through a real cut's
knowledge and rules and holds each level to what happened.

What a cut is given at `saved` (at the seven paths that are not for what a look saw; at the eight that are it is given
nothing, see "Findings from what a look saw"). The package's constraint saying the path cannot be set is of low priority in the
knowledge block (`contextBlock.ts`) and is left out when the block is full; with the preferences of one brand it
was (six preferences, `supabase/tests/editingDnaSupportLevels.test.ts`). A confirmed preference's own line is of
the first priority, and a value in it reads as something to follow. So the line itself carries the fact
(`contextBlock.ts` `cannotText`): a part the editor has no means for is named after "kept, not for this edit
(SOCIA's editor cannot do it)" and its value is not written in that line or in any line that asks for it. A
preference with one part the editor can set and one it cannot gives the first as a value and only names the
second. The value stays whole in the profile and in the package's record of what was weighed. So the sentence
holds on every cut: the editor cannot do it, it does not change a video today, and it is kept for when the editor
can. A rejection at such a path is another line ("Avoid: ..."), which does name the value: the model is told to
stay away from something the editor cannot do anyway, and the rejection's own sentence says only that saying no
to it does not change a video today. That is so at seven of the nineteen `saved` paths (free text position and the
six looks for each kind of text). At the other twelve, places for what a look saw or heard, neither a preference nor a
rejection reaches a cut in any form: no line, no value, no "Avoid" (see "Findings from what a look saw"). At the ninth such place, the captions', a rejection reaches no cut either, and of a preference only the carried parts do.

Who holds it. A rule sets a cut only from what the customer stated or confirmed, so a rejection and something
SOCIA observed or inferred are at `guidance` (a rejection: the model is told to avoid it; SOCIA's note: it can be
given to the model as a hint), or at `saved` where the editor cannot do the thing at all. One project's
instruction keeps the path's level and says it is that project's only. (The captions as seen are the exception:
held any way but stated, one project's instruction included, they are at `saved`, because nothing is carried
from them.) A preference for some content formats or
some platforms is at `saved` whatever its path, because no cut names a fixed content format or a platform, so retrieval
leaves it out; a rejection is the exception, because retrieval still tells the model to avoid it, and its row now
says so (`words.ts` `scopeWords`, which said "no cut reads this today" of a rejection too). (A rejection for some kinds
of video at one of the nine places for what a look saw would be told to nobody, and its row would still say the
model is told to avoid it. Nothing in the product can make one: answers to findings are for the whole brand, and
adding a value at those places is refused. It is noted here because the store itself would accept one.)

A value at several paths. Each path has its own level (`PreferenceView.levels`, one for each support mark). The
whole value's level (`PreferenceView.level`) is the weakest of them, in the order applied, partly, guidance,
saved: a label true of one part and not another would claim more than is true of the whole. Where the parts
differ, its sentence says so and each part's own level is shown under "What the editor does with each part today".

A finding is given the level a stated answer would have (`findingLevel`), said as an "if": "once your editing
style is confirmed" on a profile that is not confirmed, and without those words on one that is, where the answer
is used from the next new cut; and without them at `saved` whether it is confirmed or not, because confirming
changes nothing for such an answer. Every finding SOCIA measures from the files but one is about a measure no
rule sets, and is at `guidance`; the one is the video's length, at `partly` (see "A confirmed length holds a
cut's length"). Eight of the nine findings from what a look saw are at `saved`; the captions' is at `partly` where a part of its value would be carried on a cut and at `saved` where none would (see "The captions as seen, carried into the editor's settings"). The form
that adds a range says the same level (`rangeThings`).

Staging is never contradicted. Nothing made on My Editing Style reaches a cut before the profile is confirmed,
whatever its level (held on a real cut in the database test). A row's level sentence is said behind the staging
lead (`words.ts` `levelSays`, `NOT_USED_YET`), except at `saved`, whose sentence is true either way. What is said
once an answer or a range is saved names the level and when it takes effect (`savedLevelWords`): "Once you confirm
your editing style, ..." or "From the next new cut on, ...", and at `saved`, that it does not change a video today.

Confirming is never refused for the level. Nothing in `decisions.ts` or `answers.ts` reads the capability map,
the support marks or `blockedPath`: a decision is refused only for a missing person, a finding with no usual
value (for a finding from what a look saw: nothing that can be kept, or looks that could not be read), a
preference of the customer's own that it would contradict or repeat (`collidesWith`), staging, the decision lock,
a range outside the schema, and, at the nine places for what a look saw, a value written by hand or the three-way
choice (those places are written only by answering a finding, with yes or no). The database test adds and confirms a preference at each level on
My Editing Style, with its history, and removes and adds one at `saved` again. The add-a-preference route
(`app/api/editing-dna/preferences`, `add`) takes any value the style schema takes but one at those nine places;
the screen offers it only for
ranges of the measured things, which are all at `guidance` but the video's length, at `partly`. A finding or a
range at `applied` cannot be made from the screen today, because no finding and no measured range sits at such a
path. At `saved` the screen makes one where a finding from what a look saw is answered, and nowhere else; an answer to the captions' finding can be at `partly`.

On the screen (`components/editingStyle/EditingStyle.tsx`) the level is a plain text label in front of one
sentence: on each finding whose answer is still open (in the open, beside the answer, and not once the customer
has said yes or where a preference of their own stands in the way; for a measured finding the fuller account of
what the editor does stays under "Why SOCIA says this", with no label, because a finding is in use nowhere and a
kind's own pattern says the level an answer for that kind would have instead; a finding from what a look saw has no fuller account
there, only its consistency rule and its parts), on each preference's row, and before a range is added. No pill, colour or
icon: it is a fact about the editor, not a score. A preference that holds only words and no style value shows no
level yet. Looked at in a browser on made-up data, at desktop
and phone width, with a preference at each of the four levels.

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
transitions, music, hooks or structure is measured from a file. None of them has a pattern here and none is
invented; every result says what patterns are found in. (How often speech and music are likely is counted apart,
from detectors' judgements and not as a measure: "Speech and music across a brand's videos", below.)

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

Not done here: a kind's patterns are tied to no format of the style schema (its ten fixed formats and a brand's own
kinds are still two different lists). An answer for a kind is scoped to the kind itself (below).

### A preference for one kind of video (the scope)

The first step towards answering a kind's patterns: the editing knowledge system can hold and read a preference
for one of the brand's own kinds of video. Such a preference is an ordinary `editing_preferences` row whose
`formats` hold exactly one entry `kind:<key>`, the key being the kind's name as `kindKey` writes it
(`lib/editingKnowledge/kindScope.ts`, where `kindName` and `kindKey` now live; `kindPatterns.ts` re-exports them).
A cut reads it only when its request names that exact key, and otherwise is exactly what it would be without it
(inventory D66 in `README.md`, where the rule is written once). The kind's name is never given to the editing model.

A cut names a kind only where the person chose one in Make a video your way ("A cut that knows its kind",
below). Writing a kind entry is closed three ways: no route takes `formats`, and the only writer (an answer for a kind,
below) is behind the setting; the store refuses to write a kind entry unless `EDITING_DNA_KINDS` is exactly `1`
(`lib/editingKnowledge/kindsFlag.ts` `kindsOn`, read at the moment of use, set nowhere); and the database refuses
every kind entry until the owner runs `supabase/editing-dna-kinds.sql`, after `editing-knowledge.sql` (it replaces
one check and touches no row). The store's refusal covers the product's own writes only: an owner's session may
write its own rows straight to the table, and there the database's check is the only thing that stops a kind
entry. So that file is run, and the switch set, only by the owner's decision, once what "Before the owner runs
the file and sets the switch" (below) lists is true.

### Findings by kind, and answering for one kind (step 2; answers behind a setting that is off)

**Findings from what a look saw, by kind** (`seenKindFindings.ts` `seenByKind`). The same counting as the brand's
own findings, over a kind's own videos:

- Which kind a video is in is `kinds.ts` `kindsOf`, the grouping `patternsByKind` now uses too, so a video is in
  the same kind for its measures and for what was seen (the rules above; a kind exists only where a row names it).
- `all` is exactly the brand's findings as they are without kinds. A kind's are `textPatternsFrom`,
  `visualPatternsFrom` and `seenFindingsFrom`, unchanged, over the looked-at videos (`lookedVideos`,
  `lookedVisualVideos`) that `kindsOf` puts in the kind. A counter is not run where none of the kind's videos was
  looked at for it (its "none of the brand's videos" note would be wrong for a kind).
- Each kind says on whose word its looked-at videos are in it (the same notes as its measures); with no finding of
  its own, one sentence: "Too few videos of this kind were looked at to say what they have in common. The brand as
  a whole is what there is for it." The counters' own notes are given where the brand's do not already say them.
- A part of a kind's finding differs from the brand as a whole only where both have a usual value and the two
  disagree: different words, or two colours farther apart than `COLOR_NEAR` on red, green or blue.
- What was seen is read once (`seenFindingsLoad.ts` `brandSeenByKind`): the loaders are split into the read
  (`brandTypography`, `brandVisualSeen`) and the count, so the brand's findings and every kind's come from one
  reading. A page load makes the same reads as before: five reads of the profile's own tables together (profile,
  video rows, preferences, marks, choices kept), four reads of the store of what was seen (the text on screen,
  composition, techniques, colour; each asked in parts of 25 files), and one of the saved video settings only where
  the profile holds something about the captions as seen. Counting by kind adds no read. The page and the profile
  route share one loader (`profileLoad.ts`).

**On the screen** ("By kind of video"): each kind shows its measured patterns and, where the brand's own findings
from what a look saw are shown, its own, each with its parts and where it differs from the brand as a whole
("Differs from the brand as a whole in: ..."; the earlier "from the brand's other kinds of video" was wrong, the
rule compares with the whole brand). Everything is shown whether or not answers for a kind are on; with them off
nothing by kind is offered, and a kind's "Why SOCIA says this" says that a kind's finding reaches no cut and
cannot be answered yet.
A kind's findings are folded shut under its name ("13 findings"), so the section reads as a list of kinds. What
would otherwise be said under every kind or finding is said once above them: the level of an answer where every
answerable finding has the same one (`sharedKindLevel`, `lib/editingDna/words.ts`; where two differ each finding
says its own), and a note every kind carries (`sharedKindNotes`).

**The setting** `EDITING_DNA_KINDS` (`lib/editingKnowledge/kindsFlag.ts` `kindsOn`, server only), read at the moment
of use: exactly "1" is on, anything else off. The routes and loaders read it and hand a boolean to the view; nothing
the screen imports reads it. Off, no request that names a kind is honoured: the preferences route answers "Answers for one
kind of video are not switched on yet. Nothing was changed." and nothing is read, locked or written; the numbers
of an existing kind answer are not changed either. The same sentence is said where the database refuses the row
because `supabase/editing-dna-kinds.sql` has not been run.

**Answering for one kind** (`decisions.ts` `decidePattern` with `opts.kind`; the route's `{ confirm | reject: path,
kind }` and `{ confirm: path, kind, parts }`):

- The request names the kind as shown; the server works out its key (`kindKey`) and finds the kind in the brand's
  rows at that moment. A kind the rows do not name is refused ("There is no kind of video by that name in this
  brand's videos right now.") and never made. The finding is the kind's own (its measured pattern, or its finding
  from what a look saw, with `parts` chosen from it exactly as for the brand), worked out on the server.
- The answer is an ordinary preference: `formats: ["kind:<key>"]`, the finding's own name and value, the same two
  sources as any answer (so staging holds it until the editing style is confirmed). Its evidence is the finding's
  line and, second, on whose word the kind's videos are in it. The kind's name is kept nowhere in the preference
  (its scope holds the key), so nothing a cut keeps or gives the editing model can name it; the name is shown on
  the screen only.
- A second answer for the same kind replaces the first; the brand-wide answer and other kinds' are not touched
  (`answers.ts`: every function that finds answers takes the kind's key as its scope).
- What of the customer's own stands in the way is judged with the scope (`collidesWith`): a brand-wide value of
  theirs does not refuse a kind's yes; a kind's no to a value the brand says yes to is refused, naming theirs (the
  two meet on the kind's videos). A kind entry and a fixed content format are taken never to meet (nothing writes
  a fixed-format preference). The three-way choice for a conflict (keep mine, use discovered, customize) stays for
  the brand as a whole, because its record is kept by path: sent with a kind it is refused with a sentence.

**What a cut does with an answer for a kind.** Two levels, chosen by `cutsNameKinds` (`CUTS_NAME_KINDS.brief`, true
since step 3, and the setting), handed to the view and never guessed, and by whether the profile is confirmed:

- With the setting off (or, for a row not made on this page, before the profile is confirmed: no cut of the brand
  names a kind until then), every answer for a kind, a "no" included, is at `saved`: "No cut names a kind of video
  today, so no cut reads this and it does not change your videos. It is kept in your editing style."
  (`supportLevel.ts` scope `kind_unread`).
- Otherwise (`kind_read`): the level the same preference has for the whole brand, followed by "This is for one kind
  of video: a cut reads it only when this kind is chosen under Kind of video in Make a video your way, which the
  owner and Admins can do. Any other video, and a post SOCIA suggests, does not read it."; except that a kind's
  length is guidance at most (the length is aimed at only on a post SOCIA suggests, which names no kind), and
  anything about what was seen is `saved` (it is taken out before a cut's knowledge is put together, and a kind's
  captions answer is never carried). An answer made on this page is held until the style is confirmed anyway, so
  it is said at this level for then, after "Not used yet".

A test holds each level against what retrieval does with the preference on a cut that names no kind, its own kind,
another and an unknown one, under both values and before and after the confirmation
(`lib/editingDna/kindScreenVsCut.test.ts`).

A preference row for a kind says `Only for your videos of the kind "X".`, and where no video has that kind any
more: "No video in this profile has that kind now. It is kept until you remove it." No staging line promises a use
on confirmation while no cut names a kind.

**Lines about whether a cut reads a preference.** One predicate, `profileView.ts` `readByCut` (the view's `read`),
decides whether a line on a preference may say it is "in use", "read" or "changes the next cut": a preference for
the whole brand, yes; one for some content formats or platforms, only a rejection (told to avoid "in case"); one
for a kind of video, only while cuts name a kind and the profile is confirmed (or, for one made on this page, held
until then anyway), and then on that kind's cuts only, and only while a video in the profile has that kind
(otherwise no cut can name it: the chooser offers only kinds a video has); a malformed kind entry, never.
Where it is false, the staging lines (`stageWords`), the remove dialog (`removeAsk`), what is said after a change
(`savedWords`), the "now" dialogs (which then say no video changes, and offer "Save now", not "Save and use now")
and what is said of replacing a preference in the way (`adoptDiscoveredAsk`, `customizeAsk`, `conflictSaved`) say
only what happens to it in the editing style. This also corrects those lines for a fixed-format or platform-scoped
preference that is not a rejection, which no cut reads either. Where a kind row is read, the lines name its kind
("this brand's videos of the kind "X""). Held by `lib/editingDna/unreadRows.test.ts` against what retrieval does.

### A cut that knows its kind (step 3; behind the same setting)

The person says it; nothing else is read for it: never the brief's words, a title, a reference or a plan post.

- **The chooser.** "Kind of video" in Make a video your way (`components/studio/KindOfVideo.tsx`, in
  `BriefPanel.tsx` under Editing style), a select whose first choice, and the default, is "Not saying", with a
  helper line under it (`KIND_HINT`). It is drawn only where `GET
  /api/studio/style` sends `kinds` (name and key); otherwise the panel's markup is exactly what it was
  (`BriefPanel.markup.test.ts`, against the base commit's own panel).
- **Who sees it, and which kinds** (`lib/editingDna/cutKinds.ts`). Only where the setting is on, the brand's
  confirmed profile governs its cuts, and the person is the owner or an Admin (My editing style is theirs; a Member
  is offered nothing and a kind a Member sends is ignored). The kinds offered are the brand's own (`kindsOf` over its
  video rows, by shown name) that have at least one preference a cut naming them would read: active, scoped to that
  one kind, not set aside, not one project's or one platform's, and not one that holds only what a look saw. A kind
  no video has now is not offered. Otherwise `GET /api/studio/style` is byte for byte what it was, and nothing more
  is read. With the setting on, the kinds are read after the profile check (itself 1.5 s at most), within 1.5 s more:
  the brand's preferences, and, only where one is for a kind, its video rows with the nine columns the grouping needs
  (`store.ts` `listKindRows`: no measurements, observations or metrics). A read that takes longer offers no kinds.
- **What a cut does with it.** `POST /api/studio/projects/[id]/brief` takes `kind` (a name or a key). It is honoured
  only where it is one of the kinds offered to that person for that brand at that moment (`chosenKind`: a string of
  at most 400 characters, normalised with `kindKey`, then looked up). Anything else is ignored without a word, the
  cut is made exactly as with no kind, and nothing about the brand's kinds is read unless a kind was sent and the
  profile governs. `buildFromBrief` takes the key only where the confirmed profile governs that very cut, keeps it on
  the cut's brief (`EdlBrief.kind`, a record: nothing reads it back and it is never given to the model) and passes it
  to retrieval (`CutKnowledgeArgs.kind`), where the kind's preferences are read (D66) and weighed like the brand's,
  first at the same rank. Only on a decision a kind's own preference won does the rule given to the model say "At the
  same priority the entry for this cut's kind of video comes first, then the newer one." (`conflicts.ts`
  `SAME_RANK_KIND`); every other decision keeps its words. The kind's key and name are never in the package or the
  block. A look chosen for the cut (a ready-made style, a reference) still keeps the rules from setting anything,
  for a kind as for the brand.
- **What never names a kind:** a suggested post (`buildOpportunity`), Quick Edit (it uses the same route but sends no
  kind), "Make it again" (which reads no editing knowledge at all), a finishing-only prompt that keeps the whole
  video, and every other way a cut is made.

**Before the owner runs the file and sets the switch** (`supabase/editing-dna-kinds.sql`, `EDITING_DNA_KINDS=1`):
steps 2 and 3 merged and reviewed; the privacy additions for Personal Editing DNA saying that a kind's name is stored
on preferences, their history and the cut; and the owner's decision.

Not done here: a "no" to some parts of a kind's finding; a three-way choice for a kind; the chooser anywhere but
Make a video your way. Seen in a browser from the lab pages with a stand-in for the reads (the by-kind section; the
chooser shown, a kind sent with the brief, no select where none is offered, phone width); not on a real account.

## Speech and music across a brand's videos (built, called by nothing)

`lib/editingDna/audioPatterns.ts` counts, across a brand's own videos, how many the detectors judged likely to have
someone speaking and how many likely to have music: "Speech is likely in 4 of 5 videos, by a detector's judgement of
the sound." It is pure, nothing calls it, no screen shows it, and it suggests no preference and reaches no cut.

- The videos are the measured patterns' own (`measuredVideos`): the brand's own, each file once, none taken out,
  only those whose file was read. A video counts for speech only where its reading holds the speech judgement, and
  for music likewise; how many do not is said.
- The count is the one for a thing seen or not in the frames (`countRule.ts`): at least 3 videos judged, usual
  ("likely") at three in five judged likely, the same confidence words, and recency over the newest third. A video
  judged not likely is never counted as agreeing, and "not likely" is never a usual value: a detector that errs
  toward "no voice" saying no is not a finding that there is none.
- Every sentence says "likely". None says a video has, or has no, speech or music. The notes carry the detectors'
  own limits (the same two notes a reading carries).

Timing of the listen, measured 2026-12-06 on Noah's Mac (under load from other work) with the shipped ffmpeg, on
made-up sound under a small picture: a steady 220 Hz tone, white noise, and a sound
made to look like speech to the speech detector (syllables whose pitch glides down; not speech).

| Sound length | Decoding the sound | Music detector (CPU) | Speech detector (CPU) | Whole read of the file |
| --- | --- | --- | --- | --- |
| 30 s | 0.01 to 0.03 s | 0.02 to 0.04 s | 0.2 to 0.35 s | 0.3 to 0.5 s |
| 120 s | 0.02 to 0.06 s | 0.07 to 0.1 s | 0.85 to 1.04 s | 1.3 to 1.5 s |
| 300 s | 0.14 to 0.19 s | 0.19 to 0.58 s | 2.4 to 5.1 s | 3.5 to 4.7 s |

So the speech detector used at most about a sixth of the listen's 30 seconds. On the same machine a process was
also seen paused for minutes while it used only seconds of work; the limit is by the clock, so on a machine that
stalls like that the speech detector is skipped or stopped and the reading says so. The made-up speech-like sound
was also judged music likely: its syllables come at a steady beat. Real speech was not tried.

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
- What a look at the brand's own videos saw, where a video that counts has been looked at (`seen`; absent
  otherwise): one finding for each kind of text and for the framing, the editing techniques and the colour, each
  with its parts, their counts and sentences, the whole's count and consistency word, the customer's answer, and
  the level an answer would have (see "Findings from what a look saw"; for the captions, the level is worked out from the value, the brand's other preferences and whether it has a caption setting or a style sheet note saved for its videos).
- The preferences the brand holds (Phase 2's rows that are active), kept apart by standing: stated by the
  customer, rejected by the customer, observed or inferred by SOCIA, or for one project only. Each carries what the
  editor does with each part of it today as that preference: only what the customer stated, for the brand or for one project, is marked as set by
  rule, and one project's instruction says it is set on that project's cuts only (at the captions as seen, one
  project's instruction is marked unsupported: nothing is carried from it).

What is left out: what a run cost, who owns a row, who took a video out, a file's fingerprint, row versions, a
post's numbers, which project a one-project instruction belongs to, and where a piece of evidence points inside
SOCIA.

Known limits of the view and its route:

- It holds codes as well as words. Why the sample took a video, what SOCIA had of it, a preference's value and a
  pattern's numbers are the stored ones; of those, only a video's state has a label, and the screen has to word
  the rest. (A finding from what a look saw comes with its sentences already made.)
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
| Add a preference of their own | the same, `{ "add": { category, name, value } }` | A stated preference for the whole brand, checked by the style schema. Refused for a value at one of the nine places that hold what a look saw: those are written only by answering a finding |
| Change one | `PATCH app/api/editing-dna/preferences/[id]` `{ name, value }` | Changes its name, its value or both. A new value at one of the nine places for what a look saw is refused |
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
- **The brand as a whole, or one kind of video.** An answer for one of the brand's own kinds is scoped to that kind
  and is made only while `EDITING_DNA_KINDS` is on: see "Patterns by kind of video".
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

Not done here: nothing by kind of video (that came later: "Patterns by kind of video"); no "reset everything" in one step; the Phase 2 resolver's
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
form let a person believe the editor would cut to their numbers). None of the thirteen things but the video's
length has an editor setting. A range for any of the other twelve is guidance for the editing model once the
profile is confirmed, and no cut is checked against it. A range for the video's length is that too, and it also
holds the length of a new cut (see "A confirmed length holds a cut's length"). For length and pace there is more to say, because after the model proposes a cut the editor
reshapes it whatever a preference says. A cut SOCIA makes passes through several steps
(`lib/studioClips/server.ts`: `shaped` and `paced`, `edlWithFloor`, and for a cut made from a brief `fillCut`
and `finishCut`):

- the house style (`houseStyle.ts`) joins a one-take skit's pieces into one shot where they follow on in one
  clip, and trims a cut that has a kind and was made without the person's own prompt, reference or voiceover to
  its kind's usual length (not a cut held to a confirmed length);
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
So a cut can come out outside these numbers."; for length, what is done with a confirmed range and when it is
not: "For a post SOCIA suggests from your footage, SOCIA trims a cut that runs longer toward the top of the
range, keeping its opening shot whole. For a video made from a brief, a reference or a voiceover, what is asked
for that video comes first, and nothing is trimmed to meet the range. It is not done for a cut made again from an
earlier one, or for a range that ends under three seconds. A shorter cut is not made longer, and later steps in
making the cut can change its length, so a cut can end outside these numbers. The cut says how long it runs." The
first words of the length's own sentence are "... is guidance for the editing model when SOCIA makes a new cut
..., and on a post SOCIA suggests the editor also trims the cut toward it" (`EFFECT.length`). `editorLimits.test.ts` shows the editor doing each of those things by running its own functions, and
holds the pacing pass's limits (as this section states them) to the pass. Not shown by a test, because it needs
the model: that a very short cut is asked for again. The sentence is shown in the open: under the form's numbers before a range is added, on the row of every preference that holds a range,
and under "In the editor today" for a finding. Its first words fit where it is said, because the three differ:
the form says "A range set here is guidance ... under your confirmed editing style"; a finding says "If you say
this is your style, it is guidance ..." (a finding nobody has answered is read by no cut); a row says "It is
guidance for the editing model when SOCIA makes a new cut" and leaves the "when" to the row's own standing line,
since a row can be a preference the customer already had, which a cut reads today; a finding the customer has
already said is their style says it as a fact ("It is guidance ... under your confirmed editing style"), and a
finding they cannot say yes to (a preference of their own stands in the way) says "A range for this is guidance
...", with nothing about what saying yes would do. For the video's length the same first words say "is used when
SOCIA makes a new cut ..., and it is also guidance for the editing model" (`EFFECT.length`). A row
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
  measured, the videos that agree and differ (linked), and what the editor does with it today. Patterns and findings by kind of
  video are shown, and answered for that kind only where answers for a kind are on ("Patterns by kind of video"). What SOCIA does not measure yet is said in the view's own notes.
- **Seen in this brand's videos** (only where a video that counts has been looked at; otherwise nothing about it
  is on the page): one row for each kind of text and for the framing, the editing techniques and the colour, each
  part with its own count, the same two answers, and the level "Learned and saved, but not yet supported by the
  editor" with its sentence (see "Findings from what a look saw"); the captions' row is at "Partially supported" where a part of what was seen would be set on a cut, and its sentence names that part.
- **Your preferences:** grouped by standing (what you said, what you do not want, what SOCIA noticed, for one
  project), each value in words, where it came from, what the editor does with it (since the four levels: a
  level's label and its sentence, `supportLevel.ts`, in place of the sentence below), and Remove behind a dialog
  that states the consequence. A preference made on this page before the profile is confirmed says "Not used
  until you confirm your editing style", on the row and in front of what the editor will do with it (the view's
  `madeHere`; see "One style system for a cut"). The one exception is a preference SOCIA's editor cannot use in any
  part (its whole level is "saved"): confirming changes nothing for it, so its row does not say it is waiting for
  that, and its level's sentence says it does not change a video today. That covers something the customer wants
  at such a place, and anything about what was seen whose whole level is "saved", wanted or not (an answer about the captions that a cut would act on in part is at "partly" and keeps the line). A "no" to any other thing the editor cannot do
  keeps the line: once the style is confirmed the editing model is told to avoid it (`words.ts` `stageWords`).
  A preference from anywhere else that is simply in use has no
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
  while no measured pattern sits on a path a rule sets. One does: the video's length. Its finding always shows
  its own sentence about a range (`rangeEffect`), so the pattern's mark is never what is said for it; for every
  other measure it holds, and a test fails if either changes.
- Every date on the screen is said in one time zone, the reader's own as their browser last reported it (UTC
  when none is stored), chosen on the server and used by the browser too, so the two never show different days.
- A brand with more videos than are read at once (10,000) gets a page that says so. It is not told to load the
  page again.
- The page adds no number, score or prediction of its own.
- Its sentences say "a new cut", which is exact: a cut made from a brief or from one of SOCIA's suggestions reads
  the brand's preferences; making an existing cut again does not (see "One style system for a cut").

Not done here: forms to add or change a preference of any other shape than a range (see "A range set by hand");
anything about music or transitions (nothing measures them; typography, captions, framing, techniques and colour
have findings from what a look saw, and speech, openings, how videos are told and calls to action findings from
what was heard, where a video has them); answers by kind of video while `EDITING_DNA_KINDS` is off; adding a
reference video (see "A start without videos of the brand's own"); a link from the video editor. Checked in a
browser from a fixture only (five states, 1440 and 375 wide, light and dark, keyboard, a refused action); never
signed in on a real account, so no action has been seen to succeed in a browser. What the server first draws is
tested for the previews (`components/editingStyle/Previews.test.ts`) and for the start without videos and the
page of a brand with videos (`components/editingStyle/ColdStart.test.ts`); nothing tests the page after a click.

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
| The preferences made in My Editing Style: an answer to what SOCIA found, one added there, and one of SOCIA's or an answer whose value was set there (their source is one of the four sentences in `answers.ts`) | Not read by the cut. The cut's record counts them and says why (inventory D62 in the knowledge package's counts) | Read like any other preference of the brand, by Phase 2's one resolver and rules. One exception: what an answer says at one of the nine places that hold what a look saw is taken out before a cut's knowledge is put together, so no cut reads it in a look's words; three parts of a "That is my style" answer about the captions are first carried into the caption box, slot and key words, only where every condition of "The captions as seen, carried into the editor's settings" holds, and are read there (see "Findings from what a look saw" and "The captions as seen, carried into the editor's settings") |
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

Not done here: no confirmed preference sets anything the Phase 2 rules did not already set (Phase 2's eight rule paths: the ten marked as set by rule under "What the editor does with each piece",
without the video's length and the captions as seen), except a confirmed length, which holds the length of a post SOCIA suggests (next section), and, since item D2, three parts of a confirmed answer about the captions as seen, which are carried into three of those eight paths and set by their rules, on the conditions of "The captions as seen, carried into the editor's settings"; the editor's own screens do not say which system governed a cut; an edit made by hand
in the editor after the cut is not looked at; nothing was rendered, and no cut was made on a real account.

## A confirmed length holds a cut's length

Phase 3, workstream D, item D1 (`lib/editingKnowledge/lengthAim.ts`, wired in `lib/studioClips/server.ts`). A
customer's confirmed range for how long their videos run (`pacing.durationSec`, set or confirmed on My editing
style) is the first thing about pace that changes a cut and is not only read by the editing model.

**Where it is held: only on a post SOCIA suggests from the footage** (`buildOpportunity`), where nobody asked
anything for the video. A cut made from a brief (`buildFromBrief`) is never held to it, whoever wrote the brief:
that function is line for line what it is on main, and the range reaches it only as guidance in the knowledge the
editing model reads, as before this part. What a person asks for a video comes first (tracker 21), and whether a
brief speaks of a length cannot be told without guessing at its words. Two narrower rules were tried and each was
shown to override a request:

- reading the person's words and chosen settings for digits of seconds (`askedSeconds`, 5 to 600), and holding the
  range otherwise: on the real brief path "a one minute video", "a 4 second video" and "make it short" were each
  overridden by the stored range;
- holding the range only where nothing was typed and no setting chosen: a brief SOCIA writes on another screen
  (Ask SOCIA, a planned post, Discover, the Dashboard) arrives with nothing typed and still carries what the person
  asked for there, so "a one minute video" asked in Ask SOCIA would have been overridden.

What is done. The range reaches the cut as a decision of its knowledge package, like every confirmed preference,
and only once the profile is confirmed (the staging above). `lengthAimOf` takes it only when it was decided by a
confirmed preference or this project's instruction, not by a rejection, and only when it is a range a cut can be
held to: two numbers in order, the bottom not below 0, the top from 3 seconds to 3600 (the longest a customer can
set on My editing style). Then (`shaped`):

- the cut's target is the range, in place of the model's own and of the usual length for its kind of video;
- a cut that runs longer than the top is trimmed toward it from the end, keeping the opening shot whole and no
  other shot below the shortest a shot may be (`edl.ts` `trimToMax`), so a range shorter than the opening shot and
  those shortest shots is not reached; the house style does not trim it again to its kind's usual length;
- a cut that runs shorter is not made longer: nothing is added to a suggested post;
- the validator's own line calling its target "recommended" is not put on the new cut. After that the cut's
  stored target is the customer's range: its edit guide shows that range as the recommended length, and a save
  after an edit measures the cut against it, so a cut shorter than the range can get that line back then.

The model is asked again exactly when it would be with no range (`edlWithFloor`): whether the first cut is far too
short is read from the cut as shaped without the range, and the message gives that length. A first version read
the cut after the trim, so a short range asked the model a second time where nothing else would (ranges of 4 to 6,
5 to 6, 3 to 3 and 0 to 3 on 14 seconds of footage: two calls against one). Where a second cut is asked for, it is
kept if it runs longer than the first as held to the range. With eight ranges from 0 to 3 to 3 to 3600 a
suggested post asks the model once, as with no range.

The steps after that still run (the pacing pass, the joins, the speech, the check of the cut). They can let a
sentence finish, close a pause or let a very short shot run longer, so a cut can end outside the range (a range of
4 to 6 seconds on the fixture footage: trimmed to 6, the pacing pass lets the last shot run from 0.8 to 1.5 seconds,
and the cut ends at 6.4). What the cut runs is said on it in one note, written last, after the cut's look is
applied and the new cut is cleaned up (`asNewCut`), so its number is what the saved cut runs (`lengthNote`). It says
the range and that number and nothing else: "Your editing style says your videos run 20 to 30 seconds. This cut
runs 24 seconds.", with ", which is longer." or ", which is shorter." when the cut ends outside the range. It gives
no reason, because none holds for every cut. It is of the cut as it was made: a save after an edit drops it
(`edl.ts` `revalidateEdl`, `STYLE_LENGTH_NOTE`), as it already dropped the validator's own line about length.

Not done either, and the cut is made exactly as before: editing knowledge is off for the account; the profile is
not confirmed; the range is not confirmed, was observed, or was rejected; the range is not one a cut can be held to
(its top under three seconds, or its numbers out of order); the cut is made again from an earlier one
(`regenerateBuild`, which reads no knowledge).

What the customer is told, word for word: the range's row and the form say "... is guidance for the editing model
when SOCIA makes a new cut ..., and on a post SOCIA suggests the editor also trims the cut toward it.", followed by the length's
sentence quoted under "A range set by hand". At the "Partially supported" level the sentence is "SOCIA's editor
does part of this. When SOCIA makes a new cut this applies to, a rule sets only this part: the length of a post
SOCIA suggests from your footage (a cut longer than your range is trimmed toward it; not on a video made from a
brief, a reference or a voiceover, not on a cut made again from an earlier one, and not for a range that ends under
three seconds). The rest is given to the editing model as guidance and sets nothing."

The marks follow (`support.ts`): the video's length is set by rule in part (`RULE_SETS_ONLY`, `LENGTH_ONLY`), so a
stated length is at `partly` ("Partially supported"), where it was at `guidance`. `personalizeEdl`, which sets
the look and runs last, leaves it alone and says where it is held (`LENGTH_HELD_ELSEWHERE`). The average shot
length, the first shot's length, cuts a minute, the pace of each third and the spread of shot lengths are still
guidance only: no step after the pacing pass holds an average or a spread, so none is aimed at.

Held by tests: `lengthAim.test.ts` (which decisions and ranges give a length, every note),
`lib/studioClips/shapedLength.test.ts` (`shaped` with and without one), `cutKnowledge.wiring.test.ts` on the real
build paths with the switch on (every kind of brief, with ranges of 20 to 30 and 4 to 6: the saved cut, what the
model is sent outside the knowledge block and the number of model calls equal to those with no range; the
suggested post's trim, note and note number; the model asked as often as with no range for eight ranges, and again
where it would be without one; the note dropped on a save; and the wiring read from the source),
`editorLimits.test.ts` (each thing the customer is told, shown by the editor's own functions), and the support and
level tests. Not done: nothing was rendered, no cut was made on a real account, and the editor's own screens do not
show the range.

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
  (`editing_dna_kept`: the path, their preference, what SOCIA had found). The screen then says "This brand's
  own preference ("...") was kept here. SOCIA asks again only if what it finds changes." and stops counting the finding as waiting. The row holds only while that preference
  is still the one in the way and the finding still has that value: if what SOCIA finds changes, or the
  customer's preference is another one, the question is asked again. No cut reads the row.
- **Use discovered style** (`adoptDiscovered`). Asked first, in a dialog whose title names the preference that is
  replaced ("Replace "..." with what SOCIA found?") and whose body says what happens to it. Then what SOCIA found
  becomes the customer's answer (value and count worked out at that moment, never taken from the request) and
  takes the place of their preference by the staging rule of part 13a (`inPlaceOf`, shared with a change of
  numbers): one a cut reads today is not touched, it is marked as replaced, stays in use until the editing style
  is confirmed, and comes back by itself if the new one is removed; one made on this page is removed, with its
  history kept and the reason written there. The request names the preference by its id and says what was on screen when the customer chose: the
  version of that preference and the two numbers SOCIA had found. It is refused if that preference is no longer
  the one in the way or has changed since ("Your preferences have changed since this was shown"), or if what
  SOCIA found is no longer those numbers ("What SOCIA found here has changed since this was shown"; every
  finding today is a range of two numbers, and for one that is not, only that it still is not is checked): the
  approval is for what the customer was shown, not for whatever stands there now. (The consolidated review found
  the id alone checked: more videos read between the screen and the click, and "Use discovered style" saved
  numbers the customer had never seen.) The same goes for the other two choices.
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
  The screen is told there is another (`own.also`) and says what clears it. Beside another stated value it
  offers only "Keep my preference"; beside a rejection of what SOCIA found it offers "Customize" too.
- An answer to a finding that gives way to a later answer (one answer to one finding) may itself stand in the
  place of a preference a cut reads. That original stays set aside behind the answer that is kept; if its mark
  cannot be moved (a database error), the earlier answer is left in place so the mark still holds, and the two
  answers are settled at the next answer. Where the customer later says "not my style" to a finding they had
  adopted over a preference of theirs, the answer becomes a "no" in place and the original stays set aside with
  nothing stated in its place; "keep" on the original brings it back, and nothing does so by itself. (The
  consolidated review found its mark left naming the removed answer, so the original came back into use beside
  the new one after the customer had approved replacing it.)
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
removed when the preference is removed by the customer (where the preference goes because another takes its
place, the row is left and no longer matches anything). A kind's own finding has no three-way choice either (its record is kept by path for the brand: "Patterns by kind of video"). Not verified: no action has been seen to succeed in a browser; the block was looked at from a fixture.

## Looking at a video's frames: the text on screen (part 14, built and not switched on)

Noah, 2026-12-05: "Proceed with model-based typography and caption recognition before completing pacing
integration"; "Do not simply select a fixed number of evenly spaced frames for every video"; "The same authorized
video should not require repeated paid analysis simply because multiple SOCIA features need to understand it.
Separate reusable video observations from private brand-specific preferences and recommendations"; "Estimate the
cost of model-based analysis before paid execution"; "Do not claim to recognize exact fonts, animations or timing
when the available evidence does not support that conclusion."

**State.** Every piece below is written and tested with made-up frames and made-up model answers (and, for
taking stills, the real ffmpeg on a small file made by the test). **No model has been called and nothing has been
paid for.** One thing can call these pieces: a study, and only on a server where `EDITING_DNA_LOOK` is set to 1,
which it is on none (see "A study that looks" below). The SQL file has not been run anywhere.
What a real answer looks like on a real video is not known.

**One store of what was seen** (`supabase/video-observations.sql`, `lib/videoObservations/store.ts`, `keys.ts`).
A row says what a model saw in one video, for one kind of observation at one version of its shape, with the
frames it rests on, the model, and what the calls really cost. Nothing SOCIA concluded about a brand is in it:
no preference, no pattern, no advice. For typography it holds how the text is styled and none of the words on
screen (they can name a brand or a person, and the style does not need them): every value kept is one of a fixed
list, a colour, a number, or the name of one of the editor's own fonts. (The second review found a typeface
"name" kept as the model wrote it, which let any words through; see below.) Which video a row is about:

- `ig:<short code>`, a public Instagram post: one row for everyone who meets it;
- `file:<customer>:<fingerprint>`, a file a customer gave SOCIA: shared by that customer's own brands and
  features and by nobody else. The fingerprint samples a large file and is not a full hash
  (`fingerprint.ts`), so two customers' files are never treated as one file, and a row made from one customer's
  file is never read for another's.

A row is claimed before the paid call (an insert that only one of two requests keeps), so the same video is not
paid for twice. A failed or abandoned try is tried again after a wait, three times in all at most. A try that
was taken over cannot write over its successor. What every try cost is kept, including a try that was
abandoned, taken over and then came back late: its result is dropped and its cost is added, by the one
function that closes a try (`socia_video_observation_close`, which holds the row locked while it works), so two
tries closing at once both count. Each try is counted once: the row keeps the numbers of the tries already
counted, so a try closed a second time adds nothing, whenever the second close arrives. Something that is not
an observation is written as a failed try with its cost. (The first review of this part found a late try's cost
dropped while this section said every try's was kept. The second found a try that failed, was succeeded and was
then closed again counted twice, and a try handed something that is not an observation left with no cost.) One
cost reaches no row, and the caller is told: a try that closes after its row has gone (a customer's file that
left their profiles while it was being looked at). A customer's file that is no
longer in any of their editing profiles takes its row with it (a trigger on `editing_dna_videos`, on a video
being removed and on a video's row coming to hold another file); a public
post's row stays. No signed-in or signed-out session can read or write the table. An audit of what SOCIA already
does with video (2026-12-05) found one such store already, `reel_watches` for the trending watch; it and the
niche scan are not moved onto this one here, and still pay separately for a Reel they both meet.

**Which frames** (`framePlan.ts`). Chosen from what the reader already measured in the video, not evenly spaced:
the opening; a later moment of a first shot long enough to hold a line (never later than a long shot's first extra
frame would be); each shot a little after its cut (so a dissolve has settled); extra frames inside a long shot, where
framing or text can change without a cut; a frame just after each likely change of text (see "Text that changes
inside a shot"), or where a caller says text changes; the start of the last shot and the ending. Two videos of the
same length get different frames. The limits can be set inside hard ends. Moments of one shot closer than the gap
share a frame; moments in two shots never do, so a frame stays in the shot it is for (a video whose opening and
ending are themselves closer than the gap still gets one frame for both). Too few: frames are added through the
widest stretches. Too many (16 by default): the least informative kind goes first (changes of text past a quarter
of the ceiling, then the extra looks into long shots, the start of the last shot, the later moment of the first
shot, then shots; the changes of text up to a quarter of the ceiling, chosen evenly, the ending and the opening are
kept longest). Within a kind, a shot's only frame is not taken out while another of that kind can be, and otherwise
the one that leaves the smallest hole goes, so what is kept stays spread through the video. What was left out is
counted and said; where cuts were not measured, or only over the start, frames are spread and the plan says so.
"Different caption treatments" and "important visual moments" cannot be known before a frame is looked at; the plan
claims neither.

Changes of text are placed after every other moment and never move, replace or relabel one: a change joins a close
frame of its shot taken at or after it, is looked at just past a close frame taken before it, or gets no frame where
its shot has no room (said in the plan). Where the plan without them has a frame in every shot, one frame of each
shot is kept ahead of them, so the plan with them covers every shot too. Where the plan without them already missed
shots, changes of text can cost shots their frame: in a review's random sample, about 2% of such plans covered up to
4 fewer. A wrong change therefore costs at most one frame of the plan.

Against the plan before the pass for text (a frozen copy, `framePlan.main.fixture.ts`, compared in
`framePlan.main.test.ts` with no changes of text): labels are corrected (the old plan could label a frame just before
a cut as the next shot's), frames in two shots can sit closer than the gap, more moments are counted as left out, and
about two in five made-up videos have more shots with a frame. None has fewer frames, none loses the opening or the
ending, none goes over the ceiling, and none covers fewer shots, with one exception found in 360,000: a made-up video
whose dissolves overlap one another, which the reader never gives. With dissolves apart, one or two videos in 60,000
have a frame inside a dissolve at the video's very end, where the ending is taken whatever is there.

Time to plan: the loosest limits on a ten hour video with 2,000 cuts take about 0.1 seconds with no changes of
text, and about 0.25 seconds with 400 of a caller's own; a stored list (videos up to 180 seconds) adds about a
millisecond (measured on this Mac, 2026-12-06).

**Taking the stills** (`lib/videoObservations/stills.ts`). One short run of the shipped ffmpeg for each chosen
moment, from the picture the measurements are of (a file can hold more than one), in the video's own shape and
as large as fits inside 720 by 1280 pixels (so a taller video gives a narrower still, and no still counts for
more than the size the cost is estimated at), each with its own time limit and one limit for all of them together. A still that could
not be taken is left out. Stills live in memory until the model has been asked and are not stored.

**The cost, before any call** (`cost.ts`). An image is counted by the rule in Anthropic's vision documentation
(read 2026-12-05: one token for each 28 by 28 patch), at the app's own prices (`lib/aiSpend.ts`). A 720 by 1280
still is 1,196 tokens. With the look's own settings (`LOOK` in `look.ts`: about 1,200 tokens of words sent, and an
answer of at most 3,000 tokens, all of which the estimate counts), one video at 12 frames is at most about $0.06
on the faster model (about $0.07 at the ceiling of 16 frames, which is the most one video can come to), and a whole study of 60 videos at the ceiling of 16 frames is at most about $4.25; double
that on the larger model. A real answer is likely shorter than its ceiling, so a real bill is likely lower. The size limits for larger
images were read from a summary of that page, not its own words, and are marked so in the code; a still SOCIA
sends is never larger than 720 by 1280, which is under them. (The second review found a video taller than 9:16
gave a larger still than the estimate counted; stills are now fit inside that size.) An estimate, never a bill: the cost written on a row is read from the call's own usage.

**What is asked, and what of the answer is kept** (`typography.ts`). For each distinct treatment of text added in
the edit: its role (caption, headline, supporting text, label, call to action, end card), the frames it is in,
the face (category, width, and a name only if the model is sure), weight, size against the
frame, case, colour, alignment, position, line spacing, shadow, outline, background, how key words are made to
stand out, how many words are on screen together, how it comes on, and how sure the model is; and the roles in
order of prominence. Rules the code holds, whatever the model says:

- every property may be "cannot tell", and stays that: it is never turned into a default;
- a frame that was not sent is not evidence, and a thing seen only in such frames is dropped;
- **how text comes on screen is never kept, whatever the model says.** The frame plan takes single stills and
  no burst of frames, and two stills, however close, cannot tell one kind of movement from another, or from a
  cut between them. So caption timing and animation, which Noah asked for "where sufficient temporal evidence
  exists", are not recognised by this version: there is no such evidence. The field stays in the shape, always
  "cannot tell", and the model is told to answer that. Taking bursts on purpose, and judging movement from
  them, is not built. (Before the second review a claim was kept where two of its frames were within half a
  second, which a plan can produce: a cut every half second, or a text change just after a cut. The reviewer got
  "typewriter" kept from two such stills.);
- a typeface's name is kept only from a reading the model marked as high confidence, and only when it is the
  name of one of the editor's own fonts, written as the editor writes it. Any other name is dropped and
  counted in the observation's notes: a free name is free text, and the reviewer got "Joe's Pizza Grand
  Opening" kept as one. The face's category, width and weight are kept either way, and they are what the
  matcher works from;
- when text was on screen is worked out from the frames' own times and means "seen in the frames from ... to
  ...", not when the text appeared;
- the closest font the editor has is SOCIA's own matcher's word (`lib/studioClips/fontMatch.ts`), worked out
  when it is read, and says itself whether it is exact or an approximation. Where nothing was seen of the
  face, nothing is offered as closest: the matcher's fallback is the editor's default, which says nothing about
  the video;
- an answer that is not in the shape asked for keeps nothing, is written as a failed try (paid for all the
  same), and can be tried again.

The observation says what was seen in one video. It draws no conclusion about a brand's style.

**One look** (`look.ts`): choose the frames; estimate the cost at the model that will be asked (the call and its
model are handed to a look together, so the check and the call cannot be about two models) and stop if it is over
the caller's limit; claim
the video (already seen: give that back, nobody pays; someone else has it: stop); take the stills; ask; keep
what was seen with the frames it rests on, the model and the real cost. The model call itself is
`askModel.ts`: written, never run. It does not count against the customer's monthly allowance or credits
("Do not introduce new customer credit charges"); the one caller, a study's look, is under the automatic jobs'
spending guard (below).

**The reader takes the stills** (`readFile.ts`, `ReadDeps.stills`). SOCIA holds a video's file only while it
reads it, so that pass is the one moment a still can be taken. A caller may hand the reader a function that,
given what was just measured and the file's fingerprint, answers with the moments to take stills at; the reader
takes them last, from the picture it measured, and hands them back on the reading (in memory only: what the
store keeps of a reading has no place for them). **A read with stills can take no longer than a read without:**
stills get only what is left of the read's own time limit (`READ_MAX_MS`, 195 seconds, unchanged, and less for a
caller with tighter limits), the choice of moments is waited for 3 seconds at most, and a read that used its
time takes none. Not asked, the reader does what it did before.

**A study that looks** (`studyLook.ts`, through `run.ts` and `runJob.ts`). **Off:** it exists only on a server
where `EDITING_DNA_LOOK` is exactly `1`, and no server has that setting. With it off the product's own run asks
the reader for no still and has no path to the model call. With it on, and only inside a study (which runs only
for an account on the editing knowledge list), each video is looked at once, right after its reading is kept,
with the stills the reader took. What holds a look back, each checked before anything is paid:

- the setting, asked again for every video;
- the video has no key (no customer or no fingerprint). A video in a study is keyed as that customer's file,
  so what was seen is shared by that customer's brands and by nobody else;
- the video was already looked at, is being looked at, or is waiting out a failed try: then no still is even
  taken. A store that cannot be read is not taken for "never seen";
- today's ceiling on what automatic jobs may spend on AI is reached, or cannot be read (`lib/jobBudget.ts`,
  $15 a day across every automatic job unless `JOB_AI_DAILY_CAP_USD` says otherwise);
- less than 25 seconds of the job's call is left. The model is waited for 60 seconds at most, or what is left
  of the call (worked out at the moment it is asked) less 5 seconds for the writes after it; with less than 10
  seconds to wait, it is not asked at all;
- the look's own estimate is over the most one video may cost (10 cents), checked when the stills are chosen
  and again by the look itself.

**The model is asked exactly once for a look.** Two things would otherwise ask again: the SDK's own retries
(off for this call), and the shared client's rule for every other feature, which asks a second time, streamed
and with 2.5 times the room, when an answer stops at its token ceiling (`lib/anthropic.ts`). A look does not go
through that rule (`createOnce`): the estimate it is checked against counts one call with an answer of at most
3,000 tokens, so one call is all that may be made. An answer that is cut off is no answer, and the try is a
failed one, paid for. (The first review of this piece found the second call being made: up to about 19 cents a
video against the 10 cent ceiling, with no time limit on its body.) **Not known:** on the current models the
model's own thinking shares that 3,000 token ceiling, so how often a real answer is cut off has to be seen on a
real video before the setting is turned on.

What a look really cost is added to that day's job total and to the run's cost as money spent on vision. It is
written on the run at once, and again with the run's next heartbeat; a failed write there does not end the
pick-up. It is not on the run only if the pick-up has lost the run by then or both writes fail, and it is on the
video's own row and on the day's total either way. It is
not counted against the customer's allowance or credits. **One cost is not known:** a call that was begun and
came back with no answer (stopped at its time limit, failed on the way, or failed before it left) may still be
billed. For such a call
the look's estimate is added to the day's total, so the ceiling errs on the side of stopping early, and nothing
is written on the run or the row, which hold only what was measured. A look that fails, throws or runs out of
time does not stop the file being read, its reading being kept, or the run going on; it is written to the
server's log. A pick-up that has lost its run while a file was being read pays for no look.

**How far past the day's ceiling the looks can go.** The total is read before a look and added to after it, so
a look that begins just under the ceiling goes over by what it costs (at most its estimate, under 10 cents).
The job reads files one after another, so that is one look for each call of the job that is running at once.
Three further things can leave the day's total too low, none new here: the total is added to by reading it
and writing it back, so two automatic jobs adding at the same moment can lose one of the two; an add that fails
is passed over and not tried again (`lib/jobBudget.ts`); and a call of the
job that the server stops outright loses whatever it had not yet written. A
video whose look was held back is not looked at later by the same run (its stills are gone with the read), and a
later study does not read its file again, so **such a video stays unlooked at until its file is read again.**
What was seen is read by the counting below, and from there by the My editing style screen and by an answer to a
finding (see "Findings from what a look saw"); no cut reads it. (A cut can read a confirmed ANSWER about the captions, which is a preference, in three of its parts; it never reads a look.)

**What the text in a brand's videos has in common** (`textPatterns.ts`, `textPatternsLoad.ts`; part 14e, first
half). **Read by `seenFindingsLoad.ts`, for the profile's route and page and for an answer to a finding; no cut
reads it.** Across the videos the measured patterns
count (chosen by the same function, with the same dates) that were also looked at, it counts for each kind of
text (captions, headlines, supporting text, labels, calls to action, end cards) the videos it was seen in, and
for each property of it (kind and width of typeface, typeface where it is one of the editor's, weight, size,
case, colour, alignment, position, line spacing, shadow, outline and its colour, background and its colour, what
makes key words stand out and in what colour, and for captions the amount of text on screen at once) how many
videos agree.

What one video says about one kind of text:

- the video is counted by **one treatment** of that kind of text, the one seen in the most frames, and every
  property is taken from that treatment and no other, so a video is never given a combination no treatment in
  it has;
- if the model marked that treatment as low confidence, the video is not counted for any property of that kind
  of text (it is still counted as a video the kind of text was seen in), and a surer treatment seen in fewer
  frames does not stand in for it. The same where treatments are level for the most frames and any one of them
  is marked low confidence;
- "cannot tell" is not a value. A colour is a value only where the thing it colours has one: an outline's with
  an outline, a background's with a background, a highlight's only where key words stand out by a colour or a
  background;
- two or more treatments level for the most frames: the video has a value only if every one of them tells it;
  the same is that value, and any difference (two close colours included) is "more than one treatment", which
  is no single value. Nothing is picked between them. (Before the second review close colours of level
  treatments were counted as the first of them in order, and that pick could change the count.)

The count, for one property, follows the measured patterns' rule (`patterns.ts` `PATTERN_RULE`, and the same
function for the confidence word):

- M is the videos that have a value or more than one treatment; fewer than 3 state no pattern;
- N is the videos that share the most common single value. A video with more than one treatment is in M and
  never in N, and "more than one" is never the usual value, however many videos have it;
- for a colour, sharing means being within 32 (of 255) of **each other** on each of red, green and blue: N is
  the largest group of videos whose colours are all that close to one another, and the colour named is the most
  common in that group. Colours are never chained (A near B and B near C does not put A with C), and the counts
  are always given colour by colour, as each video's colour was read. (The first review found a chain folded into one colour:
  two videos at one grey, one at a middle grey and two at a third were stated as the middle grey "in 5 of 5".)
- a tie for the most common value is settled by the values' own order (alphabetical). Between colour groups of
  the same size it is the group with the least red at its lowest, then the least green, then the least blue:
  an order that says nothing about the colours and only makes the answer the same every time. Two different
  values cannot both be had by three in five, so a tie is never a usual value;
  overlapping colour groups can tie, and then the first in that order is named;
- it is the usual value when at least three in five of M are in N; otherwise there is no usual value and the
  counts are given as they are.

What it does not say: how text moves or when it appears (nothing of that is kept from a look); anything about a
video that was not looked at; that a kind of text is absent from a video (the frames are a sample: the count
says "seen in"). **No pattern here reaches a cut** (three parts of a confirmed answer about the captions can; a pattern is not an answer); each is shown on My editing style as a part of a finding,
and what a customer can answer is made from these patterns without changing a count (see "Findings from what a look saw"). The
loader builds every key it asks for from the brand's owner and a file one of the brand's own rows holds, so
another customer's look at the same file, and a public post's row, are never read for a brand. Anything on a
row that is not in the shape a look keeps is passed over. When nothing is counted, the note says which it is:
nothing that counts was looked at, or what was read and looked at was all taken out of the profile (only where
a row that was read was in fact taken out). The largest colour group is found in time that grows in step with
the number of videos (a channel has 256 values at most), which a test holds at 2,000 videos. The thresholds are SOCIA's own, were not tuned on a
real account, and no real answer from a model has been seen: what a real brand's counts look like is not known.

**What the composition, editing techniques and colour of a brand's videos have in common**
(`visualPatterns.ts`, `visualPatternsLoad.ts`; workstream B, item B1). **Read by `seenFindingsLoad.ts`, for the profile's
route and page and for an answer to a finding; no cut reads it.** The same videos as the text (the measured patterns' videos, by the same function), of which those
with a look of at least one of the three kinds (below, "Three more kinds of observation"). The counting is the
text's own code, moved into `countRule.ts` so both use it; what the text's counting gives is unchanged. A video
counts as looked at only when something in the shape a look keeps is on record for it.

What one video says:

- composition (framing, what the frame is mainly of, the camera's angle, where the subject sits, how many people)
  and editing techniques (layout, what is behind the subject, an effect over the picture): frames the model marked
  low confidence are not counted and "cannot tell" is not a value. With fewer than 3 frames left
  that tell a property (`VISUAL_RULE.minFrames`, the frame plan's own fewest frames for a video), the video has no
  value for it. Otherwise its value is the one told in the most of those frames; two or more level for the most
  are "more than one value", and nothing is picked between them. A video is counted for the kind at all only with
  at least 3 frames the model did not mark low confidence; a note counts the videos with fewer than 3 frames
  described, and, apart from them, those with too few frames the model was sure of;
- each of the six graphics (a sticker or emoji, an arrow or shape, a progress bar, a logo or watermark, an
  interface screenshot, an illustration) is not counted by the most frames: a logo that shows in two frames of
  five is in the video. A graphic is "seen" in a video when any frame that counts shows it, and "not seen in the
  frames looked at" when at least 3 frames told their graphics and none showed it. It is never said to be absent:
  the frames are a sample. Its sentence, and every number kept for it (how many videos, which ones, whether it
  is usual), are about the videos it was seen in;
- colour (temperature, strength of colour, contrast, brightness, grade, and the first of the main colours): one
  answer for the video. Marked low confidence, it is not counted; otherwise, if the model said its colour changes
  from part to part, it is not counted either. A note gives each count (a video that is both is counted once, as
  unsure). "Cannot tell" whether the colour changes leaves a video in.

The count, for one property, is the text's: M is the videos with a value or more than one value, fewer than 3 state
no pattern; N is the videos sharing the most common single value, never those with more than one value; the main
colour is shared by being within 32 of each other on red, green and blue, never chained; ties by the values' own
order (alphabetical), or for colour groups the least red at the group's lowest, then green, then blue; the usual
value needs three in five; the counts are given value by value, with the newest third and the confidence word as
for text.

What it does not say: anything about cuts, transitions, speed or movement (stills show none, and no look keeps
them); anything about a video that was not looked at; that something is absent from a video (the frames are a
sample). **No pattern here reaches a cut**; what a customer can answer is made from these patterns in the next
section, which changes no count. The loader builds every key from the brand's
owner and a file one of the brand's own rows holds, and reads each kind at its current version, so another
customer's look at the same file, and a public post's row, are never read. A row not in the shape a look keeps is
passed over whole (a frame not in the shape, a frame described twice, another version, words where a value should
be); nothing throws. "Taken out" is said only where one of the brand's own rows that was read had its file looked
at, of any of the three kinds, and nothing is counted. A test counts 2,000 videos inside a loose time limit. The
thresholds are SOCIA's own, were not tuned on a real account, and no real answer from a model has been seen.

**Still to build before any of this is used:** the text-change pass; one paid look
at one real video, which Noah has authorized and which was refused for want of credit (below), to see what a real
answer is like before anything is built on it.

## Findings from what a look saw (built and not switched on)

Workstreams B and C, items B3 and C3. Noah, 2026-12-05: "SOCIA's knowledge system must not be limited by the
current capabilities of its video editor. Allow customers to confirm discovered preferences even when the current
editing engine cannot execute them... Do not falsely imply that confirming an unsupported preference will change
the resulting video. Preserve these preferences so future editing engine improvements can use them without
requiring customers to rebuild their profiles."

Nothing here can run for anyone today: there is no finding without a look on record, and no look is taken while
`EDITING_DNA_LOOK` is not set (it is set nowhere). No real answer from a model has been seen, so every finding in
a test or on a checked screen was made from made-up looks.

**Where a confirmed finding is kept** (`lib/editingKnowledge/style.ts` `SEEN_LEAVES`). A look says "bold",
"large", "lower middle", "close up", "a warm film look": words, where the editor's own places hold a font, a
fraction of the frame, one of three slots, a number. Turning one into the other is a guess (which slot is "lower
middle"?), so what was seen is kept as it was seen. Nine places hold it, each a strict object of optional parts
in the look's own vocabulary (`lib/videoObservations/vocab.ts`, `visual.ts`), each saying at least one thing:

| Place | What it is of |
| --- | --- |
| `captions.seen` | captions (also how many words are on screen together) |
| `typography.headlineSeen`, `.supportingSeen`, `.labelSeen`, `.callToActionSeen`, `.endCardSeen` | each other kind of text |
| `composition.seen` | the framing: how close, what of, the camera's angle, where the subject sits, how many people |
| `composition.treatmentSeen` | the layout, what is behind the subject, an effect over the picture, the graphics seen |
| `color.seen` | the colour in words: temperature, strength, contrast, brightness, grade, the main colour |

"Cannot tell" and "more than one treatment" are not values and the schema refuses them. They sit inside the
schema's twelve sections, so the database's rule on a preference's category is unchanged and no SQL is added.

One fact can now be held twice: once as seen ("captions: upper case") and once at another place of the schema
(`captions.case`). The registry names, for each place, the other places **beside** it (not all of them places
the editor has a setting for), and nothing compares
the two. The person is told when they hold both, under the finding and after answering (`answers.ts`
`besideSeen`, `words.ts` `besideSeenWords`).

**What the editor does with one: nothing, except for three parts of the captions, and it says so.** The capability map has an entry for it with no
operation (`capabilities.ts` `look_as_seen`), all nine places need it, and eight of them are marked unsupported, at the
customer's level "Learned and saved, but not yet supported by the editor" (the ninth, the captions as seen, is the next part). The customer is told an answer "does
not change your videos today", and that has to be true of the knowledge a cut gives the editing model as well as
of the editor's settings. So what a preference says at one of these places is taken out before a cut's knowledge
is put together (`retrieve.ts`, stage 1, `conflicts.ts` `withoutSeen`; counted as left out, inventory D64): a
preference that says only that is not used at all, and one that also says something else is used for the rest.
Nothing of it becomes an item, a decision, a constraint or a line of the block, wanted or rejected, in a look's words. With one to
eight confirmed answers at the places other than the captions', or nine rejections, or an answer about the captions none of whose words names a choice the editor has, the block is character for character that of the brand without them,
and so are the package's parts, decisions and constraints (`seenLeaves.test.ts`); what differs in the package is
the count of what was left out and the number of preferences looked at. A request's own project settings are
treated the same way (no caller sends any today).

The first version did less, and a review showed why that was not enough. It left the preference in the package as
"kept, not for this edit" with no value. The value was not given, but the line and the package's room were
taken: with two confirmed answers a brand's cut lost every one of SOCIA's technique lines from the block, and
with five it lost the customer's own "avoid" line for something else. An answer the customer was told changes
nothing was changing what the editing model read.

A "no" is treated the same way, and a second rule stands behind it where a rejection is weighed
(`conflicts.ts` `rejectedWords`): it is never written as something for the model to avoid. Making the editor act
on the parts it has the means for is workstream D, item D2: built for the captions (the next part), and for nothing else. Acting on a "no" to what was seen is not built.

**The captions as seen, carried into the editor's settings** (workstream D, item D2; `conflicts.ts`
`SEEN_IN_EDITOR_TERMS`, `seenInEditorTerms`, `carriedFrom`). For three parts of the captions a look's word names
one of the editor's own choices exactly, and for those the editor already has rules. Only those are carried:

| What was seen | The editor's place | The value there |
| --- | --- | --- |
| background: none, box or pill | `captions.background` | that kind (the rule sets the caption box off for none, on for a box or a pill; it sets no colour, opacity or shape) |
| position: top, middle or bottom | `captions.placement` | that slot |
| highlight: none | `captions.highlight` | no key words |
| highlight: by a colour | `captions.highlight` | key words, with the highlight's colour where the answer holds one |

Nothing else is carried, because nothing else names a choice without a guess: a position between two slots
("lower middle"), a band, a background behind each line, key words that stand out by weight, size or a
background, and the typeface, weight, size, case, colour, outline, shadow, spacing and number of words on screen
have no rule to go to. Those stay kept and reach no cut, as before.

Carried only from a preference the customer stated and confirmed, which for these places means "That is my
style" said to the captions' finding. Never from a "no", from something SOCIA noticed, or from one project's
instruction. In stage 1 of retrieval the carried parts are written into the preference's value at the editor's
own places, and from there they are what any confirmed preference for that setting is: they take part in the
path's decision at the preference's rank, the setting's rule sets the editor's field as far as its own choices
allow (`personalize.ts`), and they are a line of the knowledge the editing model is given, as that setting.
What was seen is still taken out in a look's words. Counted, never named (inventory D65, beside D64).

**What a carried part never replaces.** Another preference of the brand, this project's settings, a newer answer
about what was seen, and what the brand saved for its videos' captions: the rules below. Against everything else
it is weighed like any confirmed preference for that setting (`types.ts` `CONFLICT_PRIORITY`): it wins over a
technique's value for the setting and over a reference's, a reference chosen for the edit included (no caller of
a real cut sends references today). One rule decides it (`carriedFrom`), and a cut and the My
editing style screen both ask that one function, so the screen cannot promise what a cut does not do:

- nothing is carried while the brand's saved video settings say anything about captions, or may
  (`existingStyle.ts` `savedOnCaptions`): the style sheet's captions choice, any caption field of the brand video
  style, or any note of the person's own on the approved style sheet. A note is free words; nothing reads what
  it is about, and it is given to the editing model as the person's choice, so a sheet with a note is taken to
  speak of captions rather than guessed not to. The caption fields
  include the ones that are not style values (a "lower" position, a highlight colour, a size, an animation, a
  caption font, the caption edge) and a stored caption field that could not be read, since it is the owner's.
  Those are applied by the editor itself and are in no decision, so a carried box, slot or highlight would
  replace or switch off what was saved without anything weighing the two. Where the saved settings speak of
  captions, they stand whole. Where they could not be read at all (the loader or the reader threw), they are
  unknown, not empty, and nothing is carried. A cut's own loader is handed the saved settings the cut read
  earlier, and that read (`lib/profile.ts`) answers "nothing" both where nothing is saved and where it failed,
  while the editor reads the saved style by itself and may have it. So where the loader gives nothing and a part
  would otherwise be carried, the stored settings are read once more by the store's own loader, which tells the
  two apart (`retrieve.ts` `confirmNoBrandDetail`, set by `cut.ts`): saved caption settings found then, or a
  read that fails, and nothing is carried;
- a part is not carried into a place where the same preference, this project's settings (as they are used:
  settings the schema refuses are not used, so they hold nothing), or any other active preference of the brand
  says something, whatever that preference's standing or the videos it is for. One project's preference counts
  only on a cut for that project: no other cut reads it, so there is nothing of it to compete with;
- where two confirmed answers about what was seen name the same setting, only the one changed last is carried,
  by the moment it was changed and then by its id.
  (An answer replaces the one before it, so two exist only when two arrived together.)

The note kept with an answer lists every kept part in the look's own words. The package's record of evidence
holds a fixed sentence in its place for a preference that says nothing but what was seen, so the words of the parts that are not carried are
nowhere in what a cut is given or keeps. The count of parts carried is taken before the cut's own filters (format, platform, project, and the style
categories a request asks for): an answer for some kinds of video or some platforms is counted there and then
used only on a cut for them, like any other preference, and the count's reason says so.

**What the customer is told** (`support.ts`, `supportLevel.ts`, `profileView.ts`). The place is marked as set by
rule in part, and a stated preference there is at "Partially supported" where at least one part of its value
would be carried. The sentence names exactly those parts in plain words ("captions on a box", "captions at the
bottom", "no key words highlighted"), names the settings that the brand's editing style already says something
about and says what was seen is not used for those, says nothing is set while the brand has caption settings or style sheet notes saved for its videos (it names the
notes because any note stops the carry, whatever it is about), and ends: "Anything else in it is kept and does not change your
videos today." The notice after an answer says a rule sets part of it "depending on the cut": a cut's own
rules can leave a part unset ("no key words" is set only on a cut the person typed nothing for (a brief they typed or accepted, about anything, holds it back), and key words are highlighted only where somebody speaks;
no rule runs on a cut whose look the person chose). Where nothing would be carried the level is "Learned and saved, but not yet supported by the editor",
with one of three sentences: where none of the answer's words names a choice the editor has, the same sentence as
for any other thing the editor cannot do; where the brand's editing style already says something about each
setting it names, a sentence saying so; where the brand has caption settings or style sheet notes saved for its
videos, a sentence saying that (it says what is saved, and does not say a note is about captions). A finding is weighed
as the answer it would become. The screen asks `carriedFrom` with what it has: the brand's standing preferences,
and one yes or no on the saved video settings, read after the route's gate for this brand only
(`savedStyleLoad.ts`, by the store's own loader and the reader a cut uses), and only for a profile whose page depends on it: one with a
captions finding that has a value, or an active stated preference about the captions as seen. If that cannot be read, the profile is not shown in part: the level, the
line that says whether confirming changes anything and the notice after an answer would each have to guess, so
the page and the route answer as for any other row that could not be loaded, and the reason is logged. Which
project a cut is for is not known on the screen, so one project's preferences and settings are not weighed
there, and the sentence says "depending on the cut".

Known limits. The second read of the stored settings is made only by a real cut's loaders; a caller that gives
its own loaders without one keeps what its loader said. It is made on every cut of a brand with nothing saved
and a part to carry, inside the one time limit a cut's knowledge has (1.5 seconds), so a slow second read costs
that cut all of its knowledge, as any slow read there does. A brand video style stored with no caption field at
all (only from data saved before the app saved the style whole) is drawn by the editor with fallback caption
settings nobody chose; those are not taken as the brand's, so a carried part replaces them. The description in
words kept with a video style the person confirmed ("Type: ...") does not stop the carry, though it may mention
captions: it is SOCIA's reading that the person confirmed, given to the editing model as guidance, where a note
on the style sheet is the person's own words. Detail a loader gives for another brand is unknown, and nothing
is carried. A preference that holds what was seen and also a setting of its own (the product cannot make one)
keeps its own evidence note in the package. A cut is still handed the brand's other saved settings
as its own earlier read gave them, so on a failed read the package can lack the brand's saved style even though
nothing is carried over it. The two routes that answer after a decision or a change (`app/api/editing-dna/preferences`) return that one
preference's view; for an answer about the captions as seen they read the brand's standing preferences and the
saved video settings first, as the profile does (`preferenceViewLoad.ts`), and where those cannot be read the
view says nothing about what the editor does with it (the screen loads the whole profile again after every
change and does not use it). A saved text background with no caption setting saved beside it is not taken to
speak of captions, though captions with no edge of their own follow it; the app saves a brand video style whole,
caption fields included, so such a style is not made by the product. On a carried
highlight colour the cut's own note says "in the brand's highlight colour": it is the colour of the answer the
customer confirmed. The screen weighs the preferences that stand on the page; a cut made before the editing style is
confirmed reads none of what was made there, and the row says "Not used until you confirm your editing style"
in front of the level. The highlight's colour is the one the answer holds, which for colours counted as a group
is the group's most common colour and not every video's. A pill is set as the caption box, since the editor has
no pill. Nothing of this has met a real look or a real customer's cut: like the findings, it is off for
everyone.

A value cannot be written at one of these places by hand: adding a preference or changing a preference's value
there is refused (`decisions.ts` `seenByAnswer`). Only an answer to a finding writes one, with the value worked
out from the looks on record, so nothing is shown as "seen in this brand's videos" that nobody saw. (Phase 2's
own preference store accepts any value the schema does; no screen or route of Personal Editing DNA writes one
there.)

**A finding** (`lib/editingDna/seenFindings.ts`, pure). The counting is the two modules' above and is not
changed. Their patterns are grouped by place:

- every counted pattern of the kind is a part of the finding, with its own count, sentence, confidence and
  videos. No part's count is used for another part or for the whole, which has a count of its own (below);
- a part is kept in the value an answer would save only where it has a usual value. A part with none is shown
  and is in no value;
- a colour that belongs to something is kept only with that thing: an outline's only where the usual outline is
  thin or thick, a background's only where the usual background is not "none", a highlight's only where key
  words usually stand out by a colour or a background;
- the answer as a whole is counted by the same rule as any one pattern. Each part is usual over the videos it
  was counted in, and those differ from part to part (a typeface's name is read in fewer videos than its kind;
  one video tells the colour grade and not the strength of colour). Left at that, a value could hold "sans serif"
  beside the name of a serif face that no video has, and a look labelled consistent could be one that two videos
  in ten have: four reviews each found a form of this, first as pairs that contradict, last as a consistency
  word that spoke for each part and not for the whole. So, for a set of parts, M is the videos that tell every
  part of it and N the videos that agree on every part of it, and the set stands only with M at least three and N
  at least three in five of M (`PATTERN_RULE`). The finding's count, its confidence word and the sentence under
  the word are that N and M (`count`, `together`, `SEEN_CONFIDENCE`). Where more than one part is kept, its line
  and the evidence kept with an answer end "N of the M videos that tell all of these agree on all of them", and
  its row says "N of the M videos that tell every part listed here agree on all of them"; with one part kept,
  that part's own count is the whole's and nothing is added. On the row the lowest word is labelled "Few videos":
  a finding that can be answered always has at least three in five agreeing, so its lowest word never means the
  videos do not agree (`words.ts` `SEEN_CONFIDENCE_WORDS`; a measured pattern's lowest word can mean either, and
  keeps "Not consistent");
- which parts: first the parts that belong to nothing, then the colours that belong to something (an outline's, a
  background's, a highlight's), each group with the part most videos agree on first and ties in the parts' own
  order. A part is added when the set with it still stands and has not gone from five videos or more to fewer (a
  name told in three videos does not turn a look counted over eight into one counted over three). A part not
  added is left out, and says so under "Why SOCIA says this". This order is simple, not best: another choice can
  keep more parts over as many videos, and nothing looks for it. It is about which videos agree, not about what
  the words mean: where a model says two things of one video that sit oddly together, both are what it said of
  that video and both are kept;
- a colour counted as a group of colours close to one another is said as "close to" that colour wherever the
  finding states it (the part, the finding's line, the evidence kept with an answer, the finding's row), never as
  that colour in every one of those videos. The value an answer keeps is the group's most common colour, and a
  value does not say whether it stood for a group. So on a saved answer's row in the preferences every colour of
  what was seen reads "#F0F0F0 or close to it", which is true either way. (The second review found the saved row
  stating a grouped colour as exact.);
- a graphic is kept only where it was seen in at least three in five of the videos counted. One that was not
  seen is never kept: "not seen in the frames looked at" is not a wish to leave it out;
- the finding can be answered when at least one part is kept, and its value is checked against the schema;
- the number kept with an answer as how many videos stood behind it is the whole's M, as a measured pattern's is.

**Which parts are the customer's style** (item C4; `seenFindings.ts` `seenChoice`, `seenAnswerParts`,
`seenStillGives`). "That is my style" can hold all the kept parts or some of them; nothing can be changed or added,
only left out. The request names the parts by their keys and nothing else; the value, the count and the line are
worked out on the server from the looks on record at that moment, as for a whole answer. The choice is refused, and
nothing is written, unless:

- there is at least one part, each named once, and each is a part the finding keeps now. A part it no longer keeps
  (or never had) means what was shown has changed: "What SOCIA found here has changed since this was shown. Load the
  page again and choose again.";
- a colour that belongs to something is chosen with that thing, at a value that has a colour ("The outline's colour
  can only be kept with the outline.");
- the chosen parts stand together by the rule the whole stands by: M the videos that tell every chosen part, N those
  that agree on all of them, M at least three and N at least three in five of M. Fewer parts are counted over more
  videos, and a smaller share of those can agree, so a set of some of the parts can fail where all of them stand:
  "Too few videos have those parts together, so SOCIA did not find them as one look. Keep fewer parts, or all of
  them." (One part alone always stands: it is kept only where it is usual.)

The value holds exactly the chosen parts, put together by the same builder as the finding's own and checked by the
schema; the count kept with the answer is that M, and the evidence note is the chosen parts' own line with that N
and M. Every kept part named gives the finding's own value, count and line, byte for byte, so the answer to the
whole is the special case and an answer saved before parts could be chosen reads as it did. A "no" is always to the
whole finding: it holds every kept part, and a request that names parts with a "no" is refused. Everything else is
as for a whole answer (below): a second answer replaces the first, the customer's own preference in the way refuses
it, it is staged, its evidence is `inferred`.

An answer with some of the parts is about the finding as it stands while those parts, chosen again from it, give its
very value (`answers.ts` `answerTo` with `seenStillGives`); the view then carries which parts (`answer.parts`, absent
for an answer to all of them). A part of it changing value or no longer kept makes it an answer given when what was
seen was different. A part it does not hold changing does not. A finding that has gained a kept part since a whole
answer was given reads that answer as one to some of the parts, which it is.

What the editor does with it is whatever the cut's own rule gives for that value (`conflicts.ts` `carriedFrom`): for
the captions, fewer parts can carry less or nothing (leave out the background and the caption box is not set). So
the level is never the finding's for some of the parts. On the screen, while some parts are unticked, the whole's
count is not shown and, for the captions, the level line becomes "With only some parts kept, SOCIA's editor may set
less than with all of them, or nothing. Once saved, your answer under Your preferences says what it sets." ("may":
fewer parts can set as much). The notice after the answer is the saved preference's own level and sentence, from the
route's answer (`preferenceViewLoad.ts`), behind the staging lead where the editing style is not confirmed.

**Answering one** goes through the same decision as a measured pattern (`decisions.ts` `decidePattern`): the
value is worked out again from the looks on record at that moment and never taken from the request, a second
answer replaces the first, a preference of the customer's own at the same place that it would contradict or
repeat refuses it (a "no" beside their own different value is accepted, as for a measured pattern), and it is
staged like everything made on the page. Three things differ:

- the looks are kept where no browser session can read them, so the decision reads them with the server's own
  reader, which the route's gate has already limited to this brand; without it, the answer is refused and
  nothing is written;
- the evidence kept with the answer is marked as SOCIA's reading (`inferred`), from "a look at still frames of
  the brand's own videos", never as measured. Its note is the kept parts with their counts in one line, cut at a
  whole part so it fits, saying how many parts it left out;
- the three-way choice (keep mine, use discovered, customize) is refused for these places. That choice approves
  two numbers that were shown, and what was seen has none.

**On the page** (`profileView.ts` `seen`, `EditingStyle.tsx`). The section is there only when at least one video
that counts has been looked at; with none, the view holds nothing about it and the page says nothing. Each row
lists its kept parts with their counts, the level with its sentence until the customer has said it is their
style (and not where their own preference stands in the way of saying so), the two answers,
where more than one part is kept a checkbox for each, all ticked to start ("Which of these are your style?";
unticking a thing unticks its colour, and a colour cannot be ticked without it; with some unticked the button reads
"These parts are my style", and a line says that saying it is not your style is about everything listed; once
answered, "You said these parts are your style: ..." and "Change which parts"; the rules are under "Which parts are
the customer's style", above),
and under "Why SOCIA says this" each part's own sentence, its videos, and the parts that are not in the answer.
The counting modules' notes (what the counts rest on, what could not be counted) are under the section. Where a
video was looked at and nothing could be counted, the section says only that and where the reasons are. Once a
finding is shown, the note that said typography and captions have no pattern is replaced by one that is still
true. Where both the text and the picture were looked at, the lead gives the two numbers of videos apart, since
they need not be the same videos. The lead promises no brand that its answer will be used: it says an answer is
saved, and the most the editor can act on ("at most the caption box, where captions sit, and whether and in
what colour key words are highlighted"); what it is for one finding is on that finding's own line until it is answered. Removing an
answer about the captions that a cut acts on in part is said, on a confirmed profile, to stop it being read; one
the editor can use in no part is only said to be taken out. An
answered finding's row in the preferences says its value part by part in plain words, and, where it is something the
editor cannot use in any part, does not say "not used until you confirm": confirming changes nothing for it. (An answer about the captions that a cut would act on in part does say it.) If
the looks cannot be read when the page loads, the profile is shown without the section and the failure is
logged. The row's words for a kept value are the finding's own (a test holds every part and every value a look
can give to the same words in both places), and the editing techniques' row is headed "Editing techniques", not
by the section it is kept in.

What was seen is asked for only for the brand's own files that were read (`textPatternsLoad.ts` `lookKeys`), so a
page load asks for as many files as were studied, not for every post on record, and the video rows are read once.

Known limits of the findings: an answer can leave parts out but not change one, and a "no" is to the whole finding
only; which parts stand together is not worked out on the screen before the answer is sent (a set too few videos
share is refused by the server, with its sentence); findings by kind of video are counted and shown ("Patterns by kind of video"); nothing about how text moves, when it appears, cuts or transitions is in
a look; a captions row can have eighteen parts (the other kinds of text seventeen), which is long, and nothing
groups them yet; the names and the plain words were not
read by a customer; and none of it has met a real model's answer.

## Each kind of analysis by itself, and a look at videos already read (built and not switched on)

Noah, 2026-12-05: "Build a way to visually analyze videos that have already completed technical analysis. Do not
require the entire study to restart. Track analysis capabilities independently, including: Technical
measurements. Typography and captions. Visual composition. Editing techniques. Color and aesthetics. Audio.
Storytelling. A video that has completed one analysis should remain eligible for another analysis capability when
needed. Reuse existing measurements, fingerprints, cached observations and authorized media where available. Only
execute missing, outdated or explicitly requested analysis. Prevent duplicate paid calls and respect configurable
cost limits."

**State.** Everything here is tested with made-up stills and made-up answers (and, for the stills, the real
ffmpeg on small files the tests make). **No model has been called.** The one paid look Noah authorized was tried
once on 2026-12-05 and refused before any work, because the account behind the key had no credit; nothing was
billed and it was not tried again. So what a real answer looks like is still not known. All of it sits behind
`EDITING_DNA_LOOK`, which no server sets.

**Three more kinds of observation** (`lib/videoObservations/visual.ts`, `keys.ts` `LOOK_KINDS`). Beside
the text on screen, a look can now keep, each as its own row of the store with its own version:

- `composition`, frame by frame: how the subject is framed, what the subject is, the camera's angle, where the
  subject sits, and how many people are in the picture;
- `techniques`, frame by frame: the layout (full frame, split screen, picture in picture and so on), the graphics
  on the picture, what was done to the background, and an effect on the picture;
- `color`, for the video as a whole: up to five main colours, temperature, strength of colour, contrast,
  brightness, the grade, and whether the frames agree with one another.

Every value is one of a fixed list, a colour or a number; "cannot tell" is in every list. A description of a
frame that was not sent is left out, and the row notes that it was; a frame is kept once (its first
description); and an answer that is not in the shape asked for, or that describes none of the frames that were
sent, keeps nothing and is a failed try to be asked again, not a finished look. Nothing here says how the picture
moves: stills cannot show it.

**One call for every kind a video still needs** (`lib/videoObservations/look.ts` `lookAtVideo`). The frames are
the dear part of a look, so they are sent once and the model is asked about every open kind together. Each kind
is claimed before the call and written by itself afterwards, so one kind's answer failing its shape does not lose
the others, and the call's cost is split between the kinds in fixed shares that add up to exactly what was paid.
The estimate before the call uses each kind's share of the prompt and of the answer (`lookBudget`). On the
faster model, at the answer's ceiling:

| Frames | Text on screen only | All four kinds |
| --- | --- | --- |
| 6 | $0.047 | $0.073 |
| 12 | $0.061 | $0.087 |
| 16 (the most) | $0.071 | $0.097 |

These are ceilings worked out from token counts, not measured costs. The most one video may cost stays 10 cents
(`studyLook.ts` `STUDY_LOOK.maxUsdPerVideo`). A server can lower it with `EDITING_DNA_LOOK_MAX_USD`
(`lookMaxUsd`); the setting cannot raise it. Where all the open kinds together would go over the ceiling, the
kinds are taken in their own order (text on screen first) for as long as they fit, and the rest are left for
another time (`openKinds`). On the larger model at 16 frames not even the text alone fits, so nothing is asked.

**Where each kind of analysis stands for one video** (`lib/editingDna/capabilities.ts`). No new table: a
capability's state is worked out, when asked, from the video's own row (technical measurements) and the store's
rows for the video (the four looked kinds, and the transcript and storytelling: "Heard in a brand's videos",
below). The states: current, missing, outdated (done at an older version of the reader or of the kind's shape), in
progress, failed, gave up, not possible (there is no file SOCIA read), and not built (no capability is in it
today). Audio is whether speech and music are likely, from the video's own reading: not possible when the video
was not read or its file has no sound track; outdated when it was read by a reader older than version 4, which
listened to the sound and did not keep these; current when a reading by version 4 or later holds both; missing when
it holds one or neither. (A version 4 reading is outdated for its technical measurements, since version 5 also
looks for changes of text, and current for audio: what it holds about the sound is what a reading today holds.) Why is in the reading's notes, not in the state: among the reasons, the sound did not cover the
video, was longer than 300 seconds, was too short for the speech detector or could not be read, the video's
length is not known, the speech detector ran out of time, or a detector gave something outside what is recorded.
Some of these can never change for the same file, so "missing" is not a promise that a later reading has it. Nothing runs audio by itself; it
comes with a reading, and no reading is made again because the reader changed. The transcript and storytelling
stand on their own rows ("Heard in a brand's videos", below). `looksNeeded` gives the kinds to run: missing, outdated, or failed with its wait over.
Not the ones that are current, being done, given up on or not possible. Nothing shows these states to a customer
yet.

**A look at a video that was read without one** (`lib/editingDna/lookAgain.ts`, `readFile.ts` `stillsOfFile`,
`runJob.ts` `pickUpLooks`). A study reads each file once, and stills exist only while the file is held. So a
video read before the look was switched on, or whose look failed or was held back, had nothing a look could be
made from. The pass, after the job's runs:

1. goes through the brands whose study has ended, newest first, a page of 50 at a time and at most 10 pages a
   call, skipping a brand whose account is switched off;
2. takes the brand's videos that count for its patterns (each file once, read, not taken out) and, for each,
   the kinds it still needs;
3. loads the brand's media only if a video needs its file, fetches that file under the reader's own rules (the
   same addresses, no redirect, the same size limit), and takes nothing from it unless it is the very file that
   was read: its fingerprint must be the one on record;
4. takes only the stills the frame plan chooses from the measurements already on record. Nothing is measured
   again, and the study and its readings are not touched;
5. looks once, for every kind still needed, under every guard of the study's look: the setting, the day's
   ceiling for automatic jobs, the time left in the call, and the most one video may cost.

It looks at 3 videos of a brand in one call, so a brand of 20 videos takes about 7 calls. The file is on the
server only for the length of the step and its folder is removed whatever happens. What a look cost is added to
the day's total for automatic jobs; nothing is counted against a customer.

What is written when a file cannot be had: a failed try, at no cost, on each kind that was about to be asked,
so the file is not fetched again at every call. It waits like any failed try (six hours) and is given up on after
three. That is for a post the brand's media no longer lists, a file that could not be fetched, one that is no
longer the file that was read, and one that gave no still. Three things are not the file's and write nothing:
media that could not be loaded and an Instagram account that is not connected (the brand is left for another
call), and a fault of this server, such as no tool to read video or a fetch so slow that no still could be tried
(the pass stops for every brand).

Limits of this pass, as built:

- SOCIA holds an account's newest 50 posts. A video that was read and has since dropped out of them cannot be
  fetched again, so after three tries it is given up on, though the post still exists. For a brand that posts
  often, that will be most of its older videos, until SOCIA can fetch a post's file by the post itself;
- a kind that was given up on is not tried again, even for a video a person names (`only`): nothing resets the
  count of tries yet;
- nothing in the product calls it for a person yet; only the job does;
- only Instagram videos have a file that can be fetched again (the same as the study);
- past 500 studied brands a call stops looking for work, newest first.

## Heard in a brand's videos: transcripts and storytelling (built in part, not switched on)

The words said in a customer's own videos, and a model's reading of those words for how each video is told, on the
shared store of what is known about a video. Built: the shapes (below), and the pass that makes them, behind three
settings that are off on every server. Nothing has been transcribed or read for real. How what is on record is counted
and shown is in "Heard in a brand's videos: counted and shown", below.

**Two heard kinds** (`lib/videoObservations/keys.ts`). `LOOK_KINDS` are the four a look gives, unchanged;
`HEARD_KINDS` are `transcript` and `storytelling`; `OBSERVATION_KINDS` is both. A heard kind is held only under a
customer's own file (`mayHold`): the store refuses it under a public post's key in claim, read, note, finish and
fail, and `supabase/video-observations.sql` refuses such a row by itself (`video_observations_heard_owned`).
`noteTry` (`store.ts`) notes on the try that is still on record what it was made from, so a try abandoned after its
sound was sent leaves the recogniser's job behind for the next try to collect.

**A transcript** (`transcript.ts`, version 1): each word with its start and end in seconds and the recogniser's
confidence, the recogniser's name, the language it gave, how long the sound it heard was and how long the video is,
and where it came from (`transcribed`, or `editor_clip` for an editor clip of the same file). No speaker labels, no
second copy of the text. `transcriptFrom` keeps nothing, and the try fails, when the answer is not in the shape a
recogniser's answer comes in, a word has no text or ends before it starts, the words are not in the order they
were said, no length is given for the sound or the video, the sound heard is not the video's length (nor, when
given, the length of the sound sent) by the reader's own rule each way, a word ends after the video, or there are
more than 3,000 words. No words is a finished transcript that says no words were recognised, never that nobody
speaks.

**What is counted from it** (`speech.ts`, never stored): `segmentsOf` cuts the words into numbered segments at a
sentence's closing mark, a gap of 0.6 s or more, or 14 words. `speechFacts` counts the words, when the first starts
and the last ends, the spoken time (gaps under 0.3 s joined), its share of the video, words a minute of spoken time
(not given under 10 words or 3 s), and pauses (gaps of 0.7 s or more) a minute and the longest. These thresholds
are SOCIA's own. Each number is counted from the transcript, never measured. A recogniser writes down sung words
too, so the words are taken as said (`restsOnSpeech`) only with at least 10 of them and the reader's speech
detector judging speech likely.

**A reading of how it is told** (`story.ts`, version 1): the model is sent the numbered segments and answers in
segment numbers and fixed lists' words only (`vocab.ts`: `HOOK_ANGLES`, the eight hook kinds of the style schema
that say what a hook does; `STORY_ROLES`; `ASK_KINDS`, the schema's call to action kinds but none). An answer not
exactly in that shape is a failed try. `storyFrom` works out every time from the words' own times and keeps word
positions and seconds, never a segment number, a time the model gave, or free text. It drops, with a note, a hook
or part or call to action in a segment that was not sent, a part that ends before it begins or overlaps or comes
before the part before it, a hook ending after the first third of the video, and a call to action said with no
segment; an answer of which nothing can be placed is a failed try. A reading is a likelihood, never a measurement.

**Cost** (`cost.ts`): `estimateTranscript` at the recogniser's price ($0.21 an audio hour), `estimateText` at one
token for every 3 characters plus a few a segment, with the whole of the answer's ceiling. A reading counts its
text with `countedChars`: a character of plain Latin text as one, any other character (Japanese, Chinese, Korean,
Arabic, an accented letter, an emoji) at one token for each of its bytes in UTF-8, which a token is never shorter
than, so that part of the count cannot run low. The 3-character rule for plain Latin text is SOCIA's own generous
rule, not a documented bound.

**Where each stands** (`lib/editingDna/capabilities.ts`): the transcript is an eighth capability, not possible when
the video was not read, has no fingerprint or footage, has no sound track, is over 300 s, or its sound did not cover
the video (the reading keeps neither its silence nor its music); otherwise worked out from its rows as a look is.
Storytelling is worked out from its rows the same way, and is not possible when the transcript is, or, given what
the words rest on, when they are not taken as said. `heardNeeded` gives the transcript when it is missing,
outdated or failed with its wait over, and the storytelling the same way only once the transcript is current and
its words are taken as said. Only the pass below reads it.

**The settings** (read at the moment of use; any value but these is off; none is set on any server):

| Setting | Allows | Cost |
| --- | --- | --- |
| `EDITING_DNA_TRANSCRIPT=reuse` | copying a transcript an editor clip of the same file, of the same customer, already has; collecting and deleting a job already sent | none |
| `EDITING_DNA_TRANSCRIPT=1` | that, and paying the recogniser for the rest | $0.21 an audio hour; at most $0.02 a video by its estimate (`EDITING_DNA_TRANSCRIPT_MAX_USD` can only lower it) |
| `EDITING_DNA_STORY=1` | one model call a video, on its transcript | at most $0.02 a video by its estimate (`EDITING_DNA_STORY_MAX_USD` can only lower it) |

To stop spending, lower the transcript setting to `reuse`, not off: under `reuse` a job already sent is still collected
and its copy deleted, at no new cost. With the setting off nothing runs at all, so a job noted on a row stays noted
(and its copy at the recogniser stays) until `reuse` or `1` is set again.

A transcript of 60 s costs $0.0035 (300 s, the longest heard: $0.0175); a study of 60 one-minute videos, $0.21, at
worst $1.05. A reading at Sonnet-class prices is about 1,500 tokens in ($0.003) for a minute of speech; its answer is
given as much room as the two-cent ceiling then allows, up to 4,000 tokens (about 1,700 for a minute of speech),
because the model's thinking, which cannot be turned off on this model family, counts against the same limit. A
reading whose answer would get less than 1,000 tokens is not started: about four minutes or more of dense speech in
plain Latin letters, and much less in a script counted by its bytes (past about 1,000 to 1,200 Japanese or Chinese
characters at Sonnet-class prices, fewer when the recogniser gives one character a word).
At most $0.02 a reading by its estimate, usually much less. Every cost goes to the day's total for automatic jobs
(`addJobSpend`), never to a customer's monthly ceiling or credits.

**The pass** (`lib/editingDna/listenAgain.ts`, run by the job after the looks: `runJob.ts` `pickUpListens`, through the
same pages of brands). The job runs every two minutes, and also when a customer starts their brand's run
(`/api/editing-dna/run` kicks it): then the pass runs for every brand under the same guards, not only the customer's.
For a brand's videos that count, it runs what `heardNeeded` gives, the transcript first and then the reading, at
most 3 videos a brand a call; and, whatever a row's state, a job sent and not collected and a copy at the recogniser
not yet deleted. Before each step: the setting, the time left in the call (95 s for a transcript that may be paid
for), and the day's ceiling for automatic jobs (a total that cannot be read counts as reached). A brand switched off
is passed over; media that could not be loaded, or a fault of this server, writes nothing and stops the pass.

**A transcript** (`lib/videoObservations/listen.ts` `transcribeVideo`):

1. A transcript on record is given back.
2. A job an earlier try sent and did not collect is always followed to an end, whatever the row's count of tries
   (that count limits new sends, never the collecting of one already paid for), and under `reuse` too: it is asked
   about again every two hours at most, and given up on a day after it was sent (or after 18 tries in all), when it
   is deleted at the recogniser and noted as given up on.
3. A job that answered is never asked about again, and a refused answer is never sent again.
4. A new job is sent only when none is noted, or the one noted ended in the recogniser's error or was given up on,
   and only within the row's three tries (six hours apart).
5. An editor clip of the same file (`studio_clips.transcript`, by this customer and the fingerprint) is copied at no
   cost if its length covers the video; a job noted before stays on the row.
6. Paying: the estimate from the video's length; the sound, from the very file that was read (`readFile.ts`
   `soundOfFile`: the reader's addresses, no redirect, its size limit, the fingerprint checked before anything is
   taken; one channel, 16 kHz, 16-bit WAV; refused when it does not cover the video or the video is over 300 s); the
   estimate again from the sound's own length; the claim; the sound into the private bucket at
   `<owner>/dna/<fingerprint>.wav`, signed for 10 minutes; the estimate noted on the try and added to the day's total
   BEFORE the send; the send (20 s at most); the job's id noted at once (a note that fails is tried once more; if it
   still fails, SOCIA asks the recogniser to delete the job, up to three times in that try, and the try fails; if no
   delete works, the job is not known here, as in the limits below); the wait, at most 150 s, each ask
   15 s at most.
7. The answer is kept only if the length the recogniser reports is within one second of the sound sent (it reports
   whole seconds: AssemblyAI's `audio_duration` is an integer; to be confirmed against a first real answer) and the
   sound covers the video. The row gets the job's real cost once; the day's total gets what it is above the estimate
   (the total only adds, so an estimate above the real cost is not taken back: at most a second of audio).
8. Once a job's answer is final, kept or refused, or the job is given up on, the recogniser's copy is deleted
   (`DELETE /v2/transcript/{id}`, once a try, 15 s, no retry; a 404 counts as gone): after a kept transcript is on
   the row, never before; not after a wait that ran out (the job is collected later) nor the recogniser's error (it
   holds no transcript). Best effort: a delete that fails fails nothing and costs nothing; the row says
   `removed: "failed"`, the log says so with no content, and later calls ask again, three times in all, whatever the
   row's state. After three failures the copy stays at the recogniser.

The sound is removed from the bucket whatever happens.

**A reading** (`tell.ts` `tellStory`, the call in `askStory.ts`): only where the transcript has at least 10 words and
the reader judged speech likely; then the room for the answer and the estimate (above), the claim, and exactly one
call (`createOnce`, no retries, 30 s, effort low, model `ANTHROPIC_MODEL_DNA_STORY`, else the look's). The fixed
instructions go first and the transcript's numbered segments last. An answer cut off or not in the shape asked for is
a failed try, paid for, and nothing is asked again.

**Nothing paid twice**, as built: one row per video, kind and version, final once done; the claim before any paid call
(of two requests, one is sent); the job's id noted at once, and a job noted is collected, never sent again, whatever
the row's tries; a job that answered is never polled again; a job's real cost on the row once; a try waits well
under the 10 minutes after which it could be taken over; one customer's brands share a key, two customers never do.
What remains possible: the platform can stop the call between the recogniser accepting a send and its id being noted
(a window of one database write, or two failed writes of the job's id followed by three failed deletes), or a send
can time out after the recogniser accepted it. Such a job is not known
here: it is paid for (at most $0.0175, the 300 s maximum; its estimate is already on the day's total), its copy is
not deleted, and a later try may send the sound again. The app's AssemblyAI module sets nothing at submit time that
would let a job be found again, and the repository shows no way to list jobs, so this cannot be closed from here. A
send that throws is counted the same way; a try that dies before its job was noted leaves the sound in the bucket
until the next send of the same file overwrites and removes it. Where that try was the video's last, there is no
next send: once its claim is 10 minutes old (no call can still be working on it), the next pass over the brand with
the setting at `reuse` or `1` removes the file and closes the try at no cost (`soundLeft`). With the setting off no
pass runs, and the file stays until it is set again.

**What goes where**: the recogniser (AssemblyAI, already the editor's) gets a signed address of the WAV, whose path
holds the customer's id and the file's fingerprint, and the app's usual options (punctuation, language detection, no
speaker labels); never the Instagram address. The model (Anthropic) gets the fixed instructions and the transcript's
words in numbered segments: no times, nothing about the brand or the customer. The WAV is removed from the bucket
after every try, and the recogniser's copy of the transcript as in step 8, best effort. The transcript is kept under
the customer's own key while the file is in one of their profiles. Nothing heard, and no address of the sound, is
logged or written in an error.

**Before any setting is set**: run `supabase/video-observations.sql` (never run on any database a customer uses; it
makes the store and the constraint that keeps heard rows under a customer's own file); a line on the privacy page
naming AssemblyAI and Anthropic for this use; one real transcript checked against the whole-seconds rule above; and
Noah's word.

## Heard in a brand's videos: counted and shown

This section is the one account of how what was heard in a brand's own videos, and how they are told, is counted,
shown and answered (heard step 2b). Other files point here. Nothing in it runs until a transcript is on record,
which needs the settings above; nothing has been counted from a real transcript or reading, and none of the
thresholds was tuned on a real account.

**What is counted** (`lib/editingDna/toldPatterns.ts`, read by `toldPatternsLoad.ts` under the customer's own key
for each of the brand's own read files, at each kind's current version, as the text on screen is). The videos are
the brand's own that count (`patterns.ts` `measuredVideos`), each file once, of which those with a transcript on
record. Four findings, one at each place of `style.ts` `TOLD_LEAVES`:

| Place | Finding | Parts | From |
| --- | --- | --- | --- |
| `audio.heard` | Speech, as counted from this brand's transcripts | the share of the video with words said, words a minute, when the first word comes, pauses a minute (each a range) | the transcript |
| `hooks.found` | Openings, as found in this brand's videos | words said in the first 3 seconds, text on screen in the first 3 seconds, the spoken hook's angle, what the first frame is mainly of | the transcript, a reading of it, and what a look saw in still frames |
| `storytelling.found` | How videos are told, as read from this brand's transcripts | the roles of the parts in order (two in a row with one role count as one), the last part | a reading of the transcript |
| `cta.found` | Calls to action said or shown, as found in this brand's videos | said, on screen, what a said one asks for, the third it comes in | the transcript, a reading of it, and what a look saw in still frames |

**What counts as said.** A video counts for anything said (every number, words in the opening, the angle, the parts,
a call to action said) only where its transcript has at least 10 words and the reader's detector judged speech
likely in its sound (`speech.ts` `restsOnSpeech`). A recogniser writes down sung words as it does speech, so a video
with words and no likely speech counts for nothing said. No words recognised is never said as no speech: such a
video is simply not counted, and a note says how many were not. A reading counts only where it was made from the
transcript on record (the same version and number of words); a part of a reading the model marked as low confidence
is not counted, and "cannot tell" is never a value. No time or quote of the model's is kept or shown: every time
is worked out from the words' own times. Numbers are "counted from the transcript"; a reading is a model's reading
of the transcript; nothing here says "measured" or gives an accuracy figure.

**A sighting** (words or text in the opening, a call to action said or on screen) is seen or not seen. Not seen is
counted among the videos that tell the part and never among those that agree, so it is never a usual value and is
never kept. Text is not seen in the opening only where a frame within it was looked at and no text was kept there;
a call to action is not seen on screen only where the look kept none anywhere; not seen in still frames is not
absent from the video. The opening is the first 3 seconds, SOCIA's own choice.

**The count** is the rule every pattern has (`countRule.ts`): at least three videos tell a part, and a usual value
needs three in five of them; numbers by `countNear` (share within 0.15, first word within 0.5 s, pauses within 2 a
minute of the middle value; words a minute a quarter either side). The answer as a whole is counted by the one rule
a finding from what a look saw has: `seenFindings.ts` `choose` and `valueAt`, which `toldPatterns.ts` calls, with
the same confidence sentences (`SEEN_CONFIDENCE`). So the two cannot drift.

**Shown** on My editing style, under "Heard in this brand's videos", below the section of what a look saw, with the
same row (`EditingStyle.tsx` `SeenRow`) and a lead of its own (`words.ts` `toldLead`: how many videos have a
transcript, how many count for what is said, how many a model read, and what each part rests on). The section is
there only where at least one video that counts has a transcript (`profileView.ts` `told`); its notes are the
counting's own. The four findings are appended to the brand's findings from what a look saw
(`seenFindingsFrom`'s third argument; `SeenFinding.from` says what each was found in) and read with them
(`seenFindingsLoad.ts`: four more reads of the same store). They are for the brand as a whole only: nothing heard is
counted by kind of video, and an answer for a kind at one of the four places is refused.

**Answered** with yes or no, whole only: a finding's parts cannot be chosen (`seenChoice` refuses, and the row
offers no choice), because the value builder of what a look saw knows only a look's keys and one for these was not
needed to answer truly. A no is always to the whole finding. The four places are made and refused by exactly the
rules of the nine (`isSeenPath` reads `FOUND_LEAVES`): never written by hand, no three-way choice. An answer keeps
its count as evidence of kind `inferred`, with the source `decisions.ts` `HEARD_EVIDENCE_SOURCE` (for the speech and
the telling, the transcripts and a model's reading of them; for openings and calls to action, those and a look at
still frames).

**Level.** The editor has no operation for any of it (capability `as_told`), so every finding and every answer, for
every holder, is "Learned and saved, but not yet supported by the editor", and nothing says the editor uses it. What
a preference says at the four places, wanted or rejected, is taken out before a cut's knowledge is put together
(`conflicts.ts` `withoutSeen`, counted as inventory D64), so a cut's block, decisions, constraints and personalised cut are the same, byte for byte (the package's count of what was left out, D64, is the one thing that differs),
as without it (`seenLeaves.test.ts`).

**Not built**: counting by kind of video; choosing some parts; any use on a cut; showing a customer their own
transcript; the counts of how often speech and music are likely (`audioPatterns.ts`) on the screen; reuse of the
text on screen and composition already read for what a look saw (they are read again with the frames' times).

## Visual previews on My editing style (D3)

The one account of the drawings beside a finding or a preference. Shaping: `lib/editingDna/previews.ts`
(`previewsOf`, called by `profileView`; every sentence and aria-label is in `PREVIEW_SAYS` and travels inside the
preview, so the screen writes none). Drawing: `components/editingStyle/Previews.tsx`, `CaptionFrames.tsx`,
`captionSample.ts`, `previews.css`. No model call, no ffmpeg, no new table, no new read: everything comes from the
rows the page already loads.

- **What is drawn, and only this.** Three drawings, keyed `pattern:<path>`, `shots:<path>`, `seen:<path>`,
  `pref:<id>`; a key with nothing to draw is absent.
  - *Range bar*, under every brand-wide measured finding and under the customer's own stated brand-wide range: one
    mark for each measured video (the pattern's own videos, a file posted twice once), a tick where it agrees and an
    open circle where it differs, the agreeing range as a shaded band (a finding) or the customer's range as an
    outlined one (a preference), both ends labelled with real numbers: the lowest and highest of the measured values and the band's two ends. What the label says of the videos is their own lowest and highest. No bar under three measured videos, no mark
    for a video with no value, no band where no range could be stated.
  - *Shot rows*, inside "Why SOCIA says this" of the pace findings other than length: one row a video, each block a
    shot from the measured cut times (`pace.ts` `shotsOf`, the rule `paceOf` uses), every row on one scale of time (a video's row is as long as the video against the longest drawn on the page); a video's strip is held once in the page's data (`strips`), whichever findings list it. A video is not drawn, and says why, where
    its cuts were not all kept, its length is not known, the picture read runs past its length, or it has more
    than 150 shots.
  - *Caption sample*, beside "captions, as seen" and beside a preference that carries a caption choice: two frames,
    the editor's starting captions and the same sample words with what a rule sets. The right-hand frame is not
    mapped by hand: what is carried is `carriedFrom`'s (the one rule, "What a carried part never replaces"), decided
    by `resolveConflicts` and set by the real `personalizeEdl` on a fixed sample cut; the frames are drawn by the
    editor's own `CaptionPage`. Where nothing is carried there is no sample. Where what a rule sets is what the
    starting captions already have, or differs only in a highlight colour within the counting rule's distance of
    the starting one, nothing is drawn and a sentence says so.
- **What a drawing may say.** Bars and shot rows show what was measured in the brand's videos, at every support
  level, and never what a new cut will do. Only the caption sample shows what SOCIA would make, only from what is
  really carried, and its sentence says "sets" only for a preference a cut reads today.
- **Where none is drawn.** Under "By kind of video"; for a preference that is for some kinds of video or platforms, for one project, rejected, set aside or SOCIA's own note; for anything heard.
- **Reach.** Each bar and strip is an image with a text label built from the same numbers; the caption frames are
  hidden from a screen reader and their caption is their text; no focus stop is added; nothing moves.
- **Not built, and why.** Video covers or stills beside a finding: no cover is stored (a video row keeps only
  whether one was available), Instagram's cover links expire, and storing copies is new stored media and a privacy
  page change, which is the owner's decision. The brand's saved video style as the "before" picture: what a cut
  starts from depends on the cut, so no single "today" picture is true.

## A start without videos of the brand's own

The brief's test 17 ("uploaded references and chosen styles, kept apart from observed patterns"), as far as what
exists allows. `lib/editingDna/coldStart.ts` holds the rule and every sentence; `components/editingStyle/ColdStart.tsx`
draws it.

- **When.** Only where the last study ended having found no published video of the brand's own (its first step,
  retrieving, done with none: no account connected, or one with no posts), nothing is under way, and no video of the
  brand's own is listed from an earlier study. A brand never studied does not see it (a study is what finds out), and
  a brand with any video of its own never does; for those the page is drawn exactly as before
  (`components/editingStyle/ColdStart.test.ts` compares it with the page at the commit before this one).
- **A ready-made style.** The Video editor's own ready-made styles (`lib/studioClips/styleTemplates.ts`
  `STYLE_TEMPLATES`). Picking one saves, through the preferences route's existing `add`, one preference for each of
  its choices the schema has a place for: pace, captions, animation, transitions and look, by the one fixed
  translation of the editor's choices that the approved style sheet also goes through
  (`lib/editingKnowledge/directionStyle.ts`). Each is therefore a preference the customer added by hand: stated,
  theirs, made in My editing style, so it is staged until the profile is confirmed ("Staged until the profile is
  confirmed"), removable, with Phase 2's history, and refused where it would contradict or repeat one of the
  customer's own ("The customer's decisions"). Music mood, what leads and the style's written notes have no place
  in the schema; the screen names them as not saved before anything is saved. The requests are sent one at a time;
  one that is refused does not stop the others, and the sentence afterwards counts only those answered as saved and
  gives each refusal its own sentence. What the editor does with each is said beside it before it is saved, by the level a preference added
  by hand has at its place (`lib/editingDna/coldStartLevels.ts`, worked out on the server), and on its row once
  saved ("The four levels a customer is told"). Of the places these reach, only key words highlighted or not (`captions.highlight`,
  from "Clean lines" and "Bold key words") is one a rule sets on a cut (`lib/editingKnowledge/personalize.ts`).
- **References.** A reference is stored apart from the brand's own videos and never counted as its evidence ("Own
  videos, uploads and references are kept apart"). No route adds one and nothing stores an upload, so the screen
  lists the references the brand has and says that adding one from the page is not built yet. A reference given to
  the Video editor is used for that video and not kept (`components/studio/BriefPanel.tsx`). No finding is made from
  a reference.
- **Not built.** Adding a reference (a link or an upload: it needs a route, stored media and a privacy page change);
  a start for a brand never studied; reading a reference.

## Not built yet

Anything a model describes or interprets other than what a look at stills can keep (the text on screen, composition, techniques and colour, above: built, behind a setting that is off, never run on a real video); anything about speech or music beyond whether each is likely (transcripts and readings of how a video is told are built behind settings that are off, see "Heard in a brand's videos"; no named song, no level of one against the other, no measured share of either); transitions other than a cut and a dissolve (a wipe, a slide, a whip, a dissolve between two moving shots); patterns a customer can see in anything but length, pace, how the picture measures and
how loud the sound is (findings from what a look saw in on-screen text, composition, techniques and colour, and from what was heard, are built, saved when answered, and used by no cut but for three parts of an answer about the captions; the counting of how often speech and music are likely on its own is built and shown nowhere); a cut that names a kind of video in use (patterns, findings, answers by kind and the brief's "Kind of video" chooser exist, behind a setting that is off: "Patterns by kind of video"), the rest of the My editing
style screen (forms for anything other than a range's numbers or which parts of what a look saw are kept, previews beyond the three in "Visual previews on My editing style", adding a reference video: "A start without videos of the brand's own"), confirmed preferences setting
more of a cut than Phase 2's rules
already set, and anything that reads the feedback kept from hand edits ("remember this", a view of it, any
analysis of it). The acceptance tracker
(`ACCEPTANCE-TRACKER.md`) has the state of each of the brief's 28 tests.
