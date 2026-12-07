-- Editing knowledge rollout, ROLLBACK. Removes only what this pack created,
-- as recorded by editing-knowledge-baseline.sql, and nothing that was there
-- before. Guide: docs/editing-knowledge/PRODUCTION-ROLLOUT.md ("Rolling back").
--
-- Dashboard -> SQL Editor -> New query -> paste this whole file -> Run. It
-- ends with one table: every object it removed or kept, and why.
--
-- HOW IT KNOWS WHAT THE PACK CREATED
--   Before the files ran, editing-knowledge-baseline.sql recorded, for every
--   table, column, constraint, index, function, trigger and policy the four
--   files can create, whether it already existed. This file removes an object
--   only when the baseline recorded it as NOT there and it is there now.
--   Everything recorded as already there is kept, whoever made it: a table, a
--   column on an existing table, an index, a function or a policy.
--   No starting point recorded (the baseline file never ran, or this rollback
--   already ran and removed it): it removes NOTHING and says so. That covers a
--   database where the files were applied earlier by hand: those objects were
--   there before any baseline, so they are never removed by this file.
--
-- WHAT IT DOES TO DATA
--   It deletes no row of a brand's and nothing that was there before the
--   baseline. What it does delete is SOCIA's own: dropping a table the pack
--   created drops the rows in it, and it removes the seed's techniques added
--   since the baseline (below). It refuses (stops with a message, changing
--   nothing) while any table it would drop holds a brand's data:
--     editing_preferences, reference_videos   any row at all
--     editing_knowledge_accounts              any row (an enabled account: remove it first, on purpose)
--     editing_knowledge_history               any row about a brand (preferences, references, patterns)
--   Dropped with their rows, as they hold no customer data:
--     editing_techniques                      SOCIA's techniques: the seed's, any an admin added, and
--                                             any admin change to them
--     editing_knowledge_history               when it holds only the techniques' history
--   edit_patterns: if the pack created it (the baseline recorded it absent),
--   it is dropped only while it holds no row; with rows (the niche scan writes
--   it), it is kept like a pre-existing table.
--   editing_techniques, when it was there before: the techniques the seed
--   added since the baseline (a seed version, and an id the baseline did not
--   record) are deleted, with their history rows written since the baseline,
--   so applying the pack again puts them back exactly as the postcheck
--   expects. An admin's change to one of them goes with it (the report counts
--   them). Techniques that were there before, and any made since outside the
--   seed (no seed version), stay.
--   Columns the pack added to a table that is kept (on edit_patterns:
--   workspace_id, contradictions, explanation, explanation_basis,
--   reference_ids, version; on editing_techniques: seed_version, reach, detail) are dropped
--   WITH their contents. It refuses while any row holds a value other than
--   the column's default in one of them (version and change_* are
--   bookkeeping and do not count; the report says how many held one).
--   Right after the rollout, and while EDITING_KNOWLEDGE is off, nothing in
--   the product writes any of this, so the refusals do not fire. Run later,
--   they protect what was written since.
--   Other rows the files added to, or changed in, a table that was already
--   there stay (a seed technique the seed raised to a higher seed version,
--   history of what was there before). It never turns row level security off
--   and never grants anything back: removing a policy or a revoke can only
--   narrow access.
--   It does not restore a function body the files replaced, or the old
--   four-argument socia_ek_history_write editing-knowledge.sql drops.
--   It never touches workspaces, auth.users, socia_guard_workspace_fk() or
--   any other object.
--
-- Safe to run again: the second run finds no starting point and removes
-- nothing. Safe after a partial apply: it removes only what exists. It runs as
-- one statement (the do block): it either finishes or changes nothing.
--
-- LOCKS: dropping a table or column that references workspaces or auth.users
-- briefly takes an exclusive lock on those tables too (sign in and every
-- brand read wait for it, normally milliseconds). The 5 second lock timeout
-- makes it stop with an error, changing nothing, rather than queue behind a
-- busy session. If it stops on the timeout, run it again.

create temp table if not exists ek_rollback_report (ord serial, action text, object text, detail text);
truncate pg_temp.ek_rollback_report;

do $rollback$
declare
  r record;
  n bigint;
  refuse text[] := '{}';
  drop_tables text[] := '{}';
  keep_tables text[] := '{}';
  -- A table this rollout created but that is kept (edit_patterns with rows): its own file's objects stay with it.
  kept_created text[] := '{}';
  bookkeeping constant text[] := array['version', 'change_kind', 'change_reason', 'change_by'];
  customer constant text[] := array['editing_preferences', 'reference_videos', 'editing_knowledge_accounts'];
  def text;
  since timestamptz;
  seeded text[] := '{}';
  edited bigint := 0;
