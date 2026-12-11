import { NextResponse } from "next/server";
import { z } from "zod";
import { refuseCrossSite } from "@/lib/crossSite";
import { perUserLimit } from "@/lib/rateLimit";
import { STYLE_CATEGORIES, styleSpec, type StyleCategory } from "@/lib/editingKnowledge/style";
import { addPreference, addRange, customizeOver, decidePattern, keepMine, adoptDiscovered } from "@/lib/editingDna/decisions";
import { KIND_BRAND_ONLY, KINDS_OFF, kindsOn } from "@/lib/editingKnowledge/kindsFlag";
import { preferenceViewFor } from "@/lib/editingDna/preferenceViewLoad";
import { storeFailure } from "@/lib/editingDna/routeAnswers";
import { dnaRequest } from "@/lib/editingDna/routeGate";

export const runtime = "nodejs";
export const maxDuration = 30;

// What the customer decides about their brand's editing style
// (lib/editingDna/decisions.ts), one decision a request:
//   { "confirm": "pacing.cutsPerMin" }   what SOCIA found is theirs
//   { "confirm": "captions.seen", "parts": ["weight", "position"] }
//                                        some of the parts of what was seen
//                                        are theirs (the value is worked out
//                                        by the server: seenFindings.ts
//                                        seenChoice)
//   { "reject": "pacing.cutsPerMin" }    they do not want it (always the
//                                        whole finding)
//   { "confirm" | "reject": path, "kind": "Recipes" }
//   { "confirm": path, "kind": "Recipes", "parts": [...] }
//                                        the same, for one of the brand's own
//                                        kinds of video only: named as the
//                                        screen shows it, normalised and
//                                        looked up again by the server, and
//                                        refused unless the brand's rows name
//                                        that kind now. Only while
//                                        EDITING_DNA_KINDS is on
//                                        (lib/editingKnowledge/kindsFlag.ts);
//                                        otherwise, and while the database
//                                        refuses a kind entry, a fixed
//                                        sentence and nothing is changed
//   { "add": { category, name, value } } a preference of their own
//   { "addRange": { path, min, max } }   a range of their own for one of the
//                                        things SOCIA measures; the value is
//                                        built by the server (ownRange.ts)
// and, where what SOCIA found conflicts with a preference of their own (each
// names that preference by its id and says what was on screen: the version of
// that preference and the two numbers found. The server refuses the choice if
// either has changed, so an approval is for what the person was shown):
//   { "keepMine": { path, preference, shown } }           theirs stays
//   { "confirm": path, "replacing": id, "shown": ... }    what SOCIA found
//                                                         takes its place
//   { "customize": { path, replacing, min, max, shown } } their own numbers do
// The three choices are for the brand as a whole only: each sent with a kind is
// refused with a sentence that says so, and nothing is changed.
// For the brand's owner and Admins on an account Personal Editing DNA is
// switched on for (lib/editingDna/routeGate.ts). A confirmed or rejected value
// is never taken from the request: it is worked out from the brand's videos at
// that moment. Nothing in the request chooses the brand.

