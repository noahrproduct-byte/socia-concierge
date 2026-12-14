// A clip read as holding no speech for one cut (buildFromBrief noSpeech: an Autopilot montage, where the clips' sound is
// a radio, a song or the room, never words for the viewer). Only the copy in memory changes; nothing stored does, so
// the transcript stays for every reader that reuses it by fingerprint (transcriptReuse.ts). Pure.
import type { ClipCard, Transcript } from "./types";

export function withoutSpeech<R extends { transcript: Transcript | null; card: ClipCard | null }>(r: R): R {
  return {
    ...r,
    transcript: r.transcript ? { ...r.transcript, text: "", words: [] } : r.transcript,
    card: r.card ? { ...r.card, speech: { ...r.card.speech, present: false, summary: "", hookLine: "" } } : r.card,
  };
}
