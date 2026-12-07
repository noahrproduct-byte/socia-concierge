// What "Remember this" sends (app/api/editing-dna/learned/remember): the route validates with REMEMBER_BODY and the
// editor builds its request with rememberBody, so the two cannot drift apart (./rememberRequest.test.ts). Pure, and
// read in the browser: nothing here imports server code.
//
// The request names the thing, the cut and the scope, never a value: the route reads the value from the cut as
// stored, so the editor saves the cut first and then asks (./remember.ts).

import { z } from "zod";
import { FEEDBACK_KINDS, type FeedbackKind } from "@/lib/editingDna/feedback";

export const REMEMBER_PATH = "/api/editing-dna/learned/remember";
export const REMEMBER_SCOPES = ["brand", "project"] as const;
export type RememberScope = (typeof REMEMBER_SCOPES)[number];

export const REMEMBER_BODY = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  buildId: z.string().uuid(),
  scope: z.enum(REMEMBER_SCOPES),
}).strict();
export type RememberBody = z.infer<typeof REMEMBER_BODY>;

/** The one request the editor sends for a remembered change. */
export const rememberBody = (kind: FeedbackKind, buildId: string, scope: RememberScope): RememberBody => ({ kind, buildId, scope });
