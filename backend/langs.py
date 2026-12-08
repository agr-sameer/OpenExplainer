"""The language a reel is made in. English, Hindi or Hinglish.

"say" is what the voice reads; "show" is what the captions print.
  english   say = show = English
  hindi     say = show = Hindi in Devanagari
  hinglish  say = Devanagari (so the voice reads it well), show = Hindi written in English letters
"""
import re

LATIN = re.compile(r"[A-Za-z]")
DEVA = re.compile(r"[ऀ-ॿ]")

LANGS = {
    "english": {
        "label": "English", "note": "Plain spoken English.",
        "whisper": "en", "xtts": "en", "kokoro": "a", "edge": "en-US-AndrewNeural", "svara": "English (Indian) (Male)",
        "say_latin": True, "show_deva": False,
        "welcome": "Welcome to {name}.", "story": "Today's story: {subject}.", "story_plain": "Here is today's story.",
        "story_mark": "Today's story", "welcome_mark": "Welcome to {name}", "follow_mark": "Follow {name}",
        "follow": "Follow {name}, and tell me in the comments.", "follow_say": "Follow {name}, and tell me in the comments.",
        "hello_say": "Welcome to {name}.", "story_say": "Today's story: {subject}.",
        "no_name_follow": "Follow the page, and tell me in the comments.",
        "only": "Follow {name} for more.", "only_say": "Follow {name} for more.", "no_name_only": "Follow the page for more.",
        "greeting": r"(hi|hey|hello|welcome|guys|everyone|today we|today i|in this video)",
        "extra_ask": r"(share this|save this|subscribe|link in bio|dm me|like this)",
        "hook_example": "A company worth billions was gone in 9 days.",
    },
    "hindi": {
        "label": "Hindi", "note": "Hindi in Devanagari, on screen and in the voice.",
        "whisper": "hi", "xtts": "hi", "kokoro": "h", "edge": "hi-IN-MadhurNeural", "svara": "Hindi (Male)",
        "say_latin": False, "show_deva": True,
        "welcome": "{name_say} में आपका स्वागत है।", "story": "आज की कहानी: {subject_say}।", "story_plain": "सुनिए आज की कहानी।",
        "story_mark": "आज की कहानी", "welcome_mark": "{name_say} में आपका स्वागत है", "follow_mark": "{name_say} को फॉलो करें",
        "follow": "{name_say} को फॉलो करें, और कमेंट में बताएँ।", "follow_say": "{name_say} को फॉलो करें, और कमेंट में बताएँ।",
        "hello_say": "{name_say} में आपका स्वागत है।", "story_say": "आज की कहानी: {subject_say}।",
        "no_name_follow": "पेज को फॉलो करें, और कमेंट में बताएँ।",
        "only": "{name_say} को फॉलो करें।", "only_say": "{name_say} को फॉलो करें।", "no_name_only": "पेज को फॉलो करें।",
        "greeting": r"(नमस्ते|नमस्कार|दोस्तों|स्वागत|आज हम|इस वीडियो)",
        "extra_ask": r"(शेयर करें|सेव करें|सब्सक्राइब|लिंक इन बायो|डीएम करें|लाइक करें)",
        "hook_example": "एक कंपनी, नौ दिन में खत्म।",
    },
    "hinglish": {
        "label": "Hinglish", "note": "Hindi in English letters on screen, Devanagari for the voice.",
        "whisper": "hi", "xtts": "hi", "kokoro": "h", "edge": "hi-IN-MadhurNeural", "svara": "Hindi (Male)",
        "say_latin": False, "show_deva": False,
        "welcome": "Welcome to {name}.", "story": "Aaj ki kahani: {subject}.", "story_plain": "Suniye aaj ki kahani.",
        "story_mark": "Aaj ki kahani", "welcome_mark": "Welcome to {name}", "follow_mark": "Follow {name}",
        "follow": "Follow {name}, aur comment mein batao.", "follow_say": "{name_say} को फॉलो करें, और कमेंट में बताएँ।",
        "hello_say": "वेलकम टू {name_say}।", "story_say": "आज की कहानी: {subject_say}।",
        "no_name_follow": "पेज को फॉलो करें, और कमेंट में बताएँ।",
        "only": "Aur jaanne ke liye {name} ko follow karo.", "only_say": "और जानने के लिए {name_say} को फॉलो करें।", "no_name_only": "और जानने के लिए पेज को फॉलो करें।",
        "greeting": r"(hi|hey|hello|namaste|namaskar|dosto|doston|guys|welcome|aaj hum|is video mein|in this video)",
        "extra_ask": r"(share karo|save karo|subscribe|link in bio|dm karo|like karo)",
        "hook_example": "Ek company, nau din mein khatam.",
    },
}
DEFAULT = "hinglish"


def get(name):
    return LANGS.get(str(name or "").lower(), LANGS[DEFAULT])


def key(name):
    n = str(name or "").lower()
    return n if n in LANGS else DEFAULT


def label(name):
    return get(name)["label"]


def say_ok(name, say):
    """Does a "say" line suit the voice for this language?"""
    return True if get(name)["say_latin"] else not LATIN.search(str(say))


def rules(name):
    """The language section that goes into every writing prompt."""
    k = key(name)
    if k == "english":
        return ("LANGUAGE: English only. Natural spoken English, short sentences.\n"
                '- "say" and "show" are the same English text. Numbers: "say" writes them as words ("forty seven billion"), "show" as digits ($47 billion).')
    if k == "hindi":
        return ("LANGUAGE: Hindi in Devanagari only. Natural spoken Hindi with common English words where people really use them.\n"
                '- "say" and "show" are the same Devanagari text; English or foreign words are transliterated by sound (वैल्युएशन, मॉडल). '
                'No Latin letters. Numbers in "say" are spoken words (सैंतालीस बिलियन), in "show" digits (47 बिलियन). Spell correctly: छह, not छे.')
    return ('LANGUAGE: Hinglish, the way people talk: Hindi grammar with English words mixed in.\n'
            '- "say": for the voice engine. ENTIRELY Devanagari, English words transliterated by sound (वैल्युएशन, मॉडल). Numbers as spoken words. Spell correctly: छह, not छे.\n'
            '- "show": the same words in Latin-script Hinglish for captions, numbers as digits ($47 billion). It is Hindi written in English letters '
            '("Ek company 9 din mein khatam ho gayi"), NEVER an English translation ("A company ended in 9 days" is wrong). Keep English only for words people really say in English (valuation, funding, startup).\n'
            '- "postCaption" and "hashtags" follow the same rule: Hinglish in Latin letters, not English.')


def apply(prompt, name, brand=""):
    """Fill {BRAND} and {LANGUAGE} in a prompt file."""
    return prompt.replace("{BRAND}", brand).replace("{LANGUAGE}", rules(name)).replace("{LANGNAME}", label(name))


def fill(template, **kw):
    return template.format(**{k: (v or "") for k, v in kw.items()})


ENGLISH_VOICE = {"kokoro": "af_heart", "xtts_v2": "Damien Black", "edge": "en-US-AndrewNeural",
                 "svara": "English (Indian) (Male)", "voxcpm": "design:2", "elevenlabs": "JBFqnCBsd6RMkjVDRZzb"}


def voice_for(engine, name):
    """A starting voice that speaks the language, or "" to use the engine's usual one."""
    return ENGLISH_VOICE.get(engine, "") if key(name) == "english" else ""
