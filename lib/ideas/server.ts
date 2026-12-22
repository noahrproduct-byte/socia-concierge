// Writing video ideas from what SOCIA holds about the brand: its own posts and
// their real results, what it said yes and no to in past plans, the formats
// and trends leading in its niche, and its saved brand voice. Server only.
import { anthropic, modelFor, effortFor } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { recordAiUsage } from "@/lib/aiUsage";
import { getProfile } from "@/lib/profile";
import { getIgSnapshot } from "@/lib/instagramSync";
import { loadEvidence } from "@/lib/planEvidence";
import { competitorScopeId } from "@/lib/workspaces";
import { brandWorkspace, type Ctx } from "@/lib/context";
import { cleanIdeas, IDEA_STYLES, IDEAS_SCHEMA, type IdeaSet, type IdeaStyle } from "./videoIdeas";
import { IDEAS_SYSTEM, ideasUserMessage } from "./prompt";

export async function writeIdeas(ctx: Ctx, args: { styles: IdeaStyle[]; about: string | null; now?: Date }): Promise<IdeaSet> {
  const wsId = ctx.workspace?.id ?? null;
  const profile = await getProfile(ctx.client, ctx.ownerId, brandWorkspace(ctx)).catch(() => null);
  const snap = await getIgSnapshot(ctx.client, ctx.ownerId, wsId).catch(() => null);
  const evidence = await loadEvidence(ctx.client, ctx.ownerId, snap, await competitorScopeId(ctx.client, ctx.workspace?.id).catch(() => null), { strategy: profile?.brand_detail?.strategy ?? null, lessonsWorkspaceId: ctx.workspace?.id ?? null, location: profile?.brand_detail?.location ?? null, discover: (profile?.brand_detail as { discover?: unknown } | null | undefined)?.discover }).catch(() => null);
  const styles = args.styles.length ? args.styles : IDEA_STYLES.map((s) => s.id);
  const model = modelFor("video_ideas");
  const res = await anthropic.messages.create({
    model, max_tokens: TASKS.video_ideas.maxTokens, system: IDEAS_SYSTEM,
    output_config: { format: { type: "json_schema", schema: IDEAS_SCHEMA }, ...effortFor(model, TASKS.video_ideas.effort) },
    messages: [{ role: "user", content: ideasUserMessage(profile, evidence, styles, args.about) }],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  recordAiUsage(ctx.ownerId, "video_ideas", res, { task: "video_ideas" });
  if (res.stop_reason === "refusal") throw Object.assign(new Error("SOCIA declined this one. Try a different topic."), { status: 422 });
  const block = res.content.find((b) => b.type === "text");
  const text = block && "text" in block ? block.text : "";
  let raw: unknown = null;
  try { raw = JSON.parse(text.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()); } catch { raw = null; }
  const now = args.now ?? new Date();
  let n = 0;
  const stamp = now.getTime().toString(36);
  const ideas = cleanIdeas(raw, styles, () => `v${stamp}${n++}`, evidence?.proven ?? []);
  if (!ideas.length) throw Object.assign(new Error("SOCIA's ideas came back incomplete. Try again."), { status: 502 });
  return { at: now.toISOString(), styles, about: args.about, ideas };
}
