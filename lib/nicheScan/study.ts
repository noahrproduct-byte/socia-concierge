// The model calls of the niche scan: studying a batch of Reels from what can
// legally be read (each Reel's cover image, caption and published numbers),
// and writing the text and hook templates from what the studies found. Both
// answers are checked against the Reels before anything is kept
// (lib/nicheScan/playbook.ts). Server only.

import { sourcesOf } from "../library/evidence";
import { QUOTED_DATA_RULE } from "../quotedData";
import { measureEditing } from "./editing";
import { anthropic, modelFor, effortFor } from "../anthropic";
import { TASKS } from "../ai/tasks";
import { recordAiUsage } from "../aiUsage";
import { cleanWatched, keepTemplates, REEL_FORMATS, CTA_KINDS, type RawTemplate, type TextTemplate, type WatchedReel } from "./playbook";
import { cutText, type ScanReel } from "./plan";
import { readReelFrames, type FrameFailure } from "./frames";
import { freshFor } from "./freshVideo";

/** Hosts a Reel cover may come from: Instagram's and YouTube's own image CDNs. */
const IMAGE_HOSTS = [/(^|\.)cdninstagram\.com$/, /(^|\.)fbcdn\.net$/, /^i\d?\.ytimg\.com$/, /(^|\.)ggpht\.com$/];
const MAX_IMAGE_BYTES = 3_000_000;

/** A cover image as base64, or null when it isn't from a platform CDN, is too big or can't be read in time. */
export async function coverImage(url: string | null): Promise<{ media_type: "image/jpeg" | "image/png" | "image/webp"; data: string } | null> {
  if (!url) return null;
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:" || !IMAGE_HOSTS.some((re) => re.test(u.hostname))) return null;
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(8000), redirect: "error" });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    const media = type === "image/png" ? "image/png" : type === "image/webp" ? "image/webp" : type === "image/jpeg" || type === "image/jpg" ? "image/jpeg" : null;
    if (!media) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) return null;
    return { media_type: media, data: buf.toString("base64") };
  } catch {
    return null;
  }
}

const watchSchema = {
  type: "object", additionalProperties: false,
  properties: {
    reels: {
      type: "array",
      items: {
        type: "object", additionalProperties: false,
        properties: {
          id: { type: "string" },
          format: { type: "string", enum: [...REEL_FORMATS] },
          on_screen_text: { type: "string" },
          hook: { type: "string" },
          cta_kind: { type: "string", enum: [...CTA_KINDS] },
          cta_text: { type: "string" },
          text_style: { type: "string" },
          framing: { type: "string" },
        },
        required: ["id", "format", "on_screen_text", "hook", "cta_kind", "cta_text", "text_style", "framing"],
      },
    },
  },
  required: ["reels"],
} as const;

/**
 * The boundary every scan prompt carries (lib/quotedData.ts, shared with every prompt that reads other accounts'
 * posts): captions, titles, account names and the words in a picture are other people's public posts.
 */
export { QUOTED_DATA_RULE };

const WATCH_SYSTEM = `You study short-form videos (Instagram Reels and YouTube Shorts) from one niche so a small business can learn what works. For each video you get its cover image when there is one, up to three frames from inside the video when they could be read, its caption or title, and the numbers its platform published. Describe only what you can see or read; never guess numbers.
For each video return:
- format: the structure, one of the given values. one_action = one satisfying action shown whole (a cheese pull, a slice lifted); process = the making step by step; pov = a point-of-view moment; share_bait = the text asks viewers to send it to someone; tag_a_friend = asks viewers to tag someone; experiment = rounds or a test; list = a list or ranking; reaction = a first bite or reaction; before_after; talking = someone talking to camera; behind_the_scenes; taste_test; comparison; other.
- on_screen_text: the words written on screen, on the cover or in the frames, exactly as written (keep the person's wording, fix nothing); when the cover and the frames show different lines, the line that carries the hook or the ask; "" when no text is readable or there is no image.
- hook: the opening line, from the on-screen text, else the caption's first line, "" when neither has one.
- cta_kind and cta_text: the ask, from the on-screen text (cover or frames) or caption ("send this to someone you'd eat this with" = send_to; "tag a friend" = tag; "comment PIZZA for the recipe" = comment_for; follow; visit = come in, order, book; save; none). cta_text is the ask as written, "" for none.
- text_style: how the on-screen text looks in a few words (for example "white bold sans, black outline, top third"), "" without visible text.
- framing: how the shot is framed in a few words (for example "overhead, tight on the food"), "" without an image.
${QUOTED_DATA_RULE}
Plain text, no em dashes.`;

