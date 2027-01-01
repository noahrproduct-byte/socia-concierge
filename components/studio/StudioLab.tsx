"use client";

// A check page for every Studio screen (development only; app/dev/studio-lab):
// the real components on fixture data (components/studio/labFixtures.ts) with
// the Studio API answered from those fixtures in this tab, so each screen can
// be opened, looked at and screenshotted without an account. The sample video
// in public/ supplies the clips and their frames. Pick a screen with ?screen=:
//   rate, rate-analysis, rate-improve, build, build-collect, build-yield,
//   opportunity, editor, editor-text, editor-finish, edit, audio, guide.
// editor-loaded&music=cannot_verify or &music=not_available opens the cut's Sound panel with its music not served.
// edit&fresh=1&made=pass | fixed | wrong | down: SOCIA watches the video it made (makeReviewClient.ts) on real frames, with
// stand-in answers: nothing wrong, one fault corrected, faults it can't correct, or a check that fails.
// edit&fresh=1&designs=1: SOCIA designs its animations while it makes the video (designMade.ts); &designs=down, the step fails;
// &designs=late, it is still under way when SOCIA stops waiting; &designs=unchecked, its close check fails.
// "Remember this" (components/studio/RememberPrompt.tsx) on editor-loaded: ?remember=1 (editing style not confirmed),
// ?remember=confirmed, ?remember=refuse (the route refuses: a preference of the customer's own stands in the way),
// ?remember=fail (the route cannot be reached). Change where the captions sit (Text, Captions) and save.
import { addAsk, asksOf, asksSlim, canGoBack, carriedOut, cutBefore, settleAsk, type AskEntry } from "@/lib/studioClips/askHistory";
import type { Edl } from "@/lib/studioClips/types";
import { captionStyle } from "@/lib/studioClips/style";
import { captionPages } from "@/lib/studioClips/timeline";
import { coverBeats } from "@/lib/studioClips/keepWords";
import { addScene, effectAt, tokens, withPictures } from "@/lib/studioClips/scenes";
import { isSceneFx } from "@/lib/studioClips/sceneFx";
import { DEMO_EGYPT, DEMO_WAREHOUSE } from "@/lib/studioClips/sceneArtDemo";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import ContentStudio from "./ContentStudio";
import ClipsStudio from "./ClipsStudio";
import ClipBuilder from "./ClipBuilder";
import GuideStudio from "./GuideStudio";
import StudioMode from "./StudioMode";
import { extractFrames } from "@/lib/studio";
import * as fx from "./labFixtures";
import { themeById } from "@/lib/studioClips/themes";
import { applyTheme } from "@/lib/studioClips/themes/apply";
import type { Track } from "@/lib/music/tracks";
import { normalizePlaylists, type Playlist } from "@/lib/music/playlists";
import { FEEDBACK_THINGS, handKinds, sameValue } from "@/lib/editingDna/feedback";
import type { RememberOffer } from "@/lib/editingLearning/rememberPrompt";
import { REMEMBER_NOTES } from "@/lib/editingLearning/words";
import LAB_REMEMBER_OFFERS from "./labRememberOffers.json";

const SCREENS = ["rate", "rate-analysis", "rate-improve", "build", "build-collect", "build-yield", "opportunity", "editor", "editor-loaded", "editor-text", "editor-finish", "edit", "audio", "guide"] as const;
type Screen = (typeof SCREENS)[number];

