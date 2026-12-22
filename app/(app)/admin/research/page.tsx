import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isAdminEmail } from "@/lib/admin";
import PageHeader from "@/components/PageHeader";
import ResearchStatusView from "@/components/admin/ResearchStatusView";
import { loadResearchFacts } from "@/lib/research/statusLoad";
import { summariseResearch } from "@/lib/research/status";

export const metadata = { title: "Research status | SOCIA" };
export const dynamic = "force-dynamic";

// Is Reel research working (research plan R0.6): its switches, the research account, playbooks, frame-read
// failures by reason, cover-only studies and the trend watch. Read only. Admins only (ADMIN_EMAILS); everyone else
// gets a 404.
export default async function ResearchStatusPage() {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  const s = summariseResearch(await loadResearchFacts(createServiceClient()));
  return (
    <>
      <PageHeader title="Research status" sub="Whether SOCIA's Reel research is switched on, connected and reading videos, and why it isn't when it isn't. Read only. Only admins see this page." />
      <ResearchStatusView s={s} />
    </>
  );
}
