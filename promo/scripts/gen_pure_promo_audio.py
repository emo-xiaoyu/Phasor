"""
Procedural 50-second stereo soundtrack generator for Phasor Pure-Code Promo Video.
Generates promo/public/pure_promo_bgm.wav (44.1 kHz, 16-bit PCM stereo) in pure code.
Scene cues:
  0.0s -  7.0s : Scene 1 - Chaos to Phase-Wave Reveal (riser + impact at 2.5s)
  7.0s - 15.0s : Scene 2 - 11+ Engines & Unified ACP v1.0 (crisp pulse + arp)
 15.0s - 25.0s : Scene 3 - Diamond DAG Optical Orchestration (driving groove)
 25.0s - 34.0s : Scene 4 - Spatial Canvas & Git Worktree (expansive chord lift)
 34.0s - 42.0s : Scene 5 - Inline Preview & 47 MCP Tools (bright rhythmic peak)
 42.0s - 50.0s : Scene 6 - Harmonic Finale (warm resolving pad + chime)
"""

import math
import os
import wave
import numpy as np

SR = 44100
DURATION = 50.0
N = int(SR * DURATION)
BPM = 120.0
BEAT = 60.0 / BPM  # 0.5s per beat


def note_freq(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def envelope(length: int, attack: float, release: float) -> np.ndarray:
    a = max(1, int(attack * SR))
    r = max(1, int(release * SR))
    env = np.ones(length, dtype=np.float64)
    if a < length:
        env[:a] = np.linspace(0.0, 1.0, a)
    if r < length:
        env[-r:] = np.linspace(1.0, 0.0, r)
    return env


def add_stereo(buf_l: np.ndarray, buf_r: np.ndarray, start_sec: float, sig_l: np.ndarray, sig_r: np.ndarray | None = None):
    idx = int(start_sec * SR)
    if idx >= N:
        return
    if sig_r is None:
        sig_r = sig_l
    end = min(N, idx + len(sig_l))
    length = end - idx
    if length <= 0:
        return
    buf_l[idx:end] += sig_l[:length]
    buf_r[idx:end] += sig_r[:length]


def synth_pad_chord(midi_notes: list[int], dur: float, amp: float = 0.08) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    l = np.zeros(n, dtype=np.float64)
    r = np.zeros(n, dtype=np.float64)
    for i, m in enumerate(midi_notes):
        f = note_freq(m)
        # Subtle detune for wide lush stereo pad
        w1 = np.sin(2 * np.pi * (f * 0.9985) * t) + 0.35 * np.sin(2 * np.pi * (f * 2.0) * t)
        w2 = np.sin(2 * np.pi * (f * 1.0015) * t) + 0.35 * np.sin(2 * np.pi * (f * 2.0) * t)
        pan = 0.35 + 0.3 * ((i % 2) * 1.0)
        l += w1 * (1.0 - pan * 0.3)
        r += w2 * (0.7 + pan * 0.3)
    env = envelope(n, min(0.6, dur * 0.25), min(1.2, dur * 0.35))
    scale = amp / max(1, len(midi_notes))
    return l * env * scale, r * env * scale


def synth_pluck(midi: int, dur: float, amp: float = 0.09, pan: float = 0.5) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    f = note_freq(midi)
    # Bright bell-like FM pluck
    mod = np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t * 14.0) * 1.1
    sig = (
        0.65 * np.sin(2 * np.pi * f * t + mod)
        + 0.25 * np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t * 8.0)
        + 0.10 * np.sin(2 * np.pi * f * 3.0 * t) * np.exp(-t * 12.0)
    )
    env = np.exp(-t * 6.5) * np.minimum(1.0, t / 0.006)
    sig = sig * env * amp
    return sig * math.sqrt(1.0 - pan), sig * math.sqrt(pan)


def synth_bass(midi: int, dur: float, amp: float = 0.15) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    f = note_freq(midi)
    sig = 0.75 * np.sin(2 * np.pi * f * t) + 0.25 * np.tanh(1.8 * np.sin(2 * np.pi * f * t))
    env = np.exp(-t * 3.2) * np.minimum(1.0, t / 0.008)
    return sig * env * amp


