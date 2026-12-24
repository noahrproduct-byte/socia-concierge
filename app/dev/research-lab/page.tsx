import { notFound } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import ResearchStatusView from "@/components/admin/ResearchStatusView";
import { summariseResearch, type ResearchFacts } from "@/lib/research/status";

export const metadata = { title: "Research lab", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The admin research status page on sample facts (?empty=1 for reads that failed). Development only: production answers 404. */
export default async function ResearchLab({ searchParams }: { searchParams: Promise<{ empty?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { empty } = await searchParams;
  const now = new Date();
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const switches = { editingKnowledge: true, relevanceCheck: false, libraryWrite: false, libraryRead: false, researchConfigured: true, researchConnected: empty ? null : true, youtubeKey: true, anthropicKey: true };
  const facts: ResearchFacts = empty ? { switches, playbooks: null, scans: null, watches: null, studies: null, autoWatchBrands: null, now } : {
    switches, now, autoWatchBrands: 2,
    playbooks: [{ niche: "a:playbook:v1", updated_at: ago(7) }, { niche: "b:playbook:v1", updated_at: ago(21) }],
    scans: [
      { workspace_id: "6f1c2a90-brand-a", user_id: "u1", status: "done", error: null, created_at: ago(7), finished_at: ago(7), trigger: "cron", frameFailures: { no_file: 4, link_expired: 2 } },
      { workspace_id: "9b7d0e11-brand-b", user_id: "u2", status: "failed", error: "Out of time before the study finished", created_at: ago(2), finished_at: null, trigger: "manual", frameFailures: { timeout: 1 } },
    ],
    watches: [
      ...Array.from({ length: 30 }, () => ({ status: "ok", error: null })),
      ...Array.from({ length: 6 }, () => ({ status: "failed", error: "Video frames couldn't be read." })),
      ...Array.from({ length: 3 }, () => ({ status: "failed", error: "Video frames couldn't be read (no_file)." })),
      { status: "pending", error: null },
    ],
    studies: [...Array.from({ length: 40 }, () => ({ read: "frames" })), ...Array.from({ length: 22 }, () => ({ read: "cover" }))],
    refreshRuns: [{ created_at: ago(1) }],
    library: { total: 3250, noFile: 1492, linkExpired: 2, gone: 1 },
  };
  return (
    <>
      <PageHeader title="Research status" sub="Sample facts. The real page is /admin/research, for admins only." />
      <ResearchStatusView s={summariseResearch(facts)} />
    </>
  );
}
