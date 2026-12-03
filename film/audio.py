import numpy as np, wave
SR = 44100
DUR = 38.5
N = int(SR * DUR)
out = np.zeros((N, 2))
rng = np.random.default_rng(7)

def add(sig, t, gain=1.0, pan=0.0):
    i = int(t * SR); j = min(N, i + len(sig))
    if j <= i: return
    s = sig[: j - i] * gain
    out[i:j, 0] += s * (1 - max(0, pan)); out[i:j, 1] += s * (1 + min(0, pan))

def pluck(freq, dur=1.4):
    # Karplus-Strong plucked string
    n = int(SR * dur); p = max(2, int(SR / freq))
    buf = rng.uniform(-1, 1, p); y = np.zeros(n)
    for k in range(n):
        y[k] = buf[k % p]
        buf[k % p] = 0.5 * (buf[k % p] + buf[(k + 1) % p]) * 0.996
    return y * np.linspace(1, 0, n) ** 1.5

def chirp(f0, f1, dur=0.07):
    t = np.arange(int(SR * dur)) / SR
    f = np.linspace(f0, f1, len(t)); ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.sin(np.pi * t / dur) ** 2
    return np.sin(ph) * env

def noise(dur, lp=0.0):
    x = rng.uniform(-1, 1, int(SR * dur))
    if lp:
        y = np.zeros_like(x); a = lp
        for k in range(1, len(x)): y[k] = y[k - 1] + a * (x[k] - y[k - 1])
        x = y / (np.max(np.abs(y)) + 1e-9)
    return x

NOTE = lambda n: 440 * 2 ** ((n - 69) / 12)
cache = {}
def pl(n, dur=1.4):
    if (n, dur) not in cache: cache[(n, dur)] = pluck(NOTE(n), dur)
    return cache[(n, dur)]

beat = 60 / 96
# gentle pentatonic melody (C major pentatonic)
mel_a = [72, 76, 79, 76, 74, 72, 69, 72]
mel_b = [72, 74, 76, 79, 81, 79, 76, 74]
def melody(t0, t1, notes, gain=0.22):
    t, i = t0, 0
    while t < t1:
        add(pl(notes[i % len(notes)]), t, gain, pan=0.15 * ((i % 2) * 2 - 1))
        if i % 4 == 0: add(pl(notes[i % len(notes)] - 24, 2.0), t, gain * 0.8)
        t += beat; i += 1

melody(0.2, 7.6, mel_a, 0.13)
melody(19.4, 25.4, mel_b, 0.13)
melody(32.2, 37.0, mel_a, 0.15)
add(pl(60, 3.0), 37.0, 0.3); add(pl(67, 3.0), 37.0, 0.2); add(pl(72, 3.0), 37.0, 0.2)

# canary song: real canary-style phrases (rapid trills, rolling warbles, rising whistles)
def syllable(f0, f1, dur, vib=0.0):
    t = np.arange(int(SR * dur)) / SR
    f = np.linspace(f0, f1, len(t)) * (1 + vib * np.sin(2 * np.pi * 60 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.sin(np.pi * t / dur) ** 1.5
    return (np.sin(ph) + 0.25 * np.sin(2 * ph)) * env

KINDS = [
    # (start Hz, end Hz, syllable length, syllables per second, count, vibrato)
    (3900, 3100, 0.030, 24, (8, 14), 0.0),   # fast descending trill
    (2700, 3600, 0.080, 9, (4, 6), 0.02),    # rising whistles
    (4600, 2600, 0.022, 30, (10, 18), 0.0),  # chop / rattle
    (3200, 3300, 0.060, 14, (6, 10), 0.08),  # rolling warble
    (2400, 4200, 0.045, 16, (5, 8), 0.0),    # zips
]
def song(t0, t1, gain=0.34):
    t = t0
    while t < t1 - 0.4:
        f0, f1, d, rate, (lo, hi), vib = KINDS[rng.integers(len(KINDS))]
        n = int(rng.integers(lo, hi + 1)); shift = rng.uniform(.92, 1.1)
        for k in range(n):
            if t + k / rate > t1: break
            add(syllable(f0 * shift, f1 * shift, d, vib), t + k / rate, gain * (0.75 + 0.25 * np.sin(k / n * np.pi)), pan=0.35)
        t += n / rate + rng.uniform(0.12, 0.45)
song(0.5, 7.7); song(19.9, 25.3); song(32.3, 37.6)

# the canary goes quiet: a single sad falling chirp
add(chirp(2400, 1300, 0.35), 7.8, 0.1, pan=0.4)
# low mine drip
for t in [3.1, 9.2, 10.7]:
    add(chirp(1500, 600, 0.05), t, 0.08, pan=-0.5)
# footsteps
for i in range(8):
    th = noise(0.09, 0.08) * np.exp(-np.linspace(0, 6, int(SR * 0.09)))
    add(th, 8.9 + i * 0.22, 0.35, pan=-0.6 + i * 0.15)

# quantum machine: low uneasy drone and rising hum
t = np.arange(int(SR * 6.5)) / SR
drone = (np.sin(2 * np.pi * 55 * t) + 0.5 * np.sin(2 * np.pi * 58.3 * t) + 0.3 * np.sin(2 * np.pi * (110 + 40 * t / 6.5) * t))
drone *= np.minimum(1, t / 2) * np.minimum(1, (6.5 - t) / 0.6)
add(drone, 12.5, 0.12)
for k, tt in enumerate([13.2, 14.4, 15.6, 16.8]):
    add(pl(45 - (k % 2), 2.2), tt, 0.28)

# zap + squawk + alarm + stamp (alarm scene starts at 25.5)
z = noise(0.9) * (np.sin(np.linspace(0, 60, int(SR * 0.9))) > 0) * np.linspace(0.3, 1, int(SR * 0.9))
add(z, 26.2, 0.12)
t = np.arange(int(SR * 0.5)) / SR
saw = 2 * ((t * np.linspace(1700, 900, len(t))) % 1) - 1
add(saw * np.exp(-t * 3) * 0.6 + noise(0.5) * 0.15 * np.exp(-t * 8), 27.1, 0.32, pan=0.2)
add(chirp(3000, 1800, 0.18), 27.15, 0.25)
for k in range(8):
    tt = 27.4 + k * 0.5
    b = np.sin(2 * np.pi * (880 if k % 2 == 0 else 660) * np.arange(int(SR * 0.22)) / SR) * np.hanning(int(SR * 0.22))
    add(b, tt, 0.13)
t = np.arange(int(SR * 0.6)) / SR
add(np.sin(2 * np.pi * 70 * t) * np.exp(-t * 7) + noise(0.6, 0.2) * 0.4 * np.exp(-t * 12), 28.2, 0.7)

# whooshes on scene wipes
for b in [6.5, 12.5, 19, 25.5, 32]:
    w = noise(0.8, 0.05); env = np.hanning(len(w)); add(w * env, b - 0.45, 0.22)

# master: soft limiter, fade out
out = np.tanh(out * 1.2) * 0.85
fade = int(SR * 1.2); out[-fade:] *= np.linspace(1, 0, fade)[:, None]
pcm = (out * 32767).astype(np.int16)
with wave.open('audio.wav', 'wb') as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
print('audio ok', DUR)
