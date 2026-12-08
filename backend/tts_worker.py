"""Runs inside the Python environment where the voice engine is installed.
The process exits after the batch, which releases all GPU memory.
usage: python tts_worker.py job.json"""
import asyncio, json, math, re, struct, sys, wave


def kokoro(job):
    import numpy as np
    import soundfile as sf
    from kokoro import KPipeline
    voice = job.get("voice") or "hm_omega"
    pipe = KPipeline(lang_code=voice[0])  # 'h' = Hindi
    for it in job["items"]:
        parts = [r[2] if isinstance(r, tuple) else r.audio
                 for r in pipe(it["text"], voice=voice, speed=job.get("speed", 1.15))]
        sf.write(it["out"], np.concatenate([p.numpy() if hasattr(p, "numpy") else p for p in parts]), 24000)


def xtts(job):
    import torch
    from TTS.api import TTS
    tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to("cuda" if torch.cuda.is_available() else "cpu")
    if job.get("list"):
        return _write_list(job, [{"id": s, "label": s} for s in tts.speakers])
    kw = {"speaker_wav": job["speaker_wav"]} if job.get("speaker_wav") else {"speaker": job.get("voice") or job.get("speaker")}
    for it in job["items"]:
        tts.tts_to_file(text=it["text"], language=job.get("xtts_lang", "hi"), file_path=it["out"],
                        speed=job.get("speed", 1.1), split_sentences=True, **kw)


def edge(job):
    """Microsoft's online voices (the reference reel used these). Needs internet."""
    import edge_tts

    if job.get("list"):
        rows = asyncio.run(edge_tts.list_voices())
        return _write_list(job, [{"id": v["ShortName"], "label": f'{v["ShortName"]} ({v["Gender"]})'}
                                 for v in rows if v["Locale"].split("-")[0] in ("hi", "en")])
    voice = job.get("voice") or "hi-IN-MadhurNeural"
    rate = f"{round((job.get('speed', 1.2) - 1) * 100):+d}%"

    async def run():
        for it in job["items"]:
            await edge_tts.Communicate(it["text"], voice, rate=rate, pitch="-5Hz").save(it["out"])  # mp3 data
    asyncio.run(run())


# ---------------------------------------------------------------- svara-TTS v1 (Apache 2.0)
# Prompt format and token layout follow github.com/Kenpath/svara-tts-inference (Apache 2.0).
BOS, EOT, AUDIO = 128000, 128009, 156939
SOS, EOS, SOH, EOH, SOA, EOA = 128257, 128258, 128259, 128260, 128261, 128262
FIRST_AUDIO = 128266


