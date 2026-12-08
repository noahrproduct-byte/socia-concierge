// Naming the style of an account's videos from their cover images, and the
// brand's memory of it (lib/discoverStyle.ts). The memory sits on the brand row
// (brand_detail.discover), like the rater's log, so it needs no table. Server only.

import { QUOTED_DATA_RULE, accountOf, quoted } from "./quotedData";
import type { Ctx } from "@/lib/context";
import { brandWorkspace } from "@/lib/context";
import { updateWorkspace } from "@/lib/workspaces";
import { currentDetail, freshDetail } from "@/lib/intel/understandLoad";
import type { BrandDetail } from "@/lib/profile";
import { anthropic, modelFor, effortFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { recordAiUsage } from "@/lib/aiUsage";
import { coverImage } from "@/lib/nicheScan/study";
import { createServiceClient } from "@/lib/supabase/service";
import { ANALYSIS_CACHE_MAX_AGE_MS, noteReused, ownerKey, readAnalysisCache, subjectOf, writeAnalysisCache } from "@/lib/analysisCache";
import { createHash } from "node:crypto";
import { brandKind, fitRules } from "./discoverRules";
import { accountStyle, isStyle, sanitizeMemory, STYLES, STYLE_MEANS, FIT_VERDICTS, type AccountStyle, type FitVerdict, type Style, type StyleMemory } from "./discoverStyle";

/** Covers sent in one model call. */
const PER_CALL = 20;

export async function readStyleMemory(ctx: Ctx): Promise<StyleMemory> {
  const d = await currentDetail(ctx).catch(() => ({}) as BrandDetail);
  return sanitizeMemory((d as { discover?: unknown }).discover);
}

/** Best effort: a memory that can't be saved is read again next time. */
export async function saveStyleMemory(ctx: Ctx, m: StyleMemory): Promise<boolean> {
  try {
    const detail = await freshDetail(ctx);
    const next = { ...detail, discover: sanitizeMemory(m) } as BrandDetail;
    const ws = brandWorkspace(ctx);
    if (ws) return await updateWorkspace(ctx.client, ctx.ownerId, ws.id, { brand_detail: next });
    const { error } = await ctx.client.from("profiles").upsert({ user_id: ctx.ownerId, brand_detail: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    return !error;
  } catch {
    return false;
  }
}

const schema = {
  type: "object", additionalProperties: false,
  properties: {
    covers: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        properties: { id: { type: "string" }, style: { type: "string", enum: [...STYLES, "unclear"] } },
        required: ["id", "style"],
      },
    },
  },
  required: ["covers"],
} as const;

const SYSTEM = `You look at the cover image of a short video or post and say how it was made, as one of these styles:
${STYLES.map((s) => `- ${s}: ${STYLE_MEANS[s]}`).join("\n")}
- unclear: the image doesn't show which.
Judge only what the image shows. Return every id you were given.`;

/** What the model said about one cover: a style, "unclear" (it looked and couldn't tell), or null (no answer: not read, left out, or the call failed). */
type CoverLabel = Style | "unclear" | null;

/**
 * Each cover's label, by id, one call per PER_CALL covers. `onBatch` hears each call's answers as soon as it is
 * back, so what was paid for is kept even when a later call fails (and throws, as before).
 */
async function labelCovers(ownerId: string, covers: { id: string; thumb: string | null }[], onBatch?: (labels: Map<string, CoverLabel>) => Promise<void>): Promise<Map<string, CoverLabel>> {
  const out = new Map<string, CoverLabel>();
  for (let i = 0; i < covers.length; i += PER_CALL) {
    const batch = covers.slice(i, i + PER_CALL);
    const images = await Promise.all(batch.map((c) => coverImage(c.thumb)));
    type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
    const content: Block[] = [];
    batch.forEach((c, j) => {
      const img = images[j];
      if (!img) { out.set(c.id, null); return; }
      content.push({ type: "text", text: `[${c.id}]` });
      content.push({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } });
    });
    if (!content.length) continue;
    const model = modelFor("discover_styles");
    const res = (await anthropic.messages.create({
      model, max_tokens: TASKS.discover_styles.maxTokens, system: SYSTEM,
      output_config: { format: { type: "json_schema", schema }, ...effortFor(model, TASKS.discover_styles.effort) },
      messages: [{ role: "user", content }],
    } as never)) as unknown as { content: { type: string; text?: string }[] };
    recordAiUsage(ownerId, "discover_styles", res, { task: "discover_styles" });
    let rows: { id?: unknown; style?: unknown }[] = [];
    try {
      const parsed = JSON.parse(res.content.find((b) => b.type === "text")?.text ?? "{}") as { covers?: { id?: unknown; style?: unknown }[] };
      rows = Array.isArray(parsed.covers) ? parsed.covers : [];
    } catch {
      rows = [];
    }
    const byId = new Map(rows.filter((r) => typeof r.id === "string").map((r) => [r.id as string, r.style]));
    const got = new Map<string, CoverLabel>();
    batch.forEach((c, j) => {
      if (!images[j]) return;
      const s = byId.get(c.id);
      got.set(c.id, isStyle(s) ? s : s === "unclear" ? "unclear" : null);
    });
    for (const [id, l] of got) out.set(id, l);
    if (onBatch) await onBatch(got).catch(() => undefined);
  }
  return out;
}

