// Your playlist, server side: the sounds a person dropped into the editor and
// trimmed (components/studio/MusicBox.tsx). Each is one file in the
// studio-sources bucket under the uploader's own folder, and one record:
// in studio_tracks when that table exists (supabase/studio-tracks.sql), else
// on the brand's own row (brand_detail.music.tracks), so the playlist works
// before the table is made and nothing is lost either way. A record is
// registered before the upload (the browser gets the path), confirmed after
// it (the file is checked), and never listed until then. Server only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { STUDIO_BUCKET } from "@/lib/studioClips/types";
import { signUrls, storageClient } from "@/lib/studioClips/storage";
import { createServiceClient } from "@/lib/supabase/service";
import { scopeToWorkspace } from "@/lib/workspaces";
import { soundName } from "./soundName";
import { readProfile, type TrackProfile } from "./profile";
import { MAX_TRACK_SEC } from "./limits";

type Supa = SupabaseClient;

export type TrackRow = { id: string; user_id: string; workspace_id: string | null; name: string; source_name: string | null; path: string; duration_s: number; bytes: number; ready: boolean; created_at: string; last_used_at: string | null };
/** A track as the editor lists it. */
export type Track = {
  id: string; name: string; sourceName: string | null; durationSec: number; createdAt: string; lastUsedAt: string | null; url: string | null;
  /** Shown to the owner only: uploaded from a folder of someone no longer on the team. Never played or used; it can be removed. */
  unavailable?: true;
  /** What the song sounds like, measured once from its file (lib/music/profile.ts); absent until measured. */
  profile?: TrackProfile;
};

export const TRACK_EXTS = ["m4a", "mp3", "wav", "aac", "ogg"] as const;
export { MAX_TRACK_SEC };
export const MIN_TRACK_SEC = 2;
export const MAX_TRACK_BYTES = 40 * 1024 * 1024;
export const MAX_TRACKS = 200;

export const trackPath = (uploaderId: string, id: string, ext: string) => `${uploaderId}/library/music/${id}.${ext}`;
/** The uploader's own folder: what the bucket's owner policies allow the browser to write. */
export const ownsTrackPath = (uploaderId: string, path: string) => path.startsWith(`${uploaderId}/library/music/`);

const TRACK_PATH = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/library\/music\/([^/]+)\.([a-z0-9]+)$/i;
/** Who uploaded a track's file (the first folder of its path), or null when the path isn't a track's. */
export const trackUploaderOf = (path: unknown): string | null => (typeof path === "string" ? TRACK_PATH.exec(path)?.[1]?.toLowerCase() ?? null : null);

/**
 * True when a track record's file is its own: exactly <uploader>/library/music/<record id>.<ext>, the uploader being
 * the owner or one of the owner's team (`uploaders`). A record's path can be edited by its owner's session (the
 * studio_tracks row, or the brand row it falls back to), and the server signs, lists and deletes it with the service
 * role, so a record whose path fails this is treated as not there: never signed, confirmed or deleted.
 */
export function trackOwnsPath(row: { id: string; path: unknown }, uploaders: ReadonlySet<string>): boolean {
  if (typeof row.path !== "string") return false;
  const m = TRACK_PATH.exec(row.path);
  if (!m) return false;
  const [, uploader, file, ext] = m;
  return uploaders.has(uploader.toLowerCase()) && ownsTrackPath(uploader, row.path) && file === row.id && (TRACK_EXTS as readonly string[]).includes(ext.toLowerCase());
}

/**
 * The people whose folder may hold the owner's tracks: the owner and the members of the owner's workspaces. Read with
 * the service role. `known` is false when the read failed: then only the owner's folder is known, and nothing may be
 * judged a former member's from it.
 */
