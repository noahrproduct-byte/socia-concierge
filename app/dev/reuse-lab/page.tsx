import { notFound } from "next/navigation";
import ReuseLab from "./ReuseLab";

export const metadata = { title: "Reuse lab", robots: { index: false, follow: false } };

/** Reuse video, Ready to post again and the Reposting setting on fixture data. Development and preview builds only: production answers 404. */
export default function ReuseLabPage() {
  if (process.env.NODE_ENV === "production" && process.env.VERCEL_ENV !== "preview") notFound();
  return <ReuseLab />;
}
