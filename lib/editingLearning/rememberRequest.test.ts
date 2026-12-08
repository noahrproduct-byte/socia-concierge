// The request the editor's "Remember this" sends is the one the route accepts (./rememberRequest.ts): the route
// validates with REMEMBER_BODY, and every request rememberBody builds passes it. The route itself is run with the
// editor's request in app/api/editing-dna/learned/route.test.ts.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FEEDBACK_KINDS } from "@/lib/editingDna/feedback";
import { REMEMBER_BODY, REMEMBER_PATH, REMEMBER_SCOPES, rememberBody } from "./rememberRequest";

const CUT = "11111111-2222-4333-8444-555555555555";

describe("Remember this: the editor's request and the route's schema", () => {
  it("every request the editor can build is accepted as it is, with the value shown in each form the cut stores", () => {
    for (const kind of FEEDBACK_KINDS) for (const scope of REMEMBER_SCOPES) for (const value of ["top", 12.3, true, { fade: 2, cut: 1 }]) {
      const body = rememberBody(kind, CUT, scope, value);
      expect(Object.keys(body).sort()).toEqual(["buildId", "kind", "scope", "value"]);
      expect(REMEMBER_BODY.parse(body)).toEqual(body);
    }
  });

  it("the schema is not widened: no value shown, another scope, another field or a nested value is refused", () => {
    for (const bad of [{ ...rememberBody("font", CUT, "brand", "anton"), ownerId: "o" }, { kind: "font", buildId: CUT, scope: "brand" }, { kind: "font", buildId: CUT, scope: "brand", value: null }, { kind: "font", buildId: CUT, scope: "account", value: "anton" }, { kind: "mood", buildId: CUT, scope: "brand", value: "x" }, { kind: "font", buildId: "x", scope: "brand", value: "anton" }, { kind: "font", buildId: CUT, scope: "brand", value: { a: { b: 1 } } }]) {
      expect(REMEMBER_BODY.safeParse(bad).success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("the route validates with this schema, at this address", () => {
    const route = readFileSync(new URL("../../app/api/editing-dna/learned/remember/route.ts", import.meta.url), "utf8");
    expect(route).toMatch(/import \{ REMEMBER_BODY \} from "@\/lib\/editingLearning\/rememberRequest";/);
    expect(route).toMatch(/const body = REMEMBER_BODY;/);
    expect(REMEMBER_PATH).toBe("/api/editing-dna/learned/remember");
  });
});
