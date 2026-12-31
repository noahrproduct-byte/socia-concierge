import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { adminEmails, isAdminEmail } from "@/lib/admin";
import PageHeader from "@/components/PageHeader";
import SignupStepsView from "@/components/admin/SignupStepsView";
import { Card } from "@/components/system/Card";
import { Empty } from "@/components/system/Empty";
import { loadSignupFacts } from "@/lib/signupStepsLoad";
import { PERIODS, parsePeriod, periodLabel, signupSteps } from "@/lib/signupSteps";

export const metadata = { title: "Sign-ups | SOCIA" };
export const dynamic = "force-dynamic";

// How far the people who signed up in a period have got, and where they stop.
// Read on the server with the service role. Admins only (ADMIN_EMAILS);
// everyone else gets a 404.
export default async function SignupsAdminPage({ searchParams }: { searchParams: Promise<{ days?: string | string[] }> }) {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  const period = parsePeriod((await searchParams).days);
  const facts = await loadSignupFacts();
  const { users } = facts;

  return (
    <>
      <PageHeader title="Sign-ups" sub="How far new accounts get, and where they stop. Only admins see this page." />
      <nav aria-label="Signed up in" style={{ display: "flex", flexWrap: "wrap", gap: "var(--sp-2)", marginBottom: "var(--sp-5)" }}>
        {PERIODS.map((p) => (
          <Link key={p} href={`/admin/signups?days=${p}`} className={`ov-btn small ${p === period ? "primary" : "ghost"}`} aria-current={p === period ? "page" : undefined}>{periodLabel(p)}</Link>
        ))}
        <Link href="/admin/users" className="ov-btn small ghost">All users</Link>
      </nav>
      {users ? (
        <SignupStepsView s={signupSteps({ ...facts, users }, period, adminEmails(), new Date())} />
      ) : (
        <Card><Empty>{facts.configured ? "The account list couldn't be read in full just now. Reload the page in a minute." : "SUPABASE_SERVICE_ROLE_KEY isn't set on this server."}</Empty></Card>
      )}
    </>
  );
}
