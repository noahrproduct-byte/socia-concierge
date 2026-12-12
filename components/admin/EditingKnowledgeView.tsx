// The admin editing knowledge page's body (app/(app)/admin/editing-knowledge),
// drawn from lib/editingKnowledge/admin.ts. Read only: the one form is a GET
// form that sets the retrieval inputs in the address. Nothing here writes.
import type { ReactNode } from "react";
import { Button, Card, CardGrid, CardHeader, CardSource, Chip, Field, Input, Select, StatusPill, TableWrap, Unavailable } from "@/components/system";
import { SECTION, contextBlock } from "@/lib/editingKnowledge/contextBlock";
import { CUT_LIMITS } from "@/lib/editingKnowledge/cut";
import { keyWordsRule } from "@/lib/editingKnowledge/personalize";
import { budgetSummary, filteredCountRows, filteredItemRows, filteredSummary, omissionRows, type AdminInputs, type AdminView, type Read } from "@/lib/editingKnowledge/admin";
import { FORMATS, PLATFORMS } from "@/lib/editingKnowledge/style";
import { PACKAGE_PARTS, type EditingContextPackage, type PackagePart, type Provenance } from "@/lib/editingKnowledge/types";

const PART_NAME: Record<PackagePart, string> = {
  customer_instructions: "The person's instructions", socia_guidance: "SOCIA's guidance for this edit", footage_analysis: "Footage analysis (data)",
  dialogue: "Dialogue and transcripts (data)", brand: "Brand information (data)", personal_dna: "Personal Editing DNA",
  professional: "Professional Editing Mastery", competitive: "Competitive Editing Intelligence (data)",
  business_objectives: "Business objectives", platform_requirements: "Platform requirements", capabilities: "Editor capabilities",
};
const STATUS_TONE: Record<string, "positive" | "warning" | "negative" | "neutral"> = { full: "positive", partial: "warning", verify: "warning", none: "negative" };
const date = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : null);
/** "Updated Nov 29, 2026", or "Date unavailable" when the row has none. */
const updated = (iso: string | null | undefined) => { const d = date(iso); return d ? `Updated ${d}` : "Date unavailable"; };
const show = (v: unknown) => JSON.stringify(v);
const pre = { whiteSpace: "pre-wrap", margin: 0, overflowWrap: "anywhere" } as const;

function Prov({ p }: { p: Provenance }) {
  return (
    <span className="sub">
      {p.library}{p.entryId ? `: ${p.entryId}` : ""}{p.version ? ` v${p.version}` : ""}. {p.source}. Evidence {p.evidence.replace(/_/g, " ")}, confidence {p.confidence}.
    </span>
  );
}

function Failed<T>({ r, what, children }: { r: Read<T>; what: string; children: (data: T) => ReactNode }) {
  return r.ok ? <>{children(r.data)}</> : <Unavailable reason={`${what} could not be read. ${r.reason}`} />;
}

function DebugForm({ inputs }: { inputs: AdminInputs }) {
  return (
    <form method="get" action="/admin/editing-knowledge">
      <CardGrid cols={3}>
        <Field label="Workspace id" hint="The brand to inspect.">
          <Input name="workspace" defaultValue={inputs.workspace ?? ""} placeholder="00000000-0000-0000-0000-000000000000" />
        </Field>
        <Field label="Content format" optional>
          <Select name="format" defaultValue={inputs.format ?? ""}>
            <option value="">None named</option>
            {FORMATS.map((f) => <option key={f} value={f}>{f.replace(/_/g, " ")}</option>)}
          </Select>
        </Field>
        <Field label="Platform" optional>
          <Select name="platform" defaultValue={inputs.platform ?? ""}>
            <option value="">None named</option>
            {PLATFORMS.map((p) => <option key={p} value={p}>{p}</option>)}
          </Select>
        </Field>
        <Field label="Objective" optional>
          <Input name="objective" defaultValue={inputs.objective ?? ""} />
        </Field>
        <Field label="What the person typed" optional hint="Sent as their own words. Orders what is retrieved; a technique counts only when its full name is in them.">
          <Input name="prompt" defaultValue={inputs.prompt ?? ""} />
        </Field>
      </CardGrid>
      <p><Button type="submit" variant="primary">Show what is retrieved</Button></p>
    </form>
  );
}

