import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import PageHeader from "@/components/PageHeader";
import { VideoStepsView } from "@/components/admin/VideoStepsView";
import { Empty, ErrorBlock } from "@/components/system";
import { videoSteps } from "@/lib/studioTrace/load";

export const metadata = { title: "How a video was made | SOCIA" };
export const dynamic = "force-dynamic";

// One video's steps, by the video's id (the one in the editor's address) or, for a video that could not be made, its
// run's. Admins only (ADMIN_EMAILS); everyone else gets a 404.
export default async function VideoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ step?: string }> }) {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  const { id } = await params;
  const step = Number((await searchParams).step);
  const v = await videoSteps(id, Number.isSafeInteger(step) && step > 0 ? step : null);
  const all = <Link className="s-link" href="/admin/videos">All videos</Link>;
  if (!v || v === "none") {
    return (
      <>
        <PageHeader title="How a video was made" actions={all} />
        {v ? <Empty full>Nothing was recorded for this video. It was made before the record began, or more than 30 days ago.</Empty> : <ErrorBlock what="this video's steps" />}
      </>
    );
  }
  return (
    <>
      <PageHeader title={v.title} sub={`${v.email ?? "No email on this account"}. ${v.buildId ? "Each step SOCIA took to make this video, in order." : "This video was not made. These are the steps it got through."}`} actions={all} />
      <VideoStepsView v={v} href={`/admin/videos/${id}`} />
    </>
  );
}
