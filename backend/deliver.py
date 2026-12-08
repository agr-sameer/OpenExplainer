"""Upload-ready file from the Remotion master: bt709 limited range, -16 LUFS, <= -4 dBTP, faststart."""
import json, re, struct, subprocess
from pathlib import Path

TARGET_I, CEIL_TP, TP_MARGIN = -16.0, -4.0, 0.2


def _run(args):
    r = subprocess.run(args, capture_output=True, text=True, errors="replace")
    if r.returncode:
        raise RuntimeError("ffmpeg: " + r.stderr[-800:])
    return r


def probe(path):
    r = _run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(path)])
    return json.loads(r.stdout)


def loudness(path):
    r = _run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"])
    tail = r.stderr[r.stderr.rfind("Summary:"):]
    get = lambda pat: float(re.search(pat, tail).group(1))
    return {"lufs": get(r"I:\s+(-?[\d.]+) LUFS"), "peak": get(r"Peak:\s+(-?[\d.]+|-inf) dBFS"), "lra": get(r"LRA:\s+(-?[\d.]+) LU")}


def faststart(path):
    with open(path, "rb") as f:
        pos = 0
        for _ in range(32):
            f.seek(pos)
            head = f.read(8)
            if len(head) < 8:
                break
            size, kind = struct.unpack(">I4s", head)
            if kind == b"moov":
                return True
            if kind == b"mdat":
                return False
            if size < 8:
                break
            pos += size
    return False


def deliver(master, out, width=1080, height=1920, report=lambda *a: None):
    master, out = Path(master), Path(out)
    info = probe(master)
    video = next(s for s in info["streams"] if s["codec_type"] == "video")
    seconds = float(video.get("duration") or info["format"]["duration"])
    full = video.get("color_range") == "pc" or video.get("pix_fmt", "").startswith("yuvj")
    matrix = "bt470bg" if video.get("color_space") in (None, "bt470bg", "smpte170m", "unknown") else "bt709"
    scale = (f"scale={width}:{height}:flags=lanczos:in_range={'pc' if full else 'tv'}:in_color_matrix={matrix}"
             ":out_range=tv:out_color_matrix=bt709,format=yuv420p")
    base = f"loudnorm=I={TARGET_I}:TP={CEIL_TP - TP_MARGIN}:LRA=11"
    r = _run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(master), "-vn", "-af", base + ":print_format=json",
              "-f", "null", "-"])
    m = json.loads(r.stderr[r.stderr.rfind("{"):r.stderr.rfind("}") + 1])
    offset = float(m["target_offset"])
    measured = {}
    for attempt in range(4):
        report(f"Delivery encode, pass {attempt + 1}", 0.96)
        af = (f"{base}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
              f":measured_thresh={m['input_thresh']}:offset={offset:.2f}:linear=true,aresample=48000")
        _run(["ffmpeg", "-y", "-v", "error", "-i", str(master), "-vf", scale, "-r", "30", "-c:v", "libx264",
              "-preset", "medium", "-crf", "18", "-profile:v", "high", "-level", "4.0", "-pix_fmt", "yuv420p",
              "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv",
              "-af", af, "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
              "-t", f"{seconds:.3f}", str(out)])
        measured = loudness(out)
        error = TARGET_I - measured["lufs"]
        if abs(error) <= 0.05:
            break
        if error > 0:  # the true-peak ceiling wins over the loudness target
            error = min(error, max(0.0, CEIL_TP - measured["peak"]))
            if error < 0.05:
                break
        offset += error
    return qc(out, seconds, measured, width, height)


def qc(path, expected_seconds, measured=None, width=1080, height=1920):
    info = probe(path)
    v = next(s for s in info["streams"] if s["codec_type"] == "video")
    a = next((s for s in info["streams"] if s["codec_type"] == "audio"), {})
    measured = measured or loudness(path)
    seconds = float(info["format"]["duration"])
    checks = [
        ("Size", f"{v['width']}x{v['height']}", v["width"] == width and v["height"] == height),
        ("Frame rate", v["r_frame_rate"], v["r_frame_rate"] == "30/1"),
        ("Video", f"{v['codec_name']} {v.get('profile')} {v.get('pix_fmt')}", v["codec_name"] == "h264" and v.get("pix_fmt") == "yuv420p"),
        ("Colour", f"{v.get('color_space')} / {v.get('color_range')}", v.get("color_space") == "bt709" and v.get("color_range") == "tv"),
        ("Audio", f"{a.get('codec_name')} {a.get('sample_rate')} Hz {a.get('channels')} ch", a.get("sample_rate") == "48000" and a.get("channels") == 2),
        ("Loudness", f"{measured['lufs']} LUFS", abs(measured["lufs"] - TARGET_I) <= 0.15),
        ("True peak", f"{measured['peak']} dBTP", measured["peak"] <= CEIL_TP + 0.05),
        ("Duration", f"{seconds:.3f}s", abs(seconds - expected_seconds) <= 0.05),
        ("Faststart", "moov first" if faststart(path) else "mdat first", faststart(path)),
    ]
    return [{"check": n, "value": val, "ok": bool(ok)} for n, val, ok in checks]
