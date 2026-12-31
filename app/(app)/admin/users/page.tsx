import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import PageHeader from "@/components/PageHeader";
import { Card, TableWrap } from "@/components/system/Card";
import { KpiStrip, KpiCell } from "@/components/system/Kpi";
import { Empty } from "@/components/system/Empty";
import { loadUsersFacts } from "@/lib/adminUsersLoad";
import { summarizeUsers } from "@/lib/adminUsers";

export const metadata = { title: "Users | SOCIA" };
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";
const count = (n: number) => n.toLocaleString("en-US");
const SHOWN = 1000;

// Every SOCIA account, newest sign-up first, with its plan and whether a paid
// subscription is live. Read on the server with the service role; only the
// rendered table reaches the browser. Admins only (ADMIN_EMAILS); everyone
// else gets a 404.
export default async function UsersAdminPage() {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  const facts = await loadUsersFacts();
  const s = facts.users ? summarizeUsers(facts.users, facts.profiles, new Date()) : null;
  const plansRead = facts.profiles != null;
  const why = !facts.configured ? "SUPABASE_SERVICE_ROLE_KEY isn't set on this server." : "The account list couldn't be read in full just now.";

  return (
    <>
      <PageHeader
        title="Users"
        sub={s ? `${count(s.total)} ${s.total === 1 ? "account" : "accounts"}, newest first. Only admins see this page.` : `${why} Only admins see this page.`}
      />
      <p><Link className="s-link" href="/admin/signups">See where new sign-ups stop</Link></p>
      <KpiStrip cols={4}>
        <KpiCell label="Accounts" value={s ? count(s.total) : null} reason={why} />
        <KpiCell label="Signed up in the last 7 days" value={s ? count(s.last7) : null} reason={why} />
        <KpiCell label="Signed up in the last 30 days" value={s ? count(s.last30) : null} reason={why} />
        <KpiCell label="Paid subscriptions live" value={s && plansRead ? count(s.paidLive) : null} reason={s ? "Plans couldn't be read." : why} note="Active, trialing or past due, as Stripe last reported it" />
      </KpiStrip>
      {s && !plansRead && <p className="s-hint">Plans couldn&apos;t be read just now, so the plan columns are blank. Reload the page in a minute.</p>}
      <Card style={{ marginTop: "var(--sp-5)" }}>
        {!s ? (
          <Empty>{why} Reload the page in a minute.</Empty>
        ) : s.rows.length === 0 ? (
          <Empty>No accounts yet. New sign-ups appear here, newest first.</Empty>
        ) : (
          <TableWrap>
            <table className="s-table">
              <thead><tr><th scope="col">Email</th><th scope="col">Signed up</th><th scope="col">Last sign-in</th><th scope="col">Plan</th><th scope="col">Paid subscription</th></tr></thead>
              <tbody>
                {s.rows.slice(0, SHOWN).map((r) => (
                  <tr key={r.id}>
                    <td>{r.email ?? "No email on the account"}</td>
                    <td>{when(r.createdAt)}</td>
                    <td>{r.lastSignInAt ? when(r.lastSignInAt) : "Never"}</td>
                    <td>{!plansRead ? "Not available" : r.planName ?? "No profile yet"}</td>
                    <td>{!plansRead ? "Not available" : r.paidLive ? `Live (${r.subscriptionStatus})` : r.plan === "free" || !r.subscriptionStatus ? "None" : `Not live (${r.subscriptionStatus})`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {s.rows.length > SHOWN && <p className="s-hint">Showing the newest {count(SHOWN)} of {count(s.rows.length)}.</p>}
          </TableWrap>
        )}
      </Card>
    </>
  );
}
