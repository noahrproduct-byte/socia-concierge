import { notFound } from "next/navigation";
import WelcomeLab from "./Lab";

export const metadata = { title: "Welcome lab", robots: { index: false, follow: false } };

/** The welcome over the app's own shell, with stand-in setups and no account or payment. Development only: production answers 404. */
export default async function WelcomeLabPage({ searchParams }: { searchParams: Promise<{ setup?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { setup } = await searchParams;
  return <WelcomeLab kind={["fresh", "done", "slow", "none", "fail"].includes(setup ?? "") ? setup! : "fresh"} />;
}
