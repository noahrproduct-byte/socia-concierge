import { loadDashboard } from "@/lib/dashboardLoad";
import GoalsPage from "@/components/dashboard/GoalsPage";

export const metadata = { title: "Goals and platforms | SOCIA" };

// Goals and platforms (Home redesign, 2026-12-21): the parts of the old Home that are about the account over time,
// read the same way Home reads them (lib/dashboardLoad.ts).
export default async function Page({ searchParams }: { searchParams: Promise<{ ig?: string; range?: string }> }) {
  return <GoalsPage d={await loadDashboard(searchParams)} />;
}
