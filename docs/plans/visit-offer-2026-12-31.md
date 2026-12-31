# First-visit offer: 50% off for five minutes (Noah's brief, 2026-12-31)

Branch `visit-offer`, worktree `.claude/worktrees/visit-offer`, cut from main 3ae038de. Not merged, not deployed.
Usage when started: 9% of the week, ceiling 18%. No paid AI. No change in Stripe without Noah's word.

## What Noah asked for
"Instead of the 50% off right now, as soon as the person enters the homepage, they should automatically get an
offer: get 50% off if you join in the next 5 minutes. And let's just change the original prices back."

So: the site shows the standard prices ($39.99, $69.99, $99.99, $159.99). A new visitor gets a personal 50% offer
with a five-minute clock from the moment they arrive.

## What exists today (lib/launch.ts, components/pricing/Launch.tsx)
- A dated launch offer: every paid plan at half price until January 20, 2027, and whoever joins keeps that price
  while subscribed. The page states that end date as a term, on the homepage, /pricing and onboarding.
- Both prices exist in Stripe on each monthly product. Checkout (app/api/billing/checkout/route.ts) charges the
  price that matches `priceNowCents()`. A subscription keeps the price it started on.
- No other discount stacks on the launch price. After it: promotion codes, and the waitlist's first-100 coupon
  (lib/waitlist/discount.ts).
- The file records that November's launch ended before the date its page showed, and promises this one will not.

## Two things that must hold
1. **The clock is real.** anti-slop-standard P0 bans "countdowns ... limited-time banners that never end". A clock
   that restarts on refresh or on the next visit is that. So the window is started once per visitor, stored in a
   cookie the server signs, checked by the server at sign-up and at checkout, and when it runs out that visitor
   sees and pays the standard price. The terms are stated beside it.
2. **The published date.** The live page says "Join by January 20, 2027". Replacing that offer before the 21st
   withdraws a stated term for anyone who read it and comes back. That happened once (November). Noah decides.

## Decisions Noah owes (asked 2026-12-31)
- [ ] Start: January 21, 2027 (when the published offer ends as stated), or as soon as this merges.
- [ ] What "join in 5 minutes" means: create an account in time (then how long to subscribe), or pay in time.
- [ ] How long the 50% lasts: while subscribed, a fixed number of months, or the first month.
- [ ] After a visitor's five minutes: gone for good, or offered again after a set time.

## Build, once decided
- [ ] `lib/visitOffer.ts` (pure): window length, state from a start time and now, terms text. Tests.
- [ ] Signed cookie set on the first public page view (middleware or a small route); never reset while it exists.
- [ ] Sign-up records "joined inside the window" on the profile (server checks the signed cookie). SQL file if a
      column is needed; Noah runs it.
- [ ] Checkout: the half price only for an account that qualified and is still inside its time to subscribe;
      otherwise the standard price. Existing members keep their price. Waitlist coupon and trial rules restated.
- [ ] Homepage, /pricing, onboarding: standard prices by default; the offer with its clock and terms only while the
      visitor's window is open. Reduced motion: the clock still counts, nothing else moves. Screen readers: the time
      left is not announced every second.
- [ ] lib/billingCheck.ts still verifies both Stripe prices exist.
- [ ] Tests, browser checks (signed out and in, phone and desktop, light and dark, keyboard), sentinel, qa.
- [ ] Pull request only on Noah's word. Nothing in Stripe is created or changed by this branch.
