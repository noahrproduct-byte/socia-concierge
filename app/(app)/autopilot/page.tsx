import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { getViewer } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import PageHeader from "@/components/PageHeader";
import AutopilotPage from "@/components/autopilot/AutopilotPage";
import { getEntitlements, canUseFeature } from "@/lib/entitlements";
import { minPlanWithFeature, pricingHref, PLANS } from "@/lib/plans";
import "@/components/autopilot/autopilot.css";

export const metadata = { title: "Autopilot | SOCIA" };

const SUB = "Your footage. Your next videos. Automatically.";

// SOCIA Autopilot (Growth, Pro and Scale; every API call checks the plan again): lib/autopilot.
export default async function Autopilot() {
  const { supabase, user } = await getViewer();
  if (!user) redirect("/login");
  const ctx = await resolveContext(supabase, user.id);
  const ent = await getEntitlements(ctx.client, ctx.ownerId);
  if (!canUseFeature(ent, "autopilot")) {
    const plan = minPlanWithFeature("autopilot");
    return (
      <>
        <PageHeader title="Autopilot" sub={SUB} />
        <div className="ap-gate">
          <h2>Autopilot is on {PLANS[plan].name} and up</h2>
          <p>Upload clips whenever you film. SOCIA finds the videos in them and can make editable drafts for you.</p>
          <Link href={pricingHref(plan)} className="s-btn s-btn--primary">See {PLANS[plan].name} <ArrowRight size={15} /></Link>
        </div>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Autopilot" sub={SUB} />
      <AutopilotPage />
    </>
  );
}
