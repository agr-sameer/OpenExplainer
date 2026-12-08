"""Word timings for captions. Whisper (CPU) gives the speech rhythm; the on-screen
Hinglish words are laid onto it. Without Whisper, words are spread by length over the stretches where the audio has speech."""
from . import logs
from .config import env

_model = None


def _whisper_spans(path, lang="hi"):
    global _model
    try:
        from faster_whisper import WhisperModel
        if _model is None:
            _model = WhisperModel(env("WHISPER_MODEL", "small"), device="cpu", compute_type="int8")
        segs, _ = _model.transcribe(str(path), language=lang, word_timestamps=True, beam_size=1)
        return [(w.start, w.end, max(1, len(w.word.strip()))) for s in segs for w in (s.words or [])]
    except Exception as e:  # not installed / model download failed
        logs.warn(f"Word-level caption timing (Whisper) is unavailable, using pauses instead: {str(e)[:150]}")
        return []


def _energy_spans(path):
    """Stretches of speech, split at pauses of 0.18 s or more. Weight = length."""
    import numpy as np
    from .voice import SR, decode
    try:
        x = decode(path)
    except Exception:
        return []
    hop = SR // 100
    if len(x) < hop:
        return []
    rms = np.sqrt((x[:len(x) // hop * hop].reshape(-1, hop) ** 2).mean(axis=1))
    loud = np.flatnonzero(rms > max(0.004, 0.08 * float(np.percentile(rms, 95))))
    if not len(loud):
        return []
    spans, a, b = [], loud[0], loud[0]
    for i in loud[1:]:
        if i - b > 18:
            spans.append((a, b))
            a = i
        b = i
    spans.append((a, b))
    return [(s / 100, (e + 1) / 100, (e + 1 - s) / 100) for s, e in spans]


def lay_words(words, spans, duration):
    if not words:
        return []
    spans = spans or [(0.05, max(0.1, duration - 0.1), 1)]
    total = sum(s[2] for s in spans)

    def at(frac, end=False):
        pos, acc = frac * total, 0
        for a, b, n in spans:
            if pos < acc + n or (end and pos <= acc + n):
                return a + (b - a) * (pos - acc) / n
            acc += n
        return spans[-1][1]

    weights = [len(w) + 1 for w in words]
    all_w, acc, out = sum(weights), 0, []
    for w, k in zip(words, weights):
        s, e = at(acc / all_w), at((acc + k) / all_w, end=True)
        out.append({"text": w, "start": round(s, 3), "end": round(max(e, s + 0.05), 3)})
        acc += k
    return out


def align(path, show_text, duration, use_whisper=True, lang="hi"):
    spans = (_whisper_spans(path, lang) or _energy_spans(path)) if use_whisper else []
    return lay_words(show_text.split(), spans, duration)
