-- Research plan R0.5: the relevance check's verdict for each suggested account (lib/research/relevance.ts).
-- Additive only: one nullable column. location and category already exist and stay as they are.
-- Safe to run more than once. Nothing reads or writes this column until RELEVANCE_CHECK is "1".
--
-- verdict holds: rule_v, checked_at, use (niche | inspiration | no), reason, fails, evidence, language, place,
-- bait_share, and, when the model check ran, category, products, audience, type and why.
-- classification is free text, so the new values "similar" and "inspiration" need no constraint change.

alter table public.discovered_accounts add column if not exists verdict jsonb;
