"use client";

// SOCIA's presence in the manager: a sphere of light, adapted from the one in Noah's JARVIS app. It moves only to
// show what is really happening (the states below are set from real events in ManagerWorkspace: typing, the
// microphone, a request in flight, an answer streaming, the Planner writing, a change being saved), and around it a
// hairline ring carries the plan's week. Canvas, no library; drawn once and held still with reduced motion; nothing
// is drawn while the tab is hidden. Recorded as exception 18.1 in docs/design/anti-slop-standard.md.
import { useEffect, useRef, type MutableRefObject } from "react";
import type { WeekView } from "@/lib/manager/overview";

export type SphereState = "idle" | "listening" | "thinking" | "reading" | "writing" | "creating" | "saving" | "ready";

/** What the person is told the manager is doing. Idle says nothing. */
export const SPHERE_LABEL: Record<SphereState, string | null> = {
  idle: null,
  listening: "Listening",
  thinking: "Thinking",
  reading: "Reading your post",
  writing: "Writing",
  creating: "Making the plan",
  saving: "Saving",
  ready: "Ready",
};

type Look = { rgb: [number, number, number]; speed: number; scale: number; glow: number; light: number };
// Cool light only, from SOCIA's sky to cobalt. Each state differs in pace, size and brightness, never in kind.
const LOOK: Record<SphereState, Look> = {
  idle: { rgb: [140, 165, 210], speed: 0.0035, scale: 1, glow: 0.06, light: 0.8 },
  listening: { rgb: [135, 195, 255], speed: 0.008, scale: 1.03, glow: 0.12, light: 1 },
  thinking: { rgb: [110, 150, 255], speed: 0.018, scale: 0.95, glow: 0.1, light: 0.95 },
  reading: { rgb: [140, 200, 255], speed: 0.012, scale: 0.97, glow: 0.11, light: 1 },
  writing: { rgb: [185, 212, 255], speed: 0.011, scale: 1.01, glow: 0.13, light: 1 },
  creating: { rgb: [96, 140, 255], speed: 0.014, scale: 1, glow: 0.12, light: 1 },
  saving: { rgb: [160, 215, 255], speed: 0.01, scale: 0.98, glow: 0.12, light: 1 },
  ready: { rgb: [205, 228, 255], speed: 0.006, scale: 1.02, glow: 0.16, light: 1 },
};

/**
 * The sphere. `impulse` is bumped on each keystroke; the surface answers with a small ripple. `lift`, 0 to 1, is how
 * lit it is (the welcome: the share of SOCIA's real setup that has finished); the manager leaves it at 1.
 */
