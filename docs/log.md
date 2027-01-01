# Change log

Newest first. One entry per change: what was wrong, the cause, what changed, how it was checked, and what is still open.

## 2026-12-31: First-visit offer from January 21, 3-day trial now (branch `visit-offer`, not merged)

**What was asked.** Noah: 50% off the first 3 months for a new visitor who joins within five minutes and chooses a
plan while signing up; it starts January 21, 2027, when the launch offer ends as published. The free trial is 3 days,
450 credits and $3 of AI from now. Plan, decisions and known limits: `docs/plans/visit-offer-2026-12-31.md`.

**What changed.**
- Until the end of January 20 (Central) prices, terms, checkout and emails are as on main. From then: standard
  prices, and the offer for a new visitor if the coupon in `VISIT_OFFER_COUPON_ID` is ready.
- Checkout is told the amount the page showed. If it would charge another, it charges nothing and says the amount
  that applies now.
- The five minutes start once, from SOCIA's own page, in a signed cookie; one account per window; one open Checkout
  page with the coupon at a time. The half price is Stripe's own figure (an invoice preview), not arithmetic.
- At half price Pro gets 4,800 credits and Scale 9,000; 7,200 and 13,500 from the first standard payment.
- Trials started under the seven-day terms keep their end date, 800 credits and $7.
- `/admin/billing-check`: the coupon with its amounts; after January 20, a launch price left in plan switching is "fix".

- Round 3: the offer is recorded when the account is made, so the email can be confirmed in another browser. Prices
  follow the server's date. The trial's 450 credits and $3 count from its start. Half-price Checkout pages are closed.

**Checked.** Types, lint and unit tests, with Stripe and the database faked. Rounds 2 and 3 have not been run against
Stripe or a database, or seen in a browser.

**Open.** Sentinel and qa again. Noah: the coupon's id in Vercel before January 21, and the portal's prices on
January 21 (both in the plan, "Noah has to do, round 2").

## 2026-12-22: A 7-day free trial on Growth

**What was asked.** Noah: "add a free trial for the growth plan. 7-day free trial that customers can use."
His choices (2026-12-22): card required; $7 of AI during the trial; first subscription only; a trial
started during the launch offer bills the launch price after day 7 and keeps it while subscribed.

**Before.** SOCIA had a 7-day trial on every plan until 2026-11-03 (PR #159 removed it for promo codes).
The trial plumbing stayed: Stripe's `trialing` status keeps the plan, Settings already shows
"Free trial until …", and the checkout return already says when the first charge comes.

**What changed.**
- `lib/trial.ts`: the rules in one place. Growth billed monthly only; one trial per person (no
  subscription or trial on the profile, and none in Stripe's own list for the customer; when Stripe
  can't be read, no trial); `TRIAL_AI_CAP_USD` 7 and `TRIAL_CREDITS` 800 (a quarter of Growth's
  $28 and 3,300); the terms sentence and the button label every screen uses.
- Checkout adds `trial_period_days: 7` for an eligible Growth subscriber. The card is still collected.
- During the trial the account has all of Growth, but the month's AI ceiling is $7 and the credits
  800. When the first payment turns the subscription `active`, the ceiling becomes $28 and the
  monthly grant tops the credits up to 3,300. The over-ceiling message says the full month opens
  with the first payment, or on the 1st when that comes first.
- Pricing page, onboarding plan step: the Growth card says the terms and the button reads
  "Start 7-day free trial", only for someone who can have it and only while checkout is on.
  Settings: the trial line also says the trial's credits and that cancelling before the end charges nothing.
- Counts: a trial is not revenue. The admin spend page counts trials apart ("N in a free trial, not
  counted"); the pricing cards' paying-accounts count leaves them out.

**Checked.** Unit tests: rules, checkout (trial added, never twice, never on other plans or when Stripe
can't be read), the ceiling, credits and message, revenue, and the cards' markup. Full lib and route
suites, anti-slop and design budget pass; `tsc` and eslint clean. In the browser, signed out on
desktop and phone, with a local server that had checkout switched on with placeholder Stripe values:
the Growth card shows the terms, no other card does, no overflow on the phone. Signed-in screens were
not opened (the preview signs in against production); the markup tests cover them.

**Still open.**
- A real trial through Stripe (sandbox or a +alias account) and its first payment were not run.
- A trial that crosses the 1st gets its allowance in both months: at most $14 of AI and 1,600 credits.
- A trialist who switches to Pro in Manage billing stays in the trial with Pro's features; AI stays at $7.
- Live-stream clipping hours are Growth's (40 a month) during the trial; they cost worker time, not AI.
