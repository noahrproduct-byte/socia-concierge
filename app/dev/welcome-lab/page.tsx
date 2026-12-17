import { notFound } from "next/navigation";
import WelcomeLab from "./Lab";

export const metadata = { title: "Welcome lab", robots: { index: false, follow: false } };

/** The welcome film over the app's own shell, without an account or a payment. Development only: production answers 404. */
export default function WelcomeLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <WelcomeLab />;
}
