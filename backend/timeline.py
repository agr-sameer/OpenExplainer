"""script -> direction -> voice -> master clock -> graphics -> footage. Rebuilding keeps your edits.

Master clock (from the production notes): 0.25 s lead, 0.22 s between beats, each cut 0.15 s
before its beat's first word, 1.8 s tail after the last word for the logo end card."""
import hashlib, json, uuid
from . import langs, audio, director, footage, logs, script_agent, sfxkit, store, text, voice

FPS = 30
LEAD, GAP, CUT_LEAD, TAIL = 0.25, 0.22, 0.15, 1.80
# the sound a graphic makes when it arrives: (cue, seconds after it starts)
CARD_SOUND = {
    "hookStat": ("impact", 0.1), "stamp": ("impact", 0.28), "collapse": ("drop", 0.7), "lossCard": ("drop", 0.35),
    "title": ("whoosh_big", 0.05), "welcome": ("swell", 0.55), "bigWord": ("land", 0.15), "nameCard": ("land", 0.15),
    "lowerThird": ("tock", 0.1), "lesson": ("riser", 0.0), "cta": ("click", 0.45), "endCard": ("chime", 0.6),
    "lineChart": ("whoosh", 0.1), "barChart": ("whoosh", 0.1), "donut": ("whoosh", 0.1), "chart": ("whoosh", 0.1),
    "globe3d": ("whoosh_big", 0.1), "coins3d": ("whoosh", 0.1), "tunnel3d": ("whoosh_big", 0.1),
    "motion": ("swell", 0.1), "code": ("click", 0.15), "diagram": ("whoosh", 0.1), "graph": ("whoosh", 0.1), "worldMap": ("whoosh", 0.1), "equation": ("land", 0.2), "picture": ("whoosh", 0.05),
}
COUNTS = {"counter", "moneyStack", "dotField", "hookStat", "coins3d"}  # numbers that tick up, then settle
LISTS = {"flow", "list", "timeline", "compare", "lineChart", "barChart", "chart", "statGrid", "steps", "ranking"}


def auto_sfx(scene, index):
    """The effects a scene gets by default. Each one stays linked to the graphic that causes it."""
    out = []

    def add(at, cue, link, after=0.0):
        if any(x["cue"] == cue and abs(x["at"] - at) < 0.06 for x in out):
            return
        out.append({"id": uuid.uuid4().hex[:8], "cue": cue, "at": round(max(0.0, at), 3), "take": index * 3 + len(out),
                    "gain": 1.0, "mute": False, "link": link, "off": round(after, 3)})

    if index:
        add(0.0, "whoosh", "cut")
    for o in scene["overlays"]:
        kind, at = o["type"], o["at"]
        chosen = o.get("sound")  # picked by the director or by you
        if chosen == "none":
            continue
        if chosen in sfxkit.CUES:
            add(at + 0.1, chosen, o["id"], 0.1)
        elif kind in CARD_SOUND:
            cue, after = CARD_SOUND[kind]
            add(at + after, cue, o["id"], after)
        if kind in COUNTS:
            add(at + 0.2, "count", o["id"], 0.2)
            add(at + 1.15, "chime", o["id"], 1.15)
        if kind in LISTS:
            step = "bell" if kind in ("lineChart", "barChart", "chart") else "pop"
            for k in range(min(8, len(o["props"].get("items") or []))):
                add(at + 0.3 + 0.4 * k, step, o["id"], 0.3 + 0.4 * k)
    return sorted(out, key=lambda x: x["at"])


def frames(s):
    return max(1, round(s * FPS))


def total_seconds(scenes):
    return sum(frames(s["duration"]) for s in scenes) / FPS


def clock(durations):
    """-> [(scene_start, scene_length, voice_offset_inside_scene)]"""
    starts, t = [], LEAD
    for d in durations:
        starts.append(t)
        t += d + GAP
    cuts = [0.0] + [round((s - CUT_LEAD) * FPS) / FPS for s in starts[1:]]
    end = starts[-1] + durations[-1] + TAIL
    cuts.append(round(end * FPS) / FPS)
    return [(cuts[i], round(cuts[i + 1] - cuts[i], 4), round(starts[i] - cuts[i], 3)) for i in range(len(durations))]


