# 50% launch offer (2026-12-20)

Noah approved on 2026-12-20: "yes approve those prices, 1 month whoever joins now gets it always for this
price make sure to mention that".

## Terms

> Ended early on 2026-12-31 on Noah's word, when the first-visit offer replaced it
> (docs/plans/visit-offer-2026-12-31.md). The January 20 and 21, 2027 dates below are what was planned and
> published then, not current terms. Members who joined keep their price.

| Plan | Price until Dec 20 | Standard price | Launch price (50% off) |
|---|---|---|---|
| Free | $0 | $0 | $0 |
| Starter | $29.99 | $39.99 | $19.99 |
| Growth | $49.99 | $69.99 | $34.99 |
| Pro | $79.99 | $99.99 | $49.99 |
| Scale | $119.99 | $159.99 | $79.99 |

- The offer runs for one month: it ends January 20, 2027 at 11:59 PM Central time. From January 21, 2027
  new members pay the standard price. The date is kept: no early end, no extension sold as urgency.
- Whoever joins during the offer keeps the launch price for as long as they stay subscribed to their plan.
  Change plans after January 20, 2027, or cancel and join again later: the price on that day (option A).
- Monthly prices, USD, before sales tax (Managed Payments adds it).
- Existing subscribers are not touched: every subscription keeps the Stripe price it started on.
- No stacking: during the offer checkout has no promo code box, and the waitlist's 25% code is not applied
  (the launch price is more). The waitlist emails say so. After the offer both work as before.
- Credits follow the price paid: launch members get today's monthly credits (Pro 4,800, Scale 9,000);
  Pro at $79.99 or more and Scale at $119.99 or more keep 7,200 and 13,500, so nobody already paying
  $79.99 or $119.99 loses credits.
- Yearly plans are closed to new members (lib/yearly.ts YEARLY_ON_SALE). Yearly members keep theirs.

## How it works

- lib/launch.ts holds the prices and the end date. `PLANS[plan].priceMonthly` reads `priceNow()` when it is
  used, so every page, Settings and checkout show the price a new member pays at that moment, and switch on
  January 21 with no deploy.
- Both prices live on each plan's monthly product in Stripe. Checkout picks the product's active monthly
  tax-exclusive price at exactly the advertised amount and refuses to open (nothing charged) if Stripe has
  none, or if the price differs. So billing always matches the page. The Vercel plan variables
  (STRIPE_PRICE_STARTER, ..._GRWOTH, ..._PRO, ..._SCALE) must hold product ids (`prod_...`), as they do
  today: a `price_...` id is used only if it is exactly the advertised price, otherwise checkout refuses
  (the webhook knows a plan only by that id or the product id).
- A Checkout page opened during the offer stops taking payment at the offer's end (Stripe's minimum is 30
  minutes, so a page opened in the last half hour can still be paid up to 30 minutes after midnight).
- Pricing page and homepage: an offer panel with the terms (no countdown), the standard price crossed out,
  "Save 50%", the launch price large, and "$20 off every month you stay on this plan." Onboarding shows the
  same. Settings tells a launch member their price stays theirs while subscribed.
- The admin billing check (/admin/billing-check) checks both prices on every product and that plan
  switching in the Customer Portal offers the price new members pay.

## Steps

- [x] Code, tests, browser check (pricing page and homepage at desktop and phone widths).
- [x] Review (sentinel) and tests (qa).
- [x] Done 2026-12-20 by Claude on Noah's word ("add them yourself"): all eight prices added, tax not
      included, old prices kept as default. Noah, in Stripe, BEFORE the merge (live mode). On each plan's monthly product, two monthly USD
      prices with "Include tax in price" set to No:
      Starter $19.99 and $39.99, Growth $34.99 and $69.99, Pro $49.99 and $99.99, Scale $79.99 and $159.99.
      The November launch prices ($19.99, $34.99, $49.99, $79.99) may still be there and active: reuse them.
      Keep the $29.99, $49.99, $79.99 and $119.99 prices active (current members pay them). Which one is
      "default" no longer matters.
- [x] Noah chose A on 2026-12-20 ("a"). The terms say: "If you change plans after January 20, 2027, or
      cancel and join again later, the price on that day applies."
- [ ] Noah, in Stripe: Customer Portal, switching plans: each plan's launch price. (The choice was, since
      Stripe's Customer Portal can't show a different price per member:)
      A) the portal offers the launch prices until January 20, then the standard prices. Anyone already
      subscribed, including today's $29.99 to $119.99 members, could switch to a launch price during the
      offer; after it, a launch member who changes plan pays the new plan's standard price.
      B) plan switching is turned off in the portal during the offer; members ask us to change plan.
      The billing check is written for A.
- [ ] Merge, then open /admin/billing-check: every line green.
- [ ] January 21, 2027 (with A): set plan switching in the portal to the standard prices. Stripe can't do
      this by date. Also remove the launch prices from plan switching. The billing check reminds during the
      offer, turns red until the standard prices are listed, and points out launch prices still listed.
      A switch between midnight and that change still lands on a launch price (only in the member's favour).

## Why the crossed-out price stays (anti-slop P1, item 17.7)

The crossed-out amount is the real standard price: what new members pay from January 21, 2027, set in
lib/launch.ts and charged by checkout from that day. It disappears when the offer ends. It is the
information the offer is about (what a launch member saves), not decoration.

## Review 1 (sentinel, FAIL) fixed

- Tests for picking the exact price and for refusing any other (lib/stripe.test.ts), one shared check
  `isAdvertisedPrice` used by checkout; tax-inclusive prices are never picked.
- Checkout pages close at the offer's end (`checkoutExpiresAt`).
- Onboarding's saving line styled in the app's own type; terms now say "while you stay on your plan".
- Billing check: reminder for the portal on January 21, and that promo codes wait during the offer.
- Supporter confirmation email: the code's "applied at checkout" line says from January 21.
- Settings no longer shows today's price as a paying member's price when theirs is unknown.

## Open

- Standard yearly prices, before yearly plans come back.

## Review 2 (sentinel, FAIL) fixed

- A `price_...` id in the environment is used only at the exact advertised amount; checkout never picks
  another price of its product, which the webhook could not map to a plan (test: the picked price maps back).
- The waitlist launch email keeps its coupon check during the offer (the supporter email promises the code
  after it).
- One promise everywhere: "for as long as you stay subscribed to your plan" (panel, terms, "$20 off every
  month you stay on this plan", Settings, emails), until Noah decides plan switches.
- Checkout route tests (app/api/billing/checkout/route.test.ts): launch price asked and charged, no code box
  or supporter discount, closes at the end, refuses any mismatch, no yearly; after the offer the standard
  price, supporter discount and code box. Breaking either check fails them.
- The crossed-out price's written reason (above).
