"""
Procedural 42.0-second 128 BPM Cyberpunk/Future-Tech Promo Soundtrack + Frame-Accurate SFX.
Outputs: promo/public/cinematic_promo_bgm.wav (44.1kHz, 16-bit PCM stereo).

Shot & Transition SFX Cues (30fps):
  0.00s (f0)    : Glitch burst #1 (429 Rate Limit)
  0.73s (f22)   : Glitch burst #2 (Git Conflict)
  1.47s (f44)   : Glitch burst #3 (Context Lost)
  2.20s (f66)   : Tension riser + "STOP" sub-hit
  3.50s (f105)  : Laser Slice + Massive Bass Drop -> Shot 2 Phasor Reveal
  8.50s (f255)  : Whip-Pan Whoosh -> Shot 3 3D Engine Matrix
 15.50s (f465)  : Z-Dive Sci-Fi Warp -> Shot 4 DAG Tracking Shot
 24.50s (f735)  : Vertical Whip-Pan Whoosh -> Shot 5 Laser Scan Wipe
 26.00s (f780)  : Laser Scanner Sweep Hum
 31.50s (f945)  : Beat-Drop Montage Hit #1 (HTML Preview Flip)
 33.33s (f1000) : Beat-Drop Montage Hit #2 (47 MCP Explosion)
 35.17s (f1055) : Beat-Drop Montage Hit #3 (5-in-1 Slam)
 37.00s (f1110) : Explosive Optical Flash + Sub-Drop -> Shot 7 Finale
 39.60s (f1188) : Crystalline Brand Chime ("Ding!")
"""

import math
import os
import wave
import numpy as np

SR = 44100
DURATION = 42.0
N = int(SR * DURATION)
BPM = 128.0
BEAT = 60.0 / BPM  # 0.46875s