def _layer(lid, type_, at, dur, props):
    return {"id": lid, "type": type_, "at": round(at, 2), "dur": round(max(0.4, dur), 2), "props": props}


def _word_at(words, phrase, default=None):
    run = text.find_run([w["text"] for w in words], text.for_screen(phrase)) if phrase else None
    return (words[run[0]]["start"], words[run[1] - 1]["end"]) if run else default


def layers(beat, plan, words, length, index, count, script, brand, sources):
    """Place the cards and graphics of one scene on its own clock."""
    out, lid = [], beat["id"]
    last = index == count - 1
    voice_end = words[-1]["end"] if words else length
    stop = length
    hero_start = 0.12
    name = script_agent.brand_names(brand)[0]
    L = langs.get(script.get("language"))
    name_say = script_agent.brand_names(brand)[1] or name
    marks = dict(name=name, name_say=name_say)
    welcome = _word_at(words, L["welcome_mark"].format(**marks)) if index == 0 else None
    lesson = _word_at(words, script.get("lesson", "")) if last else None
    if welcome:
        stop = welcome[0] - 0.05
    if last:
        follow = _word_at(words, L["follow_mark"].format(**marks))
        endcard_at = min(length - 1.2, voice_end + 0.15)
        if lesson:
            stop = lesson[0] - 0.05
        elif follow:
            stop = follow[0] - 0.05

    visuals = plan.get("visuals") or []
    # a graphic that would flash by in under a second is not worth showing
    if stop - hero_start >= 0.9:
        starts = []
        for i, v in enumerate(visuals):
            t = director.anchor(words, v.get("at_word"))
            t = hero_start if i == 0 and (t is None or t > min(stop - 1.2, length * 0.45)) else t
            if t is None:
                t = starts[-1] + (stop - starts[-1]) / 2 if starts else hero_start
            t = max(hero_start if not starts else starts[-1] + 1.2, min(t - 0.12, stop - 1.0))
            starts.append(t)
        for i, (v, a) in enumerate(zip(visuals, starts)):
            b = starts[i + 1] if i + 1 < len(starts) else stop
            if b - a >= 0.9:
                layer = _layer(f"{lid}-v{i}", v["type"], a, b - a - 0.05, dict(v["props"]))
                layer.update({k: v[k] for k in ("style", "sound") if v.get(k)})
                out.append(layer)

    bg = plan.get("backdrop")
    if bg and not welcome and stop > 0.9:  # first in the list, so it is drawn behind the rest
        out.insert(0, _layer(f"{lid}-bg", bg["type"], 0, stop, dict(bg.get("props") or {})))

    accent = plan.get("accent")
    if accent and not welcome and not last:
        at = director.anchor(words, accent.get("at_word"))
        at = max(0.1, min(length - 1.2, length * 0.55 if at is None else at))
        out.append(_layer(f"{lid}-accent", accent["type"], at, min(2.0, length - at), dict(accent.get("props") or {})))

    if welcome:
        title = _word_at(words, L["story_mark"], (welcome[1] + 0.2, 0))
        out.append(_layer(f"{lid}-welcome", "welcome", welcome[0] - 0.1, title[0] - welcome[0] + 0.05, {}))
        out.append(_layer(f"{lid}-title", "title", title[0] - 0.05, length - title[0],
                          {"title": (script.get("subject") or script.get("title", "")).upper()[:22],
                           "sub": script.get("years", "")}))
    lt = plan.get("lowerThird")
    if lt and not welcome and not last and length > 2.5:
        out.append(_layer(f"{lid}-lt", "lowerThird", 0.5, min(3.5, length - 0.7), dict(lt)))
    if last:
        follow = _word_at(words, L["follow_mark"].format(**marks))
        cta_from = follow[0] - 0.1 if follow else endcard_at - 1.6
        if lesson:
            end = min(cta_from, lesson[1] + 0.6)
            out.append(_layer(f"{lid}-lesson", "lesson", lesson[0] - 0.1, end - lesson[0] + 0.1,
                              {"text": text.for_screen(script["lesson"]), "sub": ""}))
        if endcard_at - 0.25 - cta_from >= 0.5:  # CTA leaves before the end card arrives
            out.append(_layer(f"{lid}-cta", "cta", cta_from, endcard_at - 0.2 - cta_from, {"button": "FOLLOW"}))
        names = sorted({_domain(s["url"]) for s in sources if s["url"]})[:3]
        out.append(_layer(f"{lid}-end", "endCard", endcard_at, length - endcard_at,
                          {"note": ("Sources: " + " · ".join(names)) if names else brand.get("disclaimer", "")}))
    return out


