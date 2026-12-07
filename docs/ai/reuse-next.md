# Reuse: what is left after slice C2

Slice C2 (branch `reuse-covers-transcripts`) made these reads happen once: Discover cover styles (per customer),
transcripts of a customer's own footage (per customer), and reference breakdowns (per customer and brand). See
`docs/finance/analysis-reuse-map.md` for the overlaps. Two pieces were left for a later slice.

## 1. The same clipper source uploaded twice is transcribed twice (overlap 6, item d)

Not done: the transcription is sent from `submitSociaJob` in `lib/clipper/server.ts`, which is pinned byte for byte
by `lib/studioClips/keyWordIdentity.test.ts`, and `clip_jobs` has no fingerprint of its source.

What it needs:
- the source's content fingerprint stored on the job. Either a `clip_jobs.source_fingerprint` column (re-run-safe SQL
  under `supabase/`) or a field inside `options`, which `cleanOptions` in `lib/clipper/server.ts` would have to keep;
- the browser sends the fingerprint (`fingerprintFile`, `lib/studioClips/ingest.ts`) with the upload;
- in `submitSociaJob`, before `startTranscription`: an earlier job of the same owner with the same fingerprint and a
  stored `transcript` lends it (the new job goes straight to `stage: "picking"`, no provider call, credits for the
  transcription part reconsidered); a job of the same owner still transcribing lends its `provider_job_id`;
- the pin test updated in the same change, with Noah's agreement.

## 2. The rater, the caption read and the clip card read the same file separately (overlap 5)

Done in C2: the transcript part only. Quick Analyze and the caption writer send the file's fingerprint, and a file
already in the owner's footage is not transcribed again. All three take their frames in the browser, so there is no
second paid frame read on the server to remove.

What sharing the understanding itself would need:
- the rater (`app/api/studio/analyze`) to receive the file's fingerprint; today it sends no identity;
- a per-owner, per-brand result cache keyed by owner, brand, fingerprint, a hash of the brand profile and a prompt
  version (the rater's scores and the caption are brand-specific, so never shared across brands or customers);
- the caption read's `understanding` text kept the same way, instead of the per-tab `Map` in
  `lib/publishing/captionMedia.ts`;
- the clip card (`studio_clips.card`) offered to the rater and the caption writer as the observed facts for that
  fingerprint, where the owner has one;
- quick transcripts of files not in the footage library kept per owner, ideally as `video_observations` `transcript`
  rows under `file:<owner>:<fingerprint>` once `supabase/video-observations.sql` is live (Phase 3 owns that store).
