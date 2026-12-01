// What the admin inspection page (app/(app)/admin/editing-knowledge) reads
// (brief section 21: inspect the libraries, and see which knowledge was
// retrieved for an editing request and why). Read only. Server only: every
// read uses the service-role client, after the page has checked the viewer is
// an admin (lib/admin.ts isAdminEmail).
//
// A brand is looked up by its workspace id. Its owner comes from the workspace
// row, never from the request, and every per-brand read goes through the store
// with that brand's context, so the page shows one brand at a time exactly as
// retrieval sees it. A default brand keeps its brand fields on the owner's
// profile row (lib/context.ts brandWorkspace), so its existing style is read
// from there.

import { isAdminEmail } from "@/lib/admin";
import { CAPABILITIES, type CapabilityId } from "./capabilities";
import { existingStylePreferences, patternForLibrary3, type ExistingPreference, type Library3Pattern } from "./existingStyle";
import { cutRequest } from "./cut";
import { editingKnowledgeFor, type EditingKnowledgeAccess } from "./flag";
import { retrieveEditingContext, storeDeps, type RetrievalDeps } from "./retrieve";
import { listHistory, listPreferences, listReferences, listTechniques, type BrandCtx } from "./store";
import { FORMATS, PLATFORMS, type ContentFormat, type Platform } from "./style";
import type {
  BudgetOmission, BudgetReport, EditingContextPackage, FilterReport, FilteredCount, FilteredItem, FilteredKind, HistoryEntry, PackagePart, Preference,
  ReferenceVideo, Technique,
} from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Supa = any;

/**
 * Who may open the admin page: a signed-in admin (ADMIN_EMAILS, lib/admin.ts isAdminEmail).
 * "login" sends the visitor to sign in; "hidden" answers 404 (notFound), so the page reads as
 * nonexistent rather than forbidden. Decided before anything is read.
 */
