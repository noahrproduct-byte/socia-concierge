import { loadDashboard } from "@/lib/dashboardLoad";
import Dashboard from "@/components/dashboard/Dashboard";

export const metadata = { title: "Home | SOCIA" };

// Home answers one question: what do I need to do today (Noah's brief, 2026-12-21). The data is read in
// lib/dashboardLoad.ts from the account's own rows; nothing here is a sample.
export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ ig?: string; range?: string }> }) {
  return <Dashboard d={await loadDashboard(searchParams)} />;
}