export function Sphere({ state, size, impulse, lift = 1 }: { state: SphereState; size: number; impulse?: MutableRefObject<number>; lift?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef(state);
  live.current = state;
  const lit = useRef(lift);
  lit.current = Math.max(0, Math.min(1, lift));
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = size * dpr; c.height = size * dpr;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const N = size > 240 ? 1100 : 520, R = size * 0.34 * dpr;
    // An even spread over the sphere (golden angle), each point with its own size and latitude band (0 to 6).
    const pts = Array.from({ length: N }, (_, i) => {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963;
      return { x: Math.cos(th) * r, y, z: Math.sin(th) * r, s: 0.55 + ((i * 7919) % 97) / 97 * 0.8, band: Math.min(6, Math.floor(((y + 1) / 2) * 7)), seed: (i * 104729) % 1000 / 1000 };
    });
    const cur: Look = { ...LOOK[live.current], rgb: [...LOOK[live.current].rgb] };
    let raf = 0, wait = 0, t = 0, last = performance.now(), stride = 1, slow = 0, seenImpulse = impulse?.current ?? 0, ripple = 0, scan = -1, split = 0, entered = performance.now(), prevState = live.current;
    let drawn: string | null = null;

    const frame = () => {
      if (document.hidden) { wait = window.setTimeout(() => { raf = requestAnimationFrame(frame); }, 500); return; }
      const now = performance.now(), dt = now - last; last = now;
      // Draw fewer points when frames run long (measured, not assumed).
      if (dt > 24 && dt < 200) { if (++slow > 40 && stride < 3) { stride++; slow = 0; } } else if (slow > 0) slow--;
      const st = live.current, reduce = still.matches, lf = lit.current;
      const L = lf === 1 ? LOOK[st] : { ...LOOK[st], light: LOOK[st].light * (0.3 + 0.7 * lf), glow: LOOK[st].glow * (0.25 + 0.75 * lf) };
      // Held still: draw once per state and light, then only check for a new one.
      const key = `${st}:${lf}`;
      if (reduce && key === drawn) { raf = requestAnimationFrame(frame); return; }
      drawn = reduce ? key : null;
      if (st !== prevState) { prevState = st; entered = now; if (st === "ready" || st === "saving") ripple = 1; }
      const k = reduce ? 1 : 0.08;
      for (let i = 0; i < 3; i++) cur.rgb[i] += (L.rgb[i] - cur.rgb[i]) * k;
      cur.speed += (L.speed - cur.speed) * k; cur.scale += (L.scale - cur.scale) * k; cur.glow += (L.glow - cur.glow) * k; cur.light += (L.light - cur.light) * k;
      if (impulse && impulse.current !== seenImpulse) { seenImpulse = impulse.current; ripple = Math.min(1, ripple + 0.45); }
      ripple *= reduce ? 0 : 0.93;
      // Reading a post: a band of light passes down the sphere. Making the plan: the seven bands part, one per day.
      scan = st === "reading" && !reduce ? ((now - entered) / 1600) % 1.2 - 0.1 : -1;
      split += ((st === "creating" ? 1 : 0) - split) * (reduce ? 1 : 0.06);
      t += reduce ? 0 : cur.speed * Math.min(3, dt / 16.7);

      ctx.clearRect(0, 0, c.width, c.height);
      const cx = c.width / 2, cy = c.height / 2, col = cur.rgb.map((v) => Math.round(v)).join(",");
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.6);
      g.addColorStop(0, `rgba(${col},${cur.glow + ripple * 0.06})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);

      const ca = Math.cos(t), sa = Math.sin(t), cb = Math.cos(0.42), sb = Math.sin(0.42);
      const writing = st === "writing" && !reduce;
      for (let i = 0; i < pts.length; i += stride) {
        const p = pts[i];
        const x1 = p.x * ca - p.z * sa, z1 = p.x * sa + p.z * ca;
        const y2 = p.y * cb - z1 * sb, z2 = p.y * sb + z1 * cb;
        const depth = (z2 + 1) / 2;
        const gap = split * (p.band - 3) * 0.06;
        const rip = 1 + ripple * 0.05 * Math.sin(p.y * 8 - now / 90);
        const px = cx + x1 * R * cur.scale * rip, py = cy + (y2 + gap) * R * cur.scale * rip;
        let a = (0.1 + depth * 0.7) * cur.light;
        if (scan >= 0) a += Math.max(0, 0.6 - Math.abs((p.y + 1) / 2 - (1 - scan)) * 8) * depth;
        if (writing) a += (((now / 700 + p.seed) % 1) < 0.06 ? 0.5 : 0) * depth;
        ctx.fillStyle = `rgba(${col},${Math.min(1, a)})`;
        ctx.beginPath(); ctx.arc(px, py, p.s * dpr * (0.45 + depth * 0.7), 0, Math.PI * 2); ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => { cancelAnimationFrame(raf); clearTimeout(wait); };
    // The canvas is set up once per size; the state is read live each frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);
  return <canvas ref={ref} className="mg-sphere-canvas" aria-hidden="true" />;
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const done = (s: string) => s === "Posted";
const set = (s: string) => s === "Scheduled" || s === "Ready to post";

/** The plan's week around the sphere: a tick per day, a dot per planned post (filled once posted), today marked. */
export function WeekRing({ size, week, today, onOpen }: { size: number; week: WeekView; today: string; onOpen: () => void }) {
  const c = size / 2, r = size * 0.47;
  const current = (week.when === "now" || week.when === "next") && week.posts.length > 0;
  const todayIdx = week.when === "now" && week.monday ? Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${week.monday}T12:00:00Z`)) / 86_400_000) : -1;
  const at = (i: number, rr: number) => {
    const a = -Math.PI / 2 + (i / 7) * Math.PI * 2;
    return { x: c + Math.cos(a) * rr, y: c + Math.sin(a) * rr };
  };
  const label = current
    ? `${week.when === "now" ? "This week" : "Next week"}: ${week.done} of ${week.total} ${week.total === 1 ? "post" : "posts"} made`
    : "No plan for this week yet";
  return (
    // The rim opens the week for a pointer; keyboard and screen reader users have the same view under "This week".
    <svg className="mg-ring" viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
      <circle cx={c} cy={c} r={r} className="mg-ring-hit" onClick={onOpen}><title>{label}</title></circle>
      <circle cx={c} cy={c} r={r} className="mg-ring-line" />
        {DAYS.map((d, i) => {
          const tick = at(i, r), lab = at(i, r + size * 0.035);
          const posts = current ? week.posts.filter((p) => p.day.slice(0, 3).toLowerCase() === d.toLowerCase()) : [];
          return (
            <g key={d} className={i === todayIdx ? "is-today" : undefined}>
              <circle cx={tick.x} cy={tick.y} r={i === todayIdx ? 3 : 1.6} className="mg-ring-tick" />
              <text x={lab.x} y={lab.y} className="mg-ring-day" textAnchor="middle" dominantBaseline="middle">{d}</text>
              {posts.map((p, k) => {
                const dot = at(i + (k - (posts.length - 1) / 2) * 0.14, r - size * 0.03);
                return <circle key={k} cx={dot.x} cy={dot.y} r={3.2} className={`mg-ring-post${done(p.status) ? " is-done" : set(p.status) ? " is-set" : ""}`} />;
              })}
            </g>
          );
        })}
    </svg>
  );
}
