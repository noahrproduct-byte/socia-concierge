// Temporary until PR #575 (lib/studioClips/creativePlan.ts, the editor's type) merges; then storage moves to that type and this file goes.
// The creative plan a video was filmed from (Guided Creation, Noah's final sprint 2026-12-12): the brief, storyline,
// script, each shot with the clip filmed for it, the references and the editing guidance, kept on the editor's studio
// project (studio_projects.creative_plan, supabase/creative-plan.sql) so it survives a reload and reopening. Only the
// person's own idea is their words; everything else is SOCIA's guidance (docs/editor/CREATIVE_DECISIONS.md). The
// shape was agreed with the video editor session, which reads it. Pure.
import { isClipId } from "@/lib/guidedCreation";

export type CreativeShot = {
  n: number; from: number; to: number; film: string;
  say?: string; text?: string; edit?: string; angle?: string; move?: string;
  /** the clip the person chose for this shot; null when it has none */
  clipId: string | null;
  /** the person skipped this shot: leave it out */
  skipped: boolean;
};
export type CreativeRef = { name: string; url: string | null; creator?: string; platform?: string };
export type CreativePlan = {
  v: 1;
  source: { kind: "guided"; planId: string | null; postId: string | null };
  brief: { idea: string; ideaIsTheirs: boolean; title: string; objective?: string; audience?: string; platform: string; seconds: number };
  /** the concept and direction, SOCIA's words */
  storyline: string;
  hook: { say?: string; text?: string; visual?: string };
  script: string;
  shots: CreativeShot[];
  references: CreativeRef[];
  editing: string; music?: string; voiceover?: string; caption?: string; cta?: string;
  updatedAt: string;
};

export const CREATIVE_SHOTS_MAX = 14;

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const opt = (v: unknown, max: number): string | undefined => str(v, max) || undefined;
const sec = (v: unknown, max: number): number => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(max, Math.round(n * 10) / 10)) : 0; };
const url = (v: unknown): string | null => { const s = str(v, 600); return /^https:\/\//.test(s) ? s : null; };

/** A creative plan made safe to store and to read back; null when it has no shots or no title. */
export function sanitizeCreativePlan(v: unknown): CreativePlan | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const b = (o.brief ?? {}) as Record<string, unknown>;
  const src = (o.source ?? {}) as Record<string, unknown>;
  const h = (o.hook ?? {}) as Record<string, unknown>;
  const shots: CreativeShot[] = (Array.isArray(o.shots) ? o.shots : []).slice(0, CREATIVE_SHOTS_MAX).flatMap((raw, k) => {
    const x = (raw ?? {}) as Record<string, unknown>;
    const film = str(x.film, 240);
    const from = sec(x.from, 180), to = sec(x.to, 180);
    if (!film || to <= from) return [];
    const clipId = isClipId(x.clipId) ? x.clipId : null;
    return [{ n: k + 1, from, to, film, say: opt(x.say, 240), text: opt(x.text, 80), edit: opt(x.edit, 200), angle: opt(x.angle, 80), move: opt(x.move, 80), clipId, skipped: !clipId && x.skipped === true }];
  }).map((s, k) => ({ ...s, n: k + 1 }));
  const title = str(b.title, 120);
  if (!title || !shots.length) return null;
  return {
    v: 1,
    source: { kind: "guided", planId: str(src.planId, 64) || null, postId: str(src.postId, 64) || null },
    brief: { idea: str(b.idea, 600), ideaIsTheirs: b.ideaIsTheirs === true, title, objective: opt(b.objective, 240), audience: opt(b.audience, 200), platform: str(b.platform, 30) || "Instagram", seconds: sec(b.seconds, 180) || shots[shots.length - 1].to },
    storyline: str(o.storyline, 800),
    hook: { say: opt(h.say, 240), text: opt(h.text, 120), visual: opt(h.visual, 240) },
    script: str(o.script, 1500),
    shots,
    references: (Array.isArray(o.references) ? o.references : []).slice(0, 5).flatMap((r) => {
      const x = (r ?? {}) as Record<string, unknown>;
      const name = str(x.name, 120);
      return name ? [{ name, url: url(x.url), creator: opt(x.creator, 80), platform: opt(x.platform, 30) }] : [];
    }),
    editing: str(o.editing, 800), music: opt(o.music, 300), voiceover: opt(o.voiceover, 300), caption: opt(o.caption, 600), cta: opt(o.cta, 200),
    updatedAt: str(o.updatedAt, 40) || new Date(0).toISOString(),
  };
}
