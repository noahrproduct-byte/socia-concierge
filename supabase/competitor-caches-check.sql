-- READ ONLY. Looks for Instagram cache rows that look planted (docs/security/competitor-caches-2026-12-07.md).
-- Changes nothing. Run it in the Supabase SQL editor after the ws-caches deploy; set deployed_at below first.
--
-- A row the server saves after the deploy carries the server's mark (media[0].sig, an HMAC only the server can
-- make; this query can only see whether one is there, not check it, since the key never goes into SQL). Listed,
-- with the reasons:
--   - no mark, read after the deploy: the server did not write it (an owner's own session did, before
--     competitor-caches-server-only.sql ran). Never used by another brand's Trending, but worth a look;
--   - a read time in the future;
--   - followers more than 3 times above or below the median of other brands' reads of the same account;
--   - top views more than 5 times the median of other brands' reads of the same account.
-- An account only one brand reads has nothing to compare with, so the last two never list it.

with params as (
  -- The moment the ws-caches branch went live, in UTC. Edit before running.
  select timestamptz '2026-12-08 00:00:00+00' as deployed_at
),
snap as (
  select
    s.user_id, s.handle, s.fetched_at, s.followers,
    (jsonb_typeof(s.media) = 'array' and jsonb_array_length(s.media) > 0
      and coalesce(s.media -> 0 ->> 'sig', '') ~ '^[0-9a-f]{64}$') as has_mark,
    (select max((m ->> 'views')::numeric)
       from jsonb_array_elements(case when jsonb_typeof(s.media) = 'array' then s.media else '[]'::jsonb end) m
      where jsonb_typeof(m) = 'object' and coalesce(m ->> 'views', '') ~ '^[0-9]+(\.[0-9]+)?$') as top_views
  from public.ig_competitor_snapshots s
),
compared as (
  select r.*,
    (select percentile_cont(0.5) within group (order by o.followers) from snap o
      where o.handle = r.handle and o.user_id <> r.user_id and o.followers is not null) as others_followers,
    (select percentile_cont(0.5) within group (order by o.top_views) from snap o
      where o.handle = r.handle and o.user_id <> r.user_id and o.top_views is not null) as others_top_views
  from snap r
),
flagged as (
  select user_id, handle, fetched_at, followers, top_views, others_followers, others_top_views,
    array_remove(array[
      case when not has_mark and fetched_at > (select deployed_at from params) then 'no server mark, read after the deploy' end,
      case when fetched_at > now() + interval '1 minute' then 'read time in the future' end,
      case when others_followers > 0 and followers is not null
             and (followers > others_followers * 3 or followers * 3 < others_followers) then 'followers far from other brands'' reads of this account' end,
      case when others_top_views > 0 and top_views > others_top_views * 5 then 'views far above other brands'' reads of this account' end
    ], null) as reasons
  from compared
)
select user_id, handle, fetched_at, followers, top_views, others_followers, others_top_views, reasons
from flagged
where cardinality(reasons) > 0
order by fetched_at desc;
