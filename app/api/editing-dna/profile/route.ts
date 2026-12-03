import { NextResponse } from "next/server";
import { listPreferences } from "@/lib/editingKnowledge/store";
import { profileView } from "@/lib/editingDna/profileView";
import { dnaRequest } from "@/lib/editingDna/routeGate";
import { getProfile, listVideos } from "@/lib/editingDna/store";

export const runtime = "nodejs";
export const maxDuration = 60;

// A brand's editing profile as its owner or an Admin may see it
// (lib/editingDna/profileView.ts): how the study stands, the videos studied,
// what they have in common with the evidence for it, and the preferences the
// brand holds. Read only: nothing is written, no file is fetched and no model
// is called. Who may ask, and what everyone else is told, is
// lib/editingDna/routeGate.ts. Nothing in the request chooses the brand.

const MEMBER = "Only the workspace owner or an admin can see this brand's editing style.";
const NOT_LOADED = () => NextResponse.json({ error: "SOCIA couldn't load this just now. Try again in a minute." }, { status: 502 });

export async function GET() {
  const who = await dnaRequest(MEMBER);
  if (!who.ok) return who.res;
  const [profile, videos, preferences] = await Promise.all([getProfile(who.store), listVideos(who.store), listPreferences(who.store)]);
  if (!profile.ok || !videos.ok || !preferences.ok) {
    console.error("[editing-dna] profile not loaded:", [profile, videos, preferences].map((r) => (r.ok ? "ok" : r.error)).join(" | "));
    return NOT_LOADED();
  }
  return NextResponse.json({ profile: profileView(profile.data, videos.data, preferences.data) });
}
