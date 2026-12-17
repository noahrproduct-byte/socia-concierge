import { redirect } from "next/navigation";
import { getViewer } from "@/lib/supabase/server";
import { resolveContext } from "@/lib/context";
import { getEntitlements } from "@/lib/entitlements";
import { loadManager } from "@/lib/manager/load";
import ManagerWorkspace from "@/components/manager/ManagerWorkspace";
import "@/components/manager/manager.css";

export const metadata = { title: "SOCIA Manager | SOCIA" };

// SOCIA Manager (lib/manager): the briefing is read from saved data on the server, with no AI call; the
// conversation, plans and changes are the client's (components/manager).
export default async function ManagerPage() {
  const { supabase, user } = await getViewer();
  if (!user) redirect("/login");
  const ctx = await resolveContext(supabase, user.id);
  const ent = await getEntitlements(ctx.client, ctx.ownerId);
  // The person's first name, only if their sign-in account carries one.
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const raw = [meta.first_name, meta.full_name, meta.name].find((v) => typeof v === "string" && v.trim()) as string | undefined;
  const firstName = raw ? raw.trim().split(/\s+/)[0].slice(0, 40) : null;
  const data = await loadManager(ctx, ent, { firstName });
  return <ManagerWorkspace initial={data} greeting={`Hello${firstName ? `, ${firstName}` : ""}.`} />;
}
