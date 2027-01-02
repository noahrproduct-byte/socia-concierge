import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import ReplayWelcome from "@/components/welcome/ReplayWelcome";

export const metadata = { title: "Welcome | SOCIA" };

/** Admins only: watch the welcome a new subscriber gets, over the real app, with your own brand's setup. Nothing is saved or started. */
export default async function WelcomeAdminPage() {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  return (
    <div className="s-page">
      <header className="s-page-head">
        <div>
          <h1>Welcome</h1>
          <p>A new subscriber sees this once, when their first plan or trial starts. Playing it here shows your own brand&apos;s setup as it is, and saves or starts nothing.</p>
        </div>
      </header>
      <ReplayWelcome />
    </div>
  );
}
