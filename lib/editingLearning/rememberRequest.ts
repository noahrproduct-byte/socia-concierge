// What "Remember this" sends (app/api/editing-dna/learned/remember): the route validates with REMEMBER_BODY and the
// editor builds its request with rememberBody, so the two cannot drift apart (./rememberRequest.test.ts). Pure, and
// read in the browser: nothing here imports server code.
//
// The request names the thing, the cut, the scope and the value the prompt showed, in the form the cut stores it
// (lib/editingDna/feedback.ts FEEDBACK_THINGS read). What is saved is still read from the cut as stored, so the
// editor saves the cut first and then asks (./remember.ts); `value` is only compared with it, and where the stored
// value is no longer the one shown, nothing is saved. Required: the editor is the route's only caller.

import { z } from "zod";
import { FEEDBACK_KINDS, type FeedbackKind, type FeedbackValue } from "@/lib/editingDna/feedback";

export const REMEMBER_PATH = "/api/editing-dna/learned/remember";
export const REMEMBER_SCOPES = ["brand", "project"] as const;
export type RememberScope = (typeof REMEMBER_SCOPES)[number];

const leaf = z.union([z.string().max(200), z.number().finite(), z.boolean(), z.null()]);
/** A value as the cut stores it: never null (a thing the cut does not have is never offered). */
const SHOWN = z.union([
  z.string().max(200), z.number().finite(), z.boolean(),
  z.record(z.string().max(40), leaf).refine((o) => Object.keys(o).length <= 20),
]);
export const REMEMBER_BODY = z.object({
  kind: z.enum(FEEDBACK_KINDS),
  buildId: z.string().uuid(),
  scope: z.enum(REMEMBER_SCOPES),
  value: SHOWN,
}).strict();
export type RememberBody = z.infer<typeof REMEMBER_BODY>;

/** The one request the editor sends for a remembered change. */
export const rememberBody = (kind: FeedbackKind, buildId: string, scope: RememberScope, value: Exclude<FeedbackValue, null>): RememberBody => ({ kind, buildId, scope, value });