def _domain(url):
    return url.split("//")[-1].split("/")[0].removeprefix("www.")


def inside(folder, rel):
    """A project-relative media path, or None if it points anywhere else."""
    if not rel:
        return None
    base = folder.resolve()
    f = (base / str(rel)).resolve()
    return f if base in f.parents and f.is_file() else None


def _num(value, default, low, high):
    try:
        return max(low, min(high, float(value)))
    except (TypeError, ValueError):
        return default


def _prune(folder, pattern, keep=10):
    for old in sorted(folder.glob(pattern), key=lambda f: f.stat().st_mtime)[:-keep]:
        old.unlink(missing_ok=True)


def render_audio(p):
    """(Re)make the music and effects tracks to match the current timeline. Cheap when nothing changed."""
    d = store.pdir(p["id"])
    (d / "audio").mkdir(exist_ok=True)
    total = total_seconds(p["scenes"])
    tracks = p.get("tracks") or {}
    voice_on = not (tracks.get("voice") or {}).get("muted")
    voiced, items, t = [], [], 0.0
    for i, s in enumerate(p["scenes"]):
        if s["words"] and voice_on and s.get("voiceGain", 1) > 0:
            voiced.append((round(t + s["words"][0]["start"], 3), round(t + s["words"][-1]["end"], 3)))
        if not isinstance(s.get("sfx"), list):
            s["sfx"] = auto_sfx(s, i)
        for x in s["sfx"]:
            if x.get("mute"):
                continue
            item = {"t": round(t + _num(x.get("at"), 0, -2, 600), 3), "cue": str(x.get("cue", "tick")),
                    "take": int(_num(x.get("take"), 0, 0, 10 ** 6)), "gain": _num(x.get("gain"), 1, 0, 3)}
            if x.get("file"):
                item["file"] = inside(d, x["file"])
                if not item["file"]:
                    continue
            items.append(item)
        t += frames(s["duration"]) / FPS
    a = p["audio"]
    pack = a.get("sfxPack") or "launch"
    music = inside(d, a.get("music"))
    bed_args = {"start": _num(a.get("musicStart"), 0, 0, 600), "offset": _num(a.get("musicOffset"), 0, 0, 3600),
                "fade_in": _num(a.get("fadeIn"), 0.8, 0, 20), "fade_out": _num(a.get("fadeOut"), 1.8, 0, 20),
                "duck": _num(a.get("duck"), 1, 0, 1)}
    mark = lambda value: hashlib.sha1(json.dumps(value, default=str).encode()).hexdigest()[:10]
    bed = f"audio/bed-{mark([total, voiced, str(music), music and music.stat().st_mtime, bed_args])}.wav"
    fx = f"audio/sfx-{mark([total, items, pack])}.wav"
    if not (d / bed).exists():
        audio.bed(d / bed, total, voiced, music, **bed_args)
    if not (d / fx).exists():
        audio.sfx(d / fx, total, items, pack)
    a["bed"], a["sfxFile"] = bed, fx
    _prune(d / "audio", "bed-*.wav")
    _prune(d / "audio", "sfx-*.wav")


