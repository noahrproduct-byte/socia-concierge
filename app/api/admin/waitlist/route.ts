import { NextResponse } from "next/server";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import { listWaitlist, waitlistCsv } from "@/lib/waitlist/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET -> the waitlist as a CSV download. Admins only (ADMIN_EMAILS); everyone else gets a 404.
export async function GET() {
  const { user } = await getViewer();
  if (!user || !isAdminEmail(user.email)) return new NextResponse("Not found", { status: 404 });
  const { rows, failed } = await listWaitlist();
  if (failed) return new NextResponse("The waitlist couldn't be read in full just now. Try the export again in a minute.", { status: 503 });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(waitlistCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="socia-waitlist-${day}.csv"`, "Cache-Control": "no-store" },
  });
}
