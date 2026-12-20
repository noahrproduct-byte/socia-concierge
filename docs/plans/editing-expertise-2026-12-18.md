# One editing expertise for every kind of video (2026-12-18)

Noah, 2026-12-18: "We have to generalize this skill for SOCIA that it knows exactly what to do for every type of video...
you can't fix every single video a user uploads."

## What was wrong
Only the cut step was told anything about the kind of video. The graphics, the animation designer and the check of the
finished video were not, so a joke, a recipe and an app demo were judged alike. Designs were made after the video had been
shown, so the check never saw them. Footage could not play over someone talking unless a person placed it.

## What was built (branch `editing-expertise`, switch `STUDIO_CRAFT`, unset = off)
- [x] One table of kinds (`lib/editingCraft/kinds.ts`): how to tell it, its job, story, cut, text, graphics, sound and what
      ruins it. Each entry names the library techniques and study Reels it rests on, or says it is SOCIA's judgement.
- [x] The cut model decides the kind and what the viewer stays for, first, in the same one call (`Edl.read`, the server's).
- [x] Graphics, designer (explore, pick, draw, review) and the finished-video check all work from that answer.
- [x] Designs are made and checked inside Make, before the video is checked and shown. "None" always wins and is free.
- [x] Footage over someone talking, on the words it goes with (`lib/studioClips/overSpeech.ts`).
- [x] Paid-for designs stay with their footage through corrections and "make it again". One that is not on the cut now is
      on the cut's shelf (`motionRun.shelf`, `lib/motionSpec/carry.ts`) with the footage it was drawn for, and the next
      make takes it back where it fits: after None, another frame shape, a correction taken back, or a late finish.
- [x] "Make it again" keeps a style somebody asked for; one SOCIA guessed gives way to the kind of video.
- [x] The steps after the model keep what it chose (`lib/editingCraft/silence.ts`, `lib/studioClips/pacing.ts`): a silence
      that shows something stays, a sped-up shot counts as long as it plays, speech is not cut off at ten seconds.
- [x] Trial on eight kinds of video with no paid calls (`lib/studioClips/evals/kinds.cases.ts`), three rounds. The last
      round's answers are kept (`kinds.answers.json`) and tested: what was asked for is what is cut.
- [x] Second independent review (2026-12-18) failed it on twelve findings. Fixed, each with a test that repeats what went
      wrong: paid designs are never lost to a dropped connection, a correction or a trim by hand; a design brought back
      gets its own close check, and a check that was cut off is not waited for; every outcome is said on the make screen;
      silences in somebody only talking go in every kind of video; a style typed on a remake wins; what the person said not
      to show is remembered (`Edl.hides`) until they ask to see it.
- [x] Third independent review (2026-12-18) failed it on eight findings. Fixed, each with a test that repeats what went
  wrong. What must not be seen, which silences matter and what is heard of each shot are now answers of the cut model
  (`read.hide`, `read.quiet`, a shot's `sound`), which read the request and saw the footage. A strict word check
  (`lib/editingCraft/unseen.ts`) covers the saves that call no model, and never hides something on an unclear sentence.
- [x] From four real videos run through our own steps: a shot no longer opens on one stray word of the sentence before
  (`lib/editingCraft/wholeLines.ts`), and a marked sound stays in a cut where somebody also talks.
- [x] What somebody has to know about the animations is said beside the finished video, not only in a closed list.
- [x] Fourth independent review (2026-12-18) failed it on thirteen findings. Fixed, each with a test: what is hidden is
  covered again in every version, and what they asked to see since is remembered (`shows`); a step in a process ("take
  out the bread") is never read as something to hide; SOCIA's own repairs use the same list; a screen says which
  animations it has shown, so a save never takes off one it never had; "every pause out" is heard however it is put, and
  so is its opposite; a shot marked silent stays silent; "Dr. Smith" is not the end of a sentence; the warning beside the
  video counts every animation taken off.
- [x] Seen in our own finished videos (2026-12-18): dead silence where no one speaks and there is no music (the place is
  now kept low, and the finished file is checked for a hole), and white captions lost on a white shirt (SOCIA looks at
  the picture behind them and gives them the dark edge, `captionLight.ts`).
- [x] Fifth independent review (2026-12-18) failed it on two high and seven medium findings, most from word rules reading
  what was typed. Fixed in c94bb314, each high and medium one with a test or a type-checked change: a model that already
  reads the person's words (the cut model, or the make screen's instruct step) answers what to hide, what to show again
  and whether every pause goes; the code only applies it. The word reader keeps one plain way of asking, for when no
  model answered. No extra model calls. How well the real model reads these requests is untested: it needs a paid run.
- [x] Sixth independent review (2026-12-18) failed c94bb314 (three high, three medium, three low; full suite there: 8,176
  passed, 1 skipped). Fixed: where a model answered, word rules add nothing; new words are read for a cut made like a
  reference too (one small extra call, only there and only when the words changed); the caption edge works on SOCIA's own
  default again; covers over footage that plays come first; animations left out are counted once.
- [x] Seventh independent review (2026-12-18) failed c41d4447 on three medium findings, none high (full suite there: 8,180
  passed, 1 skipped). Fixed: something asked back is hidden again when the new words ask for it, which the model now
  marks, so repeating the first request never does it; short and accented names ("my ID", "crème brûlée") are kept; two
  sounds in one take are no longer called a stutter; three small ones about animations.
- [x] Eighth independent review (2026-12-18) failed 7d209e64 on four medium findings, none high (full suite there: 8,183
  passed, 1 skipped). Fixed: a short piece of a take keeps its own sound; the caption edge looks where each caption is
  drawn; a wall of clips never shows what is hidden; a theme's re-cut never lays covered footage over the speech. Three
  small ones too: "again my notebook", a removed animation said twice, hiding words lost after a failed save.
- [x] Ninth independent review (2026-12-18) failed 0e0d62c3 on three medium findings, none high (full suite there: passed,
  16 files on a second run after the computer was overloaded). Fixed: one rule now keeps what is hidden out of everything
  drawn over the covers, whoever laid it and on one-clip cuts too; a word is never lost under a silent part of its take.
  Known, small: a pause brought back for a very short piece can bring back a repeated line its note says was taken out.
- [x] Full suite on 9472c35e: passed, 8 files on a second run after the computer was overloaded. Tenth independent review
  (2026-12-18) failed it on two medium findings, none high, both words lost when a shot was moved. Fixed as one rule: where
  the kind was read, no repair may take out a word that is heard (cutCheck.ts losesWords), held by a test on 3,000 made-up
  cuts (180,000 more tried once). With the switch off, 60,000 made-up cuts came out the same as on main.
- [x] Full suite on f5707ddb: 8,195 passed, 1 skipped. Eleventh independent review (2026-12-18) failed it: with the switch
  off a clause was missing from one note in rare cuts (the comparison above looked at the repairs, not the whole edit), the
  last word of a clip could go with its short shot, and an overlap that was worked out was not used. Fixed. A wider check of
  whole edits then found more, also fixed: a sentence across two shots of a take lost its edge word, a shot could be
  trimmed so short that it was dropped, and a take that went back to its start was shown twice.
  On 20,000 made-up edits with the switch off, the cut, its notes and a change made afterwards are the same as on main. With
  it on, none comes out empty or with a stutter left, and 19 one-word lines are lost where main loses 383 (the speech step
  trims a lone word before a long pause; main can keep it where the shot started earlier).
- [x] Full suite on be1d3ec0: 8,201 passed, 1 skipped. Twelfth independent review failed it on one medium finding: saving moved
  one side of the point where two parts of a take meet, so a word could be said twice. Fixed where every save goes through
  (edl.ts validateEdl, by the checker's own rule for a jump, now in teach.ts), with a wrong sound note after a theme re-cut. The wide check now also saves, saves again, changes and
  re-cuts in a theme: no stutter and no word said twice at any of those steps in 20,000 made-up edits (main leaves 697
  stutters), and the same as on main at every step with the switch off.
- [x] Full suite on 534daa52: 8,204 passed, 1 skipped.
- [x] Thirteenth independent review failed 534daa52 on one high finding: a re-cut in a theme joined a silent part of a take to
  a heard one, so a spoken line went silent (or a silent one was heard). Fixed with a rule for the whole re-cut
  (themes/autoEdit.ts): a step that would take out a heard word is not taken, the opening line is one that is heard, and it is
  not said again later. Saving now also looks at every shot of a take, not only the neighbours. The wide check now follows
  every word from made to saved, saved twice, changed and re-cut.
- [x] Full suite on 7b4793f0: 8,207 passed, 1 skipped.
- [x] Fourteenth independent review failed 7b4793f0 on one medium finding: a shot that ran on to finish its sentence could say what
  another shot says. Fixed (heardWords.ts counts a voice carried over the next shot as heard), with three it found that main has
  too: a cutaway in the middle of a sentence, a save that trimmed a word to fit a length, and "Opens on" for a line that was not moved.
- [x] Full suite on 31139539: 8,210 passed, 1 skipped; types and lint clean.
- [x] Merged 2026-12-20 as PR #632 on Noah's word, switch unset, while the fifteenth review was running.
- [x] Fifteenth independent review failed 31139539 on two medium findings, both only with the switch on. Starting a later shot
  sooner took out words a voice carried over the shot between them; and in Autopilot's videos footage over the talking stayed at
  its old time when the shots were put in the plan's order. Fixed on branch `craft-followups`, with a voice carried over a shot that
  is gone, a voice a theme or a save cut short, and the caption edge looking under the opening wall of clips. A check aimed at
  cutaways in the middle of a sentence (24,000 made-up cuts) found the theme case.
- [x] Full suite on 1fa0dab2: 8,260 passed, 1 skipped, 1 failed on time (2.5 s against 1.5 s, with two other test runs on the same
  Mac); that file passed whole when run again. Types and lint clean.
- [x] Sixteenth independent review failed 1fa0dab2 on one medium finding: the check could itself take out the shot a voice ran on
  over, and the rest of the sentence was never heard while the notes said it was. Autopilot's new order did the same (already so
  before this work). Fixed with one last rule instead of one more case (`settleVoices`): whatever moved around it, a voice that
  runs on stops before words another shot says, plays over the next shot only where that is quiet and long enough, and otherwise
  its own picture runs on. Notes about it come from the finished cut. On 12,000 made-up cuts that cut away mid-sentence: untrue
  notes 495 to 0, and in about 7,300 new orders a lost word 2,277 to 0 and two voices at once 1,744 to 0.
- [x] Full suite on 18dab4a4: 8,266 passed, 1 skipped, none failed. Types and lint clean on the changed files.
- [x] Seventeenth independent review failed 18dab4a4 on one medium finding, older than this work: a voice over a sped-up shot was
  measured by that shot's footage, not its time on screen, so it was cut short while the note said the sentence was finished.
  Fixed by asking the player's own frame count everywhere (`roomOver`), and a voice never runs on from a shot that is itself sped
  up. Also fixed from its low findings: a saved cut's notes drop a line about a voice that no longer runs on (`voiceNotes`), the
  closing ask still comes up to the end when Autopilot's last shot runs on (`askAtEnd`), and tests for Autopilot's own last step.
  On made-up cuts with sped-up cutaways: voices cut short 458 to 0 of about 16,000, untrue notes 216 to 0 of 12,000.
- [x] Full suite on 1ec86e09: 8,269 passed, 1 skipped, none failed. Types and lint clean.
- [x] Eighteenth independent review failed 1ec86e09 on two medium findings, both in Autopilot's process videos that open on a short
  look at the result: a note about a voice over the next shot where only a sliver of silence was left of it, and the closing ask
  further from the end than before. In about 24,000 made-up cuts through Autopilot's own last step it found no heard word lost.
  Fixed: a carried voice with nothing said in it goes, a note that a sentence is finished needs the sentence to end there
  (`carriedSo`), the ask keeps the gap it had in the cut before the tease (`askAtEnd`), and a shot moved to the end takes its
  carried voice with it. On the reviewer's own script: untrue notes 0 of about 11,000, teased videos whose ask ends over 0.6 s
  early 1,439 of 1,439 to 5 of 1,424.
- [x] Full suite on 783024f5: 8,270 passed, 1 skipped, none failed. Types and lint clean. Switch off: 0 of 19,998 made-up edits
  differ from the version before this work.
- [x] Nineteenth independent review failed 783024f5 on one medium finding of this work: in Autopilot's new order a quiet part and a
  spoken part of one take became one shot at the quiet part's level (6 of about 6,700 made-up talk cuts). Two parts at different
  levels now meet, each at its own (`meetAtLevels`), and one too short to stand alone is joined at the louder level
  (`atLouder`): 0 of 8,997. Also fixed, older than this work: an edit or a theme took the closing sentence of a video that opens
  on a short look at the result for a repeat of that look (907 of 1,264 made-up edits, now 9 of 736, each with every word still
  heard). What the opening is stays written on the shot (`tease`). And a shot that runs on to the end of its sentence no longer
  keeps the voice it had carried past it.
- [x] QA on ae263aa7, before those fixes: eight small videos with beeps for words, rendered with the real composition and
  measured. Every beep heard once, no two voices at once, the closing ask up to within 0.4 s of the end.
- [x] Full suite on 66d95f0c: 8,285 passed, 1 skipped, none failed; types clean. QA re-check of 66d95f0c, rendered and measured: a
  spoken part after a quiet one of the same take plays at the same level as unreordered (0.565 against 0.566), the room before
  it stays down, the picture runs through; every word of the closing shot is heard after a typed trim and after a theme; the
  earlier cases are unchanged to the frame; with the switch off, saves match af28fe62. Its one note, a single-shot cut still
  marked as opening on a look ahead, is fixed: a save keeps the mark only while a later shot shows that moment.
- [x] Twentieth independent review passed 66d95f0c: no High or Medium finding from this work; a heard word turned down at a join
  went from 2,500 to 2,900 per step on main to 0 in 12,000 made-up cuts. Its one Medium, older than this work, is fixed: a theme
  joined a stretch sped up for a reason to the words right after it, so they played fast (`joinContiguous` now keeps parts with
  their own reasons or speeds apart, and joins at the louder level with the voice of both). So is an older bug that change made
  easier to reach: two silent parts of one take, one for its action sound, joined into one shot that was heard. On the
  reviewer's harshest made-up cuts: words lost in that join 43 to 0, silent lines heard after a theme 42 to 30, in the repairs
  63 to 10.
- [x] Targeted re-check of ba7246f3 to f52ceea3 passed: no count worse than on 66d95f0c in 6,000 and 8,000 made-up cuts with
  beat sync, reasons, punch-ins, transitions, carried voices, sounds and speeds; words lost in the theme join 50 to 0; the
  look-ahead mark kept and dropped where it should be through 15 person edits, saves and themes, with shots and heard words
  unchanged. The silent lines still heard are the known case below.
- [x] Full suite on f52ceea3: 8,286 passed, 1 skipped, none failed; production build passes.
- [ ] Noah looks at the follow-up PR and decides whether to merge it (switch stays off either way).
- [ ] Noah sees finished videos of several kinds and says whether they are better. Nothing is merged or called better before.

## Cost
No extra call for the cut, the graphics step or the check: longer prompts only. The designs that used to run when a video
was first opened in the editor now run for every video made, so they are also paid for on videos nobody opens.
`STUDIO_CRAFT=accounts` with `STUDIO_CRAFT_ACCOUNTS` turns it on for one account first.

## Not covered
- Black and white per shot, and other looks a kind might want, are not something the cut can ask for yet.
- The check can see footage laid over the talking but cannot take it off by itself.
- "Use every clip" is the owner's rule and stays. A spare clip now goes before the ending or over the talking, never after it.
  One exception, for Noah to decide: in a joke a spare clip is left out, and the notes name it, since anything added plays
  between the set-up and the laugh.
- Where the cut asked for already shows the same seconds twice, a word at the edge can still be said twice when the cut is made
  (about 2 in 1,000 made-up cuts that overlap far more than real ones). A repair of a jump can do it too (1 in 16,000).
- Footage tied to words goes back on them when SOCIA makes the cut. After a person's own edit it stays at its time.
- A theme that lays a silent shot over the talking can let the sentence before it run on into words that shot had silent, and its
  note about dead air gives what was trimmed, not the new length. Both are as on main.
- A theme can still cut short a voice carried over the next shot where it takes that shot out of the cut (about 1 in 2,600
  theme changes on made-up cuts that all cut away mid-sentence).
- A design kept from the last version is not looked at again when new footage over the talking falls under it.
- A shot chosen to be silent can, rarely, be heard where it was taken out as a repeat or shortened and a sentence beside it then
  runs on into it (about 1 in 270 made-up cuts; more often before this work).
- Autopilot's new order can take a video past its target length where a sentence is kept whole (32 of about 4,000 shuffled made-up
  cuts, at worst 6.4 s over): a whole sentence comes before the length.
- In Autopilot's new order, two parts of one take that end up side by side stay two shots where one has a speed chosen for a
  reason, so the picture can skip there (fewer than before this work).
- A person's own hand edit in the editor is saved as they made it: taking out the shot under a carried voice can leave two voices
  at once, and they are not told (as before this work).
- A theme that opens on a line from the closing shot moves that line to the front; every word is still heard.
- The note about the joins SOCIA chose can name a dissolve that a later step made a hard cut (as before this work).
- The look-ahead mark goes with its shot: swapped to another clip by hand, or joined to the payoff by a theme, a later repeat of
  that shot is not reported. Every word is still heard.
- A speed the person sets by hand, with no reason SOCIA can read, can still be joined to the words beside it by the repairs, so
  they play at that speed (fewer than before this work; SOCIA's own cuts drop a speed that has no reason).
- A person's volume above 100% on a shot for its action sound is set back to 100% when it is joined (as before this work).
- Two saves in the same moment can still overwrite each other, as before this work.
- A video made with the switch on keeps its kind, its put-aside designs and what it hides if the switch is turned off again.
- The trial uses written descriptions of footage. It shows decisions, not how the finished video looks.
