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
- Redeeming (changed later the same day, replaces "24 hours to subscribe"): **"they have to choose a plan when
  signing up to redeem the 50 percent off".** The account is made inside the five minutes and the plan is chosen
  as part of signing up.
- Discount: **50% off the first 3 months**, then the standard price.
- After the five minutes: **gone for good** for that visitor.
- The "wait trial 3 days" line is answered: **the Growth free trial is 3 days, not 7** (`TRIAL_DAYS` in
  lib/trial.ts). Nothing else about the trial changes; a 7-day trial already running keeps the end Stripe holds.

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
`visit-offer:<startMs>`, full 64-character signature). `POST /api/offer` sets it on the first call and never restarts a valid one; a cookie that
fails its signature is replaced (no better than clearing cookies). The window is 5 minutes from `startMs`.

**The claim.** An account qualifies when its auth `created_at` is inside the window (plus 60 seconds for the form
to send). The claim is stored by the server as a `product_events` row (`visit_offer_claimed`, props `{ started_at,
until }`, `until` = account creation + 60 minutes, room for confirming an email and Stripe's page); the browser can't insert there. It is written the first time
`/api/offer` or checkout sees the qualifying account with its cookie, and read back without the cookie afterwards,
so a second device works. An account created outside a window never qualifies. The claim ends earlier when sign-up
is finished: `onboarding_state.completed_at`, which already exists. Finished on Free, the offer wasn't taken.

**Checkout** (monthly only, first subscription only: same history test as the trial). Valid, unexpired claim and a
ready coupon: `discounts: [{ coupon }]` on the standard price, no code box, metadata `visit_offer`. Claim valid but
coupon not ready: refuse, charge nothing, say so. A Checkout page opened with the offer closes when the claim ends,
or 31 minutes after it was made when that is later (Stripe's minimum is 30). The claim wins over the waitlist first-100 code (Checkout takes
one discount; the on-screen promise is kept; their personal code stays unused for later). The Growth trial still
applies, now 3 days: the text says free for 3 days, then half price for the first 3 months, then the standard price.

**Screens.** Standard prices everywhere by default. While a visitor's window is open: the offer, the time left and
the terms on the homepage and /pricing, and each paid plan's card shows the standard price crossed out, the half
price "for your first 3 months", then the standard price. Signed in with a claim: "choose a plan by <time>" on
/pricing and onboarding's plan step. Settings only states what an offer member really pays. After either runs out: nothing, standard prices.
The time is plain text that updates each second: no flashing, no colour change near the end, not announced every
second to screen readers. Terms beside it, always: "Create your free account before the time runs out and choose
a paid monthly plan as you sign up, within the hour. 50% off your first 3 months, then the standard price. One offer per visitor.
When the time runs out, it does not come back."
`components/pricing/Launch.tsx` keeps its four export names (the `home-flagship` branch imports them) and renders
the new offer, so neither homepage file needs more than it has.

## Build
- [x] `lib/visitOffer.ts` (pure, client-safe) and tests: lengths, window state, qualifying, claim end, offer price
- [x] `lib/visitOfferServer.ts`: cookie sign and verify, coupon id and readiness (cached a few minutes), claim read
      and write through the service client; tests for sign, verify, tamper
- [x] `app/api/offer/route.ts` (POST, no-store): off | open | over | claimed | expired, with the times and the
      server's clock
- [x] Checkout uses the claim; the decision is one pure function with tests
- [x] `lib/launch.ts` end moved to the past; texts and tests that state the old dates corrected
- [x] `lib/billingCheck.ts`: a line for the coupon (missing, wrong percent, wrong duration)
- [x] Offer components; homepage, /pricing, onboarding plan step
- [x] `ProductEventName` gains `visit_offer_claimed` (check supabase/*.sql for a name constraint; if there is one,
      add a SQL file for Noah and say so). There is none; no SQL needed.
- [x] Types, lint, the tests touched, `lib/antiSlop.test.ts`, `lib/designBudget.test.ts` (baseline never raised)
- [x] Trial of 3 days, and every text that states its length
- [ ] Browser checks, sentinel, qa. Pull request only on Noah's word.

## Noah has to do, before it can work live (round 1; replaced by "Noah has to do, round 2" at the end)
- The coupon is made ("Socia50", 50% off, repeating, 3 months). Put its **id** (not its name) in Vercel as
  `VISIT_OFFER_COUPON_ID`, for the same Stripe mode as the key, and redeploy. Merging before that ends the half
  price and shows no offer.
- Read the open points under "For Noah to decide".

## Deviations
- The cookie is sent again with the same start on each signed-out visit, so its 400 days count from the latest
  visit. The start never changes.
- A cookie is not started for someone signed in: an existing member can't redeem it.
- `until` is stored for the record but always worked out from the account's creation time when read, so a stored
  row can't lengthen a claim.
- Checkout refuses (nothing charged) also when the claim or the person's Stripe history can't be read, not only
  when the coupon isn't ready. With no coupon id set, an unreadable claim doesn't stop a sale.
- The coupon must also not be limited to some products: the page offers it on every paid plan.
- Settings asks Stripe for the subscription's discount, only for accounts that held a claim, so the renewal line
  doesn't state the full price to someone paying half.
- The card's half-price row hides the plan's own price row with CSS, so components/home/Home.tsx needs no change.

## For Noah to decide
- Launch members were told that a plan change up to January 20, 2027 is at that day's launch price. Plan switching
  in Stripe's Customer Portal: keep the launch prices to that date, or not. The billing check now asks for the
  standard prices there.
- Anyone sent a waitlist email since December 20 was told "Until January 20, 2027, every paid plan is 50% off".
- Pro and Scale at the offer's half price come with the standard price's larger credits and AI ceiling (credits
  follow the plan's price, not the discount): Pro 7,200 credits at $49.99, where a launch member gets 4,800.
- `TRIAL_CREDITS` (800) and `TRIAL_AI_CAP_USD` ($7) were sized for 7 days and are unchanged for 3.


## Round 2 (2026-12-31 evening): Noah's later decisions and the first review

Sentinel FAILED a050ab88 (two must-fix). qa passed what it could run (types, lint, tests, build, offer states faked in
the browser); nothing was run against Stripe. Noah then decided the points below. They override everything above
where they differ.

### Noah's decisions
- **The five-minute offer starts January 21, 2027.** The launch offer runs to its stated end (January 20, 11:59 PM
  Central) exactly as on main: prices, panel, terms, checkout, waitlist emails, billing check. This keeps the public
  promise and the waitlist emails' promise without any list of who was told what.
- Launch members' plan changes keep launch prices until January 20; standard prices after. No existing subscription
  is repriced or changed by this branch.
- Nobody paying half price gets the larger standard allowance. Pro 4,800 and Scale 9,000 while the 50% is active;
  7,200 and 13,500 once they pay the standard price. Say both on the offer.
- Trial: **3 days, 450 credits, $3 AI limit** (450 credits cost SOCIA $3.00). People already in a trial keep what
  they were told: their 7 days (Stripe holds the end), the 800 credits already granted, the $7 limit.
- Stripe settings, logic and wording must agree for every pricing change. No merge, deploy, billing action or change
  to a subscription without his word.

### Design changes
1. **Two periods, one switch.** `lib/launch.ts` goes back to main's (end `2027-01-21T00:00:00-06:00`, helpers
   restored). While `launchOn(now)`: everything behaves as on main and the visit offer is off for everyone (no
   cookie set, `/api/offer` answers off). From the end: standard prices and the visit offer, if the coupon is ready.
   The four exports of `components/pricing/Launch.tsx` render the launch offer before and the visit offer after, and
   pages switch at the moment without a reload, as main's `useEndClock` does.
2. **The page tells checkout what it showed.** Every checkout request carries the monthly amount in cents the page
   displayed for that plan. The server works out what it would charge; if that differs, it creates no session and
   answers with the amount that applies now and a plain message; the page shows it and the person chooses again.
   No silent fall back to another price, in either direction, in either period. A request without the field
   behaves as today (no comparison); every caller in the app sends it. The page asks the server again when it
   becomes visible and when its clock ends.
3. **The clock can't be restarted.** A window starts only on a same-origin request (Sec-Fetch-Site same-origin, or
   Origin equal to the site's own; otherwise no cookie and "off"). In production the cookie is `__Host-socia_offer`.
   Every cookie of that name in the request is read and the earliest valid start wins; a valid one is never replaced.
4. **One offer per visitor.** The signed cookie carries a random id. A claim stores it and is refused when another
   account already holds a claim with the same id.
5. **One discounted checkout at a time.** Before a session with the coupon is created, the customer's other open
   Checkout Sessions are expired.
6. **The half price comes from Stripe, not arithmetic.** Stripe does not document how it rounds 50% of a price
   ending in .99. The readiness check asks Stripe for the discounted amount of each plan's standard monthly price
   with the coupon (a preview, which creates nothing), caches it, and those are the figures shown, checked at
   checkout and listed by the billing check. No answer from Stripe: no offer.
7. **Coupon missing or broken: standard price for everyone,** offer shown to nobody. The refusal "for up to an hour"
   is removed; point 2 covers a page that still shows the offer.
8. **Credits follow what the person pays.** A subscription with the visit-offer coupon active gets
   `MONTHLY_CREDITS`; without it, `planCredits` for its price as today. The same for the extra AI limit that goes
   with full-price credits. Launch members and the November full-price members are unchanged.
9. **Trial constants** 3, 450, $3, with the old trial kept for people already in one.
10. **Billing check.** Before the end: as on main, plus the coupon line. After: a launch price still offered in the
    portal's plan switching is "fix", with the reason (a member with the coupon could switch to it and pay half of
    half). Noah removes those in Stripe on January 21.
11. `/pricing`'s promo code line is not shown to someone holding the offer. The open-window terms add "Finishing
    sign-up on the free plan ends it."

### Written reasons (anti-slop P1 that stay)
- The crossed-out price on the offer is the plan's real standard price, which the member pays from month four.
- The offer appears after a request, so it can move the page down when the answer is slow. Kept: showing it only
  after the server confirms a real, running window is what keeps it honest.

### Known limits (kept, stated)
- Clearing cookies, a private window or another browser gives a new five minutes.
- A Checkout page opened in the last minutes takes payment for up to 30 minutes more (Stripe's minimum).
- Rotating the service role key ends every open window (old cookies fail their signature); the next visit starts one.
- Found by qa on main's homepage, not this branch: `button.hmx-node` overflows at 320 and 375 px, and the header's
  menu button sits past the edge at 320 px. The `home-flagship` branch replaces that page.

### Build, round 2
- [x] 1 Two periods (launch restored; visit offer from the end)
- [x] 2 Shown amount sent to checkout, refusal on a difference, page re-asks
- [x] 3 Same-origin start, `__Host-` cookie, earliest valid cookie wins
- [x] 4 One claim per cookie id
- [x] 5 Other open Checkout Sessions expired
- [x] 6 Offer amounts from Stripe's preview
- [x] 7 Coupon not ready: standard, no refusal
- [x] 8 Credits and AI limit by what the person pays
- [x] 9 Trial 3 days, 450 credits, $3; old trials kept
- [x] 10 Billing check for both periods
- [x] 11 Promo line, terms line
- [x] Tests named missing by the review; types, lint, guard tests
- [ ] Sentinel and qa again. Push and pull request on a pass (Noah's word, 2026-12-31). No merge.

### Deviations, round 2
- **8, no new column.** `profiles.subscription_price_cents` ("the monthly price each subscriber pays") records the
  half amount while the offer is active (`lib/billing.ts` stateFromSubscription), so the monthly grant and the AI
  limit follow it with no other change and no SQL. The price goes back to the full one with the first update Stripe
  sends in a period billed after the coupon's three months. "Active" is worked out from the `visit_offer` metadata
  checkout writes and the subscription's start date, not from the discount object, which Stripe may drop days
  before the last half-price period ends. A missing date means the smaller allowance.
- **8, the launch line.** The half price can be the same amount as a launch price, so `isLaunchPrice` can't tell them
  apart from the amount. Settings rules out an offer member first (from the claim and Stripe) and shows no launch
  line when that can't be read.
- **9, which trials are old.** The profile has a trial's end but not its start. The start is read from
  `billing_events` (the webhook's record of `customer.subscription.created`), only for an account in a trial
  (`lib/trialTerms.ts`). When it can't be read, a trial with more than 3.5 days left is old, any other is new. An old
  trial that crosses the 1st gets 800 credits for the new month, not 450: that is what it was told.
- **9, no headroom.** 450 credits cost SOCIA $3.00 and the limit is $3, so background work in a trial can reach the
  limit before the last credits are spent. Plans have a quarter of headroom; this follows the decision as given.
- **2, what is compared.** The monthly amount of the plan. The waitlist's personal 25% code (after the launch offer) is
  applied on Stripe's page on top, as on main; it only lowers the price and the page never showed it.
- **2 and 7, when the claim or the billing history can't be read:** a page that showed the standard price is sold the
  standard price; any other request is refused with nothing charged, for that moment only.
- **5** closes every open Checkout page of the customer, a credit top-up's too (top-ups are not on sale). Two checkout
  requests sent at the same instant can still each make a page.
- **4** uses the event row's order, with no unique index: two accounts claiming one window within the same few
  milliseconds could both be told "claimed"; checkout reads it again and gives it to one.
- **Privacy page:** it names the offer's cookie now, with the date it is used from (January 21, 2027).
- **Homepage cards:** the credits line in `components/home/Home.tsx` (another branch's file) is worked out when the
  server starts, so a server running across January 21 says 4,800 and 9,000 until it restarts, and with the offer on
  screen it says the standard credits. The offer panel and the line under the price state both amounts.

### Noah has to do, round 2
- Before merging: nothing in Stripe. Members in a trial now and launch members are untouched.
- Any time before January 21: put the coupon's **id** in Vercel as `VISIT_OFFER_COUPON_ID` (same Stripe mode as the
  key) and redeploy; then open `/admin/billing-check`. It must say the coupon is right and list the four amounts
  Stripe gives. If the key is a restricted one, it needs permission for invoices (the preview) and coupons.
- On January 21, 2027: in Stripe's Customer Portal, set plan switching to the standard prices and remove the launch
  prices. Keep the prices themselves active. The billing check says "fix" until this is done.
- After it: one real checkout with the offer, to see the amount on Stripe's page.
- Every sale of a paid plan needs each plan's standard monthly price active in Stripe (the billing check lists them).

## Round 3 (2026-12-31 night): the second review's findings

Noah, 2026-12-31: "yes, do the third round and count only after the trial starts". Draft pull request 704 is open at
48e1f38e and says the review failed; this round is pushed to the same branch. No merge.

### Noah's decision
- The trial's $3 AI limit counts only AI used from the moment the trial starts, not the whole calendar month. Trials
  on the old terms (7 days, 800 credits, $7) stay exactly as on main.

### Design changes
1. **The offer is recorded at sign-up (must-fix).** When an account is created in a browser that holds a valid, open
   window, the claim is stored then, before any email is confirmed, so the plan step shows the offer in whatever
   browser or app the person confirms in. The server decides, never the browser's word alone: the request must be
   same-origin and carry the signed window cookie; the account must exist and its creation time (the auth server's)
   must fall inside that window; one claim per window id and one per account still hold; anything else stores
   nothing and says nothing. An account id sent by a browser is only ever used to look the account up. Sign-up
   through a provider that returns to the same browser keeps working as now. If the claim cannot be stored at
   sign-up (request lost), the existing path (signed-in account seen with the cookie) still stores it.
2. **The price on a card never follows the device clock alone.** The period a page shows is the one the server
   rendered or the one the server last answered. When the device clock disagrees with it, or the page comes back
   into view after the end, the page asks the server and follows the answer. With a correct clock in the launch
   period no request to `/api/offer` is made, as now.
3. **Trial limit from the trial's start.** For a trial on the new terms, AI cost recorded before the trial's start
   does not count toward the $3. A person who starts the trial has the 450 credits the terms promise from that
   moment; if making that true needs more than a small change to the grant, stop and report with the numbers
   instead of changing the ledger. Stated limit that stays: AI work during the trial that is not charged in credits
   still counts toward the $3.
4. **One credits figure per plan on the homepage.** After merging main (the new homepage, pull request 703), the
   homepage's plan cards and the offer line agree, as `/pricing` does, and the figure is not fixed when the server
   starts.
5. **A half-price Checkout page does not outlive the claim.** Creating any Checkout Session for a customer first
   expires that customer's other open sessions that carry the offer coupon; finishing sign-up on Free expires them
   too; a session with the coupon gets the shortest expiry Stripe allows (verify the minimum in the installed SDK or
   Stripe's documentation, no guessing).
6. **No raw error text on a plan card.** A failed checkout request shows a fixed sentence, never the browser's
   exception message (anti-slop P0; main has it in `PlanCta.tsx`).
7. **Main merged in.** `origin/main` (e353242c) is merged into the branch; `components/pricing/launch.css` keeps
   both sides' rules. The homepage's 320 px ticket fix still holds with the first-visit ticket.
8. Small: the checkout route reads the launch clock once per request; a card whose offer came from checkout's answer
   shows the later standard price in the trial line; Settings does not say half price "until" a date that the
   trial moves; `lib/billingCheck.ts` sentence "…). and remove the launch prices" reads as one sentence.

### Build, round 3
- [x] 7 Merge main, resolve `launch.css`, type check
- [x] 1 Claim at sign-up, with tests: confirm in another browser gets the offer; account created outside the window
      gets nothing; a made-up or someone else's account id gets nothing; two accounts on one window
- [x] 2 Period from the server, with tests: device clock a month ahead in the launch period; a month behind after it
- [x] 3 Trial limit from the trial's start, with tests: cost before the start is ignored on new terms, counted on old
- [x] 4 Homepage credits
- [x] 5 Open half-price pages closed, with tests: standard checkout while one is open; finishing on Free
- [x] 6 Fixed error sentence
- [x] 8 Small points; a test for a request across midnight; a test from the webhook to the credit grant
- [x] Type check, lint, targeted tests; plan ticked, deviations and limits written
- [ ] Sentinel and qa (third time, on Noah's word); push to the draft pull request

### Deviations, round 3
- **7.** Main deleted the old hero's `.hm-cine` rules, and nothing has that class any more, so this branch's `.hm-cine`
  rules went too. Every other rule of both sides is kept.
- **2.** `/api/offer` has one more answer, `launch`, with the time left; any other answer means the launch offer is over.
  A page carries that time from the server (`OfferPeriod`) and asks when it has passed or when the device's date says
  so. With no answer the page keeps its prices and asks again every 30 seconds; checkout still compares the amount.
- **3, the grant.** The month's grant only fills up to an amount, so someone who had used 300 on Free had 150 at the
  trial's start, not 450. The change is one read in `lib/credits/ledger.ts`: the credits used this month before the start
  are added to the amount asked for. No SQL. The month's total after the first payment stays 3,300. It costs SOCIA at
  most 675 credits ($4.50) more, for a trial that is never paid: Free's 300, and 75 for each of up to five
  invitations. Work spent before the start and refunded after it adds on top. (Corrected in round 4.)
- **3, the limit.** `ai_spend` is one total a month, so the cost before the start is summed from the dated `ai_usage`
  events, which now keep each call's cost (`micros`, in an existing JSON column). Rows from before this release are
  priced again from their tokens. The start is the trial's end less three days, which is how checkout sells it.
- **5.** The expiry is 31 minutes: Stripe refuses under 30 (its SDK's own text), and the minute is for the request.
  Pages are looked for only while an account can still have one open (about an hour and a half after it was made), so
  Stripe's list can't stop anyone else's sale. A half-price page that can't be closed stops the new checkout. The
  closed credit top-up route does the same.
- **8, Settings.** The date is now the first standard payment's, on the billing day: a trial from January 25 is half
  price until April 28, not April 25.

### Known limits, round 3
- (Decided and changed in round 4.) The offer goes to the first account made in a window. Someone who mistypes their email,
  chooses "Use a different email" and signs up again has a second account, which gets nothing. Before round 3 the offer
  went to the first one that signed in. Moving it from an account that was never confirmed would fix this.
- The server can't tell who sent an account id. Naming someone else's account made in the same five minutes would give
  that account the offer and use up the sender's own; the sender gains nothing.
- A Checkout page opened in the claim's last minutes still takes payment for up to 31 minutes, unless another
  checkout or finishing on Free closes it.
- A trial that crosses the 1st gets the new month's 450 credits and $3, as in round 2: at most 900 credits and $6.
- AI work in a trial that isn't charged in credits still counts toward the $3.
- (Changed in round 4.) The comparison table on /pricing lists the credits of the price a new member pays that day, so with the first-visit
  offer on screen it says 7,200 and 13,500; the cards and the offer say both. It doesn't change without a reload.
- Inside the app, notes that name a plan's credits (`components/AppShell.tsx`, `components/ai/AiGate.tsx`) still read
  the device's date, as on main.

"Noah has to do, round 2" is unchanged.

## Round 4 (2026-12-31 night): the third review's findings, one fix pass

Noah, 2026-12-31: "yes, move the offer to the second account" and "yes, build the fix pass and push it once the
recheck passes". Sentinel failed e34bab6c on one must-fix (change 1 below); qa passed everything except the
`/pricing` comparison table under a wrong device clock (change 4). A targeted recheck of this round follows; on a
pass it is pushed to draft pull request 704. No merge.

### Noah's decision
- When a second account is created inside the same five-minute window and the first account never confirmed its
  email, the offer moves to the second account, and the first no longer has it, also if it confirms later. If the
  first account confirmed its email, nothing moves. Still one offer per visitor: one account holds a window at any
  time, and only the holder gets the coupon at checkout.

### Design changes
1. **The offer moves from an account that never confirmed (must-fix).** The server decides with its own lookups
   (the account's confirmation state from the auth server, never the browser's word). A window never moves away
   from an account that has confirmed its email, has signed in with it, or has a Stripe customer or a checkout
   started. The new account must itself have been created inside the window. It applies on both paths that store a
   claim (the sign-up call, and a signed-in account seen with the cookie, which covers provider sign-in). No SQL
   and no new table: the record stays append-only events, and which account holds a window is always derived the
   same way everywhere (page, checkout, Settings).
   **What a signed-out page says.** While the window's holder has not confirmed, the offer is still truly open and
   shows as now. Once a confirmed account holds the window, a signed-out page in that browser no longer shows the
   offer as open and shows no clock; it says, without naming the account, that an account created here has the
   offer and links to log in. No state may promise an offer the server would refuse.
2. **`POST /api/offer/signup` is rate limited** by address with the project's `rateHit`, as other public endpoints
   are (`app/api/waitlist/route.ts`). Over the limit it still answers an empty 204 and does nothing.
3. **`/signup` takes the period from the server**, not the device's date, so a wrong clock cannot stop the claim
   from being sent after the switch, and a correct one still sends nothing in the launch period.
4. **The comparison table on `/pricing` follows the server's period**, the same source as the cards above it, for
   prices and credits: not the device clock, not a value built once when the module loads, and no hydration
   mismatch. With the first-visit offer on screen, the Pro and Scale credits row says what applies for the first
   three months and after. Other callers of `lib/plans.ts` and `lib/pricingTable.ts` keep their behaviour.
5. **The recommended plan's reason states the credits the card states** (4,800 while the price is half, in the
   launch period and with the offer).
6. **The message when an earlier Checkout page cannot be closed is true for everyone**: it does not say nothing
   was charged, since that page may just have been paid; it says to check for a receipt or try again in a minute.
7. Small: the note on what the 450 credits at trial start can cost is corrected (invitation credits count, so up
   to 675 credits, $4.50, per trial that is never paid; a refund for work spent before the trial adds on top);
   stated limit: AI cost of older rows from before this release is priced slightly low for trials started in the
   release month; a tie between two accounts stored for one window at the same instant must not bind the loser to
   that window for good.

### Build, round 4
- [x] 1 Offer moves from a never-confirmed account, with tests: mistyped email then a second account gets the offer
      through to the coupon; first account confirmed, second gets nothing and the signed-out page shows no open
      offer; first account confirms after the move and has no offer; provider sign-in after an unconfirmed email
      account; no way to hold one window with two accounts or to pass it on after a checkout started
- [x] 2 Rate limit, with a test for bulk calls
- [x] 3 `/signup` period, with a test for a slow device clock
- [x] 4 Comparison table, with tests for a clock a month ahead and a month behind, and for the offer on screen
- [x] 5 Recommendation text, with a test
- [x] 6 Message, with a test
- [x] 7 Small points
- [x] Type check, lint, targeted tests; plan ticked, deviations and limits written
- [ ] Targeted recheck (sentinel on this round's diff, qa on what changed); push to the draft pull request on a pass

### Deviations, round 4
- **1, how the holder is stored.** A claim that takes a window over names the claim it replaces (`from`, the event
  row's id, in the existing JSON column). The holder follows from those rows alone, never from comparing the auth
  server's times with the database's: two clocks a second apart could otherwise give both accounts the coupon. If
  the first account confirms between the check and the store, the second one's claim is cancelled by a further row.
- **1, "second" means made later.** An account can't take a window from one created after it, so a late request for
  the mistyped address can't take the offer back.
- **1, confirmed accounts and the sign-up call.** `/api/offer/signup` stores nothing for an account that is already
  confirmed. It is stored when it is seen signed in with the cookie. Otherwise anyone who knew an account's id could
  learn from the next answer that it is confirmed.
- **1, one more answer.** `/api/offer` says `taken`, with the time the account's offer ends, so an open page stops
  saying it then. It lasts as long as that account's offer, so also after the five minutes. Once the account has
  finished on Free or taken a plan the answer is `over`. When the holder can't be read, or was looked up over 120
  times an hour for one window, it is `off`.
- **1, a cap.** A window stops moving once 20 claims are stored for it, and is then not shown as open.
- **1, Settings** still reads the offer from the subscription in Stripe, which only a holder's checkout can mark.
- **2.** 20 calls an hour per address, not the waitlist's 6: people signing up from one office or school share one. When
  the limiter can't be asked, nothing is stored at that call either.
- **3.** `/signup` is drawn for each visit instead of once at the build, since a time left fixed at the build is wrong.
- **4.** The plan header says the half price too while the offer is on screen ("$50.00/mo for 3 months", then "then
  $99.99/mo"), since standard prices over half-price credits would not agree.
- **5.** The first reason is written again on the screen with the credits the card shows, so it also follows a price
  that changes while the page is open. Which plan is recommended has not changed.
- **6.** The credit top-up route (closed today) had the same false sentence for the same case and says the new one.

### Known limits, round 4
- AI cost rows from before this release don't say which cache writes were kept for an hour, so those are priced at 1.25
  times the input price instead of 2: for a trial started in the month of the release, slightly less than was really
  spent before the trial is left out of its $3.
- A page left in view while the account is confirmed elsewhere keeps its open offer and clock until it asks again: when
  it comes back into view, when another page of the site opens, or at the end of the five minutes.
- The offer moves to the later account even when it is the later address that was mistyped: the first one then has none,
  as decided.
- The server still can't tell who sent an account id. Ids are random and known only to the browser that made the account.
  Someone who had one could give that unconfirmed account their own window's offer, and see `taken` once it confirms.
- Deleting an account removes its events, so a window whose holder is deleted within the five minutes is free again.

"Noah has to do, round 2" is unchanged.

## Round 5 (2026-12-31 night): who holds a window, decided from fixed facts

Noah, 2026-12-31: "yes, build that fix and push it once the recheck passes". The recheck of round 4 (a9d92385)
failed on one must-fix: the takeover was stored and then cancelled in separate steps, so a confirmation landing
between them, a second parallel request, or a cancelling row that failed to store could leave a confirmed account
without the offer, and in one interleaving two accounts could each reach the coupon
(`lib/visitOfferServer.ts:178-191`, `:237-245`). qa passed everything except the comparison table's sticky rows.

### Noah's decision (replaces round 4's rule where they differ)
- The account that confirmed its email first holds the window. Until one has confirmed, the newest account made
  in the window does. So a mistyped first address still loses to the corrected one; and if both get confirmed,
  the one confirmed first keeps the offer, also when it was the earlier account.

### Design changes
1. **The holder is derived, never handed over.** No takeover and no cancelling rows. Every account created inside
   a window and seen for it (the sign-up call, or signed in with the cookie) gets one append-only claim row, up to
   the existing cap. One function, used by the page, the sign-up call and checkout, reads the window's rows and
   the auth server's facts and answers the same for everyone at any moment:
   a. a claimant that has started a checkout with the coupon holds the window for good (the fact is stored before
      Stripe is called, and the holder is derived again after storing it and before Stripe is called; a deleted
      account or a later row never frees or moves a window that reached this point);
   b. otherwise the claimant whose email was confirmed first, by the auth server's own time (a provider sign-in
      counts from its creation); ties go to the earlier row;
   c. otherwise, nobody confirmed yet, the newest claimant.
   A failed lookup never gives anyone the offer. Nothing a browser sends is trusted. Rows written by round 4's
   scheme do not exist in production (nothing is merged), so no old shapes need reading.
   What the page says follows the same function: `open` while nobody confirmed, `taken` once a confirmed account
   holds it, `claimed` only for the holder.
2. **The message when open pages cannot be checked is true in both cases.** If Stripe's list call fails, nobody
   knows of an earlier page: say that checkout could not be started and to try again in a minute, without
   mentioning an earlier page. If an earlier page exists and cannot be closed, the sentence must also fit a page
   that only started a trial (no "receipt").
3. **The comparison table's sticky rows do not overlap.** The category row sticks below the header's real height
   in every state (launch, standard, offer), not an estimate, and on a phone the first column's labels do not
   paint over the header cell or the stuck category row.
4. Stated limits: over the sign-up call's rate limit (or with the limiter down) the claim is stored only when the
   account is later seen signed in with this browser's cookie, so someone behind a busy shared address who confirms
   in another browser can miss an offer the page showed; two rows committed out of order within the same instant
   could show two holders for that instant (no unique index without SQL), which rule a bounds to one coupon unless
   both checkouts also start in that instant.

### Build, round 5
- [x] 1 Derived holder; round 4's takeover and cancel rows removed; tests that really interleave: two claims in
      parallel, a read between every pair of steps, a row that fails to store, the earlier account confirming
      first, the later account confirming first, both confirming, a checkout started by one while the other
      confirms, two checkouts in parallel (only one Checkout Session may carry the coupon), a deleted holder
      before and after its checkout
- [x] 2 Message, with tests for the list call failing and for a page that cannot be closed
- [x] 3 Sticky rows (not yet seen in a browser)
- [x] Type check, lint, targeted tests; plan ticked, deviations and limits written
- [ ] Targeted recheck; push to the draft pull request on a pass

### Deviations, round 5
- **1a, where the start is stored.** As a new event, `visit_offer_started`, with the window and the account's id in the
  existing JSON column and no user on the row, as `background_ai_run` already does. An account's own rows are deleted
  with it, so a row in its name could not outlive it. What stays after a deletion is the two random ids. No SQL.
- **1a, the refusal.** An account whose start is stored but that then does not have the window is told the standard
  price with nothing charged (`price_changed`), also when its request did not say what the page showed.
- **1b, a second row for a confirmed account.** The auth server's confirmation time could move later (an email
  change, an admin confirming again). The first time a confirmed account is found to have the window, by its own
  signed-in page or checkout, the time that decided it is stored, and from then on that one counts. A signed-out page
  never writes. An account that is asked about twice at the same moment can get two such rows; the earliest time counts.
- **1b, a second look.** Accounts are looked up one by one, so one could confirm just after its look and before
  another's. When any is found confirmed, the unconfirmed ones are looked up once more before anyone is chosen.
- **1b, signed in without a confirmation time** (a provider that gives none) counts from the account's creation.
- **1, caps.** 20 accounts a window, as before. 50 rows are read; when there are that many, nobody is told they have
  the offer (`off`, and checkout asks to try again), except once a checkout has started. The hourly limit of 120 now counts
  accounts looked up, so a signed-out page may ask fewer times the more accounts the window has (120 with one, 40 with
  two), then says `off`.
- **3.** The header's height is measured in the browser and kept in `--pr-head-h`, rounded down to a whole pixel so no
  row shows through a gap. Until it is measured the category rows do not stick.

### Known limits, round 5
- Over the sign-up call's rate limit, or with the limiter down, the claim is stored only when the account is later
  seen signed in with this browser's cookie. Someone behind a busy shared address who confirms in another browser can
  miss an offer the page showed.
- Two rows committed out of order in the same instant could show two holders for that instant: there is no unique
  index without SQL. For two coupons, two accounts must each have had the window when they started, both starts must
  commit in that instant, and the later-numbered one must be read back before the earlier-numbered one commits. The
  tests' database numbers and commits a row in one step, so they do not produce this.
- That rule is per window, so between accounts. One account opening two checkouts in the same instant (two tabs) can
  still get two pages, each with the coupon, as before this round: each closes only the pages it finds.
- An account confirmed earlier but seen for the window later (its sign-up call was lost) takes the window from one
  confirmed after it, until a checkout has started. The other page then says there is no offer.
- A confirmation time that moves before the account's first signed-in answer about the offer counts as moved.
- Starting a checkout with the coupon keeps the window for that account even if it never pays.

"Noah has to do, round 2" is unchanged.

## Round 6 (2026-12-31 night): two findings from the round 5 recheck
Noah, 2026-12-31: "yes, fix both and push it once the recheck passes". The recheck of round 5 (2d9ace05): the holder scheme held under review (no window gave two coupons or lost its holder in 7,920 interleaved runs) and qa passed; the review failed on one regression in the table's layers and raised the account id kept after deletion.
1. **Info notes on a phone.** On phones the note on the first row of a table category opened under the category row after round 5's layer change (`app/pricing/pricing.css:201`, `:149`, `:177`). A note is fully visible when opened, on every row, at every width, by tap, hover and keyboard focus, and the round 5 layering (labels never paint over the header or a stuck category row while scrolling) still holds.
2. **No account id outlives its account.** The `visit_offer_started` row no longer stores the account's id (`lib/visitOfferServer.ts:315`). It stores a keyed fingerprint of it (HMAC-SHA256 with a key derived from the server secret the offer cookie already uses, under its own label), and the holder is found by comparing fingerprints of the window's claimants. After an account is deleted the row matches nobody, so the window stays closed for good, as before, and nothing in it identifies the account. The privacy page stays as it is. Stated limit: if the server secret changes inside a claim's hour, a started checkout stops matching and that window gives no offer (it fails closed).
3. **The 1px strip.** The category row's offset is rounded so that no scrolling row's letters show between the header and the stuck category row (qa saw a 1 CSS px strip in the launch state at 375 and 1280 and with the offer at 1280).
- [x] 1, 2, 3 with tests; type check, lint, targeted tests
- [x] Targeted recheck; push to the draft pull request on a pass (see "Recheck of round 6" below)

### Deviations, round 6
- **1.** The note now opens from its label's left edge instead of centred on the icon, at every width: centred, the
  table's edge cut a few. The table also scrolls a focused row clear of its stuck rows (`scroll-padding-top`), since
  going back with Shift+Tab left notes under them.
- **3.** The strip was the table's collapsed 1px line, which neither stuck row paints, so the category row goes under
  the header by 1 to 2px, not by a fraction of one.

### Recheck of round 6 (74adbd65), and the one thing it found
- Sentinel: PASS. The mark, what is kept after a deletion, the notes and the strip all verified; 9,920 interleaved
  runs with marks gave no window two coupons and lost no holder.
- qa: tsc 0, eslint 0, 304 targeted tests, build 0; the full suite fails only tests that also fail on main
  (`editingDnaFeedback` 8, `costLedger` 2); sticky rows, strip, keyboard and every offer state pass. FAIL on one
  point: the longest note ("AI Clipper: long videos...") was cut by about 3px at the table's top edge when its row
  sat directly under the stuck category row (launch and standard prices, every width).
- [x] Fix: a note opens below its label where the room above it, up to the table's top edge, is less than the note
  and its gap (`followNoteRoom`, `data-below`), decided each time the note is pointed at or focused.
- Recheck of that fix (544b2820): qa, partial: every note 100% visible at portrait and desktop heights. Sentinel
  FAIL: on a short table (a phone held sideways, 844x390 and smaller) the note sent below was cut at the bottom by 13
  to 84px, against 4 to 6px at the top before.
- [x] Fix: below only where that shows more of the note than above (all of it, or on a short table the larger part),
  so it is never worse than opening above.
- [x] Recheck of that (babd7876): sentinel PASS, qa PASS. The longest note under the stuck category row is cut 0 at
  1280x600 and 932x430 (it opens below) and 2.8 to 3.6px at 844x390, 667x375 and 568x320 (it opens above, the same
  as before this work); all 24 notes 100% visible at 375x800 and 1280x800 in four positions, by tap, hover, Tab and
  Shift+Tab; the chosen side was never cut more than the other.
- [x] Pushed to the draft pull request (704).

Stated limits of the notes:
- On a table too short for the longest note either way (a phone held sideways), it is still cut at its top: 3 to 6px
  with its row directly under the stuck rows, up to about 26px with the row 10 to 20px further under them. The same
  as before this work; scrolling the table shows the rest.
- A note keeps the side it opened on while it stays open: one that opened below can be cut at the bottom if the table
  is scrolled under it (read from the code by the reviewer, not run).

Seen by the recheck and left as they are (not changed by this work, the same rules as on main): a note does not
close on Escape and a focused one stays open when scrolled away; going back with Shift+Tab can leave a control
behind the site's fixed header; a tapped label is see-through over plan values when the phone table is scrolled
sideways (`pricing.css:164`); with the offer open at 125% zoom a row shows on the top pixel above the header.

## Pop-up (2027-01-01, branch `offer-popup`)

Noah, 2027-01-01: "make it a popup with the tier" (read as: with the timer). The offer, its clock and its terms are
unchanged; this adds one more place they are shown.

- [x] `components/pricing/OfferPopup.tsx`: the first-visit offer in the app's own dialog (`components/system`
  Dialog), on the homepage and the pricing page. It opens by itself once per offer and per browser, when the server
  says the offer is open. Never during the launch offer, never for someone signed in.
- [x] It waits for the intro film (`components/intro/introState.ts`, set by `IntroGate`).
- [x] Escape, the close button, "Not now" and a press outside close it, and it stays closed; the offer stays on the
  page behind it. Remembered per offer in the browser's storage, and on the page itself when storage is blocked.
- [x] The time left is the server's clock, as plain text. If it runs out while the pop-up is open, the pop-up says
  so ("The first-visit offer has ended") instead of vanishing under a press meant for its button.
- [x] The offer's three terms are shown beside the clock, as everywhere else; the credits and the fine print open
  under "More terms".
- [x] First check (d351cbd3). qa: PASS on all ten items (tsc 0, eslint 0, 154 targeted tests, build 0; opens once on
  both pages at 1280 and 375, never for launch, off, over, taken, claimed, expired or a failed request; waits for
  the intro film, also when skipped or with reduced motion; keyboard stays inside; fits at 320x640 and 844x390;
  with the clock not moved the pages match main). Sentinel: FAIL on one point, with two should-fix findings.
- [x] Fix (must): when the page slept through the end of the time (a phone switched to another app), the pop-up
  faded away instead of saying the offer ended. Whether the time is up is now worked out from when the clock was
  last read, not from the last second drawn (`timeUp`).
- [x] Fix (should): only the first term was visible beside "Sign up free". All three are now.
- [x] Fix (should): the clock read 0:00 while the pop-up closed for another reason. It now keeps the last time it
  showed. The ended text is a status for screen readers.
- [x] Recheck (79044777). Sentinel: PASS. A page that slept 400 s past the end says the offer ended and stays, with
  or without a visibility event, offline, and with only one of the browser's two clocks advanced; a shorter sleep
  stays open and counts on; a failed or "claimed" re-ask at 4:58 and at about 0:02 closes with no 0:00 and no
  "ended". qa: PASS on the build and browser items 1 to 7 (build 0; tsc 0, eslint 0, 82 targeted tests; the same
  cases on `/` and `/pricing` at 1280 and 375; fits at 320x640 and 844x390 with "More terms" open; keyboard stays
  inside; no pop-up during the intro film, opens after "Skip intro"; no hydration or app errors).

Stated limits of the pop-up:
- If the device's date jumps forward during the five minutes while the server still says the offer is open, the
  pop-up says "ended" and stays that way; the page behind it shows the offer again.
- "Ended" can show up to about a second early, when a re-ask fails with under a second left.
- When only the wall clock jumped past the end, the old time shows for one frame before the ended text.
- The component's own steps (effect order, closing by Escape, X or "Not now", the intro's signal) are covered by
  the browser runs above, not by a unit test.

Anti-slop, written reasons: a pop-up on arrival interrupts the page (section 4, "modal when inline would be
simpler", P2). It stays because Noah asked for it by name, it opens once, closes in one action and hides nothing
the page doesn't also show. The countdown is not fake urgency (section 17.2): it is the server's own five minutes,
the offer really ends with it, and it does not come back.

Checked by hand in the built-in browser on a local server with its clock moved to January 21, 2027 and
`/api/offer` answered in the page (no local Stripe coupon): opens once, the folded terms open, Escape and "Not now" close
it, the same offer after a reload does not reopen it, the ended state shows at 0:00, 375px and desktop. Not checked
by anyone: a real answer from `/api/offer` (no local Stripe coupon), signed-in pages, Safari, Firefox, a real
phone, a screen reader. The public pages are light only, so there is no dark version to check.
