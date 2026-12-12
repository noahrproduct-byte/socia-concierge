# Autopilot: activation, checks and rollback

For Noah. Claude never runs any of these. Steps 1 and 2 were done on 2026-12-12; the rest are optional and in order.

## 1. Database (done 2026-12-12)

1. Open `supabase/autopilot.sql` and find `'Authorization', 'Bearer <CRON_SECRET>'` near the bottom.
2. Replace `<CRON_SECRET>` (the angle brackets too) with `CRON_SECRET` from Vercel (Settings, Environment Variables). Keep `Bearer ` and one space in front.
3. Run the whole file in the Supabase SQL editor. It is re-run safe.
4. Undo the edit in the file (or close it without saving). The secret must never be committed.

Check:

```sql
select to_regclass('public.autopilot_settings') is not null as settings,
       to_regclass('public.autopilot_opportunities') is not null as opportunities;
select jobname, schedule, active from cron.job where jobname = 'socia-autopilot';
```

Expect `true, true` and `socia-autopilot | */10 * * * * | true`.

## 1b. Linking posts made outside SOCIA (one column)

Run `supabase/autopilot-posted.sql` in the Supabase SQL editor. It is re-run safe and needs no secret.

Check: `select column_name from information_schema.columns where table_name = 'autopilot_opportunities' and column_name = 'posted';` returns one row. Until it is run, "Link the post" on a made draft says it needs this file, and nothing else changes.

Roll back: `alter table public.autopilot_opportunities drop column if exists posted;`

## 2. The job reaches SOCIA (about 10 minutes after step 1)

```sql
select status_code, left(content::text, 160) as answer, created
from net._http_response order by created desc limit 5;
```

- `200` with a summary such as `{"analysed":0,"looked":0,...}`: working. `{"stopped":"job_budget"}` is also fine: the day's background AI ceiling was reached.
- `401`: the secret in the job doesn't match Vercel's. Re-run step 1 with the exact value (no brackets, no extra spaces).
- `404`: the deployment doesn't have `/api/jobs/autopilot` yet. Check that main is deployed.

## 3. First real use (signed in, Growth, Pro or Scale)

1. Open `/autopilot`. The mode card and "Add footage" show. "Autopilot isn't set up yet" means step 1 didn't apply.
2. Choose **Suggest** (makes nothing, spends only the footage analysis: 51 credits per upload batch, as in Content Studio).
3. Add 3 to 6 clips. Within about 30 minutes ideas appear, each with a status and, where one is missing, the shot to film.
4. Only then try **Auto create**. It asks for a monthly credit budget first and makes at most the weekly number you set. It never posts.

## 4. Measuring what one Autopilot video really costs (needs your approval to spend)

The 3-credit price is the existing price for an AI-made video, not a measured one. To measure one build:

1. Pick an idea that shows **Ready to create** on your own test account, and copy its id and workspace. To find it:
   `select id, workspace_id, title from autopilot_opportunities where user_id = '<your user id>' and status = 'ready' order by updated_at desc limit 5;`
   If `workspace_id` isn't empty, add `--workspace <workspace_id>` to both commands below.
2. Dry check (no model call, nothing charged):
   `npx tsx --env-file=.env.local scripts/autopilot/measure-build.ts --owner <your user id> --opportunity <id> --plan-only`
3. Paid run, with a hard ceiling of at most $5 (the run stops before any request that could pass it):
   `SOCIA_EVAL_APPROVED=1 npx tsx --env-file=.env.local scripts/autopilot/measure-build.ts --owner <your user id> --opportunity <id> --max-usd 2 --run`

`--max-usd` is the same one budget the paid evaluations use (`~/.socia/eval-spend-ledger.jsonl`): the run refuses to start if earlier paid runs already used it up, and may spend only what is left. A higher `--max-usd` is how you raise it.

It makes that one video exactly as "Make this video" does (3 credits from that account, refunded if it fails, nothing posted), then prints the real cost by provider and whether the current price covers it. Any price change stays your decision.

It gives a cost and a verdict only when the cost ledger holds a row for every AI request the run sent, all settled. Otherwise it says "Incomplete" and gives neither, never $0. It refuses to start when `COST_GUARD_MODE` is `off`, because calls are tagged with the build's reference only through the cost guard.

Later Autopilot calls can be read back the same way. They carry their reference whenever the cost guard is on (shadow, the default) and its reservation succeeded; a call whose reservation failed is in the ledger without one, so this is a lower bound:

```sql
select ref_kind, count(*),
  sum(case when status in ('reserved', 'uncertain') then reserved_micro_usd
           when status = 'settled' then case when cost_unknown then reserved_micro_usd else coalesce(micro_usd, 0) end
           else 0 end) / 1e6 as usd
from cost_ledger where ref_kind in ('autopilot_build', 'autopilot_discover', 'autopilot_footage')
  and created_at > now() - interval '30 days' group by 1;
```

## 5. Email notices (prepared, off)

Autopilot sends email only when all three are set in Vercel, and the page keeps saying "bell only" until then:

1. A sender on the verified sociaos.com domain in Resend (the waitlist's domain works).
2. Vercel env: `RESEND_API_KEY` (already used by the waitlist), `AUTOPILOT_FROM_EMAIL` (for example `SOCIA <autopilot@sociaos.com>`), `AUTOPILOT_EMAIL=1`. Redeploy.
3. Set `AUTOPILOT_EMAIL=1` only for this check, on your own account first. Turn on Autopilot, add footage and wait for a "ready" or "one shot missing" notice. The email should arrive once, with the same words as the bell and a link into SOCIA. Customers can turn email off in Limits and preferences. Emails go to the account owner's address, not to admins. The link opens Autopilot in whichever brand is active, so an owner with several brands may need to switch.

There is no push channel; nothing is sent to phones.

## Safeguards already in place (nothing to set)

- No publishing: Autopilot only makes drafts.
- Credits: one charge per attempt (the ledger reference is the attempt), refunded on any failure, and opening the draft never charges again.
- Limits: the customer's weekly number and monthly credit budget; an unreadable ledger holds automatic videos, never counts as zero.
- Background: one discovery pass per brand per 20 quiet minutes and at most 8 a day; one automatic video per job run; results worked out once a day with reads only. Every model call is held to the existing cost guard (`COST_GUARD_MODE`, shadow by default) and the AI ceiling.

## Rollback

Each step undoes more. Use the first that is enough.

1. **One customer:** they set Autopilot to Off. Nothing runs for that brand.
2. **Stop the job everywhere** (keeps all data and the page):

   ```sql
   select cron.unschedule('socia-autopilot');
   ```

   Re-enable by running the cron part at the bottom of `supabase/autopilot.sql` again (with the secret).
3. **Turn off email:** remove `AUTOPILOT_EMAIL` in Vercel and redeploy.
4. **Remove Autopilot's data** (cannot be undone; drafts already made stay in Content Studio as normal projects):

   ```sql
   select cron.unschedule('socia-autopilot');
   drop table if exists public.autopilot_opportunities;
   drop table if exists public.autopilot_settings;
   ```

   The two added columns (`studio_projects.autopilot`, `studio_clips.feedback`) are harmless to keep. The page then shows "Autopilot isn't set up yet".
