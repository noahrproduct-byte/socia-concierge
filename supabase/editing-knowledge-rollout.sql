-- Editing knowledge, account by account (P25.1; lib/editingKnowledge/flag.ts,
-- docs/editing-knowledge/README.md "Rollout").
--
-- One table: the accounts the AI editor reads the editing knowledge for. An
-- account is a workspace owner (auth.users id); every brand it owns is covered,
-- and team members working in those brands get it too. Off for everyone else.
-- The server also needs EDITING_KNOWLEDGE=1 (the master switch); the list alone
-- turns nothing on.
--
-- Server only: row level security on, no policy, and no privilege for anon or
-- authenticated, so no customer session can read the list or add itself to it.
-- Only SOCIA's server (service role) and the SQL editor reach it.
--
-- Enable one account (takes effect on its next cut, no redeploy):
--   insert into public.editing_knowledge_accounts (user_id, note)
--   values ('<account id>', 'test account') on conflict (user_id) do nothing;
-- Disable one account (next cut):
--   delete from public.editing_knowledge_accounts where user_id = '<account id>';
-- Turn it off for every account (next cut):
--   delete from public.editing_knowledge_accounts;
--
-- Run AFTER editing-knowledge.sql. Dashboard -> SQL Editor -> New query -> paste
-- -> Run. Safe to re-run: it creates the table only if it is missing and never
-- touches its rows.

create table if not exists public.editing_knowledge_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text check (note is null or char_length(note) <= 200),
  added_at timestamptz not null default now()
);

comment on table public.editing_knowledge_accounts is
  'Accounts (workspace owners) the AI editor reads the editing knowledge for, while EDITING_KNOWLEDGE=1. Server only. lib/editingKnowledge/flag.ts';

alter table public.editing_knowledge_accounts enable row level security;

-- Supabase grants every new table in public to anon and authenticated by default; take that back.
revoke all on public.editing_knowledge_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.editing_knowledge_accounts to service_role;