begin
  perform set_config('lock_timeout', '5s', true);

  -- (Dynamic, so the check runs on a database where the table is not there.)
  n := 0;
  if to_regclass('public.editing_knowledge_rollout_baseline') is not null then
    execute 'select count(*) from public.editing_knowledge_rollout_baseline where kind = ''baseline''' into n;
  end if;
  if n = 0 then
    insert into pg_temp.ek_rollback_report (action, object, detail) values ('nothing removed', '',
      'No starting point is recorded: editing-knowledge-baseline.sql did not run before the files, or this rollback already ran. '
      || 'Without one it cannot tell what this pack created from what was there before, so it removed nothing.');
    -- An interrupted baseline run can leave its table with nothing in it; that table is this pack's and holds nothing.
    if to_regclass('public.editing_knowledge_rollout_baseline') is not null then
      drop table public.editing_knowledge_rollout_baseline;
      insert into pg_temp.ek_rollback_report (action, object, detail) values ('removed', 'table public.editing_knowledge_rollout_baseline', 'empty (nothing was recorded)');
    end if;
    return;
  end if;

  -- Tables: drop the ones the pack created, keep the rest.
  for r in select b.tbl, b.step, b.existed from public.editing_knowledge_rollout_baseline b
           where b.kind = 'table' and to_regclass('public.' || b.tbl) is not null order by b.step, b.tbl loop
    if r.existed then
      keep_tables := keep_tables || r.tbl;
      continue;
    end if;
    -- Lock first, so no row can be written between the count and the drop.
    execute format('lock table public.%I in access exclusive mode', r.tbl);
    if r.tbl = 'edit_patterns' then
      execute 'select count(*) from public.edit_patterns' into n;
      if n > 0 then
        keep_tables := keep_tables || r.tbl;
        kept_created := kept_created || (r.tbl || '|' || r.step);
        insert into pg_temp.ek_rollback_report (action, object, detail) values ('kept', 'table public.edit_patterns',
          'created by this rollout, but holds ' || n || ' rows (the niche scan''s patterns); kept with its rows');
        continue;
      end if;
    elsif r.tbl = any (customer) then
      execute format('select count(*) from public.%I', r.tbl) into n;
      if n > 0 then
        refuse := refuse || format('%s holds %s rows', r.tbl, n);
      end if;
    elsif r.tbl = 'editing_knowledge_history' then
      select count(*) into n from public.editing_knowledge_history where library <> 'techniques';
      if n > 0 then
        refuse := refuse || format('editing_knowledge_history holds %s rows about brands'' preferences, references or patterns', n);
      end if;
    end if;
    drop_tables := drop_tables || r.tbl;
  end loop;

  -- editing_techniques was there before: delete the techniques the seed added since the
  -- baseline (a seed version and an id it did not record), and their history written since,
  -- so the seed puts them back as new when the pack is applied again. SOCIA's own rows; a
  -- refusal below undoes this too.
  if 'editing_techniques' = any (keep_tables)
     and exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.editing_techniques') and a.attname = 'seed_version' and not a.attisdropped) then
    select b.recorded_at into since from public.editing_knowledge_rollout_baseline b where b.kind = 'baseline';
    lock table public.editing_techniques in access exclusive mode;
    execute 'select coalesce(array_agg(t.id order by t.id), ''{}''), count(*) filter (where t.version > 1)
      from public.editing_techniques t
      where t.seed_version is not null
        and not exists (select 1 from public.editing_knowledge_rollout_baseline b where b.kind = ''technique'' and b.obj = t.id)'
      into seeded, edited;
    if cardinality(seeded) > 0 then
      execute 'delete from public.editing_techniques where id = any ($1)' using seeded;
      if to_regclass('public.editing_knowledge_history') is not null then
        delete from public.editing_knowledge_history h
        where h.library = 'techniques' and h.entry_id = any (seeded) and h.changed_at >= since;
      end if;
      insert into pg_temp.ek_rollback_report (action, object, detail) values ('removed', cardinality(seeded) || ' rows of public.editing_techniques',
        'the seed''s techniques added since the starting point, with their history since then'
        || case when edited > 0 then '; ' || edited || ' of them had been changed since, and those changes went with them' else '' end);
    end if;
  end if;

  -- Columns the pack added to a table that stays: refuse while one holds a value.
  for r in select b.tbl, b.obj from public.editing_knowledge_rollout_baseline b
           where b.kind = 'column' and not b.existed and b.tbl = any (keep_tables)
             and not ((b.tbl || '|' || b.step) = any (kept_created))
             and not (b.obj = any (bookkeeping))
             and exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || b.tbl) and a.attname = b.obj and not a.attisdropped) loop
    select pg_get_expr(d.adbin, d.adrelid) into def
    from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = to_regclass('public.' || r.tbl) and a.attname = r.obj;
    execute format('lock table public.%I in access exclusive mode', r.tbl);
    execute format('select count(*) from public.%I where %I is distinct from %s', r.tbl, r.obj, coalesce(def, 'null')) into n;
    if n > 0 then
      refuse := refuse || format('%s.%s holds a value in %s rows', r.tbl, r.obj, n);
    end if;
  end loop;

  if array_length(refuse, 1) > 0 then
    raise exception 'Nothing was rolled back: %. These are brands'' data, written after the rollout. Ask before going further; do not delete them to make the rollback run.',
      array_to_string(refuse, '; ') using errcode = '55000';
  end if;

  -- On the tables that stay: what the pack added to them, newest kind first.
  for r in select b.kind, b.tbl, b.obj, b.name from public.editing_knowledge_rollout_baseline b
           where not b.existed and b.tbl = any (keep_tables)
             and not ((b.tbl || '|' || b.step) = any (kept_created))
             and b.kind in ('policy', 'trigger', 'constraint', 'index', 'column')
           order by case b.kind when 'policy' then 1 when 'trigger' then 2 when 'constraint' then 3 when 'index' then 4 else 5 end, b.name loop
    if r.kind = 'policy' and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = r.tbl and p.policyname = r.obj) then
      execute format('drop policy %I on public.%I', r.obj, r.tbl);
    elsif r.kind = 'trigger' and exists (select 1 from pg_trigger t where t.tgrelid = to_regclass('public.' || r.tbl) and t.tgname = r.obj and not t.tgisinternal) then
      execute format('drop trigger %I on public.%I', r.obj, r.tbl);
    elsif r.kind = 'constraint' and exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.' || r.tbl) and c.conname = r.obj) then
      execute format('alter table public.%I drop constraint %I', r.tbl, r.obj);
    elsif r.kind = 'index' and exists (select 1 from pg_index i where i.indexrelid = to_regclass('public.' || r.obj) and i.indrelid = to_regclass('public.' || r.tbl)) then
      execute format('drop index public.%I', r.obj);
    elsif r.kind = 'column' and exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || r.tbl) and a.attname = r.obj and not a.attisdropped) then
      select pg_get_expr(d.adbin, d.adrelid) into def
      from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where a.attrelid = to_regclass('public.' || r.tbl) and a.attname = r.obj;
      execute format('select count(*) from public.%I where %I is distinct from %s', r.tbl, r.obj, coalesce(def, 'null')) into n;
      execute format('alter table public.%I drop column %I', r.tbl, r.obj);
    else
      continue;
    end if;
    insert into pg_temp.ek_rollback_report (action, object, detail) values ('removed', r.kind || ' ' || r.name,
      case when r.kind <> 'column' then 'added by this rollout to a table that stays'
           when n = 0 then 'added by this rollout to a table that stays; no row held a value other than its default'
           else 'added by this rollout to a table that stays; dropped with its contents: ' || n
                || ' rows held a value other than its default (bookkeeping, which does not stop the rollback)' end);
  end loop;

  -- The tables the pack created, with their rows, triggers, policies, indexes and checks.
  -- RESTRICT: if anything else was built on one since, this stops instead of dropping that too.
  foreach def in array drop_tables loop
    execute format('select count(*) from public.%I', def) into n;
    execute format('drop table public.%I restrict', def);
    insert into pg_temp.ek_rollback_report (action, object, detail) values ('removed', 'table public.' || def,
      'created by this rollout; dropped with its ' || n || ' rows');
  end loop;

  -- Functions the pack created. RESTRICT (the default): one still in use by something kept stops the rollback.
  for r in select b.obj, b.name from public.editing_knowledge_rollout_baseline b
           where b.kind = 'function' and not b.existed and to_regprocedure(b.obj) is not null order by b.name loop
    execute format('drop function %s', to_regprocedure(r.obj)::text);
    insert into pg_temp.ek_rollback_report (action, object, detail) values ('removed', 'function ' || r.name, 'created by this rollout');
  end loop;

  -- What stays because it was there before.
  insert into pg_temp.ek_rollback_report (action, object, detail)
  select 'kept', b.kind || ' ' || b.name, 'there before the rollout'
  from public.editing_knowledge_rollout_baseline b
  where b.existed and b.kind in ('table', 'column', 'constraint', 'index', 'function', 'trigger', 'policy')
  order by b.step, b.kind, b.name;

  -- Last, the starting point itself: the pack is rolled back, so a second run does nothing.
  drop table public.editing_knowledge_rollout_baseline;
  insert into pg_temp.ek_rollback_report (action, object, detail) values ('removed', 'table public.editing_knowledge_rollout_baseline',
    'the recorded starting point; run editing-knowledge-baseline.sql again before applying the files again');

  if not exists (select 1 from pg_temp.ek_rollback_report where action = 'removed' and object <> 'table public.editing_knowledge_rollout_baseline') then
    insert into pg_temp.ek_rollback_report (action, object, detail) values ('nothing removed', '', 'none of the pack''s objects had been created since the starting point');
  end if;
end
$rollback$;

select action, object, detail from pg_temp.ek_rollback_report order by case action when 'nothing removed' then 0 when 'removed' then 1 else 2 end, ord;
