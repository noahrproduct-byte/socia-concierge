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
import { retrieveEditingContext, storeDeps, type RetrievalDeps } from "./retrieve";
import { listHistory, listPreferences, listReferences, listTechniques, type BrandCtx } from "./store";
import { FORMATS, PLATFORMS, type ContentFormat, type Platform } from "./style";
import type { EditingContextPackage, HistoryEntry, Preference, ReferenceVideo, Technique } from "./types";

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

/** The retrieval debug inputs, from the page's query string. */
export type AdminInputs = { workspace: string | null; format: ContentFormat | null; platform: Platform | null; objective: string | null; instruction: string | null };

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
      instruction: one("instruction"),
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
  const wsRes = await svc.from("workspaces").select("id, name, owner_id, is_default, brand_detail").eq("id", inputs.workspace).maybeSingle();
  if (wsRes.error) return no(`The workspace could not be read: ${wsRes.error.message}`);
  const row = wsRes.data as { id: string; name: string; owner_id: string; is_default: boolean | null; brand_detail: unknown } | null;
  if (!row) return no("No workspace has that id.");
  const isDefault = Boolean(row.is_default);
  const ctx: BrandCtx = { client: svc, ownerId: row.owner_id, workspace: { id: row.id } };
  const scope = isDefault ? row.owner_id : `${row.owner_id}:${row.id}`;

  // The brand's existing style: the profile row for a default brand, the workspace for the others.
  let detail: Read<unknown>;
  if (isDefault) {
    const p = await svc.from("profiles").select("brand_detail").eq("user_id", row.owner_id).maybeSingle();
    detail = p.error ? no(`The owner's profile could not be read: ${p.error.message}`) : ok((p.data as { brand_detail?: unknown } | null)?.brand_detail ?? null);
  } else detail = ok(row.brand_detail ?? null);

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
    () => retrieveEditingContext({
      brandId: row.id, format: inputs.format, platform: inputs.platform, objective: inputs.objective,
      brief: { prompt: inputs.instruction }, projectId: null,
    }, deps).then((x): Read<EditingContextPackage> => ok(x), (e: Error) => no(e?.message ?? "unknown error")),
  ] as const);
  return ok({
    workspace: { id: row.id, name: row.name, ownerId: row.owner_id, isDefault },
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
