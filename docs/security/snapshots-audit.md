# Checking for planted rows (competitor snapshots, analysis jobs, playbooks)

Until `supabase/competitor-snapshots-server-only.sql` ran, a signed-in browser session could write its own rows in
`ig_competitor_snapshots` and `intelligence_jobs`, and its own niche playbook keys in `niche_trends`. After the file
runs, only SOCIA's server can. These queries find rows that SOCIA's server would not have written.

## Deploy order

1. Merge and deploy the code from the pull request. Wait until the deploy is live.
2. Then run `supabase/competitor-snapshots-server-only.sql` in the SQL editor. Running it before the code is live
   would empty every competitor view and stop analysis jobs being recorded until the code is live.
3. Then run the three read-only queries below.
4. Only if they return rows you want gone, run the optional cleanup block at the end of the SQL file.

## What customers may notice

- Music from a former team member: a sound uploaded by someone who is no longer on the team no longer plays in old
  cuts. The cut keeps its music exactly as saved; it just plays without it, and the editor says "This video's music
  isn't available to this account any more. Your video is unchanged. Pick another sound to replace it." The owner
  sees that sound in the playlist with "Uploaded by someone no longer on your team. You can remove it." and can remove
  it. Members don't see it.
- Rarely, and only for a moment: if SOCIA can't read the team list, a current member's sound is missing from the
  playlist for that load, a cut using it plays without it and the editor says "This video's music couldn't be loaded
  just now. Nothing was removed." with a Try again button, and changing that sound asks to try again. Nothing is
  removed or changed.
- A full niche scan that was running when the owner's plan lost full niche research stops with "Your plan no longer
  includes full niche research, so this research stopped."

Nothing else changes for customers.

## How to run them

1. Open Supabase, then SQL Editor, then New query.
2. Paste one query at a time and run it. They only read; nothing changes.
3. If a query returns rows, note the user ids and decide whether to remove them.
4. To remove them, use the optional cleanup block at the bottom of
   `supabase/competitor-snapshots-server-only.sql`. It is commented out and never runs with the file. It deletes
   exactly what these three queries list.

The code already ignores these rows: future-dated snapshots stay out of Trending, invalid jobs are failed before any
paid step, and a playbook naming someone else's workspace runs nothing. The table records no time of its own for when a
snapshot was written, so a snapshot dated in the future is ignored only while that date is still ahead. Removing such
rows is the way to make sure.

## A. Snapshots dated in the future

```sql
select user_id, handle, fetched_at from public.ig_competitor_snapshots
 where fetched_at > now() + interval '5 minutes' order by fetched_at desc;
```

## B. Analysis jobs with a future time or negative attempts

```sql
select id, user_id, workspace_id, kind, status, attempts, created_at, finished_at
  from public.intelligence_jobs
 where created_at > now() + interval '5 minutes'
    or finished_at > now() + interval '5 minutes'
    or attempts < 0
 order by created_at desc;
```

## C. Playbooks naming a workspace their user does not own

A playbook key is `<user id>:playbook:v1` (the default brand) or `<user id>:<workspace id>:playbook:v1`.

```sql
select n.niche, n.updated_at from public.niche_trends n
 where n.niche ~ ':playbook:v[0-9]+$'
   and split_part(n.niche, ':', 2) <> 'playbook'
   and not exists (select 1 from public.workspaces w
                    where w.id::text = split_part(n.niche, ':', 2)
                      and w.owner_id::text = split_part(n.niche, ':', 1));
```