/** Study one batch of Reels; every Reel in the batch comes back, as "other" when the model skipped it. */
export async function studyBatch(ownerId: string, niche: string | null, batch: ScanReel[]): Promise<WatchedReel[]> {
  const [images, reads, editing] = await Promise.all([
    Promise.all(batch.map((r) => coverImage(r.thumb))),
    // Frames inside the video catch the lines that land after the cover (2026-11-12, Noah: "build it").
    Promise.all(batch.map((r) => readReelFrames(r, undefined, { fresh: freshFor(r) }).catch(() => ({ frames: [], failure: "unreadable" as FrameFailure, refreshed: false })))),
    // How it's cut, from the same video (lib/nicheScan/editing.ts): the pattern library's evidence.
    Promise.all(batch.map((r) => (r.platform === "instagram" ? measureEditing(r.video).catch(() => null) : Promise.resolve(null)))),
  ]);
  const frames = reads.map((x) => x.frames);
  type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };
  const content: Block[] = [{ type: "text", text: `Niche: ${niche ?? "not set"}. ${batch.length} videos follow.` }];
  batch.forEach((r, i) => {
    const nums = [
      r.views != null ? `${r.views} views` : null, r.likes != null ? `${r.likes} likes` : null, r.comments != null ? `${r.comments} comments` : null,
      r.multiplier != null ? `${r.multiplier}× the account's usual (${r.basis})` : null,
    ].filter(Boolean).join(", ");
    // The account and caption as quoted data (QUOTED_DATA_RULE), each a JSON string so neither can break out of its line.
    content.push({ type: "text", text: `[${r.id}] ${r.platform === "youtube" ? "YouTube Short" : "Instagram Reel"} by ${JSON.stringify(cutText(r.account, 120))}${nums ? `; ${nums}` : ""}.\nCaption (quoted data): ${r.caption ? JSON.stringify(r.caption) : "(none)"}\n${images[i] ? "Cover image:" : "No cover image."}` });
    if (images[i]) content.push({ type: "image", source: { type: "base64", media_type: images[i]!.media_type, data: images[i]!.data } });
    for (const f of frames[i]) {
      content.push({ type: "text", text: `[${r.id}] frame ${f.at}:` });
      content.push({ type: "image", source: { type: "base64", media_type: f.media_type, data: f.data } });
    }
  });
  const model = modelFor("niche_scan_study");
  const res = await anthropic.messages.create({
    model, max_tokens: TASKS.niche_scan_study.maxTokens, system: WATCH_SYSTEM,
    output_config: { format: { type: "json_schema", schema: watchSchema }, ...effortFor(model, TASKS.niche_scan_study.effort) },
    messages: [{ role: "user", content }],
  } as never) as unknown as { content: { type: string; text?: string }[] };
  recordAiUsage(ownerId, "niche_scan", res, { task: "niche_scan_study" });
  const text = res.content.find((b) => b.type === "text")?.text ?? "{}";
  let rows: Record<string, unknown>[] = [];
  try {
    const parsed = JSON.parse(text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()) as { reels?: Record<string, unknown>[] };
    rows = Array.isArray(parsed.reels) ? parsed.reels : [];
  } catch {
    rows = [];
  }
  const byId = new Map(rows.filter((r) => typeof r.id === "string").map((r) => [r.id as string, r]));
  return batch.map((r, i) => ({
    ...cleanWatched(r, byId.get(r.id) ?? null, frames[i].length ? "frames" : images[i] ? "cover" : "caption", editing[i]),
    frameFailure: reads[i].failure,
    // What this study had in front of it, kept with it (lib/library/evidence.ts).
    evidence: sourcesOf({ frames: frames[i], cover: Boolean(images[i]), reel: r, measured: editing[i] != null }),
  }));
}

