import { createClient as createSupabase, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseUrl } from "./env";

/** The in-process mark on a client createServiceClient made (lib/competitorCaches.ts reads it). */
export const SERVICE_CLIENT = Symbol.for("socia.service-role-client");

// Service-role client. Bypasses Row Level Security. Used only for work the
// server must do that a user session must not be able to do directly: the
// scheduled-post publisher and cron jobs, plan-aware writes (competitor add,
// plan keep, usage refunds), product events, and Meta deauthorize/deletion.
// Never import this from a client component. Every route that uses it still
// authenticates the caller first and scopes the write to that user.
export function createServiceClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  const client = createSupabase(getSupabaseUrl(), key, { auth: { persistSession: false, autoRefreshToken: false } });
  // Marked in this process only, so code handed "a client" can tell the server's own from a person's session.
  // Not enumerable: it never travels in a log or a JSON body.
  Object.defineProperty(client, SERVICE_CLIENT, { value: true, enumerable: false });
  return client;
}

export const serviceConfigured = (): boolean => Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