/** Each cover's style, by id; null when it couldn't be read or looked unclear. */
export async function classifyCovers(ownerId: string, covers: { id: string; thumb: string | null }[]): Promise<Map<string, Style | null>> {
  const labels = await labelCovers(ownerId, covers);
  return new Map([...labels].map(([id, l]) => [id, l && l !== "unclear" ? l : null]));
}

// ------------------------------------------------- one read per cover ----
// A cover's style is read once per customer and kept by the post's short code (lib/analysisCache.ts), not again
// for each of the customer's brands and every week. Kept per owner, never shared across customers: the covers and
// their links come from the competitor snapshots (lib/igCompetitorData.ts), which SOCIA reads from Instagram but which
// a customer's own session may also write (supabase/schema.sql, ig_competitor_snapshots policies), so one customer's
// rows must never answer another's. Only the label is kept: nothing about the brand. Which accounts a brand looks at,
// and what their style means for it, stay in the brand's own memory (brand_detail.discover). The brand's own Reels
// are not kept here.

/** Kept as "cover-style:<version>:<owner>:ig:<code>". */
export const COVER_STYLE_PREFIX = "cover-style";
/**
 * The version a label is kept under: the instructions, the answer's shape, and the model, effort and output limit
 * the task registry resolves to now (lib/ai/tasks.ts), so a change to any of them reads every cover again.
 */
export function coverStyleVersion(): string {
  // The task by name in a variable: this resolves the registry, it makes no call (lib/ai/tasks.wiring.test.ts).
  const task = "discover_styles" as const;
  const model = modelFor(task);
  const call = JSON.stringify({ model, effort: effortFor(model, TASKS[task].effort), maxTokens: TASKS[task].maxTokens });
  return `v1-${createHash("sha256").update(SYSTEM).update(JSON.stringify(schema)).update(call).digest("hex").slice(0, 10)}`;
}
type KeptCover = { style: Style | "unclear" };
const keptLabel = (v: unknown): Style | "unclear" | null => {
  const s = (v as KeptCover | null)?.style;
  return isStyle(s) || s === "unclear" ? s : null;
};

/** Test seam: the service client the cover store uses. */
export const coverStore = { svc: () => createServiceClient() };

/**
 * Each account's style from its covers, by key; accounts whose covers couldn't be read are left out. `codes`, when
 * given, are the Instagram short codes of the posts the covers belong to, in the same order as `thumbs`: a cover
 * with a code is read from what was kept for it when this owner saw it before, and kept when it is read now.
 */
export async function styleAccounts(ownerId: string, accounts: { key: string; thumbs: (string | null)[]; codes?: (string | null)[] }[], now: Date): Promise<Record<string, AccountStyle>> {
  const perAccount = accounts.map((a) => ({
    key: a.key,
    covers: a.thumbs.map((t, i) => ({ thumb: t, code: a.codes?.[i] ?? null })).filter((c) => Boolean(c.thumb)),
  }));
  const version = coverStyleVersion();
  const covers = perAccount.flatMap((a) => a.covers.map((c, i) => ({ id: `${a.key}#${i}`, thumb: c.thumb, key: ownerKey(COVER_STYLE_PREFIX, version, ownerId, [], subjectOf({ code: c.code })) })));
  if (!covers.length) return {};
  const svc = covers.some((c) => c.key) ? coverStore.svc() : null;
  const kept = await readAnalysisCache<KeptCover>(svc, covers.map((c) => c.key).filter((k): k is string => Boolean(k)), ANALYSIS_CACHE_MAX_AGE_MS, now);
  const labels = new Map<string, Style | "unclear" | null>();
  for (const c of covers) {
    const l = c.key ? keptLabel(kept.get(c.key)) : null;
    if (l) labels.set(c.id, l);
  }
  const toRead = covers.filter((c) => !labels.has(c.id));
  if (labels.size) noteReused(ownerId, "discover_styles", { task: "discover_styles", items: labels.size });
  if (toRead.length) {
    const keyOf = new Map(toRead.map((c) => [c.id, c.key]));
    const read = await labelCovers(ownerId, toRead, async (got) => {
      const rows = [...got].flatMap(([id, l]) => { const key = keyOf.get(id); return key && l ? [{ key, data: { style: l } satisfies KeptCover }] : []; });
      if (rows.length) await writeAnalysisCache(svc, rows, now);
    });
    for (const [id, l] of read) labels.set(id, l);
  }
  const out: Record<string, AccountStyle> = {};
  for (const a of perAccount) {
    const s = accountStyle(a.covers.map((_, i) => { const l = labels.get(`${a.key}#${i}`) ?? null; return l && l !== "unclear" ? l : null; }), now.toISOString());
    if (s) out[a.key] = s;
  }
  return out;
}