def synth_kick(amp: float = 0.26) -> np.ndarray:
    dur = 0.28
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    freq = 44.0 + 115.0 * np.exp(-t * 28.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sig = np.sin(phase) * np.exp(-t * 12.0)
    return sig * amp


def synth_hat(amp: float = 0.045, open_hat: bool = False) -> np.ndarray:
    dur = 0.16 if open_hat else 0.055
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(42 if not open_hat else 99)
    noise = rng.normal(0.0, 1.0, n)
    # Simple high-pass difference filter
    hp = np.diff(noise, prepend=0.0)
    hp = np.diff(hp, prepend=0.0) * 0.5
    decay = 16.0 if open_hat else 58.0
    env = np.exp(-t * decay) * np.minimum(1.0, t / 0.002)
    return hp * env * amp


def synth_riser(dur: float, amp: float = 0.11) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    u = t / dur
    rng = np.random.default_rng(7)
    noise = rng.normal(0.0, 1.0, n)
    # Smooth rising shimmer tone + filtered air
    freq = 180.0 * (2.0 ** (u * 2.5))
    phase = 2 * np.pi * np.cumsum(freq) / SR
    tone = 0.55 * np.sin(phase) + 0.25 * np.sin(phase * 1.5)
    air = np.convolve(noise, np.ones(12) / 12.0, mode="same") * 0.35
    env = (u ** 2.2) * np.minimum(1.0, (dur - t) / 0.05)
    sig = (tone + air) * env * amp
    return sig, sig * 0.96


def synth_impact(amp: float = 0.22) -> np.ndarray:
    dur = 1.1
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    freq = 38.0 + 70.0 * np.exp(-t * 9.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 3.0)
    chime = 0.22 * np.sin(2 * np.pi * note_freq(76) * t) * np.exp(-t * 4.5)
    return (sub + chime) * amp


def main():
    left = np.zeros(N, dtype=np.float64)
    right = np.zeros(N, dtype=np.float64)

    # Progression in C major / A minor pentatonic-modern tech harmony
    # Chords: Am9 -> Fmaj7 -> Cmaj9 -> G6
    chords = [
        ([57, 60, 64, 67, 71], 45),  # Am9, bass A2
        ([53, 57, 60, 64, 67], 41),  # Fmaj7, bass F2
        ([48, 55, 60, 64, 67], 48),  # Cmaj9, bass C3
        ([55, 59, 62, 64, 67], 43),  # G6, bass G2
    ]

    # 1. Lush harmonic pads across all 50s (every 4s = 8 beats)
    bar_dur = 4.0
    for idx in range(13):
        t0 = idx * bar_dur
        if t0 >= DURATION - 1.0:
            break
        notes, _ = chords[idx % len(chords)]
        dur = min(bar_dur + 0.6, DURATION - t0)
        amp = 0.075 if t0 < 7.0 else (0.115 if t0 < 42.0 else 0.13)
        pl, pr = synth_pad_chord(notes, dur, amp=amp)
        add_stereo(left, right, t0, pl, pr)

    # 2. Scene 1 riser -> Phase-Wave impact at 2.5s
    rl, rr = synth_riser(2.3, amp=0.11)
    add_stereo(left, right, 0.2, rl, rr)
    add_stereo(left, right, 2.5, synth_impact(0.24))

    # 3. Subtle transition risers & chime accents at scene boundaries
    for cue in [7.0, 15.0, 25.0, 34.0, 42.0]:
        rl, rr = synth_riser(1.1, amp=0.085)
        add_stereo(left, right, cue - 1.1, rl, rr)
        add_stereo(left, right, cue, synth_impact(0.18))
        cl, cr = synth_pluck(84 if cue != 42.0 else 72, 0.9, amp=0.11, pan=0.5)
        add_stereo(left, right, cue, cl, cr)

    # 4. Driving beat & sub-bass from 7.0s to 42.0s
    kick = synth_kick(0.24)
    hat_c = synth_hat(0.036, open_hat=False)
    hat_o = synth_hat(0.042, open_hat=True)

    t = 7.0
    step = 0
    while t < 41.8:
        # Four-on-the-floor kick on beats
        if step % 2 == 0:
            add_stereo(left, right, t, kick)
        # Off-beat hats
        if step % 2 == 1:
            add_stereo(left, right, t, hat_o if (step % 4 == 3) else hat_c)
        else:
            add_stereo(left, right, t, hat_c * 0.5)

        # Bass pulse on 1, 2.5, 4
        bar_idx = int((t - 7.0) // bar_dur)
        _, bass_midi = chords[bar_idx % len(chords)]
        if step % 8 in (0, 3, 6):
            b = synth_bass(bass_midi, 0.42, amp=0.145)
            add_stereo(left, right, t, b)

        t += BEAT * 0.5  # 8th notes = 0.25s
        step += 1

    # 5. Shimmering arpeggio plucks (7.0s to 45.5s)
    arp_pattern = [0, 2, 4, 3, 1, 4, 2, 3]
    t = 7.0
    step = 0
    while t < 45.5:
        bar_idx = int(t // bar_dur)
        notes, _ = chords[bar_idx % len(chords)]
        midi = notes[arp_pattern[step % len(arp_pattern)]] + 12
        pan = 0.25 + 0.5 * ((step % 4) / 3.0)
        amp = 0.068 if t < 42.0 else 0.055 * max(0.0, 1.0 - (t - 42.0) / 4.0)
        pl, pr = synth_pluck(midi, 0.38, amp=amp, pan=pan)
        add_stereo(left, right, t, pl, pr)
        t += BEAT * 0.5
        step += 1

    # 6. Final resonant harmonic chime at 46.0s
    for i, m in enumerate([60, 67, 72, 76, 84]):
        pl, pr = synth_pluck(m, 3.6, amp=0.07, pan=0.25 + i * 0.12)
        add_stereo(left, right, 45.6 + i * 0.07, pl, pr)

    # Master soft limiter & fade out
    fade_out_n = int(2.0 * SR)
    fade_curve = np.linspace(1.0, 0.0, fade_out_n)
    left[-fade_out_n:] *= fade_curve
    right[-fade_out_n:] *= fade_curve

    peak = max(np.max(np.abs(left)), np.max(np.abs(right)), 1e-6)
    gain = 0.88 / peak
    left = np.tanh(left * gain * 1.15) * 0.92
    right = np.tanh(right * gain * 1.15) * 0.92

    interleaved = np.empty(N * 2, dtype=np.int16)
    interleaved[0::2] = np.clip(left * 32767.0, -32767, 32767).astype(np.int16)
    interleaved[1::2] = np.clip(right * 32767.0, -32767, 32767).astype(np.int16)

    out_path = os.path.join(os.path.dirname(__file__), "..", "public", "pure_promo_bgm.wav")
    out_path = os.path.abspath(out_path)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(interleaved.tobytes())
    print(f"Generated {out_path} ({DURATION:.1f}s, {os.path.getsize(out_path):,} bytes)")


if __name__ == "__main__":
    main()
