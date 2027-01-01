// The welcome's sound (WelcomeSetup.tsx): an opening, a quiet bed that loops while SOCIA works, and a ready chord,
// made by scripts/welcome-setup-sound.py. It never holds the welcome up: if a file doesn't load or the browser won't
// play it, the welcome runs without it (or without that piece).

/** Where the bed's loop lies in setup-bed.mp3: mirrors BED_PAD and BED_LOOP in the script. */
const BED_PAD = 0.5;
const BED_LOOP = 12;
const BED_GAIN = 0.9;

export type SetupSound = {
  /** Starts the opening from `at` seconds in, and the bed under it (or, at the end, the ready chord if it is due). False when the browser is waiting for a tap. `tap`: called from a person's tap, so the browser is letting the sound start and the audio output is given time to wake. */
  play: (at: number, tap?: boolean) => Promise<boolean>;
  /** The end: the bed lets go, and with `chord` the ready chord plays. Called again with `chord` if the setup finishes later; the chord plays once. */
  settle: (chord: boolean) => void;
  /** A hidden tab: silence now, `play` again later. */
  pause: () => void;
  /** Fades everything out and lets go. */
  end: (fadeSec?: number) => void;
};

const FILES = { open: "/welcome/setup-open.mp3", bed: "/welcome/setup-bed.mp3", ready: "/welcome/setup-ready.mp3" };

export async function loadSetupSound(signal: AbortSignal): Promise<SetupSound | null> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  let ctx: AudioContext | null = null;
  try {
    ctx = new Ctx();
    const a = ctx;
    const get = async (src: string) => {
      try {
        const res = await fetch(src, { signal });
        return res.ok ? await a.decodeAudioData(await res.arrayBuffer()) : null;
      } catch {
        return null;
      }
    };
    const [open, bed, chord] = await Promise.all([get(FILES.open), get(FILES.bed), get(FILES.ready)]);
    if (!open && !bed && !chord) {
      void a.close().catch(() => {});
      return null;
    }
    const master = a.createGain();
    master.connect(a.destination);
    const bedGain = a.createGain();
    bedGain.gain.value = BED_GAIN;
    bedGain.connect(master);

    let opening: AudioBufferSourceNode | null = null;
    let looping: AudioBufferSourceNode | null = null;
    let settledBed = false;
    let chorded = false;
    // Asked for while the browser held the sound back: it plays on the tap that lets the sound start.
    let chordDue = false;
    const ring = () => {
      if (!chord || chorded || a.state !== "running") return;
      chorded = true;
      chordDue = false;
      const n = a.createBufferSource();
      n.buffer = chord;
      n.connect(master);
      n.start();
    };
    let ended = false;
    const stop = (n: AudioBufferSourceNode | null) => {
      if (!n) return;
      n.onended = null;
      try {
        n.stop();
      } catch {
        /* never started */
      }
    };
    const close = () => void a.close().catch(() => {});

    return {
      play: async (at, tap = false) => {
        if (ended) return true;
        const asked = performance.now();
        // A blocked browser leaves resume() waiting for a tap, so without one it is not waited for past a moment. After a
        // tap it resolves once the audio output is awake, which can take a while (Bluetooth), so it is given 3 s.
        await Promise.race([a.resume().catch(() => {}), new Promise((r) => setTimeout(r, tap ? 3000 : 120))]);
        if (a.state !== "running") return false;
        if (ended) return true;
        // At the end only the ready chord is left to play, if it was asked for.
        if (chordDue) ring();
        // Already playing (a press and its click both asked): it carries on, not started twice.
        if (opening || looping) return true;
        const from = Math.max(0, at + (performance.now() - asked) / 1000);
        if (open && from < open.duration) {
          opening = a.createBufferSource();
          opening.buffer = open;
          opening.connect(master);
          opening.start(0, from);
          opening.onended = () => {
            opening = null;
          };
        }
        if (bed && !settledBed) {
          looping = a.createBufferSource();
          looping.buffer = bed;
          looping.loop = true;
          looping.loopStart = BED_PAD;
          looping.loopEnd = BED_PAD + BED_LOOP;
          looping.connect(bedGain);
          // It comes up under the opening, from the opening's second second.
          const inAt = Math.max(0, 2 - from);
          bedGain.gain.setValueAtTime(0, a.currentTime);
          bedGain.gain.setTargetAtTime(BED_GAIN, a.currentTime + inAt, 1.2);
          looping.start(0, BED_PAD + (from % BED_LOOP));
        }
        return true;
      },
      settle: (withChord) => {
        if (ended) return;
        if (!settledBed) {
          settledBed = true;
          bedGain.gain.setTargetAtTime(0, a.currentTime, 0.8);
          const l = looping;
          looping = null;
          if (l) l.stop(a.currentTime + 4);
        }
        if (!withChord || chorded) return;
        chordDue = true;
        ring();
      },
      pause: () => {
        stop(opening);
        stop(looping);
        opening = looping = null;
      },
      end: (fadeSec = 0.4) => {
        if (ended) return;
        ended = true;
        master.gain.setTargetAtTime(0, a.currentTime, fadeSec / 4);
        setTimeout(() => {
          stop(opening);
          stop(looping);
          close();
        }, fadeSec * 1000 + 100);
      },
    };
  } catch {
    if (ctx) void ctx.close().catch(() => {});
    return null;
  }
}