export async function trackUploaders(client: Supa, ownerId: string): Promise<{ uploaders: Set<string>; known: boolean }> {
  const out = new Set([ownerId.toLowerCase()]);
  const unknown = (why: string) => { console.error("[tracks] team read failed; only the owner's folder is trusted this time:", why); return { uploaders: out, known: false }; };
  try {
    const db = createServiceClient() ?? client;
    const { data: ws, error } = await db.from("workspaces").select("id").eq("owner_id", ownerId);
    if (error) return unknown(error.message);
    const ids = ((ws ?? []) as { id: string }[]).map((w) => w.id);
    if (!ids.length) return { uploaders: out, known: true };
    const { data: members, error: mErr } = await db.from("workspace_members").select("user_id").in("workspace_id", ids);
    if (mErr) return unknown(mErr.message);
    for (const m of (members ?? []) as { user_id: string }[]) if (m.user_id) out.add(String(m.user_id).toLowerCase());
    return { uploaders: out, known: true };
  } catch (e) {
    return unknown((e as Error)?.message ?? String(e));
  }
}

/**
 * A record shaped exactly like one SOCIA registered (<uuid>/library/music/<record id>.<ext>) whose folder is not the
 * owner's or a current member's: most likely uploaded by someone who has left the team, but nothing on the record
 * proves who wrote it (the path is editable by the owner's session). The owner may see it and remove the record; its
 * file is never signed, played, used in a cut or deleted, since it might be someone else's.
 */
export function formerTeamTrack(row: { id: string; path: unknown }, uploaders: ReadonlySet<string>): boolean {
  const who = trackUploaderOf(row.path);
  return Boolean(who) && !uploaders.has(who!) && trackOwnsPath(row, new Set([who!]));
}

/**
 * Whether a cut's stored soundtrack file may be signed for this response: "yes" for a library track's own file under
 * the owner's or a current member's folder (trackOwnsPath, with the soundtrack's track id) or a project music file SOCIA
 * made under <owner>/<project>/music/; "no" otherwise; "unknown" when the team could not be read. Only "yes" is
 * signed. The stored soundtrack is never changed by this: it only decides whether this response carries a link.
 */
export async function soundtrackOwned(client: Supa, st: { trackId?: unknown; path?: unknown } | null | undefined, ownerId: string, projectId: string): Promise<"yes" | "no" | "unknown"> {
  if (!st || typeof st.path !== "string" || typeof st.trackId !== "string") return "no";
  const parts = st.path.split("/");
  if (parts.some((p) => p === "" || p === "." || p === "..") || st.path.includes("\\")) return "no";
  if (st.path.startsWith(`${ownerId}/${projectId}/music/`) && parts.length === 4) return "yes";
  const who = trackUploaderOf(st.path);
  if (!who) return "no";
  if (who === ownerId.toLowerCase()) return trackOwnsPath({ id: st.trackId, path: st.path }, new Set([who])) ? "yes" : "no";
  const team = await trackUploaders(client, ownerId);
  if (trackOwnsPath({ id: st.trackId, path: st.path }, team.uploaders)) return "yes";
  return team.known ? "no" : "unknown";
}

/**
 * The records whose file is their own (trackOwnsPath), and the former team's (formerTeamTrack); the team is looked up
 * only when a file isn't in the owner's folder. When the team can't be read, tracks outside the owner's folder are in
 * neither list this time: never judged a former member's on a failed read.
 */
async function sortTracks(client: Supa, ownerId: string, rows: TrackRow[], viewerId?: string | null): Promise<{ owned: TrackRow[]; former: TrackRow[]; known: boolean }> {
  if (!rows.length) return { owned: [], former: [], known: true };
  // The owner, and the person acting now (signed in to this brand, so on its team): their folders need no team read.
  const sure = new Set([ownerId.toLowerCase(), ...(viewerId ? [viewerId.toLowerCase()] : [])]);
  const team = rows.some((r) => !sure.has(trackUploaderOf(r.path) ?? "")) ? await trackUploaders(client, ownerId) : { uploaders: sure, known: true };
  for (const id of sure) team.uploaders.add(id);
  return { owned: rows.filter((r) => trackOwnsPath(r, team.uploaders)), former: team.known ? rows.filter((r) => formerTeamTrack(r, team.uploaders)) : [], known: team.known };
}

