# Media ownership and asset provenance (backlog, not built)

Status: backlog. Recorded 2026-12-07 during the `snapshots-server-only` security work. Nothing here is built.

Noah's direction: "Media legitimately uploaded to a shared business workspace should remain accessible to that
workspace when a teammate leaves... Investigate account-level media ownership and persistent asset provenance across
music, footage, images and other creative assets. Never grant access based solely on a file path. Do not automatically
migrate legacy assets whose ownership cannot be established."

## The problem

SOCIA decides who a stored file belongs to from its path: the first folder is the uploader's user id, because the
storage rules let a signed-in browser write only under its own folder. Nothing records which account or workspace an
asset belongs to, or who uploaded it, in a place the browser can't edit. So:

- The rows that point at files can be edited by the owner's browser session, so a path on its own proves nothing.
  The server now checks a path's shape and folder before it signs, copies or deletes with the service role.
- When a teammate leaves, their uploads are still in their own folder. SOCIA can no longer show those files belong to
  the workspace, so a former teammate's sound is now shown to the owner as unavailable, plays in no cut, and its record
  can be removed (its file is left alone).

## What exists today

| Asset | Where the file lives | Row that points at it | Who can write that row |
|---|---|---|---|
| Music (your playlist) | `studio-sources/<uploader>/library/music/<track id>.<ext>` | `studio_tracks.path` (or `brand_detail.music.tracks` before that table) | The owner's browser session (owner policies), and the server |
| Footage clips | `studio-sources/<uploader>/<project>/<clip>/source.*`, `frames/*.jpg`, `audio.wav` | `studio_clips.source_path`, `frames`, `audio_path`, `stabilized` | The owner's browser session (owner policies, every column), and the server |
| Voiceover lines | `studio-sources/<owner>/<project>/voice/<build>-<line>-<key>.mp3` | `studio_builds.edl.voiceover.lines[].path` | Server only (`studio_builds` is server only) |
| Cut music made by SOCIA (older cuts) | `studio-sources/<owner>/<project>/music/...` | `studio_builds.edl.soundtrack.path` | Server only |
| Exported videos | `scheduled-media/<viewer>/studio/<build>/<stamp>-<signature>.mp4` (public bucket) | `studio_builds.render_path`, then `scheduled_posts.media_path` | `studio_builds`: server only. `scheduled_posts`: the owner's browser session, and the server |
| Images and videos in posts | `scheduled-media/<uploader>/...` (public bucket) | `scheduled_posts.media_path`, `scheduled_posts.media` | The owner's browser session, and the server |
| Plan research | `studio-sources/<owner>/plan-research/<workspace>/...` | None (the path is built from the owner and workspace) | Server only |
| AI Studio media | the AI bucket, server-made paths | AI Studio tables | Server only |

Related item: `studio_clips` is writable by the owner's browser session on every column. `bytes`, `duration_s`,
`purged_at` and `status` feed the plan limits (storage, footage minutes, upload size, clips per project), so they can
be edited to get around those limits. Making `studio_clips` server only, as `studio_builds` already is, closes this.
It is a separate task with its own tests.

## Proposed shape

- A server-written assets record, one row per stored file:
  - asset id
  - owning account
  - workspace
  - uploader (who sent it; kept for history, never used to decide access)
  - created at
  - storage key
- The browser can't write it: no browser privileges and no policies, like `studio_builds` and the token tables.
- Storage keyed by account and workspace rather than by uploader, for example
  `<account>/<workspace>/<kind>/<asset id>.<ext>`. Uploads go through server-issued signed upload URLs for exactly
  that key, as `start_video_upload` and the AI bucket already do.
- Every sign, copy, download and delete is decided from that record (the asset's account and workspace against the
  caller's), never from the path.
- A teammate leaving changes nothing: the asset belongs to the workspace.

## Migration rule

- New uploads only.
- Legacy assets whose ownership cannot be established are not migrated. They keep today's behaviour: served when the
  path is in the owner's or a current member's folder, shown as unavailable otherwise.
- A legacy asset is migrated only where ownership can be proven by something the browser could not have written. Today
  that is only server-only rows such as `studio_builds` voiceover paths. If no such proof exists, it stays as it is.

## Is there a small, safe first slice for new uploads?

Yes, for music. Every new sound is registered by the server before the upload (`registerTrack` in
`lib/music/tracks.ts`), which already picks the id and the path. The first slice:

1. A server-only `media_assets` table (as above), written by `registerTrack` with the service role.
2. A server-issued signed upload URL for `<owner>/<workspace>/music/<asset id>.<ext>` instead of the browser writing
   to its own folder.
3. `listTracks`, `loadTrack`, `deleteTrack` and the cut's soundtrack signing decide from `media_assets` when a record
   exists, and fall back to today's path rule only for tracks registered before the slice.

Footage clips follow the same pattern through `registerClip`, but should come after `studio_clips` is server only.
Otherwise the clip row that points at the asset stays browser-editable.
