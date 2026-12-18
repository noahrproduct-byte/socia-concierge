import { NextResponse } from "next/server";
import type { Message } from "@anthropic-ai/sdk/resources/messages";
import { createClient } from "@/lib/supabase/server";
import { resolveContext, brandWorkspace } from "@/lib/context";
import { refuseCrossSite } from "@/lib/crossSite";
import { LIMITS, tooLongResponse } from "@/lib/inputLimits";
import { anthropic, modelFor, effortFor, aiFailureKind, AI_UNAVAILABLE_COPY } from "@/lib/anthropic";
import { TASKS } from "@/lib/ai/tasks";
import { withCachedSystemSplit } from "@/lib/ai/cache";
import { partialStringField } from "@/lib/assistant/streamText";
import { isGrammarTooLarge } from "@/lib/assistant/strictFormat";
import { recordAiUsage } from "@/lib/aiUsage";
import { requireUsage } from "@/lib/planGuard";
import { getEntitlements } from "@/lib/entitlements";
import { buildAskEvidence } from "@/lib/askContext";
import { productBlock } from "@/lib/socia/productKnowledge";
import { loadManager, postKey } from "@/lib/manager/load";
import { readState, saveChange, mayEdit } from "@/lib/manager/store";
import { knowsFrom, refOf, strategyFrom } from "@/lib/manager/overview";
import { managerFacts, managerSchema, managerSystem, noticeFor, parseReply, readChanges, shapeAnswer, wantsNumbers, type ChangeCard, type ManagerAnswer } from "@/lib/manager/converse";

export const runtime = "nodejs";
export const maxDuration = 60;

// SOCIA Manager's conversation (lib/manager). One message is one Ask SOCIA question from the allowance, charged
// before the model call and given back when no answer comes. The model answers in words and proposes changes; this
// route saves only the ones lib/manager/changes.ts allows without approval, and only for an owner or admin. Streamed
// as lines of JSON: {"type":"text"} while the answer is written, then {"type":"answer"} or {"type":"error"}.

type Msg = { role: "user" | "assistant"; content: string };

function zoneOr(tz: unknown): string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return "UTC";
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return tz; } catch { return "UTC"; }
}

// Anthropic may refuse a strict format as too large (app/api/ask/route.ts, 2026-11-20): then the schema goes into
// the instructions and the JSON is read the same way.
let strictRefused = false;

