import { createClient } from "@/lib/supabase/server";
import Home from "@/components/home/Home";
import { cookies, headers } from "next/headers";
import { openPlatformsText } from "@/lib/platformStatus";
import { INTRO_COOKIE, visitorIntroDue } from "@/lib/intro";
import { marketingFonts } from "@/components/home/fonts";
import { priceIdFor } from "@/lib/stripe";
import { YEARLY_ON_SALE } from "@/lib/yearly";

/** Yearly plans are on sale once all four yearly prices are set (lib/yearly.ts). */
const yearlyOnSale = () => YEARLY_ON_SALE && (["starter", "growth", "pro", "scale"] as const).every((p) => priceIdFor(p, "year"));


const TAGLINE =
  `SOCIA reads your ${openPlatformsText()} accounts, compares them with the competitors you follow, and tells you what to post next, why it should work and when to publish.`;

export const metadata = {
  title: "SOCIA: know what to post next",
  description: TAGLINE,
};

/** Whether a person is signed in, so the page's actions lead to the dashboard instead of signup. Never throws. */
async function signedIn(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    return Boolean(data.user);
  } catch {
    return false;
  }
}

export default async function Landing() {
  const [authed, jar, head] = await Promise.all([signedIn(), cookies(), headers()]);
  // A first-time visitor gets the intro film over the homepage (lib/intro.ts).
  const intro = visitorIntroDue({ signedIn: authed, seenCookie: jar.get(INTRO_COOKIE)?.value, userAgent: head.get("user-agent") });
  return (
    <div className={marketingFonts}>
      <Home signedIn={authed} intro={intro} yearly={yearlyOnSale()} />
    </div>
  );
}
