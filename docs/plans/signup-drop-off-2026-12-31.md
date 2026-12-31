# Sign-up drop-off page (2026-12-31)

Noah pasted a conversion brief; its section 10 asks why people don't sign up. He approved building the drop-off page first:
own branch, no AI spending.

- [x] `/admin/signups` (admins only): signed up, connected, finished setup, got a Content Plan, opened checkout, paid. 7, 30 or 90
      days, or all time. Linked from `/admin/users`. Fixture page: `/dev/signups-lab`.
- [x] Only reads what is already stored: no new table, no SQL, no new tracking, no AI.
- Rules: "Stopped" is each person's furthest point (a Content Plan made before setup ends does not end setup); skipping connecting and carrying on is not a stop. Paying is apart from setup, because the last setup step offers the plans. Admins and
  people who only joined someone else's brand are left out. A read that fails says so and is never zero.
- Known limits: homepage visits are only in Vercel Analytics. Checkout is known since 2026-10-03. A disconnected account counts as
  not connected.

Next from the brief, each needs Noah's word: a "What do you run?" try-it on the homepage (costs AI, needs a daily limit and a price),
one real customer quote and one Reel SOCIA really edited, three more homepage answers.
