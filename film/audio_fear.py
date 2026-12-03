import numpy as np, wave
SR = 44100
DUR = 17.0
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


beat = 60 / 112
mel = [72, 76, 79, 81, 79, 76, 74, 76]
def melody(t0, t1, notes, gain=0.12):
    t, i = t0, 0
    while t < t1:
        add(pl(notes[i % len(notes)]), t, gain, pan=0.15 * ((i % 2) * 2 - 1))
        if i % 4 == 0: add(pl(notes[i % len(notes)] - 24, 2.0), t, gain * 0.8)
        t += beat; i += 1
def syllable(f0, f1, dur, vib=0.0):
    t = np.arange(int(SR * dur)) / SR
    f = np.linspace(f0, f1, len(t)) * (1 + vib * np.sin(2 * np.pi * 60 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    return (np.sin(ph) + 0.25 * np.sin(2 * ph)) * np.sin(np.pi * t / dur) ** 1.5
KINDS = [(3900, 3100, 0.030, 24, (8, 14), 0.0), (2700, 3600, 0.080, 9, (4, 6), 0.02), (4600, 2600, 0.022, 30, (10, 18), 0.0), (3200, 3300, 0.060, 14, (6, 10), 0.08)]
def song(t0, t1, gain=0.32):
    t = t0
    while t < t1 - 0.4:
        f0, f1, d, rate, (lo, hi), vib = KINDS[rng.integers(len(KINDS))]
        n = int(rng.integers(lo, hi + 1)); sh = rng.uniform(.92, 1.1)
        for k in range(n):
            if t + k / rate > t1: break
            add(syllable(f0 * sh, f1 * sh, d, vib), t + k / rate, gain, pan=0.3)
        t += n / rate + rng.uniform(0.12, 0.4)

# 1 headlines: low drone, a thud as each paper lands, a ticking clock
t = np.arange(int(SR * 4.6)) / SR
add((np.sin(2*np.pi*55*t) + .5*np.sin(2*np.pi*58.3*t)) * np.minimum(1, t/1.0) * np.minimum(1, (4.6-t)/.4), 0, .16)
tt = np.arange(int(SR*.5))/SR
thud = np.sin(2*np.pi*70*tt)*np.exp(-tt*8) + noise(.5,.2)*.35*np.exp(-tt*14)
for x in [.25, 1.05, 1.85]: add(thud, x, .6)
for k in range(9): add(noise(.03) * np.hanning(int(SR*.03)), 2.6 + k*.22, .12)
# 2 panic: falling bass plucks, quick alarm chirps
for k, n in enumerate([57, 55, 53, 52, 50, 48, 47, 45]): add(pl(n, 1.2), 4.6 + k*.5, .3)
for i in range(3): add(chirp(1200, 800, .09), 6.0 + i*.3, .18, pan=(i-1)*.5)
# 3 calm: the canary sings, a gentle melody returns
melody(9.4, 17.0, mel, .11)
song(9.8, 12.8, .3); song(13.6, 16.4, .26)
for b in [4.5, 9.0, 13.2]:
    w = noise(.7, .05); add(w*np.hanning(len(w)), b-.4, .2)
out = np.tanh(out * 1.2) * 0.85
fade = int(SR * 1.0); out[-fade:] *= np.linspace(1, 0, fade)[:, None]
pcm = (out * 32767).astype(np.int16)
with wave.open('fear_audio.wav', 'wb') as f:
    f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes(pcm.tobytes())
print('fear audio ok')
