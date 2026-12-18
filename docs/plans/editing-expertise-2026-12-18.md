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
- [x] Paid-for designs stay with their footage through corrections and "make it again" (`lib/motionSpec/carry.ts`).
- [ ] Trial on eight kinds of video, guide off against on, with no paid calls (`lib/studioClips/evals/kinds.cases.ts`).
- [ ] Independent review and test pass.
- [ ] Noah sees finished videos of several kinds and says whether they are better. Nothing is merged or called better before.

## Cost
No extra call for the cut, the graphics step or the check: longer prompts only. The designs that used to run when a video
was first opened in the editor now run for every video made, so they are also paid for on videos nobody opens.
`STUDIO_CRAFT=accounts` with `STUDIO_CRAFT_ACCOUNTS` turns it on for one account first.

## Not covered
- Black and white per shot, and other looks a kind might want, are not something the cut can ask for yet.
- The check can see footage laid over the talking but cannot take it off by itself.
- The trial uses written descriptions of footage. It shows decisions, not how the finished video looks.
