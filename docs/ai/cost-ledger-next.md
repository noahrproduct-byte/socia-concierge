# Cost ledger: notes for the reserve-and-settle slice

The cost ledger (`supabase/cost-ledger.sql`, `lib/costLedger/`) records every paid provider call. Its
reservation functions are built and tested, but no customer action calls them yet. These are the review notes
to settle before any of them is put in front of an action, so they are not lost.

1. **It fails open on every unrecorded reason.** `reserveCost` returns `allowed: true` for `not_installed`,
   `no_service` and `error` alike. The slice must decide which to refuse on; `error` is the obvious one.
2. **Unknown cost reserves nothing.** An entry with `micros: null` reserves 0, so a call whose price is
   unknown passes every ceiling.
3. **A repeated key skips the ceiling.** The second reserve with the same key returns the first row
   (`created: false`) without checking the ceiling. That row may be `settled` or `released`; its `status` is
   returned and must be read, never taken as a live reservation.
4. **Recorder keys collide with natural reservation keys.** `recordCost` already uses `generation_job:<id>`
   (and `vizard:<project>`). A reservation keyed the same way for the same job finds the recorded row, not a
   new reservation. Reservations need their own key space (for example `reserve:generation_job:<id>`), or the
   recorder must settle the reservation instead of recording.
5. **One global lock.** Every reservation takes `socia_cost:system`, then the owner's lock, so reservations run
   one at a time across all accounts. Fine for a few expensive jobs; not for every call.
6. **No per-source or per-feature ceilings.** Only an account ceiling and a system ceiling exist. Nothing limits
   `user`, `background` or `free` work separately, or a single feature.
7. **Stale reservations never expire.** Nothing sweeps `reserved` or `uncertain` rows. `pendingReservations`
   lists them; a job must settle, release or mark each one, or it counts forever.
8. **A failed settle or release is not retried.** If `settleCost` or `releaseCost` fails, the reservation keeps
   counting at its reserved amount and nothing tries again.
9. **Record takes no lock.** `socia_cost_record` never waits, so a cost recorded while a reservation is summing
   is not in that sum. A ceiling can be overshot by calls that were already paid for.
10. **Month boundary.** A pending row counts in every period until it is settled; a settled row counts in the
    period of `settled_at`. A reservation made on the 31st and settled on the 1st counts in the new month only.
    Reports that group by `created_at` will place it in the old month.
