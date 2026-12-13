"use client";

// Smart reposting for the active brand (lib/smartRepost.ts, app/api/reposting). Off by default. When on, the
// Dashboard's "Ready to post again" offers the brand's evergreen top performers; each one becomes a draft only
// when the person presses the button, and goes out only when they schedule it. Unknown is shown as unknown.
import { useCallback, useEffect, useState } from "react";
import { Button, Switch } from "@/components/system";
import { PLATFORM_NAME } from "@/components/system/PlatformMark";
import { GAP_RANGE, MIN_AGE_RANGE, REPOST_PLATFORMS, type RepostSettings as Settings } from "@/lib/smartRepost";

const LOAD_FAILED = "SOCIA couldn't load this setting.";

export default function RepostSettings({ canEdit, planAllows }: { canEdit: boolean; planAllows: boolean }) {
  const [s, setS] = useState<Settings | null>(null);
  const [stored, setStored] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const r = await fetch("/api/reposting", { cache: "no-store" });
      const j = (await r.json().catch(() => null)) as { settings?: Settings; stored?: boolean } | null;
      if (!r.ok || !j?.settings) throw new Error(LOAD_FAILED);
      setS(j.settings); setStored(j.stored !== false);
    } catch {
      setS(null); setErr(LOAD_FAILED);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function save(next: Settings) {
    setSaving(true); setErr(null);
    try {
      const r = await fetch("/api/reposting", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(next) });
      const j = (await r.json().catch(() => null)) as { settings?: Settings; error?: string } | null;
      if (!r.ok || !j?.settings) throw new Error(j?.error ?? "SOCIA couldn't save that just now. Try again in a minute.");
      setS(j.settings);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const editable = canEdit && planAllows && stored && !saving;
  const days = (v: string, range: readonly [number, number]) => Math.min(range[1], Math.max(range[0], Math.round(Number(v) || range[0])));

  return (
    <div className="anc">
      <div className="anc-row">
        <div className="anc-text">
          <b>Suggest posts to share again</b>
          <span>
            {s?.enabled === true && "On. The Dashboard shows up to 3 of your best posts that are old enough to share again on the same platform. Each becomes a draft only when you press it, and goes out only when you schedule it."}
            {s?.enabled === false && "Off. SOCIA doesn't suggest reposts."}
            {s && " Posts that read as a promotion, an event or a date are never suggested, and neither is a post with a copy already waiting or sent recently."}
            {s && !planAllows && " Reposting suggestions are on Growth and up."}
            {s && planAllows && !stored && " This needs a database update before it can be turned on (supabase/repost-settings.sql)."}
            {s && planAllows && stored && !canEdit && " The owner or an Admin can change this."}
            {!s && loading && "Loading this setting."}
          </span>
        </div>
        {s && <Switch checked={s.enabled} disabled={!editable} onCheckedChange={(v) => void save({ ...s, enabled: v })} label="Suggest posts to share again" />}
      </div>
      {s?.enabled && (
        <div className="repost-opts">
          <label className="repost-opt">
            <span>Only posts at least this old (days)</span>
            <input type="number" min={MIN_AGE_RANGE[0]} max={MIN_AGE_RANGE[1]} defaultValue={s.minAgeDays} disabled={!editable}
              onBlur={(e) => { const v = days(e.target.value, MIN_AGE_RANGE); if (v !== s.minAgeDays) void save({ ...s, minAgeDays: v }); }} />
          </label>
          <label className="repost-opt">
            <span>Not again within (days)</span>
            <input type="number" min={GAP_RANGE[0]} max={GAP_RANGE[1]} defaultValue={s.gapDays} disabled={!editable}
              onBlur={(e) => { const v = days(e.target.value, GAP_RANGE); if (v !== s.gapDays) void save({ ...s, gapDays: v }); }} />
          </label>
          <label className="repost-check repost-calendar">
            <input type="checkbox" checked={s.toCalendar} disabled={!editable} onChange={() => void save({ ...s, toCalendar: !s.toCalendar })} />
            Put one suggestion a week in my Calendar as a draft
            <small>SOCIA only makes the draft. It is never scheduled or posted until you do it yourself, and no new one comes while one is waiting.</small>
          </label>
          <fieldset className="repost-opt">
            <legend>Platforms</legend>
            {REPOST_PLATFORMS.map((p) => (
              <label key={p} className="repost-check">
                <input type="checkbox" checked={s.platforms.includes(p)} disabled={!editable || (s.platforms.length === 1 && s.platforms.includes(p))}
                  onChange={() => void save({ ...s, platforms: s.platforms.includes(p) ? s.platforms.filter((x) => x !== p) : [...s.platforms, p] })} /> {PLATFORM_NAME[p]}
              </label>
            ))}
          </fieldset>
        </div>
      )}
      {err && (
        <p className="anc-note is-error" role="alert">
          {err}{" "}
          {!s && <Button size="sm" variant="secondary" onClick={() => void load()} disabled={loading}>Try again</Button>}
        </p>
      )}
    </div>
  );
}