export function adminPageAccess(user: { email?: string | null } | null | undefined): "login" | "hidden" | "admin" {
  if (!user) return "login";
  return isAdminEmail(user.email) ? "admin" : "hidden";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The retrieval debug inputs, from the page's query string. `prompt` is what the
 * person typed (brief.prompt), the only words retrieval treats as theirs. The
 * brand's industry and pattern scope are not inputs: they are read from the
 * brand as the cut reads them, so the page shows what a cut gets.
 */
export type AdminInputs = { workspace: string | null; format: ContentFormat | null; platform: Platform | null; objective: string | null; prompt: string | null };

/** The query string read into inputs, each bounded; what is not valid is named, never guessed. */
export function parseAdminInputs(sp: Record<string, string | string[] | undefined>): { inputs: AdminInputs; problems: string[] } {
  const one = (k: string) => { const v = sp[k]; const s = (Array.isArray(v) ? v[0] : v)?.trim(); return s ? s.slice(0, 600) : null; };
  const problems: string[] = [];
  const ws = one("workspace");
  const format = one("format");
  const platform = one("platform");
  if (ws && !UUID.test(ws)) problems.push("The workspace id is not a valid id.");
  if (format && !(FORMATS as readonly string[]).includes(format)) problems.push(`"${format}" is not one of the content formats.`);
  if (platform && !(PLATFORMS as readonly string[]).includes(platform)) problems.push(`"${platform}" is not one of the platforms.`);
  return {
    inputs: {
      workspace: ws && UUID.test(ws) ? ws.toLowerCase() : null,
      format: format && (FORMATS as readonly string[]).includes(format) ? (format as ContentFormat) : null,
      platform: platform && (PLATFORMS as readonly string[]).includes(platform) ? (platform as Platform) : null,
      objective: one("objective"),
      prompt: one("prompt"),
    },
    problems,
  };
}

/** A read that may fail: the value, or why it could not be read. */
export type Read<T> = { ok: true; data: T } | { ok: false; reason: string };
const ok = <T>(data: T): Read<T> => ({ ok: true, data });
const no = (reason: string): Read<never> => ({ ok: false, reason });

export type AdminBrand = {
  workspace: { id: string; name: string; ownerId: string; isDefault: boolean };
  /** Whether a cut in this brand reads the editing knowledge, and why (flag.ts editingKnowledgeFor, the cut's own check). */
  access: EditingKnowledgeAccess;
  /** Whether the brand's owner is on the account list, whatever the master switch says. */
  listed: Read<boolean>;
  /** What the cut sends as the brand's industry (its niche), and the niche scan scope its patterns are read from. */
  request: Read<{ industry: string | null; patternScope: string }>;
  preferences: Read<Preference[]>;
  existing: Read<ExistingPreference[]>;
  references: Read<ReferenceVideo[]>;
  patterns: Read<Library3Pattern[]>;
  retrieval: Read<EditingContextPackage>;
};

export type AdminView = {
  techniques: Read<(Technique & { history: Read<HistoryEntry[]> })[]>;
  capabilities: { id: CapabilityId; status: string; what: string; editorFields: readonly string[]; ref: string; limits?: string }[];
  /** null: no workspace asked for. */
  brand: Read<AdminBrand> | null;
};

/** The capability map as rows. */
export function capabilityRows(): AdminView["capabilities"] {
  return (Object.entries(CAPABILITIES) as [CapabilityId, (typeof CAPABILITIES)[CapabilityId]][]).map(([id, c]) => ({
    id, status: c.status, what: c.what, editorFields: c.editorFields, ref: c.ref, ...("limits" in c && c.limits ? { limits: c.limits as string } : {}),
  }));
}

/** How each omission stage reads on the admin page. */
export const OMIT_STAGE: Record<BudgetOmission["stage"], string> = { cap: "Count cap", budget: "Character budget" };
/** How each omission role reads on the admin page; every role in types.ts. */
export const OMIT_ROLE: Record<BudgetOmission["role"], string> = {
  winning_value: "Its value won a style path, and the decision stands",
  losing_value: "Its value lost or only agreed",
  ranked_note: "Stands at a rank but carries no style value",
  supporting: "Supporting text with no rank and no style value",
  attached: "Travels with the item before it and shares its rank",
};

/** One row of the admin page's "Left out" table: every field is read from the omission, nothing is estimated. */
export type OmissionRow = {
  key: string; part: PackagePart; item: string; detail: string;
  stage: string; reason: string; rank: string; role: string; won: string; chars: number;
};

/** A recorded reason as a sentence: capital first, full stop last; a missing one is said to be unavailable. */
const sentence = (r: string): string => (r ? `${r.charAt(0).toUpperCase()}${r.slice(1)}${/[.!?]$/.test(r) ? "" : "."}` : "Reason unavailable");

/** budget.omitted as the admin page's rows, in the order removal recorded them. */
export function omissionRows(budget: BudgetReport): OmissionRow[] {
  return budget.omitted.map((o, n) => ({
    key: `${o.part}-${o.entryId ?? "none"}-${n}`,
    part: o.part,
    item: o.kind.replace(/_/g, " "),
    detail: `${o.entryId ? `${o.entryId}. ` : ""}${o.source}`,
    stage: OMIT_STAGE[o.stage],
    reason: sentence(o.reason),
    rank: o.rank ? o.rank.replace(/_/g, " ") : "No rank (below every rank)",
    role: OMIT_ROLE[o.role],
    won: o.wins.length ? o.wins.join(", ") : "None",
    chars: o.chars,
  }));
}

/** The sentences above the "Left out" table: the budget, the mandatory share, an unusable budget given, and the counts by stage. */
export function budgetSummary(budget: BudgetReport): string[] {
  const n = (v: number) => v.toLocaleString("en-US");
  const lines = [
    `Budget ${n(budget.maxChars)} characters; the person's words and the request's requirements take ${n(budget.mandatoryChars)}${budget.overBudget ? ", over the budget on their own, so they were kept whole and nothing else was added" : ""}. Every decision above was made before anything was left out.`,
  ];
  if (budget.invalidMaxChars !== null) lines.push(`The budget given (${budget.invalidMaxChars}) is not a usable number, so the default of ${n(budget.maxChars)} characters was used.`);
  const capped = budget.omitted.filter((o) => o.stage === "cap").length;
  const cut = budget.omitted.length - capped;
  lines.push(budget.omitted.length === 0 ? "Nothing was left out." : `${capped} left out by a count cap, ${cut} by the character budget.`);
  return lines;
}

/** How each stage before the decisions reads on the admin page (FilteredItem["stage"]). */
export const FILTER_STAGE: Record<FilteredItem["stage"], string> = { load: "Load", filter: "Filter" };
/** How each kind of item dropped before the decisions reads on the admin page; every kind in types.ts FILTERED_KINDS. */
export const FILTER_KIND: Record<FilteredKind, string> = {
  stated: "Stated preference",
  temporary: "Temporary preference for this project",
  confirmed: "Confirmed by the person",
  rejection: "Rejection",
  project_overrides: "Settings for this project",
  chosen_reference: "Chosen reference",
  named_technique: "Named technique",
  instruction: "Instruction with no author",
  observed: "Observed preference",
  inferred: "Inferred preference",
};

/** One row of the "Filtered before the decisions" items table, read from filtered.items; nothing is estimated. */
export type FilteredItemRow = { key: string; inventory: string; stage: string; library: string; kind: string; item: string; id: string; rank: string; reason: string };
/** One row of the "Filtered before the decisions" counts table, read from filtered.counts. */
export type FilteredCountRow = { key: string; inventory: string; stage: string; library: string; what: string; reason: string; count: string };

/** filtered.items as the admin page's rows, in the package's order. */
export function filteredItemRows(f: FilterReport): FilteredItemRow[] {
  return f.items.map((x, n) => ({
    key: `${x.inventory}-${x.entryId ?? "none"}-${n}`,
    inventory: x.inventory,
    stage: FILTER_STAGE[x.stage],
    library: x.library,
    kind: FILTER_KIND[x.kind],
    item: x.name,
    id: x.entryId ?? "No id",
    rank: x.rank ? x.rank.replace(/_/g, " ") : "No rank",
    reason: sentence(x.reason),
  }));
}

/** filtered.counts as the admin page's rows. A count that cannot be known is said so, never shown as 0. */
export function filteredCountRows(f: FilterReport): FilteredCountRow[] {
  return f.counts.map((c: FilteredCount, n) => ({
    key: `${c.inventory}-${c.library}-${n}`,
    inventory: c.inventory,
    stage: FILTER_STAGE[c.stage],
    library: c.library,
    what: c.what,
    reason: sentence(c.reason),
    count: c.count === null ? "Count unavailable" : c.count.toLocaleString("en-US"),
  }));
}

/** The sentence above the "Filtered before the decisions" tables. */
export function filteredSummary(f: FilterReport): string {
  if (!f.items.length && !f.counts.length) return "Nothing was dropped before the decisions.";
  const unknown = f.counts.filter((c) => c.count === null).length;
  return `${f.items.length} named ${f.items.length === 1 ? "item" : "items"} and ${f.counts.length} ${f.counts.length === 1 ? "count" : "counts"} recorded before the decisions${unknown ? `; ${unknown} of the counts could not be known` : ""}. Inventory ids are in docs/editing-knowledge/README.md.`;
}

/** Runs the reads together, or one after another for a client that runs one statement at a time (the PGlite test client). */
async function all<T extends readonly (() => Promise<unknown>)[]>(sequential: boolean, fs: T): Promise<{ [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  if (!sequential) return Promise.all(fs.map((f) => f())) as never;
  const out: unknown[] = [];
  for (const f of fs) out.push(await f());
  return out as never;
}

async function techniquesWithHistory(svc: Supa, sequential: boolean): Promise<AdminView["techniques"]> {
  const t = await listTechniques(svc, { includeDeprecated: true });
  if (!t.ok) return no(t.error);
  const withHistory = await all(sequential, t.data.map((x) => async () => {
    const h = await listHistory(svc, "techniques", x.id);
    return { ...x, history: h.ok ? ok(h.data) : no(h.error) };
  }));
  return ok(withHistory as (Technique & { history: Read<HistoryEntry[]> })[]);
}

async function loadBrand(svc: Supa, inputs: AdminInputs, sequential: boolean): Promise<Read<AdminBrand>> {
  const wsRes = await svc.from("workspaces").select("id, name, owner_id, is_default, niche, brand_detail").eq("id", inputs.workspace).maybeSingle();
  if (wsRes.error) return no(`The workspace could not be read: ${wsRes.error.message}`);
  const row = wsRes.data as { id: string; name: string; owner_id: string; is_default: boolean | null; niche?: string | null; brand_detail: unknown } | null;
  if (!row) return no("No workspace has that id.");
  const isDefault = Boolean(row.is_default);
  // The cut's own decision for this brand, and the list on its own so the page can say an account is ready before the
  // master switch is on.
  const access = await editingKnowledgeFor(svc, { ownerId: row.owner_id, wsId: row.id });
  const listRes = await svc.from("editing_knowledge_accounts").select("user_id").eq("user_id", row.owner_id).maybeSingle();
  const listed: Read<boolean> = listRes.error ? no(`The account list could not be read: ${listRes.error.message}`) : ok(Boolean(listRes.data));
  const ctx: BrandCtx = { client: svc, ownerId: row.owner_id, workspace: { id: row.id } };
  // The brand's niche scan scope, as lib/context.ts nicheScopeId gives it to the cut.
  const scope = isDefault ? row.owner_id : `${row.owner_id}:${row.id}`;

  // The brand's existing style and niche, as the cut reads them (lib/profile.ts getProfile): the profile row for
  // a default brand, the workspace for the others.
  let detail: Read<unknown>;
  let industry: Read<string | null>;
  if (isDefault) {
    const p = await svc.from("profiles").select("niche, brand_detail").eq("user_id", row.owner_id).maybeSingle();
    const prof = p.data as { niche?: string | null; brand_detail?: unknown } | null;
    detail = p.error ? no(`The owner's profile could not be read: ${p.error.message}`) : ok(prof?.brand_detail ?? null);
    industry = p.error ? no(`The owner's profile could not be read: ${p.error.message}`) : ok(prof?.niche ?? null);
  } else {
    detail = ok(row.brand_detail ?? null);
    industry = ok(row.niche ?? null);
  }

  const deps: RetrievalDeps = {
    ...storeDeps(ctx, svc, { patternScope: scope }),
    sequential,
    loadBrandDetail: async () => {
      if (!detail.ok) throw new Error(detail.reason);
      return detail.data ? { workspaceId: row.id, detail: detail.data } : null;
    },
  };
  const [prefs, refs, patterns, retrieval] = await all(sequential, [
    () => listPreferences(ctx, { includeInactive: true }),
    () => listReferences(ctx, { includeOutdated: true }),
    () => deps.loadPatterns().then((p): Read<Library3Pattern[]> => ok(p.map(patternForLibrary3).filter((x) => !x.workspaceId || x.workspaceId === row.id)), (e: Error) => no(e?.message ?? "unknown error")),
    // The cut's own request builder (cut.ts cutRequest), with the same industry and scope.
    () => retrieveEditingContext(cutRequest({
      client: svc, ownerId: row.owner_id, wsId: row.id, industry: industry.ok ? industry.data : null, patternScope: scope,
      brief: inputs.prompt ? { prompt: inputs.prompt } : null, format: inputs.format, platform: inputs.platform, objective: inputs.objective, projectId: null,
    })!, deps).then((x): Read<EditingContextPackage> => ok(x), (e: Error) => no(e?.message ?? "unknown error")),
  ] as const);
  return ok({
    workspace: { id: row.id, name: row.name, ownerId: row.owner_id, isDefault },
    access,
    listed,
    request: industry.ok ? ok({ industry: industry.data, patternScope: scope }) : no(industry.reason),
    preferences: prefs.ok ? ok(prefs.data) : no(prefs.error),
    existing: detail.ok ? ok(existingStylePreferences(detail.data, row.id)) : no(detail.reason),
    references: refs.ok ? ok(refs.data) : no(refs.error),
    patterns,
    retrieval,
  });
}

/** Everything the admin page shows. `svc` null: the service role is not configured, and the page says so. */
export async function loadEditingKnowledgeAdmin(svc: Supa | null, inputs: AdminInputs, opts: { sequential?: boolean } = {}): Promise<AdminView> {
  if (!svc) {
    const reason = "The service-role key is not set on this server, so the libraries cannot be read.";
    return { techniques: no(reason), capabilities: capabilityRows(), brand: inputs.workspace ? no(reason) : null };
  }
  const seq = Boolean(opts.sequential);
  const [techniques, brand] = await all(seq, [() => techniquesWithHistory(svc, seq), () => (inputs.workspace ? loadBrand(svc, inputs, seq) : Promise.resolve(null))] as const);
  return { techniques, capabilities: capabilityRows(), brand };
}
