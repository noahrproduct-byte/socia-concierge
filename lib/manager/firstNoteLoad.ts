// Writes SOCIA Manager's first note (lib/manager/firstNote.ts) into the Manager's conversation: one model call,
// grounded in what is saved about the brand, once per brand. The welcome setup (lib/welcomeSetupLoad.ts) starts it
// with its own job row (intelligence_jobs kind manager_note), which is how "once" is kept and how the welcome tells
// running, done and failed apart. It is SOCIA's welcome, so it is not charged to the Ask SOCIA allowance; its cost
// is recorded against the month's AI like every other call, and it is not made past the month's AI ceiling.
// Server only.
import type { Ctx } from "../context";
import { anthropic, modelFor, effortFor, aiFailureKind } from "../anthropic";
import { TASKS } from "../ai/tasks";
import { recordAiUsage } from "../aiUsage";
import { aiBudgetDenied } from "../aiSpend";
import { finishJob } from "../intel/insightStore";
import { scopeToWorkspace } from "../workspaces";
import { readStrategy } from "../strategyLoad";
import { planHeadline } from "../planHeadline";
import { readState } from "./store";
import { cleanThread, threadTitle, type ThreadMsg } from "./thread";
import { FIRST_NOTE_DATA, FIRST_NOTE_SYSTEM, cleanNote, firstNoteFacts, firstNoteSchema, type FirstNoteInput } from "./firstNote";

export const NOTE_KIND = "manager_note";

type PlanData = { headline?: string | null; weeklyPlan?: { day?: string; title?: string; concept?: string; format?: string }[] };

/** The brand's latest plan, as the note may name it. */
async function latestPlan(ctx: Ctx): Promise<FirstNoteInput["plan"]> {
  const { data, error } = await scopeToWorkspace(ctx.client.from("plans").select("data").eq("user_id", ctx.ownerId), ctx.workspace?.id ?? null)
    .order("created_at", { ascending: false }).limit(1);
  if (error) throw new Error(`plan unreadable: ${error.message}`);
  const d = ((data ?? []) as { data?: PlanData | null }[])[0]?.data;
  if (!d) return null;
  return {
    headline: planHeadline(d.headline) || null,
    posts: (d.weeklyPlan ?? []).map((p) => ({ day: String(p.day ?? ""), title: String(p.title || p.concept || ""), format: String(p.format ?? "") })).filter((p) => p.day && p.title),
  };
}

/**
 * Puts the note at the end of the brand owner's own Manager conversation, unless a first note is already there. Only
 * the owner's welcome starts the note (lib/welcomeSetupLoad.ts), so this is the owner's session writing its own row.
 */
async function appendNote(ctx: Ctx, text: string, now: Date): Promise<string | null> {
  const title = threadTitle(ctx.workspace?.id ?? null);
  const { data, error } = await ctx.client.from("conversations").select("id, messages").eq("user_id", ctx.ownerId).eq("title", title).order("updated_at", { ascending: false }).limit(1);
  if (error) throw new Error(`thread unreadable: ${error.message}`);
  const row = ((data ?? []) as { id: string; messages: unknown }[])[0] ?? null;
  const messages = cleanThread(row?.messages) ?? [];
  const there = messages.find((m) => (m.data as { welcome?: unknown } | undefined)?.welcome === true);
  if (there) return there.id;
  const msg: ThreadMsg = { id: `w${now.getTime().toString(36)}`, role: "manager", text, at: now.toISOString(), data: { ...FIRST_NOTE_DATA } };
  const next = cleanThread([...messages, msg]) ?? [msg];
  const at = now.toISOString();
  const { error: werr } = row
    ? await ctx.client.from("conversations").update({ messages: next, updated_at: at }).eq("id", row.id).eq("user_id", ctx.ownerId)
    : await ctx.client.from("conversations").insert({ user_id: ctx.ownerId, title, messages: next, updated_at: at });
  if (werr) throw new Error(`thread unsaved: ${werr.message}`);
  return msg.id;
}

/**
 * Writes the note for the job `jobId` and finishes the job: done with the message id, or failed with the reason.
 * `known` is what the welcome already read (the brand's name, its connected accounts, and whether the first plan is
 * being written now). Never throws.
 */
export async function writeFirstNote(ctx: Ctx, jobId: string, known: Pick<FirstNoteInput, "name" | "accounts" | "planBeingWritten">, now = new Date()): Promise<boolean> {
  const fail = async (reason: string) => { await finishJob(ctx, jobId, { ok: false, error: reason }).catch(() => undefined); return false; };
  try {
    if (ctx.viewerId !== ctx.ownerId) return fail("not_owner");
    if (!process.env.ANTHROPIC_API_KEY) return fail("no_key");
    if (await aiBudgetDenied(ctx.ownerId)) return fail("ai_budget");
    const [state, strategy, plan] = await Promise.all([readState(ctx), readStrategy(ctx), latestPlan(ctx)]);
    const facts = firstNoteFacts({
      today: now.toISOString().slice(0, 10), name: known.name, niche: state.niche, accounts: known.accounts,
      growth: state.detail.growth ?? null, understanding: state.detail.growth?.understanding ?? null,
      strategy, preferences: state.detail.preferences ?? null, plan, planBeingWritten: !plan && known.planBeingWritten === true,
    });
    const model = modelFor("manager_note");
    const began = Date.now();
    const res = (await anthropic.messages.create({
      model, max_tokens: TASKS.manager_note.maxTokens, system: FIRST_NOTE_SYSTEM,
      output_config: { format: { type: "json_schema", schema: firstNoteSchema }, ...effortFor(model, TASKS.manager_note.effort) },
      messages: [{ role: "user", content: `${facts}\n\nWrite the first note.` }],
    } as never)) as unknown as { stop_reason?: string; content: { type: string; text?: string }[] };
    recordAiUsage(ctx.ownerId, "manager_note", res, { task: "manager_note", ms: Date.now() - began });
    const raw = res.content.find((b) => b.type === "text")?.text ?? "";
    let said = "";
    try { said = String((JSON.parse(raw.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim()) as { text?: unknown }).text ?? ""); } catch { /* below */ }
    const text = res.stop_reason === "end_turn" ? cleanNote(said, facts) : null;
    if (!text) return fail(res.stop_reason === "end_turn" ? "unusable" : `stopped: ${res.stop_reason ?? "unknown"}`);
    const id = await appendNote(ctx, text, now);
    await finishJob(ctx, jobId, { ok: true, result: { messageId: id, at: now.toISOString() } });
    return true;
  } catch (e) {
    const kind = aiFailureKind(e);
    console.error("[welcome] first note", kind, (e as Error)?.message?.slice(0, 300) ?? e);
    return fail(`${kind}: ${((e as Error)?.message ?? String(e)).slice(0, 200)}`);
  }
}
