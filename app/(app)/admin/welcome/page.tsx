import { notFound, redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/admin";
import ReplayWelcome from "@/components/welcome/ReplayWelcome";

export const metadata = { title: "Welcome film | SOCIA" };

/** Admins only: watch the film a new subscriber gets, over the real app. Nothing is saved. */
export default async function WelcomeAdminPage() {
  const { user } = await getViewer();
  if (!user) redirect("/login");
  if (!isAdminEmail(user.email)) notFound();
  return (
    <div className="s-page">
      <header className="s-page-head">
        <div>
          <h1>Welcome film</h1>
          <p>A new subscriber sees this once, after their first payment is confirmed. Playing it here saves nothing.</p>
        </div>
      </header>
      <ReplayWelcome />
    </div>
  );
}