// ---------------------------------------------------------------- niche fit ----

export type FitCandidate = { key: string; handle: string; name: string | null; bio: string | null; captions: string[] };
export type BrandForFit = { name: string | null; niche: string | null; description: string | null; accountType?: string | null; offer?: string | null };

const FIT_PER_CALL = 12;
const fitSchema = {
  type: "object", additionalProperties: false,
  properties: {
    accounts: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        properties: { id: { type: "string" }, verdict: { type: "string", enum: ["competitor", "niche", "off"] } },
        required: ["id", "verdict"],
      },
    },
  },
  required: ["accounts"],
} as const;

/** The accounts the fit call reads: handle, then name, bio and captions as quoted data (lib/quotedData.ts). Pure. */
export function fitList(batch: Pick<FitCandidate, "handle" | "name" | "bio" | "captions">[]): string {
  return batch.map((a, j) => [
    `[${j}] ${accountOf(a.handle, a.handle)}${a.name ? ` (name, quoted data: ${quoted(a.name, 100)})` : ""}`,
    a.bio ? `Bio (quoted data): ${quoted(a.bio, 300)}` : "Bio: none",
    ...a.captions.slice(0, 4).map((c) => `Caption (quoted data): ${quoted(c, 160)}`),
  ].join("\n")).join("\n\n");
}

export const FIT_SYSTEM = `You sort other Instagram accounts for a business or creator, using the rules you are given:
- "competitor": a direct competitor, as the rules define it.
- "niche": not a competitor, but its videos are about the same subject or show the same kind of products in action, so its Reels are worth copying.
- "off": neither. An account whose video style is similar but whose subject is unrelated (sports, celebrities, news, comedy about something else) is always off.
Judge only from the bio and captions given. ${QUOTED_DATA_RULE} Bios count as captions here. Return every id you were given.`;

/**
 * Whether each account is about the brand's niche or serves its audience, from
 * its bio and recent captions (fast model, text only). Accounts left out of the
 * answer, or a failed call, give no verdict (asked again on the next read).
 */
export async function judgeFit(ownerId: string, brand: BrandForFit, accounts: FitCandidate[]): Promise<Map<string, FitVerdict>> {
  const out = new Map<string, FitVerdict>();
  const kind = brandKind({ accountType: brand.accountType ?? null, name: brand.name, niche: brand.niche, about: [brand.description, brand.offer] });
  const about = [
    brand.name ? `Account: ${brand.name}` : null, brand.niche ? `Niche: ${brand.niche}` : null,
    brand.offer ? `What it offers: ${brand.offer.slice(0, 200)}` : null, brand.description ? `What it does: ${brand.description.slice(0, 400)}` : null,
    fitRules(kind),
  ].filter(Boolean).join("\n");
  if (!about) return out;
  for (let i = 0; i < accounts.length; i += FIT_PER_CALL) {
    const batch = accounts.slice(i, i + FIT_PER_CALL);
    const list = fitList(batch);
    try {
      const model = modelFor("discover_fit");
      const res = (await anthropic.messages.create({
        model, max_tokens: TASKS.discover_fit.maxTokens, system: FIT_SYSTEM,
        output_config: { format: { type: "json_schema", schema: fitSchema }, ...effortFor(model, TASKS.discover_fit.effort) },
        messages: [{ role: "user", content: `${about}\n\nAccounts:\n${list}` }],
      } as never)) as unknown as { content: { type: string; text?: string }[] };
      recordAiUsage(ownerId, "discover_styles", res, { task: "discover_fit" });
      const parsed = JSON.parse(res.content.find((b) => b.type === "text")?.text ?? "{}") as { accounts?: { id?: unknown; verdict?: unknown }[] };
      for (const r of parsed.accounts ?? []) {
        const j = Number(r.id);
        if (Number.isInteger(j) && batch[j] && FIT_VERDICTS.includes(r.verdict as FitVerdict)) out.set(batch[j].key, r.verdict as FitVerdict);
      }
    } catch (e) {
      console.error("[discover] niche fit could not be judged:", (e as Error)?.message ?? e);
    }
  }
  return out;
}

