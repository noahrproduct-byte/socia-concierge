# Cost ledger: notes for the reserve-and-settle slice

The cost ledger (`supabase/cost-ledger.sql`, `lib/costLedger/`) records every paid provider call. These were the
review notes to settle before its reservations were put in front of an action. Slice A2 (branch `reserve-settle`)
puts the guard (`lib/costLedger/guard.ts`) in front of every paid provider call, in shadow mode by default
(`COST_GUARD_MODE`). How each note was closed:

1. **It fails open on every unrecorded reason.** Closed. In enforce mode an erroring ledger (an error, a timeout
   past 2 s, or no service key) refuses background and free work and lets user work through with an admin alarm
   (a person is waiting, and `aiBudgetDenied`, credits and the rate limits still stand in front of it). Not
   installed stays a no-op in every mode. In shadow nothing is refused.
2. **Unknown cost reserves nothing.** Closed. Every wired call has an upper-bound estimate (Claude: prompt,
   max_tokens and the retry; AssemblyAI: the audio's length or four hours; ElevenLabs: length or characters;
   Higgsfield: the provider's quote; Vizard: minutes at the placeholder price; Microlink: plan share). With no
   estimate, enforce refuses (`no_estimate`) and shadow reserves a provider-wide bound and says so on the row.
3. **A repeated key skips the ceiling.** Closed. A repeated reservation key returns the earlier row and its
   status; the guard never treats it as permission: enforce refuses (`duplicate`), shadow runs the call under its
   own row flagged `duplicate`. Retries use numbered attempts (`#1`, `#2`), the next only after the last was
   released, bounded by `lib/costLedger/retries.ts`.
4. **Recorder keys collide with natural reservation keys.** Closed. Guard keys start with `reserve:` (enforced in
   `socia_cost_guard_reserve`); `socia_cost_record` refuses that key space (`key_space`) and settles a reservation
   only when told its key (`p_reservation_key`, matching its numbered attempts).
5. **One global lock.** Closed. Running totals (`cost_ledger_totals`, kept by statement-level triggers) replace
   the sums. Account scopes and the background source are row-locked (strict); the shared system scopes are
   striped and read without a lock, so their ceiling can be passed by at most the reservations in flight at the
   same instant. Every statement applies all of its totals changes in one order, and a reservation takes its locks
   up front in that order, so SOCIA's ledger statements can't deadlock with each other; an account deletion
   removes its own leftover totals rows with SKIP LOCKED and never waits on them. No advisory locks remain.
6. **No per-source or per-feature ceilings.** Closed for sources: account per source per month and system per
   source per day, plus system day and month. Per-feature ceilings are not built (deferred: no feature needs one
   the source ceilings don't already give; the per-hour rate limits stay per feature).
7. **Stale reservations never expire.** Closed. `expires_at` on every reservation; `socia_cost_sweep` (called by
   the existing every-minute `/api/jobs/ai-poll`) turns overdue ones uncertain and settles old unreadable ones as
   unknown; `lib/costLedger/sweep.ts` reconciles Higgsfield and Vizard rows against their jobs.
8. **A failed settle or release is not retried.** Closed. Each move is tried three times; one that still fails
   is caught by the sweep (expired, then uncertain, then settled at its reserved amount or reconciled).
9. **Record takes no lock.** Closed. A record moves the running totals in its own transaction, through the same
   row locks a strict reservation holds, so a strict ceiling also counts costs recorded meanwhile.
10. **Month boundary.** Kept as the rule, documented: a pending row counts in every period until settled; a
    settled row counts in the period of `settled_at`. Reports should group by `settled_at` (the admin page's
    by-source figures read the totals, which do).

Review round 3 (two reviews of the branch, 2026-12-07) added: recording over main's SQL exactly as main records
(missing functions tracked per function and signature, a test running every paid call over main's SQL); one 2 s
budget before a provider call and nothing awaited after it; supabase/cost-ledger-after.sql for indexes built
concurrently and rules validated without a write lock; a record that comes before its reservation takes the
reservation's key; late real costs after a sweep become adjustments; would_refuse only for what enforce would
refuse (guard_note for the rest).
