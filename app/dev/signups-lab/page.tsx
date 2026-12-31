import { notFound } from "next/navigation";
import PageHeader from "@/components/PageHeader";
import SignupStepsView from "@/components/admin/SignupStepsView";
import { signupSteps } from "@/lib/signupSteps";

export const metadata = { title: "Sign-ups lab", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** The admin sign-ups page on fixture accounts (?unread=1 for unreadable tables, ?none=1 for no sign-ups). Development only: production answers 404. */
export default async function SignupsLab({ searchParams }: { searchParams: Promise<{ unread?: string; none?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { unread, none } = await searchParams;
  const now = new Date();
  const ids = none ? [] : Array.from({ length: 18 }, (_, i) => `person${i + 1}`);
  const at = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  const has = (n: number) => (unread ? null : new Set(ids.slice(0, n)));
  const s = signupSteps({
    users: ids.map((id, i) => ({ id, email: `${id}@example.com`, createdAt: at(20 * i + 2), lastSignInAt: i < 16 ? at(1) : null })),
    profiles: unread ? null : ids.map((userId, i) => ({ userId, plan: i < 2 ? "growth" : "free", subscriptionStatus: i === 0 ? "active" : i === 1 ? "trialing" : null, niche: null })),
    connected: has(11),
    setup: unread ? null : ids.slice(0, 13).map((userId, i) => ({ userId, step: i < 10 ? "plan" : i < 11 ? "goal" : "connect", completedAt: i < 8 ? at(1) : null, updatedAt: at(1) })),
    planned: unread ? null : new Set([...ids.slice(0, 7), ...ids.slice(8, 10)]), checkout: has(4), members: new Set(),
  }, 30, [], now);
  return (
    <div style={{ padding: 20, maxWidth: 1100, margin: "0 auto" }}>
      <PageHeader title="Sign-ups" sub="Fixture accounts. The real page is /admin/signups, for admins only." />
      <SignupStepsView s={s} />
    </div>
  );
}
