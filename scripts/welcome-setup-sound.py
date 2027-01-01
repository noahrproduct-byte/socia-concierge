# The welcome's sound (components/welcome/WelcomeSetup.tsx). The welcome runs as long as SOCIA's real setup does,
# so it is three pieces, not one score, made from the same recordings as the intro (scripts/intro-sound/):
# recorded instruments only, no synthesised tones, no wind, noise or whooshes (Noah, 2026-11-12).
#   uv run -q --with numpy python scripts/welcome-setup-sound.py   (needs ffmpeg on the PATH)
#
#   public/welcome/setup-open.mp3   "Welcome to SOCIA.": a low piano note, a soft landing, a chord with warm strings
#   public/welcome/setup-bed.mp3    the strings, slow and quiet, looping while SOCIA works. The loop runs from
#                                   BED_PAD to BED_PAD + BED_LOOP seconds (the file's edges are padding for the
#                                   mp3 encoder): WelcomeSetup.tsx sets loopStart and loopEnd to those.
#   public/welcome/setup-ready.mp3  "Your SOCIA is ready.": a deep hit, two high quiet notes, the strings letting go
import math, os, subprocess, tempfile, wave

import numpy as np

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "public", "welcome")
SFX = os.path.join(HERE, "intro-sound")
BED_PAD, BED_LOOP = 0.5, 12.0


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


class Track:
    def __init__(self, length):
        self.n = int(SR * length)
        self.dry = np.zeros((2, self.n))
        self.send = np.zeros((2, self.n))

    def place(self, sig, at, gain=1.0, pan=0.0, send=0.3):
        left, right = math.cos((pan + 1) * math.pi / 4) * math.sqrt(2), math.sin((pan + 1) * math.pi / 4) * math.sqrt(2)
        sig = sig * np.array([[left], [right]])
        i0 = int(at * SR)
        if i0 < 0:
            sig, i0 = sig[:, -i0:], 0
        i1 = min(self.n, i0 + sig.shape[1])
        if i1 > i0:
            self.dry[:, i0:i1] += sig[:, : i1 - i0] * gain
            self.send[:, i0:i1] += sig[:, : i1 - i0] * gain * send

    def mix(self, circular=False):
        # One warm room round it. For the loop the room wraps round, so the tail of the loop sounds under its head.
        rng = np.random.default_rng(7)
        m = int(SR * 2.0)
        it = np.arange(m) / SR
        ir = np.vstack([np.convolve(rng.standard_normal(m), np.ones(8) / 8, "same") * np.exp(-it / 0.45) for _ in range(2)])
        ir[:, : int(SR * 0.018)] = 0
        ir /= np.sqrt((ir**2).sum(axis=1, keepdims=True))
        size = self.n if circular else 1 << (self.n + m).bit_length()
        irp = np.zeros((2, size))
        irp[:, :m] = ir
        wet = np.vstack([np.fft.irfft(np.fft.rfft(self.send[c], size) * np.fft.rfft(irp[c], size), size)[: self.n] for c in range(2)])
        return self.dry + wet * 0.75


def write(mix, name, peak_db=-3.0):
    mix = mix * 10 ** (peak_db / 20) / np.max(np.abs(mix))
    out = os.path.join(OUT, name)
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "x.wav")
        with wave.open(wav, "wb") as f:
            f.setnchannels(2)
            f.setsampwidth(2)
            f.setframerate(SR)
            f.writeframes((mix.T * 32767).astype("<i2").tobytes())
        os.makedirs(OUT, exist_ok=True)
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-c:a", "libmp3lame", "-b:a", "160k", out], check=True)
    print("wrote", os.path.normpath(out))


note = load("note-a", start=0.68)  # struck 0.02 s in

# ---- the opening, 7 s
t = Track(7.0)
r = 2 ** (-12 / 12)
t.place(fade(rate(note, r), out=1.2), 0.05 - 0.02 / r, gain=0.2, send=0.5)
t.place(fade(load("land"), out=0.6), 0.55 - 0.12, gain=0.18, send=0.3)
t.place(fade(load("piano", start=3.1), inn=0.01, out=0.5), 1.2, gain=0.28, send=0.45)
t.place(fade(load("strings"), inn=1.0, out=1.8), 1.2, gain=0.4, send=0.4)
x = t.mix()
x *= np.clip((7.0 - np.arange(t.n) / SR) / 2.0, 0, 1) ** 1.4
write(x, "setup-open.mp3")

# ---- the bed: the strings an octave down, twice as long, laid end over end with long overlaps so it never breathes
loop = Track(BED_LOOP)
s = rate(load("strings"), 0.5)  # about 10 s
step = BED_LOOP / 2
for k in range(2):
    seg = fade(s, inn=3.0, out=3.0)
    for wrap in (0.0, -BED_LOOP):  # each piece also sounds across the seam
        loop.place(seg, k * step + wrap, gain=0.5, send=0.5)
body = loop.mix(circular=True)
body /= np.max(np.abs(body)) or 1
pad = int(SR * BED_PAD)
full = np.concatenate([body[:, -pad:], body, body[:, :pad]], axis=1)  # the padding is the loop continued, so any overrun is seamless too
write(full * 0.5, "setup-bed.mp3", peak_db=-12.0)

# ---- ready, 6 s
t = Track(6.0)
t.place(fade(load("hit-a"), out=0.8), 0.1 - 0.1, gain=0.36, send=0.25)  # its attack is 0.1 s in
for semi, gain, pan in ((7, 0.2, -0.1), (14, 0.11, 0.2)):
    r = 2 ** (semi / 12)
    t.place(fade(rate(note, r), out=0.8), 0.1 - 0.02 / r, gain=gain, pan=pan, send=0.7)
t.place(fade(load("strings", start=1.0), inn=0.3, out=2.5), 0.1, gain=0.3, send=0.5)
x = t.mix()
x *= np.clip((6.0 - np.arange(t.n) / SR) / 2.5, 0, 1) ** 1.4
write(x, "setup-ready.mp3")