/** The team couldn't be read, so whether this sound is the library's can't be told right now. */
export class TrackCheckUnavailable extends Error {
  constructor() { super("This sound couldn't be checked just now. Try again."); this.name = "TrackCheckUnavailable"; }
}

/** The ready records of a playlist, every one, as stored (whether or not each can be shown): what the limit counts. */
async function readyRecords(client: Supa, ownerId: string, wsId: string | null): Promise<TrackRow[]> {
  return viaTable<TrackRow[]>(
    async () => {
      const { data, error } = await scopeToWorkspace(client.from("studio_tracks").select(COLS).eq("user_id", ownerId).eq("ready", true).order("created_at", { ascending: false }).limit(MAX_TRACKS), wsId);
      if (error) throw error;
      return (data ?? []) as TrackRow[];
    },
    async () => storedList(await readDetail(client, ownerId, wsId)).filter((s) => s.ready).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((s) => rowOf(s, ownerId, wsId)),
  );
}

/** How many sounds the playlist holds for its limit (MAX_TRACKS): every ready record, shown or not, as on main. */
export async function countTracks(client: Supa, ownerId: string, wsId: string | null): Promise<number> {
  return (await readyRecords(client, ownerId, wsId)).length;
}

const COLS = "id, user_id, workspace_id, name, source_name, path, duration_s, bytes, ready, created_at, last_used_at";
const cleanName = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : fallback);
/** Postgres "relation does not exist" or PostgREST's "could not find the table": the table has not been made. */
const missingTable = (e: unknown) => /relation .* does not exist|PGRST205|Could not find the table|schema cache/i.test((e as { message?: string })?.message ?? String(e));

// ---------------------------------------------------------------- the two stores

/** The record store: the table when it exists, the brand row otherwise. Each call picks on its own, so a table made later takes over. */
async function viaTable<T>(table: () => Promise<T>, row: () => Promise<T>): Promise<T> {
  try {
    return await table();
  } catch (e) {
    if (!missingTable(e)) throw e;
    return row();
  }
}

type Stored = { id: string; name: string; sourceName: string | null; path: string; durationSec: number; bytes: number; ready: boolean; createdAt: string; lastUsedAt: string | null };
export type Detail = Record<string, unknown> & { music?: { tracks?: unknown; playlists?: unknown; profiles?: unknown } };

