// The server half of reference videos on My editing style (./referenceVideos.ts says what a reference is and what
// is kept). Server only: `ctx.client` is the service-role client of ./routeGate.ts, and every read and write is
// filtered by the brand's owner and workspace (./store.ts). Nothing here fetches a video or calls a model.

import { getReference, listReferences, type BrandCtx, type StoreResult } from "@/lib/editingKnowledge/store";
import { igKey } from "@/lib/videoObservations/keys";
import { readObservationStates } from "@/lib/videoObservations/store";
import { listVideos, saveVideo } from "./store";
import { CUT_RETRIEVAL_TIMEOUT_MS } from "@/lib/editingKnowledge/cut";
import { MAX_REFERENCES, REFERENCE_WORDS, coverOf, parseReferenceLink, referenceRef, referenceRow, sourceOfRow, type ReferencePlatform, type ReferenceSource } from "./referenceVideos";

// ---------------------------------------------------------------------------

export type HeldChoice = { heldId: string; platform: ReferencePlatform; link: string; cover: string | null };
export type ReferenceAdded = { id: string; created: boolean; lookOnRecord: boolean };

const fail = (code: "invalid" | "not_found" | "db" | "no_brand", error: string) => ({ ok: false as const, code, error });

/** Whether SOCIA's shared store holds a finished look at this public Reel. Only a key built here from the id is asked. */
async function lookOnRecordFor(ctx: BrandCtx, s: ReferenceSource): Promise<boolean> {
  const key = s.platform === "instagram" ? igKey(s.id) : null;
  if (!key) return false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const states = await readObservationStates(ctx.client as any, [key]);
  return states.ok && states.data.some((r) => r.status === "ok");
}

/**
 * Adds one reference for the brand: its identifier and link only. A video already among the brand's references is
 * the row it has (one row per video). A brand at MAX_REFERENCES is refused. Nothing is fetched and no model is called.
 */
export async function addReferenceVideo(ctx: BrandCtx, s: ReferenceSource): Promise<StoreResult<ReferenceAdded>> {
  const had = await listVideos(ctx, { origin: "selected_reference" });
  if (!had.ok) return had;
  const ref = referenceRef(s);
  const existing = had.data.find((v) => v.sourceRef === ref);
  if (existing) return { ok: true, data: { id: existing.id, created: false, lookOnRecord: existing.limitations.includes(REFERENCE_WORDS.lookOnRecord) } };
  if (had.data.length >= MAX_REFERENCES) return fail("invalid", REFERENCE_WORDS.tooMany);
  const look = await lookOnRecordFor(ctx, s).catch(() => false);
  const saved = await saveVideo(ctx, referenceRow(s, look));
  if (!saved.ok) return saved;
  return { ok: true, data: { id: saved.data.id, created: saved.data.created, lookOnRecord: look } };
}

/** Removes one of the brand's references: the row is deleted. A row of the brand's own videos is never removed here. */
export async function removeReferenceVideo(ctx: BrandCtx, id: string): Promise<StoreResult<{ id: string }>> {
  if (!ctx.workspace?.id || !ctx.ownerId) return fail("no_brand", "No brand is active.");
  const { data, error } = await ctx.client.from("editing_dna_videos").delete()
    .eq("id", id).eq("user_id", ctx.ownerId).eq("workspace_id", ctx.workspace.id).eq("origin", "selected_reference").select("id").maybeSingle();
  if (error) return fail("db", `SOCIA couldn't remove the reference: ${error.message}`);
  return data ? { ok: true, data: { id: data.id } } : fail("not_found", "That video is not one of this brand's references.");
}

/**
 * The videos SOCIA already holds for the brand that can be picked as a reference: the brand's rows in the
 * competitive library (reference_videos) whose link is an Instagram Reel or a YouTube video, less the ones already
 * picked. Read from the brand only; a library that cannot be read gives none.
 */
export async function heldChoices(ctx: BrandCtx, max = 30): Promise<HeldChoice[]> {
  const [held, mine] = await Promise.all([listReferences(ctx).catch(() => null), listVideos(ctx, { origin: "selected_reference" })]);
  if (!held?.ok) return [];
  const picked = new Set(mine.ok ? mine.data.map((v) => v.sourceRef) : []);
  const seen = new Set<string>();
  const out: HeldChoice[] = [];
  for (const r of held.data) {
    const s = parseReferenceLink(r.contentUrl);
    if (!s) continue;
    const key = referenceRef(s);
    if (picked.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ heldId: r.id, platform: s.platform, link: s.link, cover: coverOf(s) });
    if (out.length >= max) break;
  }
  return out;
}

/** A held video picked by its id in the brand's library, as a reference source; null when the brand holds no such video. */
export async function heldSource(ctx: BrandCtx, heldId: string): Promise<ReferenceSource | null> {
  const r = await getReference(ctx, heldId).catch(() => null);
  return r?.ok ? parseReferenceLink(r.data.contentUrl) : null;
}

/**
 * The links of the videos the person added on My editing style for the brand, newest first, for a cut the decision
 * step makes (lib/editingKnowledge/cutInputs.ts `myStyle`): only where the confirmed profile governs (until then, what
 * is set in My editing style is not read by a cut), within the time limit. Empty where any gate fails, the read fails
 * or is slow. Nothing is fetched from a video and no model is called.
 */
export async function myStyleLinksFor(svc: () => BrandCtx["client"] | null, brand: { ownerId: string; wsId: string | null | undefined }, personal: { governs: string }, opts: { timeoutMs?: number } = {}): Promise<string[]> {
  if (personal.governs !== "dna" || !brand.wsId || !brand.ownerId) return [];
  const read = async (): Promise<string[]> => {
    try {
      const client = svc();
      if (!client) return [];
      const rows = await listVideos({ client, ownerId: brand.ownerId, workspace: { id: brand.wsId as string } }, { origin: "selected_reference" });
      if (!rows.ok) return [];
      // listVideos orders newest first; a reference has no publish date, so its stored time decides.
      return rows.data.map((v) => sourceOfRow({ platform: v.platform ?? null, sourceRef: v.sourceRef ?? "" })?.link).filter((l): l is string => !!l);
    } catch {
      return [];
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<string[]>((resolve) => { timer = setTimeout(() => resolve([]), opts.timeoutMs ?? CUT_RETRIEVAL_TIMEOUT_MS); });
  try { return await Promise.race([read(), late]); } finally { clearTimeout(timer); }
}
