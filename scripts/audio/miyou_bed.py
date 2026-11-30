"""Original music bed for MiyouZero (密友是 0): light, curious pluck + pad + soft pulse, 96 bpm, A minor.
Pure numpy synthesis (no samples, licence-clean). Writes public/audio/raw/miyou/bgm.wav (git-ignored, ≈ −24 LUFS-ish RMS).
Usage: python3 -I scripts/audio/miyou_bed.py --duration 433
"""
import argparse
import os
import wave
import numpy as np

SR = 44100
NOTE = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
PROG = [("A", [0, 3, 7]), ("F", [0, 4, 7]), ("C", [0, 4, 7]), ("G", [0, 4, 7]), ("A", [0, 3, 7]), ("F", [0, 4, 7]), ("D", [0, 3, 7]), ("E", [0, 3, 7])]


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def pluck(f, dur, amp):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.exp(-t * 6.5) * np.minimum(1, t * 400)
    return amp * env * (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) * np.exp(-t * 9) + 0.12 * np.sin(6 * np.pi * f * t) * np.exp(-t * 14))


def pad(fs, dur, amp):
    n = int(dur * SR)
    t = np.arange(n) / SR
    env = np.minimum(1, t / 0.8) * np.minimum(1, (dur - t) / 0.8)
    out = np.zeros(n)
    for f in fs:
        for det in (-0.6, 0.6):
            out += np.sin(2 * np.pi * (f + det) * t) + 0.25 * np.sin(4 * np.pi * (f + det) * t)
    return amp * env * out / (2 * len(fs))


def kick(amp):
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    f = 50 + 70 * np.exp(-t * 30)
    return amp * np.exp(-t * 11) * np.sin(2 * np.pi * np.cumsum(f) / SR)


def shaker(amp, rng):
    n = int(0.08 * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    noise = np.diff(np.concatenate([[0], noise]))  # crude high-pass
    return amp * np.exp(-t * 60) * noise


def add(buf, sig, at):
    i = int(at * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(sig))
    buf[i:j] += sig[: j - i]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--duration", type=float, required=True)
    ap.add_argument("--bpm", type=float, default=96)
    ap.add_argument("--out", default="public/audio/raw/miyou/bgm.wav")
    a = ap.parse_args()
    rng = np.random.default_rng(7)
    beat = 60 / a.bpm
    bar = 4 * beat
    buf = np.zeros(int((a.duration + 2) * SR))
    nbars = int(a.duration / bar) + 1
    arp = [0, 1, 2, 1, 2, 0, 2, 1]  # chord-tone order over 8 eighths
    for b in range(nbars):
        root, q = PROG[b % len(PROG)]
        base = 57 + NOTE[root] - (12 if NOTE[root] > 4 else 0)  # around A3
        tones = [base + x for x in q]
        t0 = b * bar
        section = (b // 16) % 4  # 0 intro-ish, 1 full, 2 light, 3 full
        add(buf, pad([hz(m - 12) for m in tones], bar + 0.6, 0.10), t0)
        add(buf, pluck(hz(base - 24), beat * 1.8, 0.16), t0)
        add(buf, pluck(hz(base - 24), beat * 1.8, 0.12), t0 + 2 * beat)
        for k in range(8):
            m = tones[arp[k]] + (12 if (k == 6 and b % 2) else 0)
            vel = 0.075 if k % 2 == 0 else 0.055
            if section == 2 and k % 2:
                continue
            add(buf, pluck(hz(m), beat * 1.2, vel), t0 + k * beat / 2)
        if section in (1, 3):
            for k in (0, 2):
                add(buf, kick(0.14), t0 + k * beat)
            for k in range(8):
                add(buf, shaker(0.018 if k % 2 else 0.01, rng), t0 + k * beat / 2)
        if b % 4 == 3:  # little glock answer at phrase ends
            for k, m in enumerate([tones[2] + 12, tones[1] + 12, tones[0] + 12]):
                add(buf, pluck(hz(m), beat, 0.04), t0 + 2.5 * beat + k * beat / 2)
    # gentle low-pass (one-pole) to soften
    y = np.zeros_like(buf)
    alpha = 0.35
    for i in range(1, len(buf)):
        y[i] = y[i - 1] + alpha * (buf[i] - y[i - 1])
    y = y[: int(a.duration * SR)]
    fade = int(3 * SR)
    y[-fade:] *= np.linspace(1, 0, fade)
    y[: int(1.5 * SR)] *= np.linspace(0, 1, int(1.5 * SR))
    rms = np.sqrt(np.mean(y**2))
    y *= 10 ** (-20 / 20) / max(rms, 1e-9)  # bed RMS ≈ −20 dBFS
    y = np.clip(y, -0.98, 0.98)
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    with wave.open(a.out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((y * 32767).astype(np.int16).tobytes())
    print(a.out, len(y) / SR)


if __name__ == "__main__":
    main()
