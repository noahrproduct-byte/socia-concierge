import { describe, expect, it } from "vitest";
import { decideClip, decideGeneration, GIVE_UP_MS, jobIdOf } from "./sweep";

const gen = { id: "g1", user_id: "u", workspace_id: null, kind: "text_to_video", model: "kling-3.0-standard", status: "processing", provider_request_id: "hf-1", input: { durationSec: 5, quotedUsd: 0.357 }, credits_reserved: 54, idea: null };
const clip = { id: "c1", user_id: "u", workspace_id: null, status: "processing", provider_job_id: "vz-1", source_minutes: 12, options: { clipModel: "clip_v2" }, credits_reserved: 113 };

describe("reconciling Higgsfield reservations", () => {
  it("settles a finished job at its quote, releases one never accepted, and settles a failed one as unknown", () => {
    expect(decideGeneration({ ...gen, status: "done" }, 0)).toEqual({ action: "settle", micros: 357_000, basis: "provider_quote" });
    expect(decideGeneration({ ...gen, status: "failed", provider_request_id: null }, 0)).toEqual({ action: "release" });
    expect(decideGeneration({ ...gen, status: "failed" }, 0)).toEqual({ action: "settle", micros: null, basis: "failed_after_accept" });
    expect(decideGeneration(gen, 1000)).toEqual({ action: "leave" });
    expect(decideGeneration({ ...gen, status: "queued", provider_request_id: null }, 1000)).toEqual({ action: "leave" });
    expect(decideGeneration(gen, GIVE_UP_MS + 1)).toMatchObject({ action: "settle", micros: null });
    expect(decideGeneration(null, GIVE_UP_MS + 1)).toMatchObject({ action: "settle", micros: null, basis: "job_gone" });
  });
});

describe("reconciling Vizard reservations", () => {
  it("settles a job Vizard accepted at its price, releases one never accepted, and leaves a queued one", () => {
    expect(decideClip(clip, 0)).toEqual({ action: "settle", micros: 750_000, basis: "socia_placeholder" });
    expect(decideClip({ ...clip, provider_job_id: null, status: "failed" }, 0)).toEqual({ action: "release" });
    expect(decideClip({ ...clip, provider_job_id: null, status: "queued" }, 0)).toEqual({ action: "leave" });
    expect(decideClip({ ...clip, provider_job_id: null, status: "queued" }, GIVE_UP_MS + 1)).toMatchObject({ action: "settle", micros: null });
  });
});

describe("jobIdOf", () => {
  it("reads the job from the ref, else from the reservation key", () => {
    expect(jobIdOf({ ref_kind: "clip_job", ref_id: "c9", idempotency_key: null })).toBe("c9");
    expect(jobIdOf({ ref_kind: null, ref_id: null, idempotency_key: "reserve:generation_job:g7#2" })).toBe("g7");
    expect(jobIdOf({ ref_kind: null, ref_id: null, idempotency_key: "reserve:vizard:clip_job:c3#1" })).toBe("c3");
    expect(jobIdOf({ ref_kind: null, ref_id: null, idempotency_key: "reserve:claude:x" })).toBeNull();
  });
});
