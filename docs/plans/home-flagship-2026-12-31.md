# Homepage: flagship features first (Noah's brief, 2026-12-31)

Branch `home-flagship`, worktree `.claude/worktrees/home-flagship`, cut from main 3ae038de. Not merged, not deployed.
Usage when started: 8% of the week, ceiling 18%. No paid AI, no paid services.

## The problem
The live page leads with "Know what to post next", then an explorer that gives ten features equal weight, then about
twelve more sections. The Manager, video editor and clipper are not the first things seen, least of all on a phone.

## Rules from Noah
- Less text, more demonstration. One idea per section: short headline, one sentence, one visual.
- Phone first: one message per screen, no sideways scroll, no tiny screenshots, no long sections.
- Flagship first, supporting features after. Verify each capability before advertising it. Real screens and outputs.
- Keep pricing, signup and sign-in as they are. Desktop and phone screenshots. No merge or deploy without his word.
- `docs/design/anti-slop-standard.md` is the gate. No em dashes in copy. Never raise the slop baseline.

## Sections, in order
1. Hero. "Your entire AI social media team. In one place." One short sentence. Start for free, See SOCIA in action.
2. The demonstration directly under it, visible at the bottom of the first phone screen.
3. SOCIA Manager. "Meet your AI social media manager." One real-shaped exchange that ends in a plan.
4. AI Video Editor. "Turn footage into professional content." Raw clips, then the finished video, which is the centrepiece.
5. AI Clipper. "One video. Multiple clips." One long bar, marked moments, vertical clips under it.
6. Content and trends in one section. "Know what makes your content work." / "Know what's working in your niche."
7. Planner. "Always know what to post next." One week, one opened shot list, one teammate.
8. How it connects: research, plan, make, publish, learn. One compact strip (Noah's eight steps, grouped).
9. Supporting features: a compact list, no demos.
10. Pricing (unchanged component and numbers), FAQ, final Start for free.
Removed from the homepage: the ten-part explorer, Problem, Evidence, Orbit, Today window, Steps, Engine, Transform,
Results, assistants. The unused ones and their styles are deleted; FeatureExplorer stays, the /features pages use its previews.

## Honesty decisions
- lib/marketing/features.ts is the source for status: Guided creation, AI animations, Autopilot and live stream clips are
  beta; Editing DNA is coming soon and is not advertised.
- "Viral" is not promised: the clipper finds strong moments.
- Finished video: Noah's own four pizza clips, cut by hand and rendered with SOCIA's own video composition. Labelled as an
  example. Noah must agree to its public use. Not used: files in his Downloads (another brand, or origin not provable).
- All example screens are labelled "Example", as on the current page.

- The example Reel says on the page that its cuts were made by hand.
- The Manager's sphere and dark room are not used: exception 18.1 keeps them on /manager, and only Noah can widen it.
- Phones show each plan's price, two main limits and a link to the rest, because five full lists made a very long section
  and the brief asks for one clear message per screen. Prices, plans and links are unchanged.

## Steps
- [x] Verify each claim in code (Manager actions, clipper, rater, trends, planner assignments)
- [x] Render the example video and its raw clips
- [x] Build sections, phone first
- [x] Tests: type check, lint, lib/antiSlop.test.ts, lib/designBudget.test.ts, features tests
- [x] Browser: 375, 768, desktop; light and dark if the page has both; keyboard; reduced motion; signed out and in
- [x] Journey: hero button to signup, pricing buttons, sign in
- [ ] Sentinel and qa, screenshots to Noah, pull request only on his word

## Picked up by a second session, 2026-12-31 (later)
- 5759f2ad: the Manager example's results and goal answers filled out; the editor section shows "4 clips, 1:09 of
  footage", an arrow, and the Reel at 0:10 (15 + 4 + 15 + 35 s of clips; the file runs 10.4 s).
- qa PASS at 5759f2ad (types, lint, guard tests, build, links, media). Sentinel FAIL. Second failed review, so the
  task is Blocked for Noah (board row HF1). Nothing below is done until he says so.

### Fixes for a third round
Must-fix
- [x] Manager "What's working?": compare post formats the way the product does (lib/intel/overview.ts `whatWorks`,
      lib/manager/overview.ts `working`): "Reels get 1.8x your median views on Instagram (14 posts)", with the post
      count on every row, and colour rows above 1x apart from rows below it.
- [x] Rating card: no bare scores. Replace Hook 58, Pacing 81, Visual interest 88 with the rater's written notes per
      category (the categories are real: lib/studio.ts `CATEGORY_INFO`), or give /features/video-rater the method,
      inputs and a sample. The first is smaller.
Should-fix
- [x] Hero: "Edited: 4 clips into 1 Reel" sits beside a Reel cut by hand. Best fix is one real make through SOCIA from
      the same four clips (3 credits, Noah's word), then the caveat goes. Otherwise drop the row's claim.
      NOT DONE, and no make was run: Noah dropped the pizza clips (next section), and the make screen priced it at
      54 credits (51 to watch four new clips, 3 to make), not 3. Settled: the row is gone from the page.
- [x] Name both audiences once (standard section 11): creators and businesses.
- [x] "Ask it anything, and it gets to work" narrows to what the Manager does: plans, results, changes of direction.
Nits
- [x] "3 rising ideas" in the hero, two shown in the research card.
- [x] "You can film them all in one morning" against a Planner that shows Monday already posted.

Third round, 2026-12-31 (afternoon): the ticked items are in one commit, with the pizza wording kept for the footage
swap to replace. Types, lint and the guard tests (29) pass; seen in the browser at 320, 375 and 1280. Sentinel and qa
have NOT run on it: they run once, on the page with the new footage.

## Footage change (Noah, 2026-12-31)

Noah does not want the pizza clips on the homepage. He chose "the messy take" instead: one person
talking to their phone with the mistakes left in, then the same take as a finished Reel. Clips of a
normal workday support the editor section.

Later the same day Noah said "generate them yourself", so nobody films. One example business, a flower shop.
- [x] Five clips made with AI (Higgsfield, 217 of his prepaid credits): a 15 s talking take with a false start, and
      four 4 s clips of the work. The people are not real; the page says the footage is made with AI, twice.
- [x] The Reel (10.4 s) was cut by hand and rendered with SOCIA's own composition, and the page says so. The hero rows
      say what SOCIA does (Researches, Plans, Edits, Learns), so none claims it made this Reel.
- [x] The struck-out line shows what the editor leaves out: false starts by instruction (lib/studioClips/analysis.ts), fillers and
      dead air by lib/studioClips/speech.ts.
- [x] Pizza files deleted; Manager, research, rating and Planner examples moved to the flower shop.
- [x] Hero buttons wrap at 320 px. Left over there: the launch offer ticket (already on main) is 4 px too wide.
- [ ] Optional: a real SOCIA make from these clips (paid, quote Noah first), then the "by hand" notes can go.
- [ ] Sentinel and qa on the final page, then the pull request

## Many kinds of people (Noah, 2026-12-31, evening)

Noah: "Just show a variety of things, like a restaurant, a barber, a content creator, an influencer."

- [x] The first screen shows five example Reels, each named: florist, restaurant, barber, creator, influencer. (Later replaced: one plays large, see the end.) (components/home/ReelWall.tsx).
- [x] Each section is a different person: Manager a restaurant, editor the florist's messy take, research a barber, rating a
      creator, Planner an influencer. The Clipper keeps the podcast picture.
- [x] Four new 4 s clips made with AI (112 Higgsfield credits of the 198 left), rendered through SOCIA's own composition. Every
      section that shows an AI-made person says so, and the first screen says they are not customers.
- [x] From the review of 9e021b0b: the research card has the product's line (whose, platform, views, multiple); the Planner uses its
      own states ("Needs footage", "Film by Thu"); Clipper marks are under a minute long; the share card has the new promise.
- [ ] One sentinel and one qa run on this commit, then the pull request.

## After the review of c005dc4f (2026-12-31, night)

Sentinel passed it, qa failed two points. Fixed, waiting for one targeted recheck:
- [x] A video that can't load says "This video didn't load." and its button goes; stills that can't load leave no broken icon.
- [x] The first screen plays one Reel large and the others are pictures you tap. This replaces the five-at-once wall: names fit at
      every width, the words can be read, no text covers a face (the barber's words wait for the last shot), and only the first hero video loads until a visitor taps a person.
- [x] The research card uses two new pictures (2 Higgsfield credits), not the hero barber's own footage.
- [x] The launch ticket fits at 320 px, from this page's CSS only.
- [x] Copy: the bookshelf, "Maya films the whole video", the barber's line. A paused editor video stays paused.
- Stays: the Clipper's three clips are crops of one still, and the florist's bouquet changes between shots; both sections say
  the footage is an example or made with AI.
- [x] Second recheck (455f218d): sentinel and qa passed the gate; six small points fixed. The caption is true of all five Reels; with
      reduced motion or data saving every Reel, hero and editor, plays only when asked and stops at its end; the others follow by themselves only after
      a tap; failures and swaps are announced, and focus is kept.
- [x] Hero video weight (standard section 9, P1), the reason it stays: the first screen's job is to show a finished video, so it plays
      one. The florist Reel was re-encoded from 720 to 540 wide (1.67 MB to 1.00 MB). It sits in a box at most 300 px wide, so 540 is what a sharp
      phone screen needs. Nothing plays by itself with reduced motion or data saving, and the other Reels (0.3 to 0.7 MB each) load only after a tap.
