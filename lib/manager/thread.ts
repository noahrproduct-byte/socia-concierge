// The conversation with SOCIA Manager as it is kept: one row in `conversations` per person and brand, titled
// "manager:<workspace id or default>", written with the person's own session (the table's row rules). The messages
// are checked for shape and size here, and every part a screen reads is made safe again when it is read. Pure.
export const THREAD_MAX = 60;
export const THREAD_BYTES = 200_000;
export const threadTitle = (workspaceId: string | null) => `manager:${workspaceId ?? "default"}`;
export const oldTitle = (workspaceId: string | null) => `manager-earlier:${workspaceId ?? "default"}`;

export type ThreadRole = "user" | "manager" | "ask" | "plan" | "note";
export type ThreadMsg = { id: string; role: ThreadRole; text: string; at: string; data?: unknown };

const ROLES: ThreadRole[] = ["user", "manager", "ask", "plan", "note"];

/** The messages to keep, or null when they don't have the shape of a conversation. Oldest are dropped first. */
export function cleanThread(v: unknown): ThreadMsg[] | null {
  if (!Array.isArray(v)) return null;
  const out: ThreadMsg[] = [];
  for (const m of v.slice(-THREAD_MAX)) {
    if (!m || typeof m !== "object") return null;
    const o = m as Record<string, unknown>;
    if (typeof o.id !== "string" || o.id.length > 40 || !ROLES.includes(o.role as ThreadRole) || typeof o.text !== "string" || typeof o.at !== "string") return null;
    out.push({ id: o.id, role: o.role as ThreadRole, text: o.text.slice(0, 24_000), at: o.at.slice(0, 40), ...(o.data != null ? { data: o.data } : {}) });
  }
  while (out.length && JSON.stringify(out).length > THREAD_BYTES) out.shift();
  return out;
}
