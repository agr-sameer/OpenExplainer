"""Music bed (yours, or synthesised) ducked under the voice, and sound effects on the cues. 48 kHz."""
import numpy as np
from . import sfxkit
from .voice import SR, decode, write_wav


def _add(buf, at, sig):
    i = int(at * SR)
    if i < 0:
        sig, i = sig[-i:], 0
    j = min(len(buf), i + len(sig))
    if j > i:
        buf[i:j] += sig[:j - i]


def _synth_bed(total):
    t = np.arange(int(total * SR)) / SR
    out = np.zeros_like(t)
    chords = [(73.4, 174.6, 220.0), (116.5, 146.8, 174.6), (98.0, 146.8, 233.1), (110.0, 164.8, 261.6)]
    seg = 8.0
    for k in range(int(total // seg) + 1):
        tt = np.arange(int((seg + 1) * SR)) / SR
        pad = sum(np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * 1.003 * tt) for f in chords[k % 4]) / 5
        _add(out, k * seg, pad * np.minimum(1, tt / 1.2) * np.minimum(1, (seg + 1 - tt) / 1.2) * 0.45)
    beat = 60 / 90
    tt = np.arange(int(0.3 * SR)) / SR
    kick = np.sin(2 * np.pi * np.cumsum(40 + 60 * np.exp(-tt * 18)) / SR) * np.exp(-tt * 11)
    for k in range(int(total / beat)):
        _add(out, k * beat, kick * 0.45)
    return out


def duck_gain(total, voiced, floor=0.32):
    """1.0 in the gaps, `floor` (about -10 dB) under speech, with a soft attack and release."""
    n = int(total * SR)
    step = SR // 100
    target = np.ones(n // step + 1)
    for a, b in voiced:
        target[max(0, int((a - 0.08) * 100)):int((b + 0.1) * 100) + 1] = floor
    out, g = np.empty_like(target), 1.0
    for i, x in enumerate(target):
        g += (x - g) * (0.35 if x < g else 0.07)
        out[i] = g
    return np.interp(np.arange(n), np.arange(len(out)) * step, out)


def bed(path, total, voiced, music=None, start=0.0, offset=0.0, fade_in=0.8, fade_out=1.8, duck=1.0):
    """The music track: yours or synthesised. `start` delays it on the timeline, `offset` skips into the file."""
    n = int(total * SR)
    lead = min(n, int(max(0.0, start) * SR))
    if music:
        x = decode(music)
        if len(x) < SR:
            raise RuntimeError("the music file is shorter than a second")
        x = np.roll(x, -int(max(0.0, offset) * SR) % len(x))
        x = np.tile(x, n // len(x) + 1)[:n - lead]
    else:
        x = _synth_bed(total)[:n - lead]
    x = x / (np.max(np.abs(x)) or 1) * 0.8
    x = np.concatenate([np.zeros(lead), x])[:n]
    t = np.arange(n) / SR
    fade = np.clip((t - lead / SR) / max(0.01, fade_in), 0, 1) * np.clip((total - t) / max(0.01, fade_out), 0, 1)
    floor = 1 - 0.68 * min(1.0, max(0.0, duck))
    write_wav(path, x * duck_gain(total, voiced, floor)[:n] * fade)


def sfx(path, total, items, pack="launch"):
    """items: [{t, cue, take, gain, file}]. Writes the effects track."""
    write_wav(path, sfxkit.mix(total, items, pack))


EQ = {"none": "", "clear": "equalizer=f=3000:t=q:w=1:g=3,equalizer=f=200:t=q:w=1:g=-2",
      "warm": "equalizer=f=150:t=q:w=1:g=3,equalizer=f=6000:t=q:w=1:g=-3",
      "broadcast": "equalizer=f=100:t=q:w=1:g=2,equalizer=f=4000:t=q:w=1:g=3,equalizer=f=9000:t=h:w=2000:g=1.5"}


def voice_filter(fx):
    """The ffmpeg filter chain for the voice clean-up settings, or "" when everything is off."""
    parts = []
    if fx.get("rumble"):
        parts.append("highpass=f=80")
    d = max(0.0, min(1.0, float(fx.get("denoise") or 0)))
    if d > 0:
        parts.append(f"afftdn=nr={6 + 24 * d:.0f}:nf=-45")
    if EQ.get(fx.get("eq") or "none"):
        parts.append(EQ[fx["eq"]])
    if fx.get("compress"):
        parts.append("acompressor=threshold=-18dB:ratio=3:attack=15:release=180:makeup=3")
    if fx.get("level"):
        parts.append("loudnorm=I=-16:TP=-1.5:LRA=9")
    return ",".join(parts)


def clean_voice(src, dst, fx):
    """Non-destructive voice clean-up: writes a processed copy of one scene's voice."""
    import subprocess
    chain = voice_filter(fx)
    if not chain:
        raise RuntimeError("no voice clean-up is switched on")
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", chain, "-ar", str(SR), "-ac", "1", str(dst)],
                       capture_output=True, text=True, timeout=300)
    if r.returncode:
        raise RuntimeError("ffmpeg could not clean the voice: " + r.stderr[-300:])


def cut_voice(src, dst, start, end):
    """Remove [start, end) seconds from a voice file (text-based editing). Writes a new file; the original stays."""
    import subprocess
    keep = f"[0:a]atrim=0:{start:.3f},asetpts=PTS-STARTPTS[a];[0:a]atrim=start={end:.3f},asetpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=0:a=1[o]"
    if start <= 0.001:
        keep = f"[0:a]atrim=start={end:.3f},asetpts=PTS-STARTPTS[o]"
    r = subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-filter_complex", keep, "-map", "[o]", "-ar", str(SR), "-ac", "1", str(dst)],
                       capture_output=True, text=True, timeout=300)
    if r.returncode:
        raise RuntimeError("ffmpeg could not cut the voice: " + r.stderr[-300:])
