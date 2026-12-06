import { notFound, redirect } from "next/navigation";
import { Download } from "lucide-react";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import PageHeader from "@/components/PageHeader";
import { Card, TableWrap } from "@/components/system/Card";
import { Empty } from "@/components/system/Empty";
import { buttonClass } from "@/components/system/Button";
import { emailConfigured } from "@/lib/waitlist/confirmEmail";
import { listWaitlist } from "@/lib/waitlist/server";

export const metadata = { title: "Waitlist | SOCIA" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
const SHOWN = 500;

// Everyone who joined the public waitlist (/waitlist), newest first, with a
// CSV export. Admins only (ADMIN_EMAILS); everyone else gets a 404.
export default async function WaitlistAdminPage() {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  const { rows, ready, failed } = await listWaitlist();
  const mailOn = emailConfigured();
  return (
    <>
      <PageHeader
        title="Waitlist"
        sub={failed && ready ? "The waitlist couldn't be read just now. Only admins see this page." : ready ? `${rows.length.toLocaleString("en-US")} ${rows.length === 1 ? "address" : "addresses"} on the waitlist. Only admins see this page.` : "The waitlist table isn't set up yet: run supabase/waitlist.sql."}
        actions={ready && !failed && rows.length > 0 ? <a className={buttonClass("secondary")} href="/api/admin/waitlist" download><Download size={15} aria-hidden /> Export CSV</a> : undefined}
      />
      {!mailOn && <p className="s-hint">Confirmation emails are off: RESEND_API_KEY and WAITLIST_FROM_EMAIL aren&apos;t set on this server, so new sign-ups get the on-page confirmation only.</p>}
      <Card>
        {failed && ready ? (
          <Empty>The waitlist couldn&apos;t be read just now. Reload the page in a minute.</Empty>
        ) : !ready ? (
          <Empty>Run supabase/waitlist.sql in Supabase, then sign-ups from /waitlist appear here.</Empty>
        ) : rows.length === 0 ? (
          <Empty>Nobody has joined yet. Sign-ups from /waitlist appear here, newest first.</Empty>
        ) : (
          <TableWrap>
            <table className="s-table">
              <thead><tr><th scope="col">Email</th><th scope="col">Joined</th><th scope="col">Source</th><th scope="col">Confirmation email</th></tr></thead>
              <tbody>
                {rows.slice(0, SHOWN).map((r) => (
                  <tr key={r.email}>
                    <td>{r.email}</td>
                    <td>{when(r.created_at)}</td>
                    <td>{r.source ?? "Not recorded"}</td>
                    <td>{r.confirmation_sent_at ? `Sent ${when(r.confirmation_sent_at)}` : "Not sent"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > SHOWN && <p className="s-hint">Showing the newest {SHOWN}. The CSV has all {rows.length.toLocaleString("en-US")}.</p>}
          </TableWrap>
        )}
      </Card>
    </>
  );
}
