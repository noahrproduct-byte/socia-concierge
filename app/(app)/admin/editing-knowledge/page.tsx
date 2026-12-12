import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import PageHeader from "@/components/PageHeader";
import EditingKnowledgeView from "@/components/admin/EditingKnowledgeView";
import { adminPageAccess, loadEditingKnowledgeAdmin, parseAdminInputs } from "@/lib/editingKnowledge/admin";
import { editingKnowledgeMasterOn } from "@/lib/editingKnowledge/flag";

export const metadata = { title: "Editing knowledge | SOCIA" };
export const dynamic = "force-dynamic";

// The three editing knowledge libraries, read only, for admins (Phase 2 brief
// section 21): techniques with their versions and history, the capability map,
// one brand's preferences, references and patterns by workspace id, and what
// retrieval returns for an editing request, with why. Every read is the
// service role on the server, after the admin check.
export default async function EditingKnowledgePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await getViewer();
  const access = adminPageAccess(user);
  if (access === "login") redirect("/login");
  if (access === "hidden") notFound();
  const { inputs, problems } = parseAdminInputs(await searchParams);
  const view = await loadEditingKnowledgeAdmin(createServiceClient(), inputs);
  return (
    <>
      <PageHeader title="Editing knowledge" sub="The AI editor's three libraries, what the editor can do, and what is retrieved for an editing request and why. Read only. Only admins see this page." />
      <EditingKnowledgeView view={view} inputs={inputs} problems={problems} flagOn={editingKnowledgeMasterOn()} />
    </>
  );
}