export async function POST(req: Request) {
  const cross = refuseCrossSite(req);
  if (cross) return cross;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: AI_UNAVAILABLE_COPY.no_key, kind: "no_key" }, { status: 503 });
  const ctx = await resolveContext(supabase, user.id);

  let body: { messages?: Msg[]; tz?: string; post?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-10);
  while (messages.length && messages[0].role === "assistant") messages.shift();
  const latest = messages[messages.length - 1];
  if (!latest || latest.role !== "user") return NextResponse.json({ error: "No message to send." }, { status: 400 });
  if (latest.content.length > LIMITS.question) return tooLongResponse("Your message", LIMITS.question);
  for (const m of messages) m.content = m.content.slice(0, LIMITS.historyMessage);
  const tz = zoneOr(body.tz);

  const ent = await getEntitlements(ctx.client, ctx.ownerId);
  const u = await requireUsage(ctx.client, ctx.ownerId, "ask_socia", { ent });
  if (u.denied) return u.denied;

  let data: Awaited<ReturnType<typeof loadManager>>, state: Awaited<ReturnType<typeof readState>>, account: string;
  try {
    const full = wantsNumbers(latest.content);
    const sources = { account: full ? "full" : "summary", external: false, niche: false, competitors: false, reference: false, post: false, why: "SOCIA Manager" } as const;
    [data, state, account] = await Promise.all([
      loadManager(ctx, ent, { tz }),
      readState(ctx),
      buildAskEvidence(ctx.client, ctx.ownerId, { page: "dashboard" }, ctx.workspace?.id ?? null, brandWorkspace(ctx), sources).then((e) => e.evidence, () => "# Account evidence\nIt couldn't be read just now."),
    ]);
  } catch (e) {
    await u.release();
    console.error("[manager] load", (e as Error)?.message ?? e);
    return NextResponse.json({ error: "SOCIA couldn't read your brand just now. Nothing was charged. Try again." }, { status: 503 });
  }

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: tz }).format(now);
  // The post the customer pointed at: only one SOCIA read from their own account, never what the browser describes.
  const key = postKey(body.post);
  const post = key ? data.posts.find((p) => p.platform === key.platform && p.id === key.id) ?? null : null;
  const facts = managerFacts(data, state, account, today, post);
  const convo: Msg[] = messages.map((m, i) => (i === messages.length - 1 ? { role: "user", content: `${facts}\n\n# The customer's message\n${m.content}` } : m));
  const stable = managerSystem(productBlock());
  const model = modelFor("manager");
  const strict = {
    model, max_tokens: TASKS.manager.maxTokens, system: stable, messages: convo,
    output_config: { format: { type: "json_schema", schema: managerSchema }, ...effortFor(model, TASKS.manager.effort) },
  };
  const loose = () => ({
    ...strict,
    system: `${stable}\n\n# Reply format\nReply with one JSON object and nothing else, matching this JSON Schema exactly: ${JSON.stringify(managerSchema)}`,
    output_config: { ...effortFor(model, TASKS.manager.effort) },
  });

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (o: unknown) => { if (!open) return; try { controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`)); } catch { open = false; } };
      const close = () => { if (!open) return; open = false; try { controller.close(); } catch { /* closed */ } };
      const began = Date.now();
      let current: { currentMessage?: Message } | null = null;
      const run = async (params: typeof strict | ReturnType<typeof loose>) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const s = anthropic.messages.stream(withCachedSystemSplit(params, stable) as any);
        current = s;
        let json = "", shown = "";
        s.on("text", (d: string) => {
          json += d;
          const t = partialStringField(json, "text");
          if (t != null && t.length > shown.length) { shown = t; send({ type: "text", text: t }); }
        });
        return s.finalMessage();
      };
      let res: Message;
      try {
        try {
          res = await run(strictRefused ? loose() : strict);
        } catch (err) {
          if (strictRefused || !isGrammarTooLarge(err)) throw err;
          strictRefused = true;
          res = await run(loose());
        }
      } catch (err) {
        const partial = (current as { currentMessage?: Message } | null)?.currentMessage;
        if (partial) recordAiUsage(ctx.ownerId, "ask", partial, { task: "manager", ms: Date.now() - began });
        await u.release();
        const kind = aiFailureKind(err);
        console.error("[manager] stream", kind, (err as Error)?.message?.slice(0, 300));
        send({ type: "error", status: kind === "rate_limited" ? 429 : 502, error: AI_UNAVAILABLE_COPY[kind], kind });
        close();
        return;
      }
      recordAiUsage(ctx.ownerId, "ask", res, { task: "manager", ms: Date.now() - began });
      const textBlock = res.content.find((b) => b.type === "text");
      const reply = res.stop_reason === "end_turn" && textBlock && "text" in textBlock ? parseReply(textBlock.text) : null;
      if (!reply || !reply.text?.trim()) {
        await u.release();
        send({ type: "error", status: 502, error: res.stop_reason === "refusal" ? "SOCIA can't help with that one. Try rephrasing." : "SOCIA's answer didn't come through whole, so it isn't shown. Nothing was charged. Try again." });
        close();
        return;
      }

      // What the reply proposes, read against the brand as saved: some are saved now, the rest wait for the customer.
      const read = readChanges(reply, state, latest.content, now, post ? refOf(post) : null);
      const changes: ChangeCard[] = [...read.refused];
      let saved = 0;
      let after = state;
      for (const c of read.now) {
        if (!mayEdit(ctx)) { changes.push({ ...c, state: "refused", note: "Only the brand's owner or an admin can change this." }); continue; }
        const r = await saveChange(ctx, c.field, c.value, "chat", now, c.ref ?? null).catch((e) => ({ ok: false as const, why: (e as Error)?.message ?? "error", status: 500 }));
        if (r.ok) { saved++; after = r.state; changes.push({ ...c, state: "saved", entryId: r.entry.id, from: r.entry.from, to: r.entry.to }); }
        else if (!("same" in r && r.same)) changes.push({ ...c, state: "refused", note: "It couldn't be saved just now. Nothing was changed." });
      }
      for (const c of read.ask) changes.push(mayEdit(ctx) ? c : { ...c, state: "refused", note: "Only the brand's owner or an admin can approve this." });

      const shaped = shapeAnswer(reply);
      const answer: ManagerAnswer = { ...shaped, changes, notice: noticeFor(shaped.text, saved, changes.filter((c) => c.state === "refused").length) };
      send({
        type: "answer", answer, usage: u.usage,
        // What the screen shows of the brand, as saved after this message.
        ...(saved ? { knows: knowsFrom(after), strategy: strategyFrom(after, [], null) } : {}),
      });
      close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
