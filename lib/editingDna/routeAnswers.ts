// How a Personal Editing DNA route answers when a store call fails
// (app/api/editing-dna/*). Server only. One mapping for all of them, so what
// a person is told never depends on which route they used, and nothing the
// database said reaches them.

import { NextResponse } from "next/server";
import type { StoreError } from "@/lib/editingKnowledge/store";

export const NOT_SAVED = "SOCIA couldn't save that just now. Try again in a minute.";

/**
 * not_found: 404 with the store's own sentence (fixed text about this brand).
 * invalid: 400 with the store's own sentence: it is about what was sent (a rule of the style schema, or one of the
 *   fixed reasons a decision cannot be made), never about the database.
 * anything else: 502 with one plain sentence; what went wrong goes to the server's log.
 */
export function storeFailure(what: string, e: StoreError): NextResponse {
  if (e.code === "not_found") return NextResponse.json({ error: e.error }, { status: 404 });
  if (e.code === "invalid") return NextResponse.json({ error: e.error }, { status: 400 });
  console.error(`[editing-dna] ${what}:`, e.code, e.error);
  return NextResponse.json({ error: NOT_SAVED }, { status: 502 });
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