def note_freq(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def add_stereo(buf_l: np.ndarray, buf_r: np.ndarray, start_sec: float, sig_l: np.ndarray, sig_r: np.ndarray | None = None):
    idx = int(start_sec * SR)
    if idx < 0:
        sig_l = sig_l[-idx:]
        if sig_r is not None:
            sig_r = sig_r[-idx:]
        idx = 0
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


def synth_kick(amp: float = 0.34) -> np.ndarray:
    n = int(0.26 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    freq = 42.0 + 165.0 * np.exp(-t * 36.0)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    click = np.exp(-t * 180.0) * 0.45
    sig = (np.sin(phase) + click) * np.exp(-t * 13.0)
    return np.tanh(sig * 1.4) * amp


def synth_snare(amp: float = 0.16) -> np.ndarray:
    n = int(0.20 * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(13)
    noise = rng.normal(0.0, 1.0, n)
    body = np.sin(2 * np.pi * (190.0 * np.exp(-t * 12.0)) * t) * np.exp(-t * 24.0)
    snap = noise * np.exp(-t * 20.0) * 0.65
    return (body + snap) * amp


def synth_hat(amp: float = 0.055, open_hat: bool = False) -> np.ndarray:
    n = int((0.15 if open_hat else 0.045) * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(31 if open_hat else 17)
    noise = rng.normal(0.0, 1.0, n)
    hp = np.diff(np.diff(noise, prepend=0.0), prepend=0.0) * 0.45
    env = np.exp(-t * (18.0 if open_hat else 72.0))
    return hp * env * amp


def synth_reese_bass(midi: int, dur: float, amp: float = 0.22) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    f = note_freq(midi)
    # Gritty cyberpunk Reese bass (detuned saw-like harmonics)
    w1 = np.tanh(2.4 * (np.sin(2 * np.pi * f * 0.996 * t) + 0.5 * np.sin(4 * np.pi * f * 0.996 * t)))
    w2 = np.tanh(2.4 * (np.sin(2 * np.pi * f * 1.004 * t) + 0.5 * np.sin(4 * np.pi * f * 1.004 * t)))
    env = np.minimum(1.0, t / 0.015) * np.minimum(1.0, (dur - t) / 0.04)
    return w1 * env * amp, w2 * env * amp


def synth_arp_lead(midi: int, dur: float, amp: float = 0.11, pan: float = 0.5) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    f = note_freq(midi)
    mod = np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t * 16.0) * 1.5
    sig = (0.7 * np.sin(2 * np.pi * f * t + mod) + 0.3 * np.sin(2 * np.pi * f * 3.0 * t) * np.exp(-t * 14.0))
    env = np.exp(-t * 8.0) * np.minimum(1.0, t / 0.004)
    sig *= env * amp
    return sig * math.sqrt(1.0 - pan), sig * math.sqrt(pan)


def synth_glitch_burst(dur: float = 0.14, seed: int = 1, amp: float = 0.20) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    rng = np.random.default_rng(seed)
    # Bitcrushed digital stutter + error beep
    noise = rng.choice([-1.0, 1.0], size=n)
    gate = (np.sin(2 * np.pi * 42.0 * t) > 0).astype(np.float64)
    beep = np.sin(2 * np.pi * (880.0 + 440.0 * (seed % 3)) * t)
    sig = (0.55 * noise * gate + 0.45 * beep) * np.exp(-t * 18.0) * amp
    return sig, np.roll(sig, 60) * 0.9


def synth_whoosh(dur: float = 0.42, amp: float = 0.24, pan_dir: int = 1) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    u = t / dur
    rng = np.random.default_rng(77)
    noise = rng.normal(0.0, 1.0, n)
    # Smooth band-shaped air whoosh + Doppler pitch sweep
    air = np.convolve(noise, np.ones(18) / 18.0, mode="same")
    sweep_f = 160.0 + 1100.0 * np.sin(np.pi * u) ** 2
    tone = 0.35 * np.sin(2 * np.pi * np.cumsum(sweep_f) / SR)
    env = np.sin(np.pi * u) ** 1.6
    sig = (air * 0.8 + tone) * env * amp
    pan = u if pan_dir >= 0 else (1.0 - u)
    return sig * np.sqrt(1.0 - pan * 0.8), sig * np.sqrt(0.2 + pan * 0.8)


def synth_laser_slice(dur: float = 0.55, amp: float = 0.26) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    u = t / dur
    freq = 2800.0 * np.exp(-t * 7.5) + 90.0
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sig = (0.65 * np.tanh(2.0 * np.sin(phase)) + 0.35 * np.sin(phase * 1.5)) * np.exp(-t * 4.5) * amp
    return sig, sig * (0.9 + 0.1 * np.sin(2 * np.pi * 6 * u))


def synth_sub_drop(dur: float = 1.35, amp: float = 0.38) -> np.ndarray:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    freq = 32.0 + 95.0 * np.exp(-t * 6.5)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    return np.tanh(1.6 * np.sin(phase)) * np.exp(-t * 2.4) * amp


def synth_pad(midi_notes: list[int], dur: float, amp: float = 0.11) -> tuple[np.ndarray, np.ndarray]:
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    l = np.zeros(n, dtype=np.float64)
    r = np.zeros(n, dtype=np.float64)
    for m in midi_notes:
        f = note_freq(m)
        l += np.sin(2 * np.pi * f * 0.998 * t) + 0.25 * np.sin(4 * np.pi * f * 0.998 * t)
        r += np.sin(2 * np.pi * f * 1.002 * t) + 0.25 * np.sin(4 * np.pi * f * 1.002 * t)
    env = np.minimum(1.0, t / 0.35) * np.minimum(1.0, (dur - t) / 0.8)
    s = amp / max(1, len(midi_notes))
    return l * env * s, r * env * s


def main():
    left = np.zeros(N, dtype=np.float64)
    right = np.zeros(N, dtype=np.float64)

    # 1. Shot 1: Rapid Glitch Hits (0.0s, 0.73s, 1.47s) + Riser + Massive Laser Drop at 3.50s
    for idx, sec in enumerate([0.04, 0.73, 1.47]):
        gl, gr = synth_glitch_burst(0.16, seed=idx + 1, amp=0.22)
        add_stereo(left, right, sec, gl, gr)
        add_stereo(left, right, sec, synth_kick(0.28))

    # Tension riser into 3.50s drop
    wl, wr = synth_whoosh(1.25, amp=0.20, pan_dir=1)
    add_stereo(left, right, 2.25, wl, wr)
    ll, lr = synth_laser_slice(0.55, amp=0.26)
    add_stereo(left, right, 3.45, ll, lr)
    add_stereo(left, right, 3.50, synth_sub_drop(1.4, amp=0.38))

    # 2. Driving 128 BPM Cyberpunk Beat (3.50s -> 37.00s)
    kick = synth_kick(0.30)
    snare = synth_snare(0.16)
    hat_c = synth_hat(0.045, False)
    hat_o = synth_hat(0.055, True)

    # Dark minor heroic progression: Em -> C -> G -> D (MIDI bass: 40, 36, 43, 38)
    prog = [
        ([52, 55, 59, 64, 67], 40),
        ([48, 52, 55, 60, 64], 36),
        ([55, 59, 62, 67, 71], 43),
        ([50, 54, 57, 62, 66], 38),
    ]

    t = 3.50
    step = 0
    while t < 36.8:
        beat_idx = step // 2
        bar_idx = (beat_idx // 4) % len(prog)
        notes, bass_m = prog[bar_idx]

        # Kick on every beat (4-on-the-floor)
        if step % 2 == 0:
            add_stereo(left, right, t, kick)
        # Snare on 2 & 4
        if step % 4 == 2:
            add_stereo(left, right, t, snare)
        # Crisp off-beat hats
        if step % 2 == 1:
            add_stereo(left, right, t, hat_o if (step % 4 == 3) else hat_c)

        # Reese bass on bar starts & syncopated pushes
        if step % 8 == 0:
            bl, br = synth_reese_bass(bass_m, BEAT * 2.4, amp=0.19)
            add_stereo(left, right, t, bl, br)
        elif step % 8 == 5:
            bl, br = synth_reese_bass(bass_m + 12 if step % 16 == 13 else bass_m, BEAT * 1.4, amp=0.16)
            add_stereo(left, right, t, bl, br)

        # High-energy 16th/8th cyber arpeggio
        arp_m = notes[step % len(notes)] + (12 if t > 15.5 else 0)
        pan = 0.2 + 0.6 * ((step % 4) / 3.0)
        al, ar = synth_arp_lead(arp_m, 0.24, amp=0.085 if t < 31.5 else 0.115, pan=pan)
        add_stereo(left, right, t, al, ar)

        t += BEAT * 0.5
        step += 1

    # 3. Lush Pads underneath (3.5s -> 42.0s)
    bar_sec = BEAT * 4.0
    p_t = 3.5
    p_idx = 0
    while p_t < 40.5:
        notes, _ = prog[p_idx % len(prog)]
        dur = min(bar_sec + 0.4, DURATION - p_t)
        pl, pr = synth_pad(notes, dur, amp=0.095 if p_t < 37.0 else 0.14)
        add_stereo(left, right, p_t, pl, pr)
        p_t += bar_sec
        p_idx += 1

    # 4. Exact Transition SFX (Whip-Pans, Z-Dive, Laser Sweep, Montage Drops, Finale Chime)
    # 8.5s Whip Pan Right
    wl, wr = synth_whoosh(0.45, amp=0.28, pan_dir=1)
    add_stereo(left, right, 8.28, wl, wr)
    add_stereo(left, right, 8.50, synth_sub_drop(0.8, amp=0.26))

    # 15.5s Z-Dive Warp
    ll, lr = synth_laser_slice(0.50, amp=0.24)
    add_stereo(left, right, 15.30, ll, lr)
    add_stereo(left, right, 15.50, synth_sub_drop(0.9, amp=0.28))

    # 24.5s Vertical Whip Pan
    wl, wr = synth_whoosh(0.45, amp=0.28, pan_dir=-1)
    add_stereo(left, right, 24.28, wl, wr)
    add_stereo(left, right, 24.50, synth_sub_drop(0.75, amp=0.24))

    # 26.0s Laser Scan Sweep
    ll, lr = synth_laser_slice(0.95, amp=0.18)
    add_stereo(left, right, 25.90, ll, lr)

    # 31.5s, 33.33s, 35.17s Beat-Drop Montage Hits
    for hit_t in [31.50, 33.33, 35.17]:
        add_stereo(left, right, hit_t, synth_sub_drop(0.65, amp=0.30))
        gl, gr = synth_glitch_burst(0.09, seed=int(hit_t * 10), amp=0.14)
        add_stereo(left, right, hit_t, gl, gr)

    # 37.0s Finale Flash + Sub Drop
    wl, wr = synth_whoosh(0.55, amp=0.26, pan_dir=1)
    add_stereo(left, right, 36.55, wl, wr)
    add_stereo(left, right, 37.00, synth_sub_drop(1.8, amp=0.40))

    # 39.2s Crystalline Brand Chime ("Ding!")
    for i, m in enumerate([64, 71, 76, 79, 88]):
        al, ar = synth_arp_lead(m, 2.4, amp=0.085, pan=0.2 + i * 0.15)
        add_stereo(left, right, 38.8 + i * 0.06, al, ar)

    # Master limiter + smooth end fade
    fade_n = int(1.6 * SR)
    fade_curve = np.linspace(1.0, 0.0, fade_n)
    left[-fade_n:] *= fade_curve
    right[-fade_n:] *= fade_curve

    peak = max(np.max(np.abs(left)), np.max(np.abs(right)), 1e-6)
    gain = 0.90 / peak
    left = np.tanh(left * gain * 1.2) * 0.93
    right = np.tanh(right * gain * 1.2) * 0.93

    interleaved = np.empty(N * 2, dtype=np.int16)
    interleaved[0::2] = np.clip(left * 32767.0, -32767, 32767).astype(np.int16)
    interleaved[1::2] = np.clip(right * 32767.0, -32767, 32767).astype(np.int16)

    out_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "public", "cinematic_promo_bgm.wav"))
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(interleaved.tobytes())
    print(f"Generated {out_path} ({DURATION:.1f}s, {os.path.getsize(out_path):,} bytes)")


if __name__ == "__main__":
    main()
