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

## Noah's decisions (2026-12-31, answered in the session)
- Start: **as soon as it merges.** He was told this ends the published "join by January 20" offer early.
- Joining: **create an account inside the five minutes, then 24 hours to subscribe** at the offer.
- Discount: **50% off the first 3 months**, then the standard price.
- After the five minutes: **gone for good** for that visitor.
- He added "also make the wait trial 3 days for when they have to pay". Not clear whether that is the Growth free
  trial (7 days today, lib/trial.ts) or the 24 hours above. **Asked; not built. Do not change lib/trial.ts.**

## Design
**Money.** One Stripe coupon made by Noah in the Stripe Dashboard: 50% off, duration "repeating", 3 months. Its id
goes in the env var `VISIT_OFFER_COUPON_ID` (Vercel, by Noah). Checkout puts it on the plan's standard monthly
price. Until the id is set and Stripe confirms the coupon is exactly that, the offer is shown to nobody and
everyone pays the standard price: nothing is promised that checkout can't give. This branch creates nothing in
Stripe. 50% of $39.99, $69.99, $99.99, $159.99 rounds to $19.99, $34.99, $49.99, $79.99 under round-to-nearest;
Noah confirms the figure on the first test checkout.

**The launch offer ends** when this is live: `LAUNCH_ENDS_AT` moves to a past moment, so `launchOn()` is false.
Members on a launch price keep it (Stripe keeps a subscription's price; `isLaunchPrice` unchanged). Every text that
states January 20 or 21, 2027 as a current term is corrected.

**The visitor's window.** Cookie `socia_offer` = `v1.<startMs>.<hmac>`, httpOnly, SameSite=Lax, Secure in
production, 400 days, signed like lib/studioClips/refToken.ts (key from SUPABASE_SERVICE_ROLE_KEY, message
`visit-offer:<startMs>`). `POST /api/offer` sets it on the first call and never restarts a valid one; a cookie that
fails its signature is replaced (no better than clearing cookies). The window is 5 minutes from `startMs`.

**The claim.** An account qualifies when its auth `created_at` is inside the window (plus 60 seconds for the form
to send). The claim is stored by the server as a `product_events` row (`visit_offer_claimed`, props `{ started_at,
until }`, `until` = account creation + 24 hours); the browser can't insert there. It is written the first time
`/api/offer` or checkout sees the qualifying account with its cookie, and read back without the cookie afterwards,
so a second device works. An account created outside a window never qualifies.

**Checkout** (monthly only, first subscription only: same history test as the trial). Valid, unexpired claim and a
ready coupon: `discounts: [{ coupon }]` on the standard price, no code box, metadata `visit_offer`. Claim valid but
coupon not ready: refuse, charge nothing, say so. The claim wins over the waitlist first-100 code (Checkout takes
one discount; the on-screen promise is kept; their personal code stays unused for later). The Growth trial still
applies as today.

**Screens.** Standard prices everywhere by default. While a visitor's window is open: the offer, the time left and
the terms on the homepage and /pricing, and each paid plan's card shows the standard price crossed out, the half
price "for your first 3 months", then the standard price. Signed in with a claim: "choose a plan by <time>" on
/pricing, onboarding's plan step and Settings billing. After either runs out: nothing, standard prices.
The time is plain text that updates each second: no flashing, no colour change near the end, not announced every
second to screen readers. Terms beside it, always: "Create your free account before the time runs out, then choose
a paid monthly plan within 24 hours. 50% off your first 3 months, then the standard price. One offer per visitor.
When the time runs out, it does not come back."
`components/pricing/Launch.tsx` keeps its four export names (the `home-flagship` branch imports them) and renders
the new offer, so neither homepage file needs more than it has.

## Build
- [ ] `lib/visitOffer.ts` (pure, client-safe) and tests: lengths, window state, qualifying, claim end, offer price
- [ ] `lib/visitOfferServer.ts`: cookie sign and verify, coupon id and readiness (cached a few minutes), claim read
      and write through the service client; tests for sign, verify, tamper
- [ ] `app/api/offer/route.ts` (POST, no-store): off | open | over | claimed | expired, with the times and the
      server's clock
- [ ] Checkout uses the claim; the decision is one pure function with tests
- [ ] `lib/launch.ts` end moved to the past; texts and tests that state the old dates corrected
- [ ] `lib/billingCheck.ts`: a line for the coupon (missing, wrong percent, wrong duration)
- [ ] Offer components; homepage, /pricing, onboarding plan step, Settings billing
- [ ] `ProductEventName` gains `visit_offer_claimed` (check supabase/*.sql for a name constraint; if there is one,
      add a SQL file for Noah and say so)
- [ ] Types, lint, the tests touched, `lib/antiSlop.test.ts`, `lib/designBudget.test.ts` (baseline never raised)
- [ ] Browser checks, sentinel, qa. Pull request only on Noah's word.

## Noah has to do, before it can work live
- Make the coupon in Stripe (50% off, repeating, 3 months) and put its id in Vercel as `VISIT_OFFER_COUPON_ID`.
- Say what "wait trial 3 days" means.
