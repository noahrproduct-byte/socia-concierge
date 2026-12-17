import { notFound } from "next/navigation";
import ManagerLab from "@/components/manager/ManagerLab";
import "@/components/manager/manager.css";

export const metadata = { title: "SOCIA Manager lab", robots: { index: false, follow: false } };

/** SOCIA Manager on sample data (components/manager/ManagerLab.tsx). ?as=member, ?new=1. Development and preview builds only: production answers 404. */
export default async function ManagerLabPage({ searchParams }: { searchParams: Promise<{ as?: string; new?: string }> }) {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  const sp = await searchParams;
  return (
    <main style={{ padding: "0 var(--sp-4)" }}>
      <ManagerLab fresh={sp.new === "1"} member={sp.as === "member"} />
    </main>
  );
}