const NOW_ISO = new Date().toISOString();
/** A small music library for the Sound tool: names only, no files (nothing plays). */
const LAB_TRACKS: Track[] = [
  { id: "lab-t1", name: "Sunset drive", sourceName: "sunset-drive.mp3", durationSec: 142, createdAt: "2026-11-20T10:00:00Z", lastUsedAt: null, url: null },
  { id: "lab-t2", name: "Hype beat", sourceName: "hype.m4a", durationSec: 96, createdAt: "2026-11-19T10:00:00Z", lastUsedAt: null, url: null },
  { id: "lab-t3", name: "Calm keys", sourceName: "calm-keys.wav", durationSec: 60, createdAt: "2026-11-18T10:00:00Z", lastUsedAt: null, url: null },
];
/** "Try again" was pressed on a ?music=cannot_verify screen: the music is served from then on. */
let musicRetried = false;
let labPlaylists: Playlist[] = normalizePlaylists([{ id: "energetic", trackIds: ["lab-t2"] }]);
/** The server's "Remember this" offers for where the captions sit, as the lab answers a save with them. */
const LAB_OFFERS = LAB_REMEMBER_OFFERS as unknown as RememberOffer[];
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The Studio API, answered from the fixtures. Everything else goes to the network. */
function installMock(thumbs: fx.Thumb[], durationSec: number, screen: Screen): () => void {
  const real = window.fetch.bind(window);
  // Clips dropped in this tab, so the project lists them after a reload of its data.
  const labClips: fx.LabClip[] = [];
  const state = screen === "build-collect" ? "collecting" : "ready";
  // ?fresh=1 on the edit screen: the project starts with no clips, so one clip dropped on the one-drop screen goes
  // down the talking-clip path. Its picture is public/dev-talk.mp4 (not in the repository) and its words are
  // stand-ins with a long pause and a figure in them: they exercise the cut, they are not what is said.
  const fresh = screen === "edit" && new URLSearchParams(window.location.search).get("fresh") === "1";
  // "Remember this" on the loaded editor: see the header.
  const rememberParam = new URLSearchParams(window.location.search).get("remember");
  const remember = screen === "editor-loaded" && rememberParam ? rememberParam : null;
  // The cut as the lab last saved it, so a choice for a value the cut no longer has is refused as the route refuses it.
  let labSaved: Edl | null = null;
  const labHistory: Edl[] = [];
  let labRemakes = 0, labRemaking = false;
  let freshEdl: unknown = null;
  const made = new URLSearchParams(window.location.search).get("made");
  const designs = new URLSearchParams(window.location.search).get("designs");
  const designSteps: unknown[] = [];
  const madeLooks: { stage: string; frames: number; sound: number; again: boolean }[] = [];
  const say = (text: string, at: number) => { let t = at; return text.split(" ").map((word) => { const w = { text: word, startMs: Math.round(t * 1000), endMs: Math.round((t + 0.26) * 1000), confidence: 1 }; t += /[.!?]$/.test(word) ? 0.55 : 0.29; return w; }); };
  const freshWords = [...say("Welcome to the showroom everybody.", 0.3), ...say("We have 500 rugs in stock right now.", 3.4), ...say("Come and see us.", 6.4)];
  const freshBuild = () => {
    const c = labClips[0];
    const b = fx.build(thumbs, durationSec, -1);
    const dur = c?.durationSec ?? durationSec;
    const edl = freshEdl ?? { ...b.edl, targetSec: { min: 1, max: Math.ceil(dur) + 1 }, segments: [{ id: "s1", clipId: c?.id ?? "lab-4", in: 0, out: dur, role: "opener", note: "" }], text: [], enhance: [], audio: [], cta: null, caption: "" };
    return { ...b, edl, durationSec: dur } as ReturnType<typeof fx.build>;
  };
  const freshData = () => {
    const c = labClips[0];
    const d = fx.playerData(thumbs, durationSec, -1);
    return { ...d, build: freshBuild(), ...(made ? { makeReview: true as const } : {}), ...(designs ? { designFirst: true as const } : {}), sources: c ? [{ clipId: c.id, position: 0, name: c.name, url: "/dev-talk.mp4", thumb: null, durationSec: c.durationSec ?? durationSec, width: 1080, height: 1920, words: freshWords, moments: [] }] : [] };
  };
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const p = url.pathname;
    // Storage uploads (the WAV for transcription) land nowhere.
    // (Also when the lab runs beside a real project's keys: nothing of the lab's is ever sent to its storage.)
    if (url.hostname.endsWith("placeholder.supabase.co") || p.startsWith("/storage/v1/object/")) return json({ Key: p, Id: "lab" });
    // Only this app's own API is answered here: Remotion's licence ping and any other host go out as they are.
    if (url.origin !== window.location.origin || !p.startsWith("/api/")) return real(input, init);
    // The upload flow: a dropped file is registered, its uploads land nowhere, and it is completed, so the whole
    // path from drop to "ready" can be exercised without an account.
    if (p === "/api/studio/clips" && method === "POST") {
      const body = (init?.body ? JSON.parse(String(init.body)) : {}) as { name?: string; bytes?: number; durationSec?: number; width?: number; height?: number; mime?: string };
      const id = `lab-${(labClips.length + 4)}`;
      const c = { ...fx.clips(thumbs, durationSec)[0], id, position: labClips.length + 3, name: body.name ?? "clip.mp4", bytes: body.bytes ?? 0, durationSec: body.durationSec ?? durationSec, width: body.width ?? null, height: body.height ?? null, mime: body.mime ?? null, status: "registered" as const, card: null, transcript: null, frames: [], reused: false };
      labClips.push(c);
      return json({ clip: c, reused: false, expiresAt: null, paths: { folder: `lab/${id}/`, source: `lab/${id}/source.mp4`, frames: `lab/${id}/frames/`, audio: `lab/${id}/audio.wav` } });
    }
    const clipPatch = p.match(/^\/api\/studio\/clips\/([^/]+)$/);
    if (clipPatch && method === "PATCH") {
      const c = labClips.find((x) => x.id === clipPatch[1]);
      if (!c) return json({ error: "That clip does not exist." }, 404);
      const body = (init?.body ? JSON.parse(String(init.body)) : {}) as { facts?: fx.LabClip["facts"] };
      Object.assign(c, { status: "uploaded" as const, facts: body.facts ?? null, frames: fx.clips(thumbs, durationSec)[0].frames });
      return json(c);
    }
    if (clipPatch && method === "DELETE") { const i = labClips.findIndex((x) => x.id === clipPatch[1]); if (i >= 0) labClips.splice(i, 1); return json({ ok: true }); }
    if (p === `/api/studio/projects/${fx.PROJECT_ID}/understand`) return json({ ok: true, started: true });
    if (p === "/api/studio/audio") return json({ insights: { accounts: [], own: null, recommendation: "No posts have been measured in the lab.", evidence: [], coverage: { total: 0, library: 0, measured: 0, pending: 0, failed: 0 }, generatedAt: NOW_ISO }, pending: [], competitors: { enabled: false, refreshed: false, accounts: 0 } });
    if (p.startsWith("/api/studio/audio/")) return json({ ok: true });
    if (p === "/api/studio/voices") return json({ voices: [] });
    // Going viral in the niche (components/studio/NicheReels.tsx): made-up accounts on the sample video's frames.
    if (p === "/api/dashboard/viral") {
      const who = ["lab_pizzeria", "lab_slices", "lab_ovenworks", "lab_dough", "lab_corner", "lab_crust"];
      const reels = who.map((h, i) => ({ id: `R${i + 1}`, url: `https://www.instagram.com/reel/LAB${i}/`, platform: "instagram", accountName: h, accountHandle: h, accountAvatar: null, title: null, thumb: thumbs[i % thumbs.length]?.src ?? null, publishedAt: NOW_ISO, views: [182000, 64000, 41000, 23000, 15000, 9800][i], likes: null, comments: null, multiplier: [17, 15.1, 5.7, 3.4, 2.3, null][i], basis: "views", format: "Reel", proven: true, line: null, structures: [], topics: [], from: "niche" }));
      return json({ access: true, upgrade: null, reels, readAt: NOW_ISO, niche: "Food & Restaurant", now: NOW_ISO });
    }
    if (p === "/api/studio/projects" && method === "GET") return json({ projects: [fx.summary()], limits: { clipsPerProject: 30, footageMinutes: 30, uploadMb: 2000 }, usage: { meter: "content_build", used: 1, limit: 10, remaining: 9, resetsOn: "2026-12-01" }, transcription: true, features: { autoBuild: true, ...(designs ? { designs: true } : {}) } });
    // A new video in the fresh lab starts with no clips, as a new project does (an earlier try's clip doesn't stay).
    if (p === "/api/studio/projects" && method === "POST") { if (fresh) { labClips.length = 0; freshEdl = null; } return json({ id: fx.PROJECT_ID }); }
    if (fresh && p === `/api/studio/projects/${fx.PROJECT_ID}` && method === "GET") return json({ ...fx.project(thumbs, durationSec, state), clips: labClips });
    // The steps that ask a model on SOCIA: here the pictures are one stand-in (a warehouse and a map) on the fourth
    // word of the cut, and the instructions change nothing.
    if (p.startsWith("/api/studio/builds/") && p.endsWith("/visuals")) {
      const edl = (init?.body ? (JSON.parse(String(init.body)) as { edl?: Edl }).edl : null) ?? null;
      const d = fresh ? freshData() : fx.playerData(thumbs, durationSec, p.includes(fx.MANUAL_BUILD_ID) ? -1 : 0);
      const words = Object.fromEntries(d.sources.map((s) => [s.clipId, s.words]));
      const toks = edl ? tokens(edl, words) : [];
      if (!edl || !toks.length) return json({ scenes: edl?.scenes ?? [], pictures: 0 });
      const wanted = ((init?.body ? (JSON.parse(String(init.body)) as { wanted?: unknown[] }).wanted : null) ?? []).filter(isSceneFx);
      // Picked effects go on the first words; with none picked the stand-in picture shows instead.
      let scenes = wanted.length ? edl.scenes ?? [] : withPictures(edl, [{ id: "p1", kind: "picture", key: toks[Math.min(3, toks.length - 1)].key, dur: 3.2, text: "Warehouse in Egypt", art: [DEMO_WAREHOUSE, DEMO_EGYPT] }], words);
      wanted.forEach((fx, i) => { const made = effectAt(edl, words, fx, 0.4 + i * 3.4); if (made) scenes = addScene({ ...edl, scenes }, words, made); });
      return json({ scenes, pictures: scenes.filter((s) => s.kind === "picture").length, effects: scenes.filter((s) => s.kind === "effect").length });
    }
    // Tell SOCIA in the editor: the lab's stand-in for the model puts one icon on the cut at 3 seconds; "nothing" in the
    // words is a request it can't do, "again" one that needs a new cut ("again and" one with more to do on it, "lost" loses the connection meanwhile). The history is the real one (askHistory.ts).
    if (p.startsWith("/api/studio/builds/") && p.endsWith("/instruct")) {
      const b = (init?.body ? JSON.parse(String(init.body)) : {}) as { instruction?: string; edl?: Edl; noRemake?: string };
      if (b.noRemake === "first" || !b.edl) return json({ edl: null, reply: "", done: [], skipped: [], changed: false });
      await new Promise((r) => setTimeout(r, 2500));
      if (/nothing/i.test(b.instruction ?? "")) return json({ edl: b.edl, reply: "Nothing changed.", done: [], skipped: ["Lab stand-in: there is no second song in your playlist"], regenerate: null, changed: false });
      if (/again/i.test(b.instruction ?? "") && b.noRemake !== "remade") return json({ edl: b.edl, reply: "", done: [], skipped: [], regenerate: "asked", regenerateAsk: b.instruction, changed: true, ...(/again and/i.test(b.instruction ?? "") ? { rest: true } : {}) });
      const scenes = [...(b.edl.scenes ?? []).filter((s) => s.atSec !== 3), { id: "lab-ask", kind: "line" as const, key: "lab@0", atSec: 3, dur: 2.5, text: (b.instruction ?? "").slice(0, 40) }];
      return json({ edl: { ...b.edl, scenes }, reply: "Added.", done: ["1 graphic added at 0:03"], skipped: [], regenerate: null, changed: true, sec: 3 });
    }
    if (p.startsWith("/api/studio/builds/") && p.endsWith("/asks")) {
      const b = (init?.body ? JSON.parse(String(init.body)) : {}) as { entry?: AskEntry; before?: string; id?: string };
      const cur = labSaved ?? fx.build(thumbs, durationSec, 0).edl;
      if (method === "GET") return json({ ...fx.build(thumbs, durationSec, 0), edl: cur, regenerations: labRemakes, askBack: canGoBack(cur, labHistory), ...(labRemaking ? { remaking: { said: "" } } : {}) });
      if (b.entry) labSaved = { ...cur, asks: addAsk(asksOf(cur), b.entry) };
      else {
        const from = cutBefore(labHistory, b.before!), asked = asksOf(cur).find((a) => a.id === b.before);
        if (!from || !asked) return json({ error: "That version is no longer kept, so the video stays as it is." }, 409);
        labHistory.push(asksSlim(cur));
        labSaved = { ...from, asks: addAsk(asksOf(cur), { id: b.id!, at: new Date().toISOString(), said: asked.said, state: "back", done: [], left: [] }) };
      }
      return json({ ...fx.build(thumbs, durationSec, 0), edl: labSaved, askBack: canGoBack(labSaved, labHistory) });
    }
    if (p.startsWith("/api/studio/builds/") && p.endsWith("/regenerate")) {
      const b = (init?.body ? JSON.parse(String(init.body)) : {}) as { entry?: AskEntry };
      const land = async () => {
        labRemaking = true;
        await new Promise((r) => setTimeout(r, 2500));
        const cur = labSaved ?? fx.build(thumbs, durationSec, 0).edl;
        labHistory.push(asksSlim(cur));
        labSaved = { ...cur, segments: [...cur.segments].reverse(), ...(b.entry ? { asks: carriedOut(asksOf(cur), b.entry) } : {}) };
        labRemakes += 1; labRemaking = false;
        return labSaved;
      };
      if (/lost/i.test(b.entry?.said ?? "")) { void land(); throw new TypeError("Lab stand-in: the connection was lost"); }
      const edl = await land();
      return json({ ...fx.build(thumbs, durationSec, 0), edl, regenerations: labRemakes, askBack: canGoBack(edl, labHistory) });
    }
    if (fresh && p === `/api/studio/projects/${fx.PROJECT_ID}/clip-build`) return json(freshBuild());
    // The designed moments (?designs=): one stand-in design, then its review. The steps asked for are kept on window.__labDesigns.
    if (designs && p.startsWith("/api/studio/builds/") && p.endsWith("/motion") && method === "POST") {
      const b = (init?.body ? JSON.parse(String(init.body)) : {}) as { step: string; frames?: unknown[] };
      designSteps.push({ step: b.step, frames: b.frames?.length ?? 0 });
      (window as unknown as { __labDesigns?: unknown }).__labDesigns = designSteps;
      if (designs === "down") return json({ error: "Lab stand-in: the design step failed.", failed: true }, 502);
      if (designs === "late") return json({ done: true, late: true });
      if (designs === "unchecked" && b.step === "review") return json({ error: "Lab stand-in: the close check failed.", failed: true }, 502);
      const cut = freshBuild().edl as Edl;
      const scenes = b.step === "design" ? [...(cut.scenes ?? []), fx.LAB_DESIGN] : (cut.scenes ?? []).map((s) => (s.motion ? { ...s, motion: { ...s.motion, reviewed: true as const } } : s));
      freshEdl = { ...cut, scenes };
      return json({ edl: freshEdl, made: 1 });
    }
    // One look at the made video (?made=): what was sent is kept on window.__labMakeReview; the answer is a stand-in.
    if (p.startsWith("/api/studio/builds/") && p.endsWith("/make-review") && method === "POST") {
      const b = (init?.body ? JSON.parse(String(init.body)) : {}) as { edl: Edl; stage: string; frames: unknown[]; sound?: unknown[] | null; before?: unknown };
      madeLooks.push({ stage: b.stage, frames: b.frames.length, sound: b.sound?.length ?? 0, again: Boolean(b.before) });
      (window as unknown as { __labMakeReview?: unknown }).__labMakeReview = madeLooks;
      if (made === "down") return json({ error: "Lab stand-in: the check failed." }, 502);
      if (made === "wrong") return json({ applied: [], issues: [
        { severity: "critical", at: 2, what: "Lab stand-in: the offer shows while you are talking about something else.", cause: "" },
        { severity: "major", at: 4.2, what: "Lab stand-in: nothing is on screen for four seconds.", cause: "" },
        { severity: "minor", at: 0, what: "Lab stand-in: the opening could start a beat sooner.", cause: "" },
      ] });
      if (made === "fixed" && madeLooks.length === 1) return json({ applied: ["trimmed the last shot"], issues: [{ severity: "major", at: 1, what: "Lab stand-in: the ending runs on.", cause: "" }], edl: { ...b.edl, segments: b.edl.segments.map((s, i, all) => (i === all.length - 1 ? { ...s, out: s.out - 0.5 } : s)) } });
      return json({ applied: [], issues: [] });
    }
    if (fresh && p.startsWith("/api/studio/builds/") && method === "GET") return json(freshData());
    if (fresh && p.startsWith("/api/studio/builds/") && method === "PATCH") { freshEdl = (init?.body ? (JSON.parse(String(init.body)) as { edl?: unknown }).edl : null) ?? freshEdl; return json(freshBuild()); }
    if (fresh && p === `/api/studio/projects/${fx.PROJECT_ID}/transcribe`) return json({ ok: true });
    if (p === `/api/studio/projects/${fx.PROJECT_ID}` && method === "GET") { const pr = fx.project(thumbs, durationSec, state); return json({ ...pr, clips: [...pr.clips, ...labClips] }); }
    if (p === `/api/studio/projects/${fx.PROJECT_ID}/opportunities/0`) return json(fx.build(thumbs, durationSec, 0));
    if (p === `/api/studio/projects/${fx.PROJECT_ID}/batch`) return json({ existing: [], history: null, accounts: [], accountsComplete: true, builds: [], canSchedule: true, planError: null, roleBlocked: false });
    if (p === `/api/studio/projects/${fx.PROJECT_ID}/brief` && method === "GET") return json({ builds: [] });
    if (p === `/api/studio/projects/${fx.PROJECT_ID}/edit`) return json(fx.build(thumbs, durationSec, -1));
    // The one-drop screen (QuickEdit): one clip as its own cut, the brief fitted and made, all from the fixtures.
    if (p === `/api/studio/projects/${fx.PROJECT_ID}/clip-build`) return json(fx.build(thumbs, durationSec, -1));
    if (p === `/api/studio/projects/${fx.PROJECT_ID}/brief/enhance`) return json({ prompt: (init?.body ? (JSON.parse(String(init.body)) as { prompt?: string }).prompt : "") ?? "", added: [] });
    if (p === `/api/studio/projects/${fx.PROJECT_ID}/brief` && method === "POST") return json({ build: fx.build(thumbs, durationSec, 0), breakdown: null });
    // The review of an exported video (?rendered=1): what the editor sent is kept on window.__labRenderedReview, so the
    // frames and the sound measured from the real export can be checked; the answer is the lab's own stand-in, never a model's.
    if (p.startsWith("/api/studio/builds/") && p.endsWith("/rendered-review") && method === "POST") {
      const body = (init?.body ? JSON.parse(String(init.body)) : {}) as { frames?: { t: number; why: string; data: string }[]; sound?: { rmsDb: number; peakDb: number }[] | null; mode?: string; edl?: { text: { slot?: string }[] } };
      (window as unknown as { __labRenderedReview?: unknown }).__labRenderedReview = body;
      // The automatic check's stand-in: one safe fix made (line 1 to the top), one held for the person.
      if (body.mode === "auto") {
        const qc = { v: 1, at: new Date().toISOString(), looked: { frames: body.frames?.length ?? 0, sound: false }, safe: ["moved line 1 to the top"], held: [{ label: "use clip 3 for cut 1", ask: "Use clip 3 for cut 1" }] };
        return json({ looked: qc.looked, notes: [{ area: "typography", verdict: "issue", note: "Lab stand-in: line 1 sits over the subject.", at: 0.5, fix: "Move text line 1 to the top" }, { area: "hook", verdict: "issue", note: "Lab stand-in: a stronger moment is in clip 3.", at: 0.3, fix: "Use clip 3 for cut 1" }], qc, ...(body.edl ? { edl: { ...body.edl, text: body.edl.text.map((t, i) => (i === 0 ? { ...t, slot: "top" } : t)) } } : {}) });
      }
      return json({ looked: { frames: body.frames?.length ?? 0, sound: Boolean(body.sound?.length) }, notes: [
        { area: "hook", verdict: "issue", note: "Lab stand-in: the first frame shows the counter before anything happens.", at: 0.3, fix: "Open the video on the cheese pull" },
        { area: "sfx", verdict: "issue", note: "Lab stand-in: the whoosh at 1s is louder than the talking around it.", at: 1, fix: "Make sound 1 quieter" },
        { area: "pacing", verdict: "good", note: "Lab stand-in.", at: null, fix: "" },
        { area: "brand", verdict: "unclear", note: "Lab stand-in.", at: null, fix: "" },
      ] });
    }
    if (p.startsWith("/api/studio/builds/") && method === "GET") {
      const data = fx.playerData(thumbs, durationSec, p.includes(fx.MANUAL_BUILD_ID) ? -1 : 0);
      // ?music=cannot_verify | not_available (editor-loaded): the cut's stored music, not served, and why. A
      // cannot_verify cut is served once "Try again" asks (?retry=music), so the button can be seen working; every
      // other load (the editor's first, development's second mount) keeps the state on screen.
      const music = new URLSearchParams(window.location.search).get("music");
      if (music === "cannot_verify" || music === "not_available") {
        data.build.edl = { ...data.build.edl, soundtrack: { trackId: "lab-t1", name: "Sunset drive", path: "lab/library/music/lab-t1.mp3", musicVolume: 0.6, originalVolume: 1 } };
        if (url.search.includes("retry=music")) musicRetried = true;
        if (music === "not_available" || !musicRetried) data.musicUnserved = { trackId: "lab-t1", reason: music };
        // Served after "Try again": a link (the sample video's sound stands in), so the music plays and can be exported.
        else data.music = { "lab-t1": fx.SAMPLE_URL };
      }
      // ?remaking=1: opened while a new cut is being made, which lands after a few seconds.
      if (!labRemakes && !labRemaking && new URLSearchParams(window.location.search).has("remaking")) {
        labRemaking = true;
        setTimeout(() => { const cur = labSaved ?? data.build.edl; labHistory.push(asksSlim(cur)); labSaved = { ...cur, segments: [...cur.segments].reverse() }; labRemakes += 1; labRemaking = false; }, 7000);
      }
      if (labRemaking) data.build = { ...data.build, remaking: { said: "make it shorter" } };
      return json(remember ? { ...data, remember: { on: true, confirmed: remember === "confirmed" } } : data);
    }
    if (p.startsWith("/api/studio/builds/") && method === "PATCH") {
      const b = (await (init?.body ? JSON.parse(String(init.body)) : null)) as { edl?: Edl; byHand?: unknown; ask?: AskEntry } | null;
      const base = fx.build(thumbs, durationSec, p.includes(fx.MANUAL_BUILD_ID) ? -1 : 0);
      const was = labSaved ?? base.edl, asks = asksOf(was);
      const edl = { ...(b?.edl ?? base.edl), asks: b?.ask ? carriedOut(asks, settleAsk(b.ask, was, b.edl ?? was, b.edl ?? was)) : asks };
      labHistory.push(asksSlim(was));
      labSaved = edl;
      // The server's offers for the cut as saved (lib/editingLearning/rememberOffer.ts), from the fixture it is held to
      // (lib/editingLearning/rememberOffer.test.ts): for the things the save named as changed by hand.
      const named = handKinds(b?.byHand);
      const offers = remember ? LAB_OFFERS.filter((o) => named.includes(o.kind) && sameValue(FEEDBACK_THINGS[o.kind].read(edl), o.value)) : [];
      const askBack = canGoBack(edl, labHistory);
      return json(offers.length ? { ...base, edl, askBack, rememberOffers: offers } : { ...base, edl, askBack });
    }
    if (p === "/api/editing-dna/learned/remember" && method === "POST") {
      const asked = (init?.body ? JSON.parse(String(init.body)) : {}) as { kind?: string; scope?: string; value?: unknown };
      // As a connection that failed: the request never gets an answer.
      if (remember === "fail") throw new TypeError("Failed to fetch");
      // The route's own refusal where a preference of the customer's own stands in the way (lib/editingDna/decisions.ts DECISION_NOTES.alreadyYours).
      if (remember === "refuse") return json({ error: 'You already have a preference of your own about this ("Where the captions sit: the bottom"). Change or remove that one first.' }, 400);
      const o = LAB_OFFERS.find((x) => x.kind === asked.kind && sameValue(x.value, asked.value as never));
      // As lib/editingLearning/remember.ts refuses a cut saved again with another value after the person was asked.
      if (!o || !labSaved || !sameValue(FEEDBACK_THINGS[o.kind].read(labSaved), o.value)) return json({ error: REMEMBER_NOTES.changed(FEEDBACK_THINGS.caption_position.what) }, 400);
      const scope = asked.scope === "project" ? "project" : "brand";
      const lead = scope === "brand" ? REMEMBER_NOTES.savedBrand : REMEMBER_NOTES.savedProject;
      // As lib/editingLearning/remember.ts says it once saved.
      return json({ said: `${lead} ${o?.scopes[scope].does[remember === "confirmed" ? "confirmed" : "notConfirmed"] ?? ""}`.trim(), level: o ? { level: o.scopes[scope].level, label: o.scopes[scope].label, says: "" } : null, preference: null });
    }
    if (p === "/api/studio/learn") return json({ outcomes: [], lessons: { published: 0, settledCount: 0, lessons: [], best: null, summary: "No posts made in Content Studio have been published yet." } });
    if (p === "/api/studio/videos") return json({ videos: fx.videos() });
    if (p === "/api/studio/library") return json({ clips: fx.library(thumbs, durationSec) });
    if (p === "/api/studio/style") return json({ brand: null, templates: [] });
    if (p === "/api/studio/tracks") return json({ tracks: LAB_TRACKS });
    if (p === "/api/studio/tracks/playlists") {
      if (method === "PUT") labPlaylists = normalizePlaylists((init?.body ? JSON.parse(String(init.body)) : {}).playlists, LAB_TRACKS.map((t) => t.id));
      return json({ playlists: labPlaylists });
    }
    if (p === "/api/studio/outlook") return json(fx.outlook(new URLSearchParams(window.location.search).get("outlook")));
    if (p === "/api/studio/rater-log") return method === "GET" ? json(fx.raterLog()) : json({ ok: true });
    if (p === "/api/studio/analyze") return json({ analysis: fx.analysis(durationSec), usage: { meter: "content_studio", used: 2, limit: 20, remaining: 18, resetsOn: "2026-12-01" } });
    if (p === "/api/studio/transcribe") return json({ transcript: fx.transcript() });
    if (p === "/api/studio/improve") return json({ options: [{ label: "Shorter", text: "Twenty a day. Come before 10.", steps: [] }, { label: "More local", text: "Downtown's smash burger, twenty a day, gone by 10.", steps: [] }] });
    return json({ error: `The lab has no answer for ${method} ${p}.` }, 404);
  };
  return () => { window.fetch = real; };
}

