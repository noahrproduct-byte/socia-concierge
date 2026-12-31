# The first-run intro film's sound (components/intro/SociaIntro.tsx), timed to
# T there. Drawn like the welcome film (scripts/welcome-sound.py), so it is
# scored the same way and from the same recordings (scripts/intro-sound/):
# recorded instruments only, no synthesised tones, no wind, noise or whooshes
# (Noah, 2026-11-12). Rerun this when T in SociaIntro.tsx changes.
#   uv run --with numpy python scripts/intro-sound.py   (needs ffmpeg on the PATH)
#
# The score, in the film's seconds:
#   0.0          one quiet low piano note as "Introducing" rises
#   2.6          the sentence: a soft piano chord with warm strings under it
#   6.0          SOCIA's letters land: a soft low hit
#   6.4 to 7.3   the strings backwards, pulling into the circle
#   7.3          the page opens: a deep hit and two high, quiet piano notes
#   to 10.0      the strings fade over the page
import math, os, subprocess, tempfile, wave

import numpy as np

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "intro", "intro-sound.mp3")
SFX = os.path.join(HERE, "intro-sound")

# Mirrors T in components/intro/SociaIntro.tsx (the word is up 0.05 s in).
WORD, SENTENCE, NAME, APP = 0.05, 2.6, 6.0, 7.3
LENGTH, TAIL = 10.0, 2.0

n = int(SR * LENGTH)
dry = np.zeros((2, n))
send_bus = np.zeros((2, n))


def place(sig, at, gain=1.0, pan=0.0, send=0.2):
    left = math.cos((pan + 1) * math.pi / 4) * math.sqrt(2)
    right = math.sin((pan + 1) * math.pi / 4) * math.sqrt(2)
    sig = sig * np.array([[left], [right]])
    i0 = int(at * SR)
    if i0 < 0:
        sig, i0 = sig[:, -i0:], 0
    i1 = min(n, i0 + sig.shape[1])
    if i1 > i0:
        dry[:, i0:i1] += sig[:, : i1 - i0] * gain
        send_bus[:, i0:i1] += sig[:, : i1 - i0] * gain * send


def load(name, start=0.0, length=None):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(SFX, name + ".mp3"), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).T.astype(float)
    x = x[:, int(start * SR) : int((start + length) * SR) if length else None]
    return x / (np.max(np.abs(x)) or 1)


def rate(x, r):
    idx = np.arange(0, x.shape[1] - 1, r)
    return np.vstack([np.interp(idx, np.arange(x.shape[1]), c) for c in x])


def fade(x, inn=0.0, out=0.0):
    x = x.copy()
    if inn:
        k = min(x.shape[1], int(inn * SR))
        x[:, :k] *= np.linspace(0, 1, k) ** 2
    if out:
        k = min(x.shape[1], int(out * SR))
        x[:, -k:] *= np.linspace(1, 0, k) ** 2
    return x


def swell_into(at, length, gain, r=1.0):
    """The strings backwards, ending exactly at `at`."""
    s = rate(load("strings", length=length * r), r)[:, ::-1]
    s = s * np.linspace(0.05, 1, s.shape[1]) ** 1.5
    place(fade(s, inn=length * 0.4, out=0.02), at - s.shape[1] / SR, gain=gain, send=0.3)


note = load("note-a", start=0.68)  # struck 0.02 s in

r = 2 ** (-12 / 12)
place(fade(rate(note, r), out=1.2), WORD - 0.02 / r, gain=0.2, send=0.5)

place(fade(load("piano", start=3.1), inn=0.01, out=0.5), SENTENCE, gain=0.3, send=0.4)
place(fade(load("strings"), inn=0.8, out=1.6), SENTENCE, gain=0.42, send=0.4)

place(fade(load("land"), out=0.6), NAME + 0.35 - 0.12, gain=0.26, send=0.3)  # as the letters settle; its hit is 0.12 s in

swell_into(APP, 0.9, 0.55)
place(fade(load("hit-a"), out=0.8), APP - 0.1, gain=0.42, send=0.25)  # its attack is 0.1 s in
for semi, gain, pan in ((7, 0.2, -0.1), (14, 0.11, 0.2)):
    r = 2 ** (semi / 12)
    place(fade(rate(note, r), out=0.8), APP - 0.02 / r, gain=gain, pan=pan, send=0.7)

# ---- one warm room round all of it
rng = np.random.default_rng(7)
m = int(SR * 2.0)
it = np.arange(m) / SR
ir = np.vstack([np.convolve(rng.standard_normal(m), np.ones(8) / 8, "same") * np.exp(-it / 0.45) for _ in range(2)])
ir[:, : int(SR * 0.018)] = 0
ir /= np.sqrt((ir**2).sum(axis=1, keepdims=True))
size = 1 << (n + m).bit_length()
wet = np.vstack([np.fft.irfft(np.fft.rfft(send_bus[c], size) * np.fft.rfft(ir[c], size), size)[:n] for c in range(2)])

mix = dry + wet * 0.75
t = np.arange(n) / SR
mix *= np.clip((LENGTH - t) / TAIL, 0, 1) ** 1.4
mix *= 10 ** (-3 / 20) / np.max(np.abs(mix))

with tempfile.TemporaryDirectory() as tmp:
    wav = os.path.join(tmp, "intro.wav")
    with wave.open(wav, "wb") as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes((mix.T * 32767).astype("<i2").tobytes())
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    master = "volume=10dB,alimiter=limit=0.84:attack=2:release=80:level=disabled,volume=-0.8dB"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-af", master, "-c:a", "libmp3lame", "-b:a", "160k", OUT], check=True)
print("wrote", os.path.normpath(OUT))