function Retrieval({ pkg, prompt }: { pkg: EditingContextPackage; prompt: string | null }) {
  // The cut decides the brand's "no key words" from the brief's parts (personalize.ts keyWordsRule); here the only part is what was typed.
  const keyWords = keyWordsRule({ prompt });
  // The block as a cut makes it (cut.ts CUT_LIMITS), with its own record of the lines it left out for length.
  const { text: block, omitted: blockOmitted, kept: blockKept, maxChars: blockMax } = contextBlock(pkg, { keyWords, maxChars: CUT_LIMITS.blockChars });
  const s = pkg.sections;
  return (
    <>
      <p>
        {pkg.stats.returned} items returned of {pkg.stats.considered} considered, {pkg.stats.chars.toLocaleString("en-US")} characters in the items, retrieved in {pkg.stats.latencyMs} ms.
        The block the AI editor would read is {block ? `${block.length.toLocaleString("en-US")} characters` : "empty, so the editor would read nothing extra"}.
        {" "}A brand&apos;s confirmed &quot;no key words&quot; is {keyWords === "stated" ? "stated to the model, because the person typed words for this video; the editor keeps the key words the model marks" : "applied by the editor, because the person typed no words for this video"}.
      </p>
      <TableWrap>
        <table className="s-table">
          <thead><tr><th>Part</th><th>Kind</th><th>Item and provenance</th><th>Why it was included</th></tr></thead>
          <tbody>
            {PACKAGE_PARTS.flatMap((part) => pkg.parts[part].map((i, n) => (
              <tr key={`${part}-${n}`}>
                <td>{PART_NAME[part]}</td>
                <td><Chip>{i.kind.replace(/_/g, " ")}</Chip></td>
                <td>{i.text}<Prov p={i.provenance} /></td>
                <td>{i.why ?? "Always included for this part"}</td>
              </tr>
            )))}
          </tbody>
        </table>
      </TableWrap>
      {pkg.stats.returned === 0 && <p>Nothing in the libraries applies to this request.</p>}

      <CardHeader as="h3" title="Decisions by style path" />
      {pkg.decisions.length === 0 ? <p>No retrieved item carries a style value, so nothing was decided.</p> : (
        <TableWrap>
          <table className="s-table">
            <thead><tr><th>Path</th><th>Winner</th><th>Rule and why</th><th className="num">Other sources</th></tr></thead>
            <tbody>
              {pkg.decisions.map((d) => (
                <tr key={d.path}>
                  <td className="id">{d.path}</td>
                  <td>{show(d.winner.value)}<span className="sub">{d.winner.rank.replace(/_/g, " ")}</span><Prov p={d.winner.provenance} /></td>
                  <td>{d.rule}<span className="sub">{d.why}</span></td>
                  <td className="num">{d.losers.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      <CardHeader as="h3" title="Filtered before the decisions" />
      <p>{filteredSummary(pkg.filtered)}</p>
      {pkg.filtered.items.length > 0 && (
        <TableWrap>
          <table className="s-table">
            <thead><tr><th>Inventory</th><th>Stage</th><th>Library</th><th>Kind</th><th>Item</th><th>Rank</th><th>Reason</th></tr></thead>
            <tbody>
              {filteredItemRows(pkg.filtered).map((r) => (
                <tr key={r.key}>
                  <td className="id">{r.inventory}</td>
                  <td>{r.stage}</td>
                  <td>{r.library}</td>
                  <td>{r.kind}</td>
                  <td>{r.item}<span className="sub">{r.id}</span></td>
                  <td>{r.rank}</td>
                  <td>{r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      {pkg.filtered.counts.length > 0 && (
        <TableWrap>
          <table className="s-table">
            <thead><tr><th>Inventory</th><th>Stage</th><th>Library</th><th>What</th><th>Reason</th><th className="num">Count</th></tr></thead>
            <tbody>
              {filteredCountRows(pkg.filtered).map((r) => (
                <tr key={r.key}>
                  <td className="id">{r.inventory}</td>
                  <td>{r.stage}</td>
                  <td>{r.library}</td>
                  <td>{r.what}</td>
                  <td>{r.reason}</td>
                  <td className="num">{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      <CardHeader as="h3" title="Left out" />
      {budgetSummary(pkg.budget).map((line) => <p key={line}>{line}</p>)}
      {pkg.budget.omitted.length > 0 && (
        <TableWrap>
          <table className="s-table">
            <thead><tr><th>Part</th><th>Item</th><th>Stage and reason</th><th>Rank and role</th><th>Paths it won</th><th className="num">Characters</th></tr></thead>
            <tbody>
              {omissionRows(pkg.budget).map((r) => (
                <tr key={r.key}>
                  <td>{PART_NAME[r.part]}</td>
                  <td className="id">{r.item}<span className="sub">{r.detail}</span></td>
                  <td>{r.stage}<span className="sub">{r.reason}</span></td>
                  <td>{r.rank}<span className="sub">{r.role}</span></td>
                  <td>{r.won}</td>
                  <td className="num">{r.chars.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
      <p>
        The block the AI editor reads kept {blockKept.length} of {blockKept.length + blockOmitted.length} lines within its {blockMax.toLocaleString("en-US")} characters
        {blockOmitted.length ? "; the lines it left out, lowest priority first to go:" : "; it left nothing out."}
      </p>
      {blockOmitted.length > 0 && (
        <TableWrap>
          <table className="s-table">
            <thead><tr><th>Block section</th><th>Line</th><th>Stage and reason</th><th className="num">Priority</th><th>From</th></tr></thead>
            <tbody>
              {blockOmitted.map((o, n) => (
                <tr key={`${o.section}-${n}`}>
                  <td>{SECTION[o.section].replace(/^## /, "")}</td>
                  <td className="id">{o.text}</td>
                  <td>block<span className="sub">{o.reason}</span></td>
                  <td className="num">{o.priority}</td>
                  <td className="id">{[o.from.part, o.from.entryId, o.from.path, o.from.constraint].filter(Boolean).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}

      <CardGrid cols={2}>
        <div>
          <CardHeader as="h3" title="Constraints" />
          {pkg.constraints.length === 0 ? <p>None for this request.</p> : (
            <ul>{pkg.constraints.map((c, n) => <li key={n}>{c.kind.replace(/_/g, " ")}: {c.text}</li>)}</ul>
          )}
        </div>
        <div>
          <CardHeader as="h3" title="Decision sections" />
          <ul>
            {(Object.keys(s) as (keyof typeof s)[]).map((k) => (
              <li key={k}>{k}: {s[k].status === "filled" ? `filled, ${s[k].items.length} items` : `empty. ${s[k].emptyReason ?? ""}`}</li>
            ))}
          </ul>
        </div>
      </CardGrid>

      <CardHeader as="h3" title="The block the AI editor reads" />
      {block ? <pre style={pre}>{block}</pre> : <p>No block: nothing to show.</p>}
      <CardSource>The editor reads this block only for a brand whose owner is on the account list, while EDITING_KNOWLEDGE=1 is set on the server. Assets with roles: {pkg.assets.length ? pkg.assets.map((a) => `${a.id} (${a.role})`).join(", ") : "none given"}.</CardSource>
    </>
  );
}

/** How a technique reaches a cut (lib/editingKnowledge/types.ts TECHNIQUE_REACHES, combinationSpec), in words. */
function reachLabel(t: { reach?: string; combination?: unknown }): string {
  if (t.combination) return "Combination, returned as a group";
  if (t.reach === "editor_rule") return "Editor rule, never sent";
  if (t.reach === "staged") return "Staged, not sent to cuts yet";
  return "Sent as text";
}

export default function EditingKnowledgeView({ view, inputs, problems, flagOn }: { view: AdminView; inputs: AdminInputs; problems: string[]; flagOn: boolean }) {
  const b = view.brand;
  return (
    <>
      <p>
        Master switch: <b>{flagOn ? "on" : "off"}</b> on this server (EDITING_KNOWLEDGE{flagOn ? "=1" : " is not 1"}). The AI editor reads these libraries only for accounts on the editing knowledge account list, and only while the master switch is on.
      </p>

      <Card>
        <CardHeader title="Retrieval for an editing request" />
        <DebugForm inputs={inputs} />
        {problems.length > 0 && <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
        {b == null ? <p>Enter a workspace id to see one brand&apos;s libraries and what retrieval returns for it.</p> : (
          <Failed r={b} what="This brand">
            {(brand) => (
              <>
                <p>
                  Brand <b>{brand.workspace.name}</b> ({brand.workspace.isDefault ? "default brand; its style is read from the owner's profile" : "its own workspace"}), owner {brand.workspace.ownerId}.
                </p>
                <p>
                  Editing knowledge for this brand: <b>{brand.access.on ? "on" : "off"}</b>. {brand.access.why}{" "}
                  {brand.listed.ok ? (brand.listed.data ? "The owner is on the account list." : "The owner is not on the account list.") : brand.listed.reason}
                </p>
                <Failed r={brand.request} what="The brand's niche">
                  {(r) => <p>Sent as a cut sends it: industry {r.industry ? `"${r.industry}" (the brand's niche)` : "unavailable (no niche set)"}, scan patterns from scope {r.patternScope}.</p>}
                </Failed>
                <Failed r={brand.retrieval} what="Retrieval">{(pkg) => <Retrieval pkg={pkg} prompt={inputs.prompt ?? null} />}</Failed>
              </>
            )}
          </Failed>
        )}
      </Card>

      {b?.ok && (
        <CardGrid cols={1} style={{ marginTop: "var(--sp-5)" }}>
          <Card flush>
            <CardHeader title="Personal Editing DNA: stored preferences" />
            <Failed r={b.data.preferences} what="Preferences">
              {(prefs) => prefs.length === 0 ? <p style={{ padding: "0 var(--sp-4)" }}>No stored preferences for this brand.</p> : (
                <TableWrap>
                  <table className="s-table">
                    <thead><tr><th>Preference</th><th>Kind and confidence</th><th>Value</th><th>Status</th><th className="num">Version</th></tr></thead>
                    <tbody>
                      {prefs.map((p) => (
                        <tr key={p.id}>
                          <td className="id">{p.name}<span className="sub">{p.source}{p.isSynthetic ? ". Synthetic test record" : ""}</span></td>
                          <td>{p.kind}, {p.confidence}<span className="sub">{p.formats.length ? `For ${p.formats.join(", ")}` : "Every format"}</span></td>
                          <td>{show(p.value)}</td>
                          <td>{p.status}<span className="sub">{updated(p.updatedAt)}</span></td>
                          <td className="num">{p.version}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </Failed>
          </Card>

          <Card flush>
            <CardHeader title="Personal Editing DNA: read from the brand's existing style" />
            <Failed r={b.data.existing} what="The brand's existing style">
              {(prefs) => prefs.length === 0 ? <p style={{ padding: "0 var(--sp-4)" }}>No approved sheet, saved brand video style or read video style.</p> : (
                <TableWrap>
                  <table className="s-table">
                    <thead><tr><th>Preference</th><th>Kind and confidence</th><th>Value</th><th>Evidence</th></tr></thead>
                    <tbody>
                      {prefs.map((p) => (
                        <tr key={p.id}>
                          <td className="id">{p.name}<span className="sub">{p.source}</span></td>
                          <td>{p.kind}, {p.confidence}</td>
                          <td>{p.value ? show(p.value) : p.text}</td>
                          <td>{p.evidence.map((e) => `${e.kind.replace(/_/g, " ")}: ${e.note}`).join("; ")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </Failed>
          </Card>

          <Card flush>
            <CardHeader title="Competitive Editing Intelligence: references" />
            <Failed r={b.data.references} what="References">
              {(refs) => refs.length === 0 ? <p style={{ padding: "0 var(--sp-4)" }}>No reference videos for this brand.</p> : (
                <TableWrap>
                  <table className="s-table">
                    <thead><tr><th>Reference</th><th>Analysis</th><th>Performance</th><th>What SOCIA could reach</th><th className="num">Version</th></tr></thead>
                    <tbody>
                      {refs.map((r) => (
                        <tr key={r.id}>
                          <td className="id">{r.accountHandle ? `@${r.accountHandle.replace(/^@/, "")}` : r.accountName ?? r.contentUrl}<span className="sub">{r.platform}, {r.industry ?? "no industry"}, {r.format?.replace(/_/g, " ") ?? "no format"}. {r.source}{r.isSynthetic ? ", synthetic test record" : ""}</span></td>
                          <td>{r.analysisStatus}<span className="sub">{r.observations.length} observations{r.limitations.length ? `. ${r.limitations.join(" ")}` : ""}</span></td>
                          <td>{r.performance}<span className="sub">{r.baseline ? `Against a median of ${r.baseline.medianViews.toLocaleString("en-US")} views over ${r.baseline.sample} posts` : "No baseline for the account"}</span></td>
                          <td>{Object.entries(r.availability).filter(([, v]) => v).map(([k]) => k).join(", ") || "Nothing"}</td>
                          <td className="num">{r.version}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </Failed>
          </Card>

          <Card flush>
            <CardHeader title="Competitive Editing Intelligence: patterns" />
            <Failed r={b.data.patterns} what="Patterns">
              {(pats) => pats.length === 0 ? <p style={{ padding: "0 var(--sp-4)" }}>No patterns for this brand.</p> : (
                <TableWrap>
                  <table className="s-table">
                    <thead><tr><th>Pattern</th><th>Observed</th><th>Confidence</th><th>Possible reason (not measured)</th></tr></thead>
                    <tbody>
                      {pats.map((p) => (
                        <tr key={p.id}>
                          <td className="id">{p.key}<span className="sub">{p.source}, {p.platform}, {p.appliesTo.join(", ") || "any niche"}</span></td>
                          <td>{p.facts}{p.contradictions ? <span className="sub">{p.contradictions} videos went against it</span> : null}</td>
                          <td>{p.confidence}<span className="sub">{p.evidenceKind.replace(/_/g, " ")}</span></td>
                          <td>{p.explanation ?? "None given"}{p.explanation ? <span className="sub">{p.explanationBasis}</span> : null}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              )}
            </Failed>
          </Card>
        </CardGrid>
      )}

      <Card flush style={{ marginTop: "var(--sp-5)" }}>
        <CardHeader title="Professional Editing Mastery: techniques" />
        <Failed r={view.techniques} what="Techniques">
          {(ts) => ts.length === 0 ? <p style={{ padding: "0 var(--sp-4)" }}>No techniques stored yet. The seed is supabase/editing-knowledge-seed.sql.</p> : (
            <TableWrap>
              <table className="s-table">
                <thead><tr><th>Technique</th><th>Evidence and confidence</th><th>Needs</th><th>Status</th><th className="num">Version</th><th>History</th></tr></thead>
                <tbody>
                  {ts.map((t) => (
                    <tr key={t.id}>
                      <td className="id">{t.name}<span className="sub">{t.id}, {t.category.replace(/_/g, " ")}. {t.evidence[0]?.source ?? ""}</span></td>
                      <td>{t.evidenceClass.replace(/_/g, " ")}, {t.confidence}</td>
                      <td>{t.capabilities.join(", ") || "Nothing listed"}</td>
                      <td>{t.status}<span className="sub">{reachLabel(t)}. {updated(t.updatedAt)}</span></td>
                      <td className="num">{t.version}</td>
                      <td>
                        {t.history.ok
                          ? (t.history.data.length ? t.history.data.map((h) => `v${h.version} ${h.change} ${date(h.changedAt) ?? "date unavailable"}${h.reason ? `: ${h.reason}` : ""}`).join("; ") : "No earlier versions")
                          : <Unavailable reason={`History could not be read. ${t.history.reason}`} />}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
        </Failed>
      </Card>

      <Card flush style={{ marginTop: "var(--sp-5)" }}>
        <CardHeader title="What the editor can do (capability map)" />
        <TableWrap>
          <table className="s-table">
            <thead><tr><th>Capability</th><th>Status</th><th>Editor fields</th><th>Where in the code</th></tr></thead>
            <tbody>
              {view.capabilities.map((c) => (
                <tr key={c.id}>
                  <td className="id">{c.id}<span className="sub">{c.what}{c.limits ? ` ${c.limits}` : ""}</span></td>
                  <td><StatusPill tone={STATUS_TONE[c.status] ?? "neutral"}>{c.status}</StatusPill></td>
                  <td>{c.editorFields.join(", ") || "None"}</td>
                  <td>{c.ref}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
        <CardSource>From lib/editingKnowledge/capabilities.ts, checked against the editor&apos;s code (Chapter 1 audit).</CardSource>
      </Card>
    </>
  );
}
