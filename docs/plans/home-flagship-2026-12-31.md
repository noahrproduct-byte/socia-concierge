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