def apply_voice_fx(pid, report=lambda *a: None):
    """Process every scene's voice with the clean-up settings (denoise, rumble, EQ, compression, level). Keeps the originals."""
    p = store.load(pid)
    fx = (p.get("audio") or {}).get("voiceFx") or {}
    d = store.pdir(pid)
    (d / "audio").mkdir(exist_ok=True)
    chain = audio.voice_filter(fx)
    done = 0
    for n, s in enumerate(p["scenes"]):
        logs.check_cancel()
        if not chain:
            s.pop("voiceFx", None)
            continue
        src = inside(d, s.get("voice"))
        if not src:
            continue
        key = hashlib.sha1((chain + str(src.stat().st_mtime) + s["voice"]).encode()).hexdigest()[:10]
        out = f"audio/fx-{s['id']}-{key}.wav"
        if not (d / out).exists():
            report(f"Cleaning the voice of scene {n + 1}", n / max(1, len(p["scenes"])))
            audio.clean_voice(src, d / out, fx)
        s["voiceFx"] = out
        done += 1
    store.save(p)
    return {"scenes": done}


def fit_shots(shots, length, old_length=None):
    """Keep your chosen clips (and any gaps you left) when the voice length changes."""
    if not shots:
        return []
    old = old_length or max(s["at"] + s["dur"] for s in shots) or 1
    k = length / old
    return [{**s, "at": round(s["at"] * k, 3), "dur": round(s["dur"] * k, 3)} for s in shots]


