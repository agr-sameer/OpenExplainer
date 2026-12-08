"""Writing rules enforced in code, not left to the model: numbers as words and repairs."""
import re

ONES = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
        "sixteen seventeen eighteen nineteen").split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
SCALES = [(10**12, "trillion"), (10**9, "billion"), (10**6, "million"), (1000, "thousand")]
SUFFIX = {"k": "thousand", "m": "million", "mn": "million", "b": "billion", "bn": "billion", "t": "trillion", "cr": "crore"}
SCALE_WORDS = {"thousand", "million", "billion", "trillion", "crore", "lakh"}
MONTHS = "january february march april june july august september october november december".split()
SPELLING = {"fourty": "forty", "ninteen": "nineteen", "ninty": "ninety", "twelwe": "twelve"}
CURRENCY = {"$": "dollar", "₹": "rupaye", "€": "euro", "£": "pound"}

# English number words as the Hindi voice should hear them
DEVA = dict(zip(ONES, "ज़ीरो वन टू थ्री फ़ोर फ़ाइव सिक्स सेवन एट नाइन टेन इलेवन ट्वेल्व थर्टीन फ़ोर्टीन फ़िफ़्टीन सिक्सटीन सेवेंटीन एटीन नाइनटीन".split()))
DEVA.update(dict(zip(TENS[2:], "ट्वेंटी थर्टी फ़ोर्टी फ़िफ़्टी सिक्सटी सेवेंटी एटी नाइंटी".split())))
DEVA.update({"hundred": "हंड्रेड", "thousand": "थाउज़ेंड", "million": "मिलियन", "billion": "बिलियन",
             "trillion": "ट्रिलियन", "crore": "करोड़", "lakh": "लाख", "point": "पॉइंट", "percent": "परसेंट",
             "dollar": "डॉलर", "rupaye": "रुपये", "euro": "यूरो", "pound": "पाउंड", "plus": "प्लस", "minus": "माइनस"})
DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")


def int_words(n: int) -> str:
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("" if n % 10 == 0 else " " + ONES[n % 10])
    if n < 1000:
        return ONES[n // 100] + " hundred" + ("" if n % 100 == 0 else " " + int_words(n % 100))
    for size, name in SCALES:
        if n >= size:
            return int_words(n // size) + " " + name + ("" if n % size == 0 else " " + int_words(n % size))
    return str(n)


def year_words(n: int) -> str:
    if 2000 <= n <= 2009:
        return "two thousand" + ("" if n == 2000 else " " + ONES[n - 2000])
    hi, lo = n // 100, n % 100
    if lo == 0:
        return int_words(hi) + " hundred"
    return int_words(hi) + " " + (("oh " + ONES[lo]) if lo < 10 else int_words(lo))


NUMBER = re.compile(r"([$₹€£]\s?)?(\d+(?:,\d+)*)(\.\d+)?(\s?(?:%|\+|(?:bn|mn|cr|[kKmMbBtT])(?![A-Za-z])))?"
                    r"(\s+(?:thousand|million|billion|trillion|crore|lakh)\b)?")


def _number(m: re.Match) -> str:
    cur, whole, frac, suf, scale = m.groups()
    n = int(whole.replace(",", ""))
    if not (cur or frac or suf or scale) and "," not in whole and len(whole) == 4 and 1900 <= n <= 2099:
        return year_words(n)
    if n >= 10**15:
        return m.group(0)
    out = int_words(n)
    if frac:
        out += " point " + " ".join(ONES[int(d)] for d in frac[1:])
    suf = (suf or "").strip().lower()
    tail = ""
    if suf == "%":
        tail = " percent"
    elif suf == "+":
        tail = " plus"
    elif suf:
        out += " " + SUFFIX[suf]
    if scale:
        out += " " + scale.strip()
    out += tail
    if cur:
        out += " " + CURRENCY[cur.strip()]
    return out


def spell_numbers(s: str) -> str:
    s = s.translate(DIGITS)
    s = NUMBER.sub(_number, s)
    return re.sub(r"\s+", " ", s).strip()


def repair(s: str) -> str:
    """Fix the mistakes small models actually make."""
    for bad, good in SPELLING.items():
        s = re.sub(rf"\b{bad}\b", good, s, flags=re.I)
    s = re.sub(r"\b(" + "|".join(MONTHS) + r")\b", lambda m: m.group(1).capitalize(), s)
    s = s.replace("!", ".")
    s = re.sub("[\U0001F000-\U0001FAFF☀-➿️]", "", s)
    # "twelve dollar. eight billion" -> "twelve point eight billion"
    small = "|".join(ONES[:10])
    numbers = "|".join(ONES + TENS[2:] + ["hundred"])
    s = re.sub(rf"\b({numbers})(?:\s+dollar)?\.\s+({small})\s+(thousand|million|billion|trillion|crore)\b",
               r"\1 point \2 \3", s, flags=re.I)
    return re.sub(r"\s+", " ", s).strip()


def for_screen(show: str) -> str:
    return repair(spell_numbers(show))


def for_voice(say: str, lang=None) -> str:
    """Numbers become Devanagari number words so a Hindi voice does not read them in Hindi (English stays English)."""
    if lang == "english":
        return re.sub(r"\s+", " ", spell_numbers(say)).strip()
    def deva(m):
        words = _number(m).split()
        return " ".join(DEVA.get(w, w) for w in words)
    s = NUMBER.sub(deva, say.translate(DIGITS))
    return re.sub(r"\s+", " ", s.replace("!", "।")).strip()


def norm(w: str) -> str:
    return re.sub(r"[^a-z0-9ऀ-ॿ]", "", w.lower())


def find_run(words, phrase, start=0):
    """Index range [i, j) of `phrase` inside `words` (list of strings), ignoring punctuation."""
    want = [norm(w) for w in phrase.split() if norm(w)]
    if not want:
        return None
    have = [norm(w) for w in words]
    for i in range(start, len(have) - len(want) + 1):
        if have[i:i + len(want)] == want:
            return i, i + len(want)
    return None
