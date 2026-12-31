// A film's sound: the welcome film's (public/welcome/welcome-sound.mp3, made by
// scripts/welcome-sound.py) or the first-run intro's (public/intro/intro-sound.mp3). It never holds the film up: if the file doesn't
// load or the browser won't play it, the film runs without it.

export type FilmSound = {
  /** Plays from the film's time. False when the browser is waiting for a tap first. */
  play: (at: number) => Promise<boolean>;
  pause: () => void;
  /** Fades out and lets go; with no time given, lets the recording finish. */
  end: (fadeSec?: number) => void;
};

export async function loadSound(signal: AbortSignal, src = "/welcome/welcome-sound.mp3"): Promise<FilmSound | null> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    const res = await fetch(src, { signal });
    if (!res.ok) return null;
    const ctx = new Ctx();
    const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    let source: AudioBufferSourceNode | null = null;
    let ended = false;
    const close = () => void ctx.close().catch(() => {});
    const stop = () => {
      if (!source) return;
      source.onended = null;
      source.stop();
      source = null;
    };
    return {
      play: async (at) => {
        if (ended || at >= buffer.duration) return true;
        const asked = performance.now();
        // A blocked browser leaves resume() waiting for a tap, so it is not waited for past a moment.
        await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 120))]);
        if (ctx.state !== "running") return false;
        if (ended) return true;
        // Already playing (a press and its click both asked): it carries on, not started twice.
        if (source) return true;
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.start(0, Math.max(0, at + (performance.now() - asked) / 1000));
        return true;
      },
      pause: stop,
      end: (fadeSec) => {
        if (ended) return;
        ended = true;
        if (!source) return close();
        source.onended = close;
        if (fadeSec == null) return;
        gain.gain.setTargetAtTime(0, ctx.currentTime, fadeSec / 4);
        source.stop(ctx.currentTime + fadeSec);
      },
    };
  } catch {
    return null;
  }
}