/** Drop the sample video on a drop zone, as a person would. */
async function dropSample(target: Element) {
  const blob = await fetch(fx.SAMPLE_URL).then((r) => r.blob());
  const file = new File([blob], "dev-sample.mp4", { type: "video/mp4" });
  const dt = new DataTransfer();
  dt.items.add(file);
  target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
}

const noop = () => {};
const stubRouter: AppRouterInstance = { back: noop, forward: noop, refresh: noop, push: noop, replace: noop, prefetch: noop };

function Lab() {
  const params = useSearchParams();
  const screen = (SCREENS.find((s) => s === params.get("screen")) ?? "rate") as Screen;
  const [frames, setFrames] = useState<{ thumbs: fx.Thumb[]; duration: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  // The sample's frames, once, for every fixture.
  useEffect(() => {
    let alive = true;
    extractFrames(fx.SAMPLE_URL, () => null).then((f) => { if (alive) setFrames({ thumbs: f.thumbs, duration: f.duration }); }).catch((e) => { if (alive) setNote(`Couldn't read ${fx.SAMPLE_URL}: ${(e as Error)?.message ?? e}`); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!frames) return;
    const restore = installMock(frames.thumbs, frames.duration, screen);
    setReady(true);
    return () => { restore(); setReady(false); };
  }, [frames, screen]);

  // Rate: the sample goes in on its own; Improve opens once the analysis is back.
  useEffect(() => {
    if (!ready || !screen.startsWith("rate-")) return;
    let alive = true;
    (async () => {
      const root = document.querySelector(".st");
      if (!root) return;
      await dropSample(root);
      // ?tab=Improve (or Caption, Audio, Prepare) opens that tab once the analysis is back.
      const want = screen === "rate-improve" ? "Improve" : new URLSearchParams(window.location.search).get("tab");
      if (!want) return;
      for (let i = 0; i < 400 && alive; i++) {
        await new Promise((r) => setTimeout(r, 100));
        const tab = Array.from(document.querySelectorAll<HTMLButtonElement>('.st-tabs button[role="tab"]')).find((b) => b.textContent?.trim().startsWith(want));
        if (tab) { tab.click(); return; }
      }
    })();
    return () => { alive = false; };
  }, [ready, screen]);
  // Opportunity: open the first post of the yield.
  useEffect(() => {
    if (!ready || screen !== "opportunity") return;
    let alive = true;
    (async () => {
      for (let i = 0; i < 400 && alive; i++) {
        await new Promise((r) => setTimeout(r, 100));
        const btn = document.querySelector<HTMLButtonElement>(".sd-idea .sd-idea-act");
        if (btn) { btn.click(); return; }
      }
    })();
    return () => { alive = false; };
  }, [ready, screen]);

  const content = useMemo(() => {
    if (!ready || !frames) return null;
    const { thumbs, duration } = frames;
    switch (screen) {
      case "rate": case "rate-analysis": case "rate-improve":
        return <ContentStudio userId="lab" niche="Burger shop" location="Downtown" goalDefault="local_orders" drafts={[]} connected={false} postsSynced={0} modeTabs={<StudioMode mode="quick" />} plan={null} />;
      case "build": case "build-collect": case "build-yield": case "opportunity":
        return <ClipsStudio key={screen} viewerId="lab" modeTabs={<StudioMode mode="clips" />} variant="build" />;
      // editor-loaded: the editor as the app opens it, the cut fetched from the API after the first render (the path a fixture never exercises).
      case "editor-loaded":
        return <ClipBuilder buildId={fx.BUILD_ID} title="The cheese pull, smash to order" onBack={noop} initialPanel={new URLSearchParams(window.location.search).get("music") ? "audio" : undefined} />;
      case "editor": case "editor-text": case "editor-finish": {
        // ?theme=<id> opens the fixture with that theme applied (lib/studioClips/themes), for checking every theme on the sample.
        const data = fx.playerData(thumbs, duration, 0);
        const rendered = new URLSearchParams(window.location.search).get("rendered");
        if (rendered) data.renderedReview = true;
        if (rendered === "auto") data.autoQc = true;
        // ?cover=1: the middle of the sample covered (oneClip.ts), with the brand's spelling on its captions.
        // ?captop=1: every caption placed on its own at the top (placement.ts per-caption position), as SOCIA does on a shot where the face is low.
        if (new URLSearchParams(window.location.search).get("captop") && data.build.edl) {
          const e = data.build.edl, ws = Object.fromEntries(data.sources.map((c) => [c.clipId, c.words ?? null]));
          const spec = captionStyle(e.style?.captions.preset ?? "classic");
          data.build.edl = { ...e, captionPlaces: { from: e.style?.captions.position ?? "bottom", at: Object.fromEntries(captionPages(e, ws, 30, spec.pageMs, spec.maxWords).map((p) => [p.key, "top" as const])) } };
        }
        // ?held=1: a cut whose captions SOCIA places shot by shot (placeShots.ts), the head low in the frame.
        if (new URLSearchParams(window.location.search).get("held") && data.build.edl) {
          data.build.edl = { ...data.build.edl, captionPlaces: { from: data.build.edl.style?.captions.position ?? "bottom", at: {}, held: true } };
          data.sources = data.sources.map((c) => ({ ...c, heads: [{ t: 1, head: { top: 0.45, bottom: 0.85 } }] }));
        }
        if (new URLSearchParams(window.location.search).get("cover") && data.build.edl) { const sg = data.build.edl.segments[1]; if (sg) data.build.edl = { ...data.build.edl, covers: [{ id: "cover-1", clipId: sg.clipId, start: sg.in, end: sg.out, why: "lab" }], spellings: ["SOCIA"] }; }
        // ?stage=1 (with ?cover=1): the covered stretch's stage as coverStage.ts builds it from the sample's own words.
        if (new URLSearchParams(window.location.search).get("stage") && data.build.edl?.covers?.length) {
          const e0 = data.build.edl, clips = data.sources.map((c) => ({ id: c.clipId, words: c.words ?? null, durationSec: 0 }));
          // Two shots covered, so the stretch runs past the three seconds a stage needs.
          const e = { ...e0, covers: e0.segments.slice(1, 3).map((sg, i) => ({ id: `cover-${i + 1}`, clipId: sg.clipId, start: sg.in, end: sg.out, why: "lab" })) };
          // ?stage=list: one list beat whose two rows are keyed to words about a second apart, to see each land on its word.
          const ws = (data.sources.find((c) => c.clipId === e.segments[1].clipId)?.words ?? []).filter((w) => w.startMs / 1000 >= e.segments[1].in && w.startMs / 1000 < e.segments[1].out);
          const key = (w: { startMs: number }) => `${e.segments[1].clipId}@${Math.round(w.startMs)}`;
          const list = new URLSearchParams(window.location.search).get("stage") === "list" && ws.length > 3 ? [{ id: "beat-list", kind: "sequence" as const, key: key(ws[0]), dur: 3, text: "", items: [{ key: key(ws[0]), text: "First row" }, { key: key(ws[3]), text: "Second row" }], beat: true as const }] : [];
          data.build.edl = { ...e, scenes: [...(e.scenes ?? []), ...(list.length ? list : coverBeats(e, clips))] };
        }
        const theme = themeById(new URLSearchParams(window.location.search).get("theme"));
        if (theme) data.build.edl = applyTheme({ ...data.build.edl, lowerThird: { name: "Noah Reyes", line: "Burger shop, Downtown" } }, theme, { words: Object.fromEntries(data.sources.map((x) => [x.clipId, x.words])) });
        return <ClipBuilder buildId={fx.BUILD_ID} title="The cheese pull, smash to order" fixture={data} initialPanel={screen === "editor-text" ? "text" : screen === "editor-finish" ? "finish" : "cut"} onBack={noop} />;
      }
      case "edit":
        return <ClipsStudio key="edit" viewerId="lab" modeTabs={<StudioMode mode="edit" />} variant="edit" />;
      case "audio":
        return <ClipsStudio key="audio" viewerId="lab" modeTabs={<StudioMode mode="audio" />} variant="audio" />;
      case "guide":
        return <GuideStudio modeTabs={<StudioMode mode="guide" />} concept={null} guide={null} source={null} missing={false} />;
    }
  }, [ready, frames, screen]);

  return (
    <AppRouterContext.Provider value={stubRouter}>
      <div className="txlab" data-screen={screen}>
        <p className="ov-source">Studio lab, development only: {screen}. {SCREENS.map((s) => <a key={s} href={`?screen=${s}${s.startsWith("build") || s === "opportunity" ? `&mode=clips&project=${fx.PROJECT_ID}` : ""}`} style={{ marginRight: 8 }}>{s}</a>)}</p>
        {note && <p className="ov-source">{note}</p>}
        {content ?? <p className="ov-source">Reading the sample video.</p>}
      </div>
    </AppRouterContext.Provider>
  );
}

export default function StudioLab() {
  return <Suspense fallback={null}><Lab /></Suspense>;
}