def _snac_encode(snac, wav, sr):
    import torch
    import torchaudio
    x = torch.from_numpy(wav).float()
    if x.ndim > 1:
        x = x.mean(dim=1)
    x = torchaudio.functional.resample(x, sr, 24000)[: 24000 * 12]
    x = x[: len(x) // 2048 * 2048]
    with torch.inference_mode():
        c0, c1, c2 = snac.encode(x.view(1, 1, -1))
    out = []
    for i in range(c0.shape[1]):
        frame = [c0[0][i], c1[0][2 * i], c2[0][4 * i], c2[0][4 * i + 1], c1[0][2 * i + 1],
                 c2[0][4 * i + 2], c2[0][4 * i + 3]]
        out += [int(code) + FIRST_AUDIO + k * 4096 for k, code in enumerate(frame)]
    return out


def _snac_decode(snac, ids):
    import torch
    ids = [t for t in ids if t >= FIRST_AUDIO]
    frames = len(ids) // 7
    if not frames:
        raise RuntimeError("svara produced no audio; try a shorter line")
    codes = [(ids[i] - FIRST_AUDIO - (i % 7) * 4096) for i in range(frames * 7)]
    t = torch.tensor(codes, dtype=torch.long).view(frames, 7).clamp(0, 4095)
    with torch.inference_mode():
        audio = snac.decode([t[:, 0].reshape(1, -1), t[:, [1, 4]].reshape(1, -1), t[:, [2, 3, 5, 6]].reshape(1, -1)])
    return audio.reshape(-1).numpy()


def sentences(s, limit=180):
    """Short pieces: the model drifts on very long input."""
    out = []
    for part in re.split(r"(?<=[।.?!])\s+", s.strip()):
        if out and len(out[-1]) + len(part) < limit:
            out[-1] += " " + part
        elif part:
            out.append(part)
    return out or [s]


def svara(job):
    import numpy as np
    import soundfile as sf
    import torch
    from snac import SNAC
    from transformers import AutoModelForCausalLM, AutoTokenizer
    name = job.get("model") or "kenpath/svara-tts-v1"
    tok = AutoTokenizer.from_pretrained(name)
    kw = {"torch_dtype": torch.float16, "device_map": "auto"} if torch.cuda.is_available() else {}
    if job.get("four_bit") and torch.cuda.is_available():
        from transformers import BitsAndBytesConfig
        kw["quantization_config"] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_compute_dtype=torch.float16)
    model = AutoModelForCausalLM.from_pretrained(name, **kw).eval()
    snac = SNAC.from_pretrained("hubertsiuzdak/snac_24khz").eval()  # CPU: small, and saves VRAM

    def ids_of(text):
        return tok(text, add_special_tokens=False).input_ids

    def human(text):
        return [SOH, AUDIO, *ids_of(text), EOH, EOT]

    reference = []
    if job.get("speaker_wav"):  # zero-shot: sound like the reference clip
        wav, sr = sf.read(job["speaker_wav"], dtype="float32")
        if job.get("transcript"):
            reference += human(job["transcript"])
        reference += [SOA, SOS, *_snac_encode(snac, wav, sr), EOS, EOA, EOT]
    speaker = job.get("voice") or "Hindi (Male)"
    tag = f" <{job['style']}>" if job.get("style") in ("happy", "sad", "anger", "fear", "clear") else ""
    for it in job["items"]:
        parts = []
        for n, piece in enumerate(sentences(it["text"])):
            body = human(piece + tag) if reference else human(f"{speaker}: {piece}{tag}")
            prompt = torch.tensor([[BOS, *reference, *body, SOA, SOS]], device=model.device)
            torch.manual_seed(int(job.get("seed", 7)) + n)
            with torch.inference_mode():
                out = model.generate(prompt, attention_mask=torch.ones_like(prompt), max_new_tokens=2048,
                                     do_sample=True, temperature=0.75, top_p=0.9, repetition_penalty=1.1,
                                     eos_token_id=EOS, pad_token_id=128263)
            parts += [_snac_decode(snac, out[0, prompt.shape[1]:].tolist()), np.zeros(int(24000 * 0.12), "float32")]
        sf.write(it["out"], np.concatenate(parts[:-1]), 24000)


# ---------------------------------------------------------------- VoxCPM2 (Apache 2.0)
def voxcpm(job):
    """Voice design (a description) or cloning (a reference clip), 48 kHz."""
    import soundfile as sf
    import torch
    from voxcpm import VoxCPM
    model = VoxCPM.from_pretrained(job.get("model") or "openbmb/VoxCPM2", load_denoiser=False)
    for n, it in enumerate(job["items"]):
        text, kw = it["text"], {}
        if job.get("speaker_wav"):
            kw["reference_wav_path"] = job["speaker_wav"]
        elif it.get("describe") or job.get("describe"):
            text = f"({it.get('describe') or job.get('describe')}){text}"
        torch.manual_seed(int(it.get("seed", job.get("seed", 7))))
        wav = model.generate(text=text, cfg_value=2.0, inference_timesteps=10, **kw)
        sf.write(it["out"], wav, model.tts_model.sample_rate)


def test(job):
    """No model: quiet tones of realistic length, for trying the pipeline."""
    for it in job["items"]:
        n = int(24000 * max(1.5, len(it["text"].split()) / 2.5))
        with wave.open(it["out"], "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(24000)
            w.writeframes(b"".join(struct.pack("<h", int(2500 * math.sin(i * 0.06) * (0.4 + 0.6 * abs(math.sin(i * 0.0009)))))
                                   for i in range(n)))


def _write_list(job, rows):
    with open(job["list"], "w", encoding="utf-8") as f:
        json.dump(rows, f, ensure_ascii=False)


ENGINES = {"kokoro": kokoro, "xtts_v2": xtts, "edge": edge, "svara": svara, "voxcpm": voxcpm, "test": test}

if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as f:
        job = json.load(f)
    ENGINES[job["engine"]](job)
