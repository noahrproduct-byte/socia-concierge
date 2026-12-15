import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import PageHeader from "@/components/PageHeader";
import { VideoListView } from "@/components/admin/VideoStepsView";
import { ErrorBlock } from "@/components/system";
import { recentVideos } from "@/lib/studioTrace/load";

export const metadata = { title: "How videos were made | SOCIA" };
export const dynamic = "force-dynamic";

// Every video SOCIA made in the last 30 days, each opening to its steps. Admins only (ADMIN_EMAILS); everyone else
// gets a 404. It shows customers' prompts and words, so it stays behind that check.
export default async function VideosPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  const got = await recentVideos((await searchParams).before, user.id);
  return (
    <>
      <PageHeader title="How videos were made" sub="Open a video to see each step SOCIA took, why, what it changed and what it cost. Steps are kept for 30 days. Only admins see this page." />
      {got ? <VideoListView {...got} /> : <ErrorBlock what="the step record. Check that supabase/studio-build-steps.sql has been run" />}
    </>
  );
}
