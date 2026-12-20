import Link from "next/link";
import LegalShell from "@/components/LegalShell";
import { createServiceClient } from "@/lib/supabase/service";
import { readDeletionStatus } from "@/lib/metaDeletion";

export const metadata = { title: "Data Deletion | SOCIA" };
export const dynamic = "force-dynamic";

// Meta's "User data deletion" instructions URL, and the status page its
// deletion callback points people to. Plain language, and every sentence
// describes what the code actually does (lib/metaDeletion.ts).

export default async function DataDeletionPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams;
  const clean = (code ?? "").trim().toLowerCase();
  let status: Awaited<ReturnType<typeof readDeletionStatus>> = null;
  let looked = false;
  if (/^[0-9a-f]{20}$/.test(clean)) {
    looked = true;
    const service = createServiceClient();
    if (service) status = await readDeletionStatus(service, clean);
  }
  const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC" : "unknown");

  return (
    <LegalShell>
      <h1>Data deletion</h1>
      <p className="legal-date">How to remove the data SOCIA holds about you and your connected accounts.</p>

      {clean && (
        <section className="legal-status">
          <h2>Request status</h2>
          {status ? (
            <p>
              Request <code>{clean}</code> is <b>{status.status}</b>. Received {fmt(status.requestedAt)}{status.status === "completed" ? `; completed ${fmt(status.completedAt)}` : ""}.
              {Object.keys(status.removed).length > 0 && (
                <> Records removed: {Object.entries(status.removed).map(([k, v]) => `${k.replace(/_/g, " ")} (${v})`).join(", ")}.</>
              )}
              {status.status !== "completed" && (
                <> Some records couldn&apos;t be removed yet. Email <a href="mailto:socia.app2026@gmail.com">socia.app2026@gmail.com</a> with this code and we&apos;ll remove the rest.</>
              )}
            </p>
          ) : looked ? (
            <p>
              No record was found for code <code>{clean}</code>. Deletion requests from Meta are carried out at the moment they arrive, so the data behind that request is already gone; if you want written confirmation, email{" "}
              <a href="mailto:socia.app2026@gmail.com">socia.app2026@gmail.com</a> with the code.
            </p>
          ) : (
            <p>That does not look like a SOCIA confirmation code. Codes are 20 characters of letters and digits.</p>
          )}
        </section>
      )}

      <h2>Remove a connected Instagram or Facebook account</h2>
      <ul>
        <li>In SOCIA, open <Link href="/settings#accounts">Settings, Connected accounts</Link> and choose Disconnect. This deletes the stored access token, the synced profile and posts, and the daily snapshots for that account.</li>
        <li>Or remove SOCIA from Instagram (Settings, Website permissions, Apps and websites) or from Facebook (Settings, Apps and websites). Meta then calls SOCIA&apos;s deletion endpoint and the same records are deleted automatically. Meta shows you a confirmation code; enter it in the address bar as <code>/data-deletion?code=YOURCODE</code> to see the status here.</li>
      </ul>

      <h2>Delete your whole SOCIA account</h2>
      <p>
        Email <a href="mailto:socia.app2026@gmail.com">socia.app2026@gmail.com</a> from the address you signed up with. We delete the account, every connected-account record, saved plans, scheduled posts and uploaded media within 30 days and confirm by reply.
      </p>

      <h2>What is not covered</h2>
      <p>
        Posts SOCIA published to your Instagram account live on Instagram and are yours to keep or delete there. Aggregated, non-identifying product statistics are not tied to you and are not affected.
      </p>

      <p className="legal-links">
        <Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms of Service</Link>
      </p>
    </LegalShell>
  );
}