export async function readDetail(client: Supa, ownerId: string, wsId: string | null): Promise<Detail> {
  if (wsId) {
    const { data, error } = await client.from("workspaces").select("brand_detail").eq("id", wsId).eq("owner_id", ownerId).maybeSingle();
    if (error) throw error;
    return ((data as { brand_detail?: Detail } | null)?.brand_detail ?? {}) as Detail;
  }
  const { data, error } = await client.from("profiles").select("brand_detail").eq("user_id", ownerId).maybeSingle();
  if (error) throw error;
  return ((data as { brand_detail?: Detail } | null)?.brand_detail ?? {}) as Detail;
}
const storedList = (d: Detail): Stored[] => (Array.isArray(d.music?.tracks) ? (d.music!.tracks as unknown[]) : []).filter((t): t is Stored => Boolean(t && typeof t === "object" && typeof (t as Stored).id === "string" && typeof (t as Stored).path === "string"));
async function writeList(client: Supa, ownerId: string, wsId: string | null, list: Stored[]): Promise<void> {
  await writeMusic(client, ownerId, wsId, { tracks: list.slice(0, MAX_TRACKS) });
}
/** One part of the brand row's music record (the tracks, or the playlists), the rest kept as it is. */
export async function writeMusic(client: Supa, ownerId: string, wsId: string | null, patch: { tracks?: unknown; playlists?: unknown; profiles?: unknown }): Promise<void> {
  const detail = await readDetail(client, ownerId, wsId);
  const next = { ...detail, music: { ...(detail.music ?? {}), ...patch } };
  if (wsId) {
    const { error } = await client.from("workspaces").update({ brand_detail: next, updated_at: new Date().toISOString() }).eq("id", wsId).eq("owner_id", ownerId);
    if (error) throw error;
    return;
  }
  const { error } = await client.from("profiles").upsert({ user_id: ownerId, brand_detail: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}
const rowOf = (s: Stored, ownerId: string, wsId: string | null): TrackRow => ({ id: s.id, user_id: ownerId, workspace_id: wsId, name: s.name, source_name: s.sourceName, path: s.path, duration_s: s.durationSec, bytes: s.bytes, ready: s.ready, created_at: s.createdAt, last_used_at: s.lastUsedAt });

// ---------------------------------------------------------------- the playlist

/**
 * The playlist. Only tracks whose file is their own are signed. With `isOwner`, the owner also sees the former team's
 * tracks (formerTeamTrack), unsigned and marked unavailable, so every record in their library can be seen and removed.
 */
export async function listTracks(client: Supa, ownerId: string, wsId: string | null, opts: { isOwner?: boolean } = {}): Promise<Track[]> {
  const all = await readyRecords(client, ownerId, wsId);
  const { owned, former } = await sortTracks(client, ownerId, all);
  const urls = await signUrls(client, owned.map((r) => r.path)).catch(() => ({}) as Record<string, string>);
  const formerIds = new Set(opts.isOwner ? former.map((r) => r.id) : []);
  const profiles = await trackProfiles(client, ownerId, wsId, all).catch(() => new Map<string, TrackProfile>());
  return all
    .filter((r) => owned.includes(r) || formerIds.has(r.id))
    .map((r) => (formerIds.has(r.id) ? { ...toTrack(r, null), unavailable: true as const } : { ...toTrack(r, urls[r.path] ?? null), ...(profiles.get(r.id) ? { profile: profiles.get(r.id) } : {}) }));
}

// ------------------------------------------------------------ what each song sounds like

type StoredProfile = { bytes: number; profile: unknown };
const storedProfiles = (d: Detail): Record<string, StoredProfile> => (d.music?.profiles && typeof d.music.profiles === "object" ? (d.music.profiles as Record<string, StoredProfile>) : {});

/**
 * The measured profile of each track whose file is unchanged since it was measured (same size), read from the brand's
 * row. A file that changed, or a profile of an older reading, counts as not measured: the browser measures it again.
 */
export async function trackProfiles(client: Supa, ownerId: string, wsId: string | null, rows?: TrackRow[]): Promise<Map<string, TrackProfile>> {
  const list = rows ?? await readyRecords(client, ownerId, wsId);
  const stored = storedProfiles(await readDetail(client, ownerId, wsId));
  const out = new Map<string, TrackProfile>();
  for (const r of list) {
    const s = stored[r.id];
    const p = s && s.bytes === r.bytes ? readProfile(s.profile) : null;
    if (p) out.set(r.id, p);
  }
  return out;
}

/** Keep a track's measured profile (checked and bounded); profiles of tracks no longer in the playlist are dropped. */
export async function saveTrackProfile(client: Supa, ownerId: string, wsId: string | null, id: string, raw: unknown, opts: { viewerId?: string | null } = {}): Promise<boolean> {
  const profile = readProfile(raw);
  if (!profile) return false;
  const row = await loadTrack(client, ownerId, wsId, id, opts);
  if (!row) return false;
  const ids = new Set((await readyRecords(client, ownerId, wsId)).map((r) => r.id));
  const kept = Object.fromEntries(Object.entries(storedProfiles(await readDetail(client, ownerId, wsId))).filter(([k]) => ids.has(k) && k !== id));
  await writeMusic(client, ownerId, wsId, { profiles: { ...kept, [id]: { bytes: row.bytes, profile } } });
  return true;
}

/** The playlist's own ready tracks with their stored paths, for an edit that puts one on the cut (Tell SOCIA's "add a second song"). Nothing is signed. */
export async function playlistForEdit(client: Supa, ownerId: string, wsId: string | null): Promise<{ id: string; name: string; path: string; profile?: TrackProfile }[]> {
  const all = await readyRecords(client, ownerId, wsId);
  const { owned } = await sortTracks(client, ownerId, all);
  const profiles = await trackProfiles(client, ownerId, wsId, all).catch(() => new Map<string, TrackProfile>());
  return owned.map((r) => ({ id: r.id, name: r.name, path: r.path, ...(profiles.get(r.id) ? { profile: profiles.get(r.id) } : {}) }));
}

export async function loadTrack(client: Supa, ownerId: string, wsId: string | null, id: string, opts: { viewerId?: string | null } = {}): Promise<TrackRow | null> {
  // A record whose file isn't its own is not found (trackOwnsPath): confirm, rename, delete and the cut's music all
  // start here. When the team can't be read, a sound outside the owner's folder can't be told either way: that throws
  // TrackCheckUnavailable (an error to retry, not "not found"), and nothing is changed.
  const row = await loadTrackRecord(client, ownerId, wsId, id);
  if (!row) return null;
  const sorted = await sortTracks(client, ownerId, [row], opts.viewerId);
  if (sorted.owned.length) return row;
  if (!sorted.known) throw new TrackCheckUnavailable();
  return null;
}

async function loadTrackRecord(client: Supa, ownerId: string, wsId: string | null, id: string): Promise<TrackRow | null> {
  return viaTable<TrackRow | null>(
    async () => {
      const { data, error } = await scopeToWorkspace(client.from("studio_tracks").select(COLS).eq("user_id", ownerId).eq("id", id).limit(1), wsId);
      if (error) throw error;
      return ((data ?? [])[0] as TrackRow | undefined) ?? null;
    },
    async () => { const s = storedList(await readDetail(client, ownerId, wsId)).find((x) => x.id === id); return s ? rowOf(s, ownerId, wsId) : null; },
  );
}

/** Register a track the browser is about to upload: its record and the path to put the file at. */
export async function registerTrack(client: Supa, args: { ownerId: string; wsId: string | null; uploaderId: string; name: unknown; sourceName: unknown; durationSec: unknown; ext: unknown }): Promise<{ id: string; path: string }> {
  const ext = TRACK_EXTS.find((e) => e === String(args.ext ?? "").toLowerCase()) ?? "m4a";
  const dur = typeof args.durationSec === "number" && Number.isFinite(args.durationSec) ? Math.min(MAX_TRACK_SEC, Math.max(0, args.durationSec)) : 0;
  const id = crypto.randomUUID();
  const path = trackPath(args.uploaderId, id, ext);
  const name = cleanName(args.name, "Untitled sound");
  const sourceName = typeof args.sourceName === "string" ? args.sourceName.slice(0, 120) : null;
  await viaTable<void>(
    async () => {
      const { error } = await client.from("studio_tracks").insert({ id, user_id: args.ownerId, workspace_id: args.wsId, name, source_name: sourceName, path, duration_s: dur, bytes: 0, ready: false });
      if (error) throw error;
    },
    async () => {
      const list = storedList(await readDetail(client, args.ownerId, args.wsId));
      await writeList(client, args.ownerId, args.wsId, [{ id, name, sourceName, path, durationSec: dur, bytes: 0, ready: false, createdAt: new Date().toISOString(), lastUsedAt: null }, ...list]);
    },
  );
  return { id, path };
}

async function fileSize(client: Supa, path: string): Promise<number> {
  const folder = path.slice(0, path.lastIndexOf("/"));
  const file = path.slice(path.lastIndexOf("/") + 1);
  const { data } = await storageClient(client).storage.from(STUDIO_BUCKET).list(folder, { search: file, limit: 5 });
  const obj = (data ?? []).find((o) => o.name === file);
  return Number((obj?.metadata as { size?: number } | undefined)?.size ?? 0);
}

/**
 * The file is up: check it is there and not empty, then the track joins the playlist. `viewerId`: the person
 * confirming their own upload; a file in their own folder needs no team read, so a failed one can't stop it.
 */
export async function confirmTrack(client: Supa, ownerId: string, wsId: string | null, id: string, opts: { viewerId?: string | null } = {}): Promise<Track | null> {
  const row = await loadTrack(client, ownerId, wsId, id, opts);
  if (!row) return null;
  const bytes = await fileSize(client, row.path);
  if (!bytes) throw new Error("The sound didn't arrive. Drop it again.");
  await viaTable<void>(
    async () => { const { error } = await client.from("studio_tracks").update({ ready: true, bytes }).eq("id", id).eq("user_id", ownerId); if (error) throw error; },
    async () => { const list = storedList(await readDetail(client, ownerId, wsId)); await writeList(client, ownerId, wsId, list.map((s) => (s.id === id ? { ...s, ready: true, bytes } : s))); },
  );
  const urls = await signUrls(client, [row.path]).catch(() => ({}) as Record<string, string>);
  return toTrack({ ...row, ready: true, bytes }, urls[row.path] ?? null);
}

export async function renameTrack(client: Supa, ownerId: string, wsId: string | null, id: string, name: unknown): Promise<boolean> {
  const row = await loadTrack(client, ownerId, wsId, id);
  if (!row) return false;
  const next = cleanName(name, row.name);
  await viaTable<void>(
    async () => { const { error } = await client.from("studio_tracks").update({ name: next }).eq("id", id).eq("user_id", ownerId); if (error) throw error; },
    async () => { const list = storedList(await readDetail(client, ownerId, wsId)); await writeList(client, ownerId, wsId, list.map((s) => (s.id === id ? { ...s, name: next } : s))); },
  );
  return true;
}

export async function touchTrack(client: Supa, ownerId: string, wsId: string | null, id: string): Promise<void> {
  const at = new Date().toISOString();
  await viaTable<void>(
    async () => { await client.from("studio_tracks").update({ last_used_at: at }).eq("id", id).eq("user_id", ownerId); },
    async () => { const list = storedList(await readDetail(client, ownerId, wsId)); await writeList(client, ownerId, wsId, list.map((s) => (s.id === id ? { ...s, lastUsedAt: at } : s))); },
  ).catch(() => null);
}

/**
 * The record and the file go; a cut that used it keeps its own copy of the path and plays nothing until another is
 * picked. With `isOwner`, a former team member's track (formerTeamTrack) can be removed too: its record only, never
 * its file, which this owner can't be shown to own.
 */
export async function deleteTrack(client: Supa, ownerId: string, wsId: string | null, id: string, opts: { isOwner?: boolean } = {}): Promise<boolean> {
  const row = await loadTrack(client, ownerId, wsId, id);
  if (!row) {
    if (!opts.isOwner) return false;
    const rec = await loadTrackRecord(client, ownerId, wsId, id);
    if (!rec || !(await sortTracks(client, ownerId, [rec])).former.length) return false;
    await dropRecord(client, ownerId, wsId, id);
    return true;
  }
  await storageClient(client).storage.from(STUDIO_BUCKET).remove([row.path]).catch(() => null);
  await dropRecord(client, ownerId, wsId, id);
  return true;
}

async function dropRecord(client: Supa, ownerId: string, wsId: string | null, id: string): Promise<void> {
  await viaTable<void>(
    async () => { const { error } = await client.from("studio_tracks").delete().eq("id", id).eq("user_id", ownerId); if (error) throw error; },
    async () => { const list = storedList(await readDetail(client, ownerId, wsId)); await writeList(client, ownerId, wsId, list.filter((s) => s.id !== id)); },
  );
}

export function toTrack(r: TrackRow, url: string | null): Track {
  return { id: r.id, name: soundName(r.name), sourceName: r.source_name, durationSec: r.duration_s, createdAt: r.created_at, lastUsedAt: r.last_used_at, url };
}