const MEMBER = "Only the workspace owner or an admin can change this brand's editing style.";
const path = z.string().regex(/^[a-z]+\.[a-zA-Z]+$/).max(80);
const id = z.string().uuid();
const shown = z.object({ found: z.object({ min: z.number().finite(), max: z.number().finite() }).strict().nullable(), version: z.number().int().min(1) }).strict();
// A part of a finding from what a look saw, by its property key ("weight", "font.category", "graphics.logo_or_watermark",
// "palette.main"). Only names: which parts are kept, and their values, are worked out by the server.
const part = z.string().regex(/^[a-zA-Z_.]+$/).max(60);
const parts = z.array(part).min(1).max(40);
// One of the brand's own kinds of video, as the screen shows it. Only a name: the server normalises it and finds the
// kind in the brand's rows again; a kind the rows do not name is refused, never made.
const kind = z.string().max(400);
const decision = z.union([
  z.object({ confirm: path }).strict(),
  z.object({ confirm: path, parts }).strict(),
  z.object({ confirm: path, kind }).strict(),
  z.object({ confirm: path, kind, parts }).strict(),
  z.object({ reject: path, kind }).strict(),
  z.object({ confirm: path, replacing: id, shown }).strict(),
  z.object({ keepMine: z.object({ path, preference: id, shown }).strict() }).strict(),
  z.object({ customize: z.object({ path, replacing: id, min: z.unknown().optional(), max: z.unknown().optional(), shown }).strict() }).strict(),
  z.object({ reject: path }).strict(),
  z.object({ add: z.object({ category: z.enum(STYLE_CATEGORIES as [StyleCategory, ...StyleCategory[]]), name: z.string().trim().min(1).max(120), value: styleSpec }).strict() }).strict(),
  // The two numbers are checked by the rule itself, which answers a missing or odd one with a sentence for a person.
  z.object({ addRange: z.object({ path, min: z.unknown().optional(), max: z.unknown().optional() }).strict() }).strict(),
]);
// The three-way choice sent with a kind: recognised only to say it is for the brand as a whole.
const choiceForKind = z.union([
  z.object({ keepMine: z.object({ kind }).passthrough() }).passthrough(),
  z.object({ customize: z.object({ kind }).passthrough() }).passthrough(),
  z.object({ confirm: path, replacing: z.unknown(), kind }).passthrough(),
]);
const BAD = "Send one decision: confirm (a style path, and with it the preference it replaces where one stands in the way, or the parts kept of what was seen, or a kind of video), reject (a style path, and with it a kind of video where it is for one), add (a category, a name and a value), addRange (a style path and two numbers), keepMine (a style path and your preference), or customize (a style path, the preference it replaces and two numbers).";

export async function POST(req: Request) {
  // The gate first (lib/editingDna/routeGate.ts): to an account the feature is off for, this route does not exist,
  // whatever else is wrong with the request.
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  const crossSite = refuseCrossSite(req);
  if (crossSite) return crossSite;
  const limited = await perUserLimit(who.ctx.viewerId, "editing_dna_decisions", 120, "changing your editing style", who.ctx.ownerId);
  if (limited) return limited;
  const body: unknown = await req.json().catch(() => null);
  const parsed = decision.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: choiceForKind.safeParse(body).success ? KIND_BRAND_ONLY : BAD }, { status: 400 });
  const d = parsed.data;
  // Nothing for one kind of video is honoured while answers for a kind are not switched on (read now).
  if ("kind" in d && !kindsOn()) return NextResponse.json({ error: KINDS_OFF }, { status: 400 });
  const done = "keepMine" in d ? await keepMine(who.store, d.keepMine.path, d.keepMine.preference, d.keepMine.shown)
    : "customize" in d ? await customizeOver(who.store, d.customize.path, d.customize.replacing, { min: d.customize.min, max: d.customize.max }, new Date(), d.customize.shown)
    : "confirm" in d && "replacing" in d ? await adoptDiscovered(who.store, d.confirm, d.replacing, new Date(), d.shown)
    // The gate's own reader (lib/editingDna/routeGate.ts: the server's, used for this brand only) is handed on for
    // one more thing: answering what was seen in this brand's own videos, which is kept where no browser session
    // can read it (lib/editingDna/seenFindingsLoad.ts).
    // Which parts of what was seen are the customer's style: the request names them, the server works out the value.
    // For one kind of video: the request names it as shown, and the server finds it again (lib/editingDna/decisions.ts).
    : "kind" in d ? await decidePattern(who.store, "confirm" in d ? d.confirm : d.reject, "confirm" in d ? "confirm" : "reject", new Date(), who.store.client, "parts" in d ? { kind: d.kind, parts: d.parts } : { kind: d.kind })
    : "confirm" in d && "parts" in d ? await decidePattern(who.store, d.confirm, "confirm", new Date(), who.store.client, { parts: d.parts })
    : "confirm" in d ? await decidePattern(who.store, d.confirm, "confirm", new Date(), who.store.client)
    : "reject" in d ? await decidePattern(who.store, d.reject, "reject", new Date(), who.store.client)
    : "addRange" in d ? await addRange(who.store, d.addRange)
    : await addPreference(who.store, d.add);
  if (!done.ok) return storeFailure("decision not saved", done);
  return NextResponse.json({ preference: await preferenceViewFor(who.store, done.data) });
}
