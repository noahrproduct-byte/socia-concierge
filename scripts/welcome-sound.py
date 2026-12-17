# The welcome film's sound (components/welcome/WelcomeFilm.tsx), timed to T
# there. Same rules as the first film (Noah, 2026-11-12): recorded instruments
# only, no synthesised tones, no wind, noise or whooshes. It reuses that
# film's recordings (scripts/intro-sound/).
#   uv run --with numpy python scripts/welcome-sound.py   (needs ffmpeg on the PATH)
#
# The score, in the film's seconds:
#   0.0 to 1.0   the strings backwards and low, swelling as the line of light draws out
#   1.0          a deep hit as the dark opens
#   1.1 1.5 1.9  a low piano note under each line of the message, climbing
#   3.5 to 4.75  the strings backwards again, pulling into the focus
#   3.7          silence under the cut, but for that pull
#   4.75         the mark comes into focus: the deep hit, the piano chord, warm strings
#   6.3          the strings carry the picture open
#   7.35         the mark lands in the top bar: one high, quiet piano note
#   to 9.6       the strings fade over the open app
import math, os, subprocess, tempfile, wave

import numpy as np

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "welcome", "welcome-sound.mp3")
SFX = os.path.join(HERE, "intro-sound")

# Mirrors T in components/welcome/WelcomeFilm.tsx.
OPEN, LINES, CUT, FOCUS, PART, LAND = 1.0, (1.1, 1.5, 1.9), 3.7, 4.75, 6.3, 7.35
LENGTH, TAIL = 9.6, 2.2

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

# ---- the line, and the dark opening
swell_into(OPEN, 0.98, 0.5, r=0.5)
place(fade(rate(load("land"), 0.8), out=0.6), OPEN - 0.15, gain=0.62, send=0.3)

# ---- the message, one low note a line
for at, semi, pan in zip(LINES, (-17, -12, -10), (-0.35, 0.3, -0.1)):
    r = 2 ** (semi / 12)
    place(fade(rate(note, r), out=1.2), at - 0.02 / r, gain=0.26, pan=pan, send=0.4)

# ---- the pull into focus
swell_into(FOCUS, FOCUS - CUT + 0.2, 0.95)

# ---- SOCIA in focus
place(fade(load("hit-a"), out=0.8), FOCUS - 0.1, gain=0.66, send=0.22)  # its attack is 0.1 s in
place(fade(load("piano", start=3.1), inn=0.01, out=0.5), FOCUS - 0.1, gain=0.27, send=0.35)
place(fade(load("strings"), inn=0.12, out=0.4), FOCUS, gain=0.62, send=0.35)

# ---- the landing
for semi, gain, pan in ((7, 0.2, 0.0), (14, 0.11, -0.25)):
    r = 2 ** (semi / 12)
    place(fade(rate(note, r), out=0.8), LAND - 0.02 / r, gain=gain, pan=pan - 0.3, send=0.7)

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
    wav = os.path.join(tmp, "welcome.wav")
    with wave.open(wav, "wb") as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes((mix.T * 32767).astype("<i2").tobytes())
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    master = "volume=10dB,alimiter=limit=0.84:attack=2:release=80:level=disabled,volume=-0.8dB"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-af", master, "-c:a", "libmp3lame", "-b:a", "160k", OUT], check=True)
print("wrote", os.path.normpath(OUT))
