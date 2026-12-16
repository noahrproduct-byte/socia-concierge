import { notFound } from "next/navigation";
import BenchLab from "@/components/studio/BenchLab";

export const metadata = { title: "Video bench", robots: { index: false, follow: false } };

/** Draws and exports a saved cut for the video evaluations (scripts/evals/video-bench.ts). Development only: production answers 404. */
export default function BenchLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <BenchLab />;
}
