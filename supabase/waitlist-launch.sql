-- The road to 100 (app/waitlist): every waitlist address gets a permanent
-- number, and the first 100 get a personal launch discount code.
--
--   position     1, 2, 3 ... in the order people joined, never reused or
--                changed. Rows that were already there get theirs from their
--                original created_at, oldest first.
--   promo_code   only for positions 1 to 100: a personal code, unique. It is
--                SOCIA's own record; the matching Stripe promotion code is made
--                at checkout, for that person's Stripe customer only, once
--                SOCIA has launched (lib/waitlist/discount.ts).
--   stripe_promotion_code_id   the Stripe promotion code once it exists.
--   launch_email_sent_at       when the launch email went to this address.
--
-- Numbers are given by an insert trigger under a transaction lock, so two
-- people joining at the same moment can never get the same number, whichever
-- code adds the row. public.waitlist_join(email, source) is how the page adds
-- one: a second try with the same address returns the first try's row instead
-- of adding one. Only SOCIA's server (service role) may call it. total is the
-- highest number ever given (waitlist_position_mark), which is what decides
-- the first 100.
--
-- Order: deploy first, then run this (after waitlist.sql). Until it runs, the
-- page takes sign-ups without numbers and sends no email; afterwards the admin
-- page's "Send unsent welcome emails" gives everyone their number and code.
-- Safe to re-run.

alter table public.waitlist_signups add column if not exists position integer;
alter table public.waitlist_signups add column if not exists promo_code text;
alter table public.waitlist_signups add column if not exists stripe_promotion_code_id text;
alter table public.waitlist_signups add column if not exists launch_email_sent_at timestamptz;

create unique index if not exists waitlist_signups_position_key on public.waitlist_signups (position);
create unique index if not exists waitlist_signups_promo_code_key on public.waitlist_signups (promo_code);

-- A personal code: SOCIA-068-7F3A9C (the number, then six random characters).
create or replace function public.waitlist_promo_code(p_position integer)
returns text language sql volatile set search_path = public, pg_temp as $$
  select 'SOCIA-' || lpad(p_position::text, 3, '0') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
$$;

begin;

-- The highest number ever given, so a number is never given twice even after
-- the newest row is removed. Kept by an after-insert trigger, so an insert
-- skipped as a duplicate leaves no gap.
create table if not exists public.waitlist_position_mark (
  id boolean primary key default true check (id),
  last_position integer not null default 0
);
alter table public.waitlist_position_mark enable row level security;
revoke all on public.waitlist_position_mark from anon, authenticated;
grant all on public.waitlist_position_mark to service_role;
insert into public.waitlist_position_mark (id, last_position) values (true, 0) on conflict (id) do nothing;

create or replace function public.waitlist_mark_position()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.waitlist_position_mark set last_position = greatest(last_position, new.position) where id;
  return null;
end $$;

-- Every insert gets the next number under the same lock, whichever code adds
-- the row, so a sign-up that arrives while this runs still gets a number.
create or replace function public.waitlist_assign_position()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtext('socia_waitlist_position'));
  select greatest(coalesce((select last_position from public.waitlist_position_mark where id), 0),
                  coalesce((select last_position from public.waitlist_position_mark where id), 0)) + 1
    into new.position;
  new.promo_code := case when new.position <= 100 then public.waitlist_promo_code(new.position) end;
  new.stripe_promotion_code_id := null;
  new.launch_email_sent_at := null;
  return new;
end $$;

drop trigger if exists waitlist_signups_position on public.waitlist_signups;
create trigger waitlist_signups_position before insert on public.waitlist_signups
  for each row execute function public.waitlist_assign_position();
drop trigger if exists waitlist_signups_mark on public.waitlist_signups;
create trigger waitlist_signups_mark after insert on public.waitlist_signups
  for each row execute function public.waitlist_mark_position();

-- Numbers for rows that were already there, oldest first, after any numbered rows.
do $$
begin
  perform pg_advisory_xact_lock(hashtext('socia_waitlist_position'));
  with numbered as (
    select id, (select coalesce(max(position), 0) from public.waitlist_signups)
             + row_number() over (order by created_at, id) as n
    from public.waitlist_signups where position is null
  )
  update public.waitlist_signups w set position = numbered.n from numbered where w.id = numbered.id;
  update public.waitlist_signups set promo_code = public.waitlist_promo_code(position)
  where position <= 100 and promo_code is null;
  update public.waitlist_position_mark
     set last_position = greatest(last_position, (select coalesce(max(position), 0) from public.waitlist_signups)) where id;
end $$;

alter table public.waitlist_signups alter column position set not null;
do $$ begin
  alter table public.waitlist_signups add constraint waitlist_signups_position_positive check (position > 0);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.waitlist_signups add constraint waitlist_signups_code_first_100 check (promo_code is null or position <= 100);
exception when duplicate_object then null; end $$;

commit;

-- Join, or find the row this address already has. created = false for an address that was already there.
create or replace function public.waitlist_join(p_email text, p_source text)
returns table (row_id uuid, row_position integer, row_promo_code text, created boolean, total integer)
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text := lower(btrim(p_email));
  v_row public.waitlist_signups%rowtype;
begin
  perform pg_advisory_xact_lock(hashtext('socia_waitlist_position'));
  select * into v_row from public.waitlist_signups where email = v_email;
  if found then
    return query select v_row.id, v_row.position, v_row.promo_code, false, (select last_position from public.waitlist_position_mark where id);
    return;
  end if;
  insert into public.waitlist_signups (email, source) values (v_email, p_source) returning * into v_row;
  return query select v_row.id, v_row.position, v_row.promo_code, true, (select last_position from public.waitlist_position_mark where id);
end $$;

revoke all on function public.waitlist_join(text, text) from public, anon, authenticated;
revoke all on function public.waitlist_promo_code(integer) from public, anon, authenticated;
revoke all on function public.waitlist_assign_position() from public, anon, authenticated;
revoke all on function public.waitlist_mark_position() from public, anon, authenticated;
grant execute on function public.waitlist_join(text, text) to service_role;
grant execute on function public.waitlist_promo_code(integer) to service_role;