def build(pid, report=lambda *a: None, want_footage=True, redirect=False, providers=None):
    p = store.load(pid)
    if not p.get("script"):
        raise RuntimeError("Write a script first.")
    beats = p["script"]["beats"]
    sig = {b["id"]: hashlib.sha1(json.dumps([b["show"], b.get("visual"), b.get("footage"), b.get("lowerThird")],
                                            sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:10] for b in beats}
    old_dir = p.get("direction") or {}
    if redirect or any(old_dir.get(b, {}).get("sig") != s for b, s in sig.items()):
        fresh = director.direct(p, report)
        direction = {bid: ({**fresh[bid], "sig": s} if redirect or old_dir.get(bid, {}).get("sig") != s else old_dir[bid])
                     for bid, s in sig.items()}
        note = p.get("directorNote", "")
        p = store.load(pid)
        p["direction"], p["directorNote"] = direction, note
        store.save(p)

    voices = voice.synth(pid, report)
    p = store.load(pid)
    beats, direction, script = p["script"]["beats"], p["direction"], p["script"]
    old = {s["id"]: s for s in p.get("scenes", [])}
    times = clock([voices[b["id"]]["duration"] for b in beats])
    scenes, wanted = [], []
    for i, b in enumerate(beats):
        v, plan = voices[b["id"]], direction[b["id"]]
        prev = old.get(b["id"], {})
        _, length, voice_at = times[i]
        voice_at = round(max(0.0, voice_at + prev.get("voiceShift", 0)), 3)  # your nudge of the voice clip
        length = round(max(length + prev.get("hold", 0), voice_at + v["duration"]), 4)  # your extra time
        words = [{"text": w["text"], "start": round(w["start"] + voice_at, 3), "end": round(w["end"] + voice_at, 3)}
                 for w in v["words"]]
        extra = [x for x in (plan.get("backdrop"), plan.get("accent")) if x]
        seed = hashlib.sha1(json.dumps([plan["visuals"], plan["lowerThird"], v["file"], i == len(beats) - 1,
                                        script.get("lesson"), p["brand"].get("name"), *([extra] if extra else [])], sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:10]
        auto = layers(b, plan, words, length, i, len(beats), script, p["brand"], p["sources"])
        same = prev.get("seed") == seed
        if same:
            overlays = prev["overlays"]
        else:  # graphic or voice changed: regenerate ours, keep the ones you added
            overlays = auto + [o for o in prev.get("overlays", []) if o.get("mine")]
        shots = fit_shots(prev.get("shots"), length, prev.get("duration"))
        scenes.append({
            "id": b["id"], "seed": seed, "checkedNumbers": prev.get("checkedNumbers", []), "duration": length,
            "voice": v["file"], "voiceAt": voice_at, "words": words, "chip": prev.get("chip") or b.get("chip", ""),
            "source": " · ".join(sorted({_domain(s["url"]) for s in p["sources"] if s["id"] in b.get("sources", []) and s["url"]})[:2]),
            "shots": shots, "candidates": prev.get("candidates", []),
            "transition": prev.get("transition") or ("cut" if i == 0 else plan["transition"]),
            "filter": prev.get("filter", "none"), "dim": prev.get("dim", 0.5), "overlays": overlays,
        })
        for key in ("voiceGain", "voiceShift", "hold"):
            if key in prev:
                scenes[-1][key] = prev[key]
        if isinstance(prev.get("sfx"), list):  # keep your sound edits; follow new graphics
            kept = prev["sfx"] if same else auto_sfx(scenes[-1], i) + [x for x in prev["sfx"] if x.get("mine")]
            scenes[-1]["sfx"] = kept
        if want_footage and not shots:
            wanted.append({"id": b["id"], "seconds": length, "words": words, "sentence": b["show"],
                           "queries": plan["shots"] or [p["topic"]]})
    got = footage.direct(pid, wanted, providers, report) if wanted else {}
    for s in scenes:
        if s["id"] in got:
            s["shots"], s["candidates"] = got[s["id"]]["shots"], got[s["id"]]["candidates"]

    p = store.load(pid)
    p["scenes"] = scenes
    if p.get("status") != "approved":
        p["status"] = "draft"
    p["seriesTag"] = p.get("seriesTag") or script.get("seriesTag", "")
    p["credits"] = sorted({c["credit"] for s in scenes for c in s["shots"] if c.get("credit")})
    with logs.step("audio", "Mixing music and sound effects"):
        render_audio(p)
    seconds = total_seconds(scenes)
    p["warnings"] = [p["directorNote"]] if p.get("directorNote") else []
    if seconds > max(62, (p.get("seconds") or 0) * 1.25):
        words_n = sum(len(s["words"]) for s in scenes)
        p["warnings"].append(f"The reel is {seconds:.0f}s ({words_n} words). Cut words to get near the {p.get('seconds') or 60}s you planned.")
    empty = [str(i + 1) for i, s in enumerate(scenes) if not s["shots"]]
    if want_footage and empty:
        p["warnings"].append(f"No footage found for scene {', '.join(empty)}; add a clip in the timeline.")
    store.save(p)
    return {"scenes": len(scenes), "seconds": round(seconds, 1)}


def cut_words(pid, scene_id, first, last, report=lambda *a: None):
    """Text-based editing: delete spoken words first..last (inclusive) from a scene's voice and close the gap."""
    p = store.load(pid)
    s = next((x for x in p["scenes"] if x["id"] == scene_id), None)
    if not s:
        raise logs.Problem("That scene does not exist any more.")
    words = s["words"]
    if not (0 <= first <= last < len(words)):
        raise logs.Problem("Pick the words to delete first.")
    if last - first + 1 >= len(words):
        raise logs.Problem("That would delete the whole scene. Delete the scene instead.")
    d = store.pdir(pid)
    src = inside(d, s.get("voice"))
    if not src:
        raise logs.Problem("This scene has no voice file to cut.")
    at = s.get("voiceAt", 0)
    c0 = max(0.0, words[first]["start"] - at)
    c1 = (words[last + 1]["start"] if last + 1 < len(words) else words[last]["end"]) - at
    gone = round(c1 - c0, 3)
    if gone <= 0.01:
        raise logs.Problem("Those words are too short to cut.")
    report("Cutting the voice", 0.3)
    (d / "audio").mkdir(exist_ok=True)
    out = f"audio/cut-{s['id']}-{uuid.uuid4().hex[:6]}.wav"
    audio.cut_voice(src, d / out, c0, c1)
    cut_at = at + c0
    s["words"] = [w for i, w in enumerate(words) if not first <= i <= last]
    for w in s["words"]:
        if w["start"] >= cut_at:
            w["start"] = round(w["start"] - gone, 3)
            w["end"] = round(w["end"] - gone, 3)
    old = s["duration"]
    s["duration"] = round(max(1.0, old - gone), 4)
    s["voice"] = out
    s.pop("voiceFx", None)
    s["shots"] = fit_shots(s.get("shots"), s["duration"], old)
    for key in ("overlays", "sfx"):
        for x in s.get(key) or []:
            if isinstance(x.get("at"), (int, float)) and x["at"] >= cut_at + gone:
                x["at"] = round(x["at"] - gone, 3)
    store.save(p)
    return {"removed": gone, "words": len(s["words"])}
