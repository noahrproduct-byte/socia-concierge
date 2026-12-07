"use client";

// "Automatic AI analysis" for the active brand (lib/backgroundAi, app/api/brand/automatic-ai): whether SOCIA's
// scheduled AI work runs for it on its own. On by default. Brands nobody has opened in two weeks pause on their
// own either way; this switch is for a brand someone uses but wants researched only on request. Until the
// setting is read it shows no value (unknown is not "on"); a failed read says so, with a way to try again.
import { useCallback, useEffect, useState } from "react";
import { Button, Switch } from "@/components/system";
import { ACTIVE_WINDOW_DAYS } from "@/lib/backgroundAi/rule";

const LOAD_FAILED = "SOCIA couldn't load this setting.";

/** Fixture lab only (app/dev/background-lab): a state to show instead of reading the setting. */
export type AutomaticAiInitial = { on: boolean | null; loading?: boolean; failed?: boolean };

export default function AutomaticAiSwitch({ canEdit, initial }: { canEdit: boolean; initial?: AutomaticAiInitial }) {
  const [on, setOn] = useState<boolean | null>(initial?.on ?? null);
  const [loading, setLoading] = useState(initial ? Boolean(initial.loading) : true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(initial?.failed ? LOAD_FAILED : null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await fetch("/api/brand/automatic-ai", { cache: "no-store" });
      const j = (await r.json().catch(() => null)) as { on?: unknown } | null;
      if (!r.ok || typeof j?.on !== "boolean") throw new Error(LOAD_FAILED);
      setOn(j.on);
    } catch {
      setOn(null);
      setErr(LOAD_FAILED);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (!initial) void load(); }, [load, initial]);

  async function save(next: boolean) {
    setSaving(true); setErr(null);
    try {
      const r = await fetch("/api/brand/automatic-ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ on: next }) });
      const j = (await r.json().catch(() => null)) as { on?: unknown; error?: string } | null;
      if (!r.ok || typeof j?.on !== "boolean") throw new Error(j?.error ?? "SOCIA couldn't save that just now. Try again in a minute.");
      setOn(j.on);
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
            {on === true && "On. While this brand is in use, SOCIA refreshes its niche research every week and drafts replies to new comments if your plan includes them."}
            {on === false && "Off. SOCIA researches your niche and drafts comment replies for this brand only when you ask. Automatic replies and automatic trend discovery keep their own switches."}
            {on != null && ` Brands nobody has opened for ${ACTIVE_WINDOW_DAYS} days pause on their own and start again when someone opens them.`}
            {on != null && !canEdit && " The owner or an Admin can change this."}
            {on == null && loading && "Loading this setting."}
          </span>
        </div>
        {on != null && <Switch checked={on} disabled={!canEdit || saving} onCheckedChange={(v) => void save(v)} label="Automatic AI analysis" />}
      </div>
      {err && (
        <p className="anc-note is-error" role="alert">
          {err}{" "}
          {on == null && <Button size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>Try again</Button>}
        </p>
      )}
    </div>
  );
}