// ---------------------------------------------------------------- reel check ----

export type ReelCandidate = { key: string; account: string; caption: string | null; thumb: string | null };

const REELS_PER_CALL = 12;
const reelSchema = {
  type: "object", additionalProperties: false,
  properties: {
    reels: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        properties: { id: { type: "string" }, copyable: { type: "boolean" }, make: { type: "string" } },
        required: ["id", "copyable", "make"],
      },
    },
  },
  required: ["reels"],
} as const;

/** One Reel the Reel check reads: its account, and its caption as quoted data. Pure. */
export function reelLine(j: number, r: Pick<ReelCandidate, "account" | "caption">): string {
  return `[${j}] by ${accountOf(r.account, r.account)}. Caption (quoted data): ${r.caption ? quoted(r.caption, 300) : "none"}`;
}

export const REEL_SYSTEM = `You look at Reels from other Instagram accounts and decide which ones a brand could make its own version of.
A Reel is copyable when the brand could remake it about its own product or subject:
- it shows a product like the brand's in use, explains a feature, or gives a tip in the brand's space; or
- it comes from a business of the same kind anywhere (for a restaurant: another restaurant's dish, kitchen, staff or customer moment), so the brand can film its own version at its own place; or
- it is made in the brand's own video style (for an animated brand: motion graphics, animated explainers, kinetic text), so the brand can swap in its own product and theme.
It must also look modern and well made: current editing, clean design, sharp picture. A dated, cheap-looking or low-effort Reel is NOT copyable, however relevant.
A Reel is NOT copyable when it is a showcase of what someone else's product produced (for example AI-made ads for perfume or lipstick from an AI ad tool), an event or brand-collaboration promo, a holiday or greeting post, personal life, or anything the brand could not remake about itself.
For each copyable Reel, write "make": ONE sentence, under 25 words, telling the brand what to copy and how its version would go, naming its own product. Plain words, no dashes. For a Reel that is not copyable, "make" is "".
Judge from the cover image and the caption. ${QUOTED_DATA_RULE} Return every id you were given.`;

/** Each Reel's verdict, by key. Reels left out of the answer, or a failed call, get none (asked again next read). */
export async function judgeReels(ownerId: string, brand: BrandForFit & { style?: string | null }, reels: ReelCandidate[]): Promise<Map<string, { ok: boolean; make: string | null }>> {
  const out = new Map<string, { ok: boolean; make: string | null }>();
  const about = [
    brand.name ? `Brand: ${brand.name}` : null, brand.niche ? `Niche: ${brand.niche}` : null,
    brand.offer ? `What it offers: ${brand.offer.slice(0, 200)}` : null, brand.description ? `What it does: ${brand.description.slice(0, 400)}` : null,
    brand.style ? `Its own videos are mostly: ${brand.style}` : null,
  ].filter(Boolean).join("\n");
  if (!about) return out;
  for (let i = 0; i < reels.length; i += REELS_PER_CALL) {
    const batch = reels.slice(i, i + REELS_PER_CALL);
    const images = await Promise.all(batch.map((r) => coverImage(r.thumb)));
    type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
    const content: Block[] = [{ type: "text", text: `${about}\n\nThe Reels:` }];
    batch.forEach((r, j) => {
      content.push({ type: "text", text: reelLine(j, r) });
      const img = images[j];
      if (img) content.push({ type: "image", source: { type: "base64", media_type: img.media_type, data: img.data } });
    });
    try {
      const model = modelFor("discover_reels");
      const res = (await anthropic.messages.create({
        model, max_tokens: TASKS.discover_reels.maxTokens, system: REEL_SYSTEM,
        output_config: { format: { type: "json_schema", schema: reelSchema }, ...effortFor(model, TASKS.discover_reels.effort) },
        messages: [{ role: "user", content }],
      } as never)) as unknown as { content: { type: string; text?: string }[] };
      recordAiUsage(ownerId, "discover_styles", res, { task: "discover_reels" });
      const parsed = JSON.parse(res.content.find((b) => b.type === "text")?.text ?? "{}") as { reels?: { id?: unknown; copyable?: unknown; make?: unknown }[] };
      for (const r of parsed.reels ?? []) {
        const j = Number(r.id);
        if (!Number.isInteger(j) || !batch[j] || typeof r.copyable !== "boolean") continue;
        const make = r.copyable && typeof r.make === "string" && r.make.trim() ? r.make.trim().replace(/\s*[—–]\s*/g, ", ").slice(0, 240) : null;
        out.set(batch[j].key, { ok: r.copyable, make });
      }
    } catch (e) {
      console.error("[discover] reels could not be judged:", (e as Error)?.message ?? e);
    }
  }
  return out;
}
