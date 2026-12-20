import { notFound, redirect } from "next/navigation";
import { Download } from "lucide-react";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import PageHeader from "@/components/PageHeader";
import { Card, TableWrap } from "@/components/system/Card";
import { Empty } from "@/components/system/Empty";
import { buttonClass } from "@/components/system/Button";
import { emailConfigured } from "@/lib/waitlist/confirmEmail";
import { listWaitlist, waitlistCount } from "@/lib/waitlist/server";
import { LAUNCH_GOAL, formatNumber, isSupporter, progressOf } from "@/lib/waitlist/launch";
import { couponId, discountReady } from "@/lib/waitlist/discount";
import { launchOn } from "@/lib/launch";
import { getStripe } from "@/lib/stripe";
import { SIGNUPS_OPEN } from "@/lib/signups";
import WaitlistAdminActions from "@/components/waitlist/WaitlistAdminActions";

export const metadata = { title: "Waitlist | SOCIA" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
const SHOWN = 500;

// Everyone who joined the public waitlist (/waitlist), newest first, with
// their permanent number, the first 100's discount codes, the emails owed and
// a CSV export. Admins only (ADMIN_EMAILS); everyone else gets a 404.
export default async function WaitlistAdminPage() {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  const { rows, ready, numbered, failed } = await listWaitlist();
  const mailOn = emailConfigured();
  // The same number the public page shows: the highest number given, which decides the first 100.
  const progress = progressOf((await waitlistCount()) ?? rows.length);
  const ready100 = numbered && couponId() ? await discountReady(getStripe()) : false;
  const unsentWelcome = rows.filter((r) => !r.confirmation_sent_at).length;
  const unsentLaunch = rows.filter((r) => !r.launch_email_sent_at).length;
  const discount = (r: (typeof rows)[number]) =>
    !isSupporter(r.position) || !r.promo_code ? "Not eligible" : r.stripe_promotion_code_id ? `${r.promo_code} (checkout started)` : `${r.promo_code} (reserved)`;
  return (
    <>
      <PageHeader
        title="Waitlist"
        sub={failed && ready ? "The waitlist couldn't be read just now. Only admins see this page." : ready ? `${rows.length.toLocaleString("en-US")} ${rows.length === 1 ? "address" : "addresses"} on the waitlist. Only admins see this page.` : "The waitlist table isn't set up yet: run supabase/waitlist.sql."}
        actions={ready && !failed && rows.length > 0 ? <a className={buttonClass("secondary")} href="/api/admin/waitlist" download><Download size={15} aria-hidden /> Export CSV</a> : undefined}
      />
      {ready && !failed && numbered && (
        <Card>
          <p className="s-hint" style={{ marginTop: 0 }}>
            {progress.reached
              ? `The goal is reached: ${rows.length.toLocaleString("en-US")} people, and all ${LAUNCH_GOAL} launch discounts are reserved. Sign-ups ${SIGNUPS_OPEN ? "are open" : "are still closed"}.`
              : `${progress.claimed} of ${LAUNCH_GOAL} toward launch. ${progress.left} discount ${progress.left === 1 ? "spot" : "spots"} left.`}
            {" "}
            {couponId() ? (ready100 ? "The discount coupon is ready (WAITLIST_COUPON_ID); its duration is whatever the coupon says in Stripe." : "WAITLIST_COUPON_ID is set, but Stripe doesn't show it as a valid 25% coupon. The launch email stays locked until it is.") : "No discount coupon yet: make a 25% coupon in the Stripe Dashboard with the duration you want, and put its id in WAITLIST_COUPON_ID. Codes only work after launch either way."}
          </p>
          <WaitlistAdminActions mailOn={mailOn} launched={SIGNUPS_OPEN} discountReady={ready100 || launchOn()} unsentWelcome={unsentWelcome} unsentLaunch={unsentLaunch} />
        </Card>
      )}
      {ready && !failed && !numbered && <p className="s-hint">Numbers and launch discounts are off until supabase/waitlist-launch.sql runs in Supabase.</p>}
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
              <thead><tr><th scope="col">Number</th><th scope="col">Email</th><th scope="col">Joined</th><th scope="col">Source</th><th scope="col">Discount</th><th scope="col">Welcome email</th><th scope="col">Launch email</th></tr></thead>
              <tbody>
                {rows.slice(0, SHOWN).map((r) => (
                  <tr key={r.email}>
                    <td>{r.position != null ? formatNumber(r.position) : "None yet"}</td>
                    <td>{r.email}</td>
                    <td>{when(r.created_at)}</td>
                    <td>{r.source ?? "Not recorded"}</td>
                    <td>{numbered ? discount(r) : "Not set up"}</td>
                    <td>{r.confirmation_sent_at ? `Sent ${when(r.confirmation_sent_at)}` : "Not sent"}</td>
                    <td>{r.launch_email_sent_at ? `Sent ${when(r.launch_email_sent_at)}` : "Not sent"}</td>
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
