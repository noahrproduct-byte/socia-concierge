# Niche playbook guard: deploy order and checking for planted rows

Until `supabase/niche-playbook-guard.sql` runs, a signed-in browser session can write its own niche playbook keys in
`niche_trends` (`<user id>:playbook:v1` or `<user id>:<workspace id>:playbook:v1`). The weekly refresh picks the
oldest playbooks across every customer, so planted keys with an old date could hold other customers' refresh back,
and a key naming another customer's workspace could make a job run as this user in that brand. After the file runs,
only SOCIA's server can write a playbook key. The code from the same pull request already skips any niche-scan job or
playbook key naming a workspace its user does not own (`lib/nicheScan/run.ts` `ctxLookup`), and leaves a key alone
when the workspaces read fails.

Competitor caches (`ig_competitor_snapshots`, discovered accounts and content) are covered separately by
`supabase/competitor-caches-server-only.sql`, and analysis jobs (`intelligence_jobs`) by
`supabase/intelligence-jobs-server-only.sql` with its check `supabase/intelligence-jobs-check.sql`. These files can
run in any order.

## Deploy order

1. Merge and deploy the code from the pull request. Wait until the deploy is live.
2. Then run `supabase/niche-playbook-guard.sql` in the SQL editor. It needs `socia_is_privileged()`
   (`plans-and-usage.sql`); without it the file changes nothing and prints a notice.
3. Then run the read-only query below.
4. Only if it returns rows you want gone, run the optional cleanup block at the end of the SQL file.

## What customers may notice

These come from the music rules in the same pull request, not from the SQL.

- Music from a former team member: a sound uploaded by someone who is no longer on the team no longer plays in old
  cuts. The cut keeps its music exactly as saved; it just plays without it, and the editor says "This video's music
  isn't available to this account any more. Your video is unchanged. Pick another sound to replace it." The owner
  sees that sound in the playlist with "Uploaded by someone no longer on your team. You can remove it." and can remove
  it. Members don't see it.
- Rarely, and only for a moment: if SOCIA can't read the team list, a current member's sound is missing from the
  playlist for that load, a cut using it plays without it and the editor says "This video's music couldn't be loaded
  just now. Nothing was removed." with a Try again button, and changing that sound asks to try again. Nothing is
  removed or changed.

Nothing else changes for customers.

## How to run the query

1. Open Supabase, then SQL Editor, then New query.
2. Paste the query and run it. It only reads; nothing changes.
3. If it returns rows, note the keys and decide whether to remove them.
4. To remove them, use the optional cleanup block at the bottom of `supabase/niche-playbook-guard.sql`. It is
   commented out and never runs with the file. It deletes exactly what this query lists.

The code already ignores these rows: a playbook naming someone else's workspace runs nothing. Removing them keeps the
table clean.

## Playbooks naming a workspace their user does not own

```sql
select n.niche, n.updated_at from public.niche_trends n
 where n.niche ~ ':playbook:v[0-9]+$'
   and split_part(n.niche, ':', 2) <> 'playbook'
   and not exists (select 1 from public.workspaces w
                    where w.id::text = split_part(n.niche, ':', 2)
                      and w.owner_id::text = split_part(n.niche, ':', 1));
```
