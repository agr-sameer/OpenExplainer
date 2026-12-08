"""A Orbit Desk script shaped like the real writer's output, plus a director reply."""
from backend import text

SOURCE = ("Orbit Desk was founded in 2010. It leased offices, added a 40 percent markup and sold desks. By 2019 it had "
          "800 buildings. Atlas Capital invested 4.4 billion dollars. On August 14, 2019 it filed its S-1 at a valuation of "
          "47 billion dollars, up from 1 billion in 2014 and 16 billion in 2016 and 20 billion in 2017. The IPO was "
          "pulled six weeks later. The filing showed a loss of 1.6 billion dollars. Ravi Kapoor was paid 6 million "
          "dollars for the word Orbit and resigned. Atlas Capital wrote off 11 billion dollars. Orbit Desk filed for Chapter 11 "
          "on November 6, 2023.")


def beat(role, chip, say, show, footage, **extra):
    say = " ".join(["शब्द"] * len(text.for_screen(show).split())) + "।"  # test voice length follows word count
    return {"role": role, "chip": chip, "say": say, "show": show, "footage": footage, "sources": ["S1"],
            "visual": {"type": "none"}, **extra}


SAY = "यह एक टेस्ट वाक्य है"
SCRIPT = {
    "title": "Orbit Desk", "subject": "Orbit Desk", "subjectSay": "ऑर्बिट डेस्क", "years": "2010 – 2023", "seriesTag": "The Rise and Fall",
    "postCaption": "47 billion se zero tak.", "hashtags": ["#Orbit Desk", "#business"],
    "lesson": "Hype profit se tez badhta hai.", "lessonSay": "हाइप प्रॉफिट से तेज़ बढ़ता है।",
    "beats": [
        beat("hook", "The Rise and Fall", SAY, "$47 billion, phir bhi bankrupt?", "coworking office interior"),
        beat("context", "2010 → 2019", SAY, "Orbit Desk ne offices rent par li, markup lagaya, aur tech company bana. Nau saal mein 800 buildings.", "city buildings aerial", lowerThird={"name": "Orbit Desk", "role": "coworking · New York"}),
        beat("money", "The money", SAY, "Atlas Capital ne $4.4 billion daale. Ise future of work kaha.", "bank investment meeting"),
        beat("peak", "Aug 2019 · S-1", SAY, "August 2019, Orbit Desk ne IPO file kiya. Valuation $47 billion.", "stock exchange floor"),
        beat("turn", "Oct 2019", SAY, "Phir IPO dead, chhe hafte mein. Prospectus mein $1.6 billion ka loss.", "office building night"),
        beat("founder", "The founder", SAY, "Founder ne We shabd ke liye $6 million liye. Phir Ravi Kapoor resign.", "empty office door"),
        beat("fall", "2019 → 2023", SAY, "Atlas Capital ne $11 billion ka write off likha. Valuation lagbhag zero.", "empty desks office"),
        beat("lesson", "Nov 2023", SAY, "Phir 2023 mein bankruptcy. Hype profit se tez badhta hai. Kya yeh sirf hype thi?", "closed office"),
    ],
}


def v(type_, at="", **props):
    return {"type": type_, "at_word": at, "props": props}


DIRECTOR = {"beats": [
    {"id": "b1", "visuals": [v("hookStat", value="$47B", label="VALUATION · 2019")], "shots": ["coworking office interior", "people working laptops"]},
    {"id": "b2", "visuals": [v("flow", "Orbit Desk", kicker="THE MODEL", items=[{"label": "Landlord", "display": "rent leta hai"}, {"label": "Orbit Desk", "display": "rent + 40% markup"}, {"label": "Member", "display": "ek desk, ek bill"}]),
                             v("dotField", "Nau", kicker="BY 2019", value=800, suffix="", label="buildings")], "shots": ["city buildings aerial"], "lowerThird": {"name": "Orbit Desk", "role": "coworking · New York"}},
    {"id": "b3", "visuals": [v("moneyStack", "Atlas Capital", kicker="ONE INVESTOR", prefix="$", value=4.4, suffix="B", label="the bet that made it famous")], "shots": ["bank investment meeting"], "transition": "wipe"},
    {"id": "b4", "visuals": [v("lineChart", "August", kicker="VALUATION", items=[{"label": "2014", "value": 1, "display": "$1B"}, {"label": "2016", "value": 16, "display": "$16B"}, {"label": "2017", "value": 20, "display": "$20B"}, {"label": "2019", "value": 47, "display": "$47B"}])], "shots": ["stock exchange floor"]},
    {"id": "b5", "visuals": [v("compare", "Phir", kicker="FILED, THEN PULLED", items=[{"label": "AUG 2019", "display": "S-1 filed"}, {"label": "6 HAFTE BAAD", "display": "IPO pulled"}]),
                             v("lossCard", "Prospectus", kicker="INSIDE THE FILING", title="NET LOSS", value="-$1.6B")], "shots": ["office building night"], "transition": "wipe"},
    {"id": "b6", "visuals": [v("bigWord", "Founder", kicker="THE WORD THAT PAID", word="We", tag="$6,000,000", tagLabel="ONE WORD"),
                             v("nameCard", "Ravi", kicker="THE FOUNDER", tag="RESIGNATION", name="Ravi Kapoor", role="Founder & CEO · 2019", strike="yes")], "shots": ["empty office door"]},
    {"id": "b7", "visuals": [v("collapse", "Atlas Capital", kicker="THE WRITE-OFF", to="≈ $0", ratio=0.02, label="$11 billion written off", **{"from": "$47B"})], "shots": ["empty desks office"]},
    {"id": "b8", "visuals": [v("stamp", "", text="Chapter 11", sub="Nov 6 · 2023"), v("counter", "Hype", value=999, label="made up")], "shots": ["closed office"]},
]}
