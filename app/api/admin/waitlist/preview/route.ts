import { NextResponse } from "next/server";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import { confirmationEmail, launchEmail } from "@/lib/waitlist/confirmEmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?email=welcome|launch&who=supporter|member -> the email as it will look, with an example number and
// code (labelled as an example in the subject line shown above it). Admins only.
export async function GET(req: Request) {
  const { user } = await getViewer();
  if (!user || !isAdminEmail(user.email)) return new NextResponse("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const member = q.get("who") === "member" ? { position: 123, promoCode: null } : { position: 68, promoCode: "SOCIA-068-EXAMPL" };
  const email = q.get("email") === "launch" ? launchEmail(member) : confirmationEmail(member);
  const banner = `<div style="font:14px -apple-system,sans-serif;padding:12px 16px;background:#fff8e1;border-bottom:1px solid #e2e1dd;">Preview with example data. Subject: <b>${email.subject.replace(/[<>&]/g, "")}</b></div>`;
  return new NextResponse(email.html.replace(/<body([^>]*)>/, `<body$1>${banner}`), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}
