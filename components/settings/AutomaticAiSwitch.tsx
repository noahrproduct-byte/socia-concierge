"use client";

// "Automatic AI analysis" for the active brand (lib/backgroundAi, app/api/brand/automatic-ai): whether SOCIA's
// scheduled AI work runs for it on its own. On by default. Brands nobody has opened in two weeks pause on their
// own either way; this switch is for a brand someone uses but wants researched only on request.
import { useEffect, useState } from "react";
import { Switch } from "@/components/system";
import { ACTIVE_WINDOW_DAYS } from "@/lib/backgroundAi/rule";

export default function AutomaticAiSwitch({ canEdit }: { canEdit: boolean }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/brand/automatic-ai", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { on?: boolean }) => setOn(j.on !== false))
      .catch(() => setErr("SOCIA couldn't load this setting. Reload the page to try again."));
  }, []);

  async function save(next: boolean) {
    setSaving(true); setErr(null);
    try {
      const r = await fetch("/api/brand/automatic-ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: next }) });
      const j = (await r.json().catch(() => null)) as { on?: boolean; error?: string } | null;
      if (!r.ok) throw new Error(j?.error ?? "SOCIA couldn't save that just now. Try again in a minute.");
      setOn(j?.on !== false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="anc">
      <div className="anc-row">
        <div className="anc-text">
          <b>Automatic AI analysis</b>
          <span>
            {on === false
              ? "Off. SOCIA researches your niche and drafts comment replies for this brand only when you ask. Automatic replies and automatic trend discovery keep their own switches."
              : "On. While this brand is in use, SOCIA refreshes its niche research every week and drafts replies to new comments if your plan includes them."}
            {` Brands nobody has opened for ${ACTIVE_WINDOW_DAYS} days pause on their own and start again when someone opens them.`}
            {!canEdit && " The owner or an Admin can change this."}
          </span>
        </div>
        {on != null && <Switch checked={on} disabled={!canEdit || saving} onCheckedChange={(v) => void save(v)} label="Automatic AI analysis" />}
      </div>
      {err && <p className="anc-note is-error" role="alert">{err}</p>}
    </div>
  );
}
