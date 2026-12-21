import { notFound } from "next/navigation";
import BrandKnowledgeLab from "@/components/BrandKnowledgeLab";

export const metadata = { title: "Brand lab", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** "What you offer" on sample data (?moved=1: saves are refused as coming from another workspace). Development only: production answers 404. */
export default async function BrandLab({ searchParams }: { searchParams: Promise<{ moved?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { moved } = await searchParams;
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "var(--sp-5) var(--sp-4)" }}>
      <BrandKnowledgeLab moved={Boolean(moved)} />
    </main>
  );
}