export const templateSchema = {
  type: "object", additionalProperties: false,
  properties: {
    texts: { type: "array", items: { type: "object", additionalProperties: false, properties: { template: { type: "string" }, reel_ids: { type: "array", items: { type: "string" } } }, required: ["template", "reel_ids"] } },
    hooks: { type: "array", items: { type: "object", additionalProperties: false, properties: { template: { type: "string" }, reel_ids: { type: "array", items: { type: "string" } } }, required: ["template", "reel_ids"] } },
  },
  required: ["texts", "hooks"],
} as const;

export const TEMPLATE_SYSTEM = `You turn the on-screen text and opening lines of videos that took off in one niche into reusable templates for a small business in that niche.
Rules:
- A template keeps the shape of the real lines and puts "___" where the specific thing goes (for example from "send this to someone you'd eat this with" and "send this to the person who owes you a slice": "send this to someone you'd ___ with").
- Every template cites the ids of the videos whose line has that shape in reel_ids. Only cite a video when its own line really has that shape. A template needs at least two videos from at least two different accounts; leave out anything weaker.
- texts are built from the on-screen text; hooks from the opening lines. At most six of each. Nothing when nothing repeats.
- Never add a claim, number or promise the lines don't have. Plain text, lowercase unless the lines use capitals, no em dashes.
- ${QUOTED_DATA_RULE}`;

/**
 * The template writer's message: the niche and each studied Reel with a line to learn from. null when fewer than two
 * Reels have one (nothing is sent then). Pure, so the cost evaluation (lib/ai/evals) sends the same message.
 */
export function templatesUserMessage(niche: string | null, watched: WatchedReel[]): string | null {
  const good = watched.filter((w) => !w.weak && (w.onScreenText || w.hook));
  if (good.length < 2) return null;
  // The account, the on-screen text and the opening line as quoted data (QUOTED_DATA_RULE), each a JSON string.
  const q = (v: string | null) => (v ? JSON.stringify(v) : "(none)");
  const list = good.map((w) => `[${w.id}] ${JSON.stringify(cutText(w.handle ? `@${w.handle}` : w.account, 120))}${w.multiplier != null ? `, ${w.multiplier}× usual` : ""}\n  on-screen (quoted data): ${q(w.onScreenText)}\n  opening line (quoted data): ${q(w.hook)}`).join("\n");
  return `Niche: ${niche ?? "not set"}.\n\nVideos that took off:\n${list}`;
}

/** The text and hook templates the studied Reels support (checked by keepTemplates). */
export async function writeTemplates(ownerId: string, niche: string | null, watched: WatchedReel[]): Promise<{ texts: TextTemplate[]; hooks: TextTemplate[] }> {
  const content = templatesUserMessage(niche, watched);
  if (!content) return { texts: [], hooks: [] };
  const model = modelFor("niche_scan_templates");
  const res = await anthropic.messages.create({
    model, max_tokens: TASKS.niche_scan_templates.maxTokens, system: TEMPLATE_SYSTEM,
    output_config: { format: { type: "json_schema", schema: templateSchema }, ...effortFor(model, TASKS.niche_scan_templates.effort) },
    messages: [{ role: "user", content }],
  } as never) as unknown as { content: { type: string; text?: string }[] };
  recordAiUsage(ownerId, "niche_scan", res, { task: "niche_scan_templates" });
  const text = res.content.find((b) => b.type === "text")?.text ?? "{}";
  let parsed: { texts?: RawTemplate[]; hooks?: RawTemplate[] } = {};
  try { parsed = JSON.parse(text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()); } catch { parsed = {}; }
  return { texts: keepTemplates(parsed.texts ?? [], watched, "text"), hooks: keepTemplates(parsed.hooks ?? [], watched, "hook") };
}
