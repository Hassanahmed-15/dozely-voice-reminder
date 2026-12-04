"""Train the intent model: what does the user want? (our own model, trained from scratch)

Input is typed or recognized text in English, Roman Urdu or Urdu script. Output is one of
INTENTS. Features are hashed character n-grams, so spelling variants of Roman Urdu
("baje", "bjy", "bajay") still look alike. The classifier is softmax regression.

Evaluation is on held-out *templates*: every fourth sentence pattern is never seen in
training, so the score measures new phrasings, not memorized ones.

Writes web/intent.json, which the browser uses (web/js/brain.js has the same features).

    python src/train_intent.py
"""
import base64
import json
import random
import re
import sys
from collections import Counter
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from generate_commands import DRUGS, HELD_OUT_DRUGS

ROOT = Path(__file__).resolve().parent.parent
BUCKETS = 4096
INTENTS = ["add_reminder", "delete_reminder", "snooze", "mark_taken", "list_today", "next_dose",
           "greeting", "help", "thanks", "question"]

TIMES_EN = ["at 9 pm", "at 8 am", "at 9:30 pm", "at nine pm", "at 7 in the morning", "at 10 at night", "at half past eight",
            "at quarter to ten", "every day at 2 pm", "at noon", "tonight at 11", "tomorrow morning at 6"]
TIMES_RU = ["raat 10 baje", "subah aath baje", "dopahar do baje", "shaam saade chhe baje", "raat sawa gyarah baje",
            "subah paune aath baje", "9 baje", "raat 9 bjy", "subha 7 bajay", "dopehar 1 baje", "sham 5 bje", "raat ko 10 baje"]
TIMES_UR = ["رات دس بجے", "صبح آٹھ بجے", "دوپہر دو بجے", "شام ساڑھے چھ بجے", "رات نو بجے", "صبح سات بجے"]

T = {
    "add_reminder": {
        "en": ["remind me to take {tab} {time}", "set a reminder for {tab} {time}", "i need to take {tab} {time}",
               "add {tab} {time}", "{tab} {time}", "please remind me about my {tab} {time}", "schedule {tab} {time} daily",
               "set an alarm for {tab} {time}", "can you remind me to take my {tab} tablet {time}", "new reminder {tab} {time}",
               "i have to take {tab} {time} every day", "wake me up {time} for {tab}"],
        "ru": ["{tab} {time} yaad dilana", "mujhe {time} {tab} yaad dila dena", "{time} {tab} lena hai", "{tab} ka reminder {time} laga do",
               "{time} mujhe {tab} khani hai", "{tab} {time} ka alarm laga do", "roz {time} {tab} yaad karwana", "{tab} {time}",
               "meri {tab} ki goli {time} hai", "{time} {tab} leni hai yaad rakhna", "{tab} {time} pe reminder set kar do",
               "{time} wali dawai {tab} add kar do"],
        "ur": ["{tab} {time} یاد دلانا", "مجھے {time} {tab} یاد دلا دینا", "{time} {tab} لینی ہے", "{tab} کا الارم {time} لگا دو",
               "روزانہ {time} {tab} کی گولی", "{time} مجھے {tab} کھانی ہے"],
    },
    "delete_reminder": {
        "en": ["delete the {tab} reminder", "remove {tab}", "cancel my {tab} alarm", "stop reminding me about {tab}",
               "i don't take {tab} anymore", "delete all reminders", "remove the reminder {time}", "get rid of the {tab} reminder",
               "cancel the alarm for {tab}", "turn off {tab} reminder"],
        "ru": ["{tab} ka reminder hata do", "{tab} delete kar do", "{tab} ka alarm band kar do", "ab {tab} nahi leni",
               "{tab} wala reminder khatam kar do", "saare reminder hata do", "{tab} mat yaad dilana ab", "{tab} ko list se nikal do",
               "{time} wala alarm cancel karo", "{tab} ka reminder delete karo"],
        "ur": ["{tab} کا ریمائنڈر ہٹا دو", "{tab} کا الارم بند کر دو", "اب {tab} نہیں لینی", "سارے ریمائنڈر ختم کر دو"],
    },
    "snooze": {
        "en": ["snooze", "snooze for ten minutes", "remind me again in 5 minutes", "later", "not now", "give me ten more minutes",
               "snooze it", "remind me in half an hour", "wait a bit", "ask me again later"],
        "ru": ["thori der baad yaad dilana", "10 minute baad", "abhi nahi", "baad mein yaad dilana", "paanch minute ruko",
               "snooze kar do", "thora ruk jao", "aadhe ghante baad batana", "baad me", "das minute baad phir se bolna"],
        "ur": ["تھوڑی دیر بعد یاد دلانا", "دس منٹ بعد", "ابھی نہیں", "بعد میں یاد دلانا"],
    },
    "mark_taken": {
        "en": ["i took it", "i have taken my {tab}", "done", "taken", "i just took my medicine", "i took the {tab} tablet",
               "already took it", "mark {tab} as taken", "i had my pill", "finished my dose"],
        "ru": ["maine le li", "maine {tab} kha li", "le li hai", "kha li", "dawai le li", "goli kha li hai", "ho gaya le li",
               "maine apni dawai le li", "{tab} le li maine", "khali hai maine"],
        "ur": ["میں نے لے لی", "میں نے {tab} کھا لی", "دوائی لے لی", "گولی کھا لی ہے"],
    },
    "list_today": {
        "en": ["what are my medicines today", "show my reminders", "list my tablets", "what do i have today", "which pills today",
               "show schedule", "what medicines do i take", "read my reminders", "how many tablets today", "what's on my list"],
        "ru": ["aaj kaunsi dawai leni hai", "meri saari dawaiyan batao", "aaj ki list batao", "mere reminders dikhao",
               "aaj kitni goliyan hain", "kaunsi dawaiyan baqi hain", "sab reminder batao", "meri dawai ki list",
               "aaj kya kya lena hai", "meri goliyan kaunsi hain"],
        "ur": ["آج کون سی دوائی لینی ہے", "میری ساری دوائیاں بتاؤ", "آج کی لسٹ بتاؤ", "میرے ریمائنڈر دکھاؤ"],
    },
    "next_dose": {
        "en": ["when is my next dose", "what's next", "when do i take {tab} next", "next medicine", "when is my next tablet",
               "how long until my next pill", "what time is my next medicine", "next reminder"],
        "ru": ["agli dawai kab hai", "agli goli kab leni hai", "{tab} kab leni hai", "next dawai kab hai", "ab kaunsi dawai hai",
               "agla reminder kab hai", "kitni der baad dawai hai", "agli khurak kab hai"],
        "ur": ["اگلی دوائی کب ہے", "اگلی گولی کب لینی ہے", "{tab} کب لینی ہے"],
    },
    "greeting": {
        "en": ["hi", "hello", "hey there", "good morning", "good evening", "hey dozely", "hello how are you", "hi there"],
        "ru": ["salam", "assalam o alaikum", "aoa", "kya haal hai", "kaise ho", "salaam dozely", "adaab", "hello ji"],
        "ur": ["السلام علیکم", "کیا حال ہے", "آداب", "سلام"],
    },
    "help": {
        "en": ["what can you do", "help", "how do i use this", "how does this work", "what are your features", "help me please",
               "what should i say", "show me how"],
        "ru": ["tum kya kar sakte ho", "madad karo", "ye kaise kaam karta hai", "mujhe samajh nahi aa raha", "kaise use karun",
               "kya bolun", "help chahiye", "madad chahiye"],
        "ur": ["تم کیا کر سکتے ہو", "مدد کرو", "یہ کیسے کام کرتا ہے", "مدد چاہیے"],
    },
    "thanks": {
        "en": ["thank you", "thanks", "thanks a lot", "great thanks", "ok thank you", "perfect", "nice", "awesome"],
        "ru": ["shukriya", "bohat shukriya", "thank you ji", "jazakallah", "shukria", "acha theek hai", "zabardast", "meherbani"],
        "ur": ["شکریہ", "بہت شکریہ", "جزاک اللہ", "مہربانی"],
    },
    "question": {
        "en": ["can i take {tab} with tea", "is {tab} safe for children", "what is {tab} used for", "i have a headache",
               "what are the side effects of {tab}", "can i take {tab} on an empty stomach", "i feel dizzy", "i have a fever what should i do",
               "is it ok to skip a dose", "can i take {tab} and brufen together", "what happens if i miss my medicine", "i forgot my dose yesterday"],
        "ru": ["{tab} khane ke baad leni hai ya pehle", "mujhe sar dard hai", "{tab} ke side effects kya hain", "bukhar hai kya karun",
               "kya {tab} chai ke saath le sakta hun", "{tab} kis cheez ki dawai hai", "chakkar aa rahe hain", "dawai bhool gaya kya karun",
               "kya do goliyan ek saath le sakta hun", "pait mein dard hai", "{tab} bachon ko de sakte hain", "khansi ki dawai batao"],
        "ur": ["مجھے سر درد ہے", "{tab} کس چیز کی دوا ہے", "بخار ہے کیا کروں", "{tab} کے سائیڈ ایفیکٹس کیا ہیں"],
    },
}


# Clear-cut words decide the intent before the model is asked (mirrored in web/js/brain.js).
RULES = [
    ("delete_reminder", r"\b(delete|remove|cancel|turn off|stop remind\w*|hata\w*|band kar\w*|khatam kar\w*|nikal\w*)\b|ہٹا|بند کر|ختم کر"),
    ("mark_taken", r"\b(le li|kha li|khali hai|took|taken|had my|kha chuka|le chuka|le chuki|kha chuki)\b|لے لی|کھا لی"),
    ("snooze", r"\b(snooze|later|not now|abhi nahi|thori der|thora ruk\w*|again in|(minute|minat|mint|ghante|ghanta) baad)\b|ابھی نہیں|تھوڑی دیر|منٹ بعد"),
]


def rule_intent(text: str):
    hits = {name for name, pat in RULES if re.search(pat, text.lower())}
    return hits.pop() if len(hits) == 1 else None


def tablets():
    return [(l, u) for l, u, _ in DRUGS + HELD_OUT_DRUGS]


def normalize(text: str, tabs) -> str:
    """Lowercase, mark tablet names as TAB and digits as 0. Mirrored in web/js/brain.js."""
    t = " " + re.sub(r"\s+", " ", text.lower()) + " "
    for latin, urdu in sorted(tabs, key=lambda x: -len(x[0])):
        t = t.replace(" " + latin.lower() + " ", " ⓣ ")
        if urdu:
            t = t.replace(" " + urdu + " ", " ⓣ ")
    t = re.sub(r"[0-9]", "0", t)
    t = re.sub(r"[.,!?،۔؟]", " ", t)
    return re.sub(r"\s+", " ", t)


def fnv(s: str) -> int:
    h = 2166136261
    for ch in s:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h


def featurize(text: str, tabs) -> np.ndarray:
    t = normalize(text, tabs)
    v = np.zeros(BUCKETS, dtype=np.float32)
    for n in (2, 3, 4):
        for i in range(len(t) - n + 1):
            v[fnv(t[i: i + n]) % BUCKETS] += 1
    for w in t.split():  # whole words too
        v[fnv("w:" + w) % BUCKETS] += 1
    v = np.log1p(v)
    return v / (np.linalg.norm(v) + 1e-8)


def expand(rng, template, tabs):
    lang = "ur" if re.search(r"[؀-ۿ]", template) else "en"
    tab = rng.choice(tabs)
    times = TIMES_UR if lang == "ur" else TIMES_EN + TIMES_RU
    s = template.replace("{tab}", tab[1] if lang == "ur" else rng.choice([tab[0], tab[0].lower()]))
    s = s.replace("{time}", rng.choice(times))
    return s


def build(rng, tabs):
    """Patterns k % 4 == 3 are for the final test, k % 4 == 2 for choosing settings."""
    train, val, test = [], [], []
    for intent, by_lang in T.items():
        for lang, templates in by_lang.items():
            for k, tpl in enumerate(templates):
                target = test if k % 4 == 3 else val if k % 4 == 2 else train
                for _ in range(12 if "{" in tpl else 3):
                    target.append((expand(rng, tpl, tabs), intent))
    return train, val, test


def train_softmax(X, y, epochs=1500, lr=4.0, l2=1e-4):
    n, d = X.shape
    k = len(INTENTS)
    W, b = np.zeros((d, k), np.float32), np.zeros(k, np.float32)
    Y = np.eye(k, dtype=np.float32)[y]
    # Weight every intent equally, however many example sentences it has.
    counts = np.bincount(y, minlength=k).astype(np.float32)
    sw = (n / (k * counts))[y][:, None]
    for _ in range(epochs):
        z = X @ W + b
        z -= z.max(1, keepdims=True)
        p = np.exp(z)
        p /= p.sum(1, keepdims=True)
        g = sw * (p - Y) / n
        W -= lr * (X.T @ g + l2 * W)
        b -= lr * g.sum(0)
    return W, b


# Written after the model and rules were finished, and scored once. Not used for any choice.
FRESH = [
    ("yaar mujhe raat ko gyarah baje panadol yaad dila dena", "add_reminder"), ("please add metformin at 8:30 am", "add_reminder"),
    ("subah nashte ke baad brufen ka alarm", "add_reminder"), ("roz shaam 7 baje vitamin d", "add_reminder"),
    ("set my insulin for 10 pm", "add_reminder"), ("کل صبح نو بجے پیناڈول یاد دلانا", "add_reminder"),
    ("augmentin har roz dopahar 1 baje", "add_reminder"), ("put a reminder for disprin tonight 9", "add_reminder"),
    ("panadol wala reminder hata dein", "delete_reminder"), ("i stopped taking metformin, remove it", "delete_reminder"),
    ("brufen ka alarm band kardo", "delete_reminder"), ("cancel everything", "delete_reminder"),
    ("insulin ab list se nikal do", "delete_reminder"), ("پیناڈول کا الارم ختم کر دو", "delete_reminder"),
    ("paanch minute baad bolna", "snooze"), ("not now please", "snooze"), ("thori der mein yaad dilana", "snooze"),
    ("remind me again in a while", "snooze"), ("abhi nahi baad mein", "snooze"),
    ("ho gaya maine kha li", "mark_taken"), ("i already took my brufen", "mark_taken"), ("dawai le li hai maine", "mark_taken"),
    ("taken it thanks", "mark_taken"), ("میں نے گولی لے لی", "mark_taken"),
    ("aaj ki dawaiyan kaunsi hain", "list_today"), ("tell me all my reminders", "list_today"), ("what's my schedule today", "list_today"),
    ("meri list sunao", "list_today"), ("which medicines are left today", "list_today"),
    ("next goli kitne baje hai", "next_dose"), ("what time is my next pill", "next_dose"), ("agli dawai kab leni hai mujhe", "next_dose"),
    ("when should i take metformin next", "next_dose"),
    ("assalam o alaikum dozely", "greeting"), ("good afternoon", "greeting"), ("hey", "greeting"), ("salam kaise ho", "greeting"),
    ("how do i add a reminder", "help"), ("ye app kya karti hai", "help"), ("what commands can i say", "help"),
    ("thanks dozely", "thanks"), ("bohat shukriya aapka", "thanks"), ("thank you so much", "thanks"),
    ("brufen khali pait le sakte hain", "question"), ("mujhe bukhar aur khansi hai", "question"),
    ("is it safe to take panadol twice", "question"), ("metformin ke side effects", "question"),
    ("what if i miss a dose of insulin", "question"), ("bachon ke liye konsi dawai theek hai", "question"),
    ("کیا میں پیناڈول چائے کے ساتھ لے سکتا ہوں", "question"),
]


def fresh_eval(W, b, tabs):
    y = np.array([INTENTS.index(i) for _, i in FRESH])
    model_only = np.array([(featurize(t, tabs) @ W + b).argmax() for t, _ in FRESH])
    hybrid = np.array([INTENTS.index(rule_intent(t)) if rule_intent(t) else m for (t, _), m in zip(FRESH, model_only)])
    print(f"\nFRESH sentences (n={len(FRESH)}, scored once): model only {np.mean(model_only == y):.1%}, model + keyword layer {np.mean(hybrid == y):.1%}")
    for (t, want), h in zip(FRESH, hybrid):
        if INTENTS[h] != want:
            print(f"   wrong: {t!r} -> {INTENTS[h]} (should be {want})")


def main():
    rng = random.Random(11)
    tabs = tablets()
    train, val, test = build(rng, tabs)
    enc = lambda rows: (np.stack([featurize(s, tabs) for s, _ in rows]), np.array([INTENTS.index(i) for _, i in rows]))
    (Xtr, ytr), (Xva, yva), (Xte, yte) = enc(train), enc(val), enc(test)
    bal = lambda pred, y: np.mean([(pred[y == i] == i).mean() for i in range(len(INTENTS))])
    best = None
    for l2 in (0.0, 1e-5, 1e-4, 1e-3, 3e-3):
        W, b = train_softmax(Xtr, ytr, l2=l2)
        score = bal((Xva @ W + b).argmax(1), yva)
        print(f"  setting l2={l2}: validation balanced accuracy {score:.1%}")
        if best is None or score > best[0]:
            best = (score, l2)
    # Final model: train + validation patterns, with the chosen setting; test patterns stay unseen.
    W, b = train_softmax(np.vstack([Xtr, Xva]), np.concatenate([ytr, yva]), l2=best[1])
    pred = (Xte @ W + b).argmax(1)
    print(f"chosen l2={best[1]}; train sentences {len(train) + len(val)}, test sentences {len(test)}")
    print(f"balanced accuracy (every intent counts equally): {bal(pred, yte):.1%}")
    print(f"accuracy on sentence patterns never seen in training: {(pred == yte).mean():.1%}")
    for i, name in enumerate(INTENTS):
        m = yte == i
        print(f"  {name:16s} {(pred[m] == i).mean():6.1%}  (n={m.sum()})")
    wrong = Counter((test[j][1], INTENTS[pred[j]]) for j in range(len(test)) if pred[j] != yte[j])
    print("most common confusions (true -> predicted):", wrong.most_common(5))

    hybrid = np.array([INTENTS.index(rule_intent(test[j][0])) if rule_intent(test[j][0]) else pred[j] for j in range(len(test))])
    print(f"with the keyword layer: balanced accuracy {bal(hybrid, yte):.1%} (old test patterns, already looked at)")
    fresh_eval(W, b, tabs)

    # int8 weights with one scale per class keep the file small for the browser.
    scale = np.abs(W).max(0) / 127 + 1e-12
    Wq = np.clip(np.round(W / scale), -127, 127).astype(np.int8)
    qpred = (Xte @ (Wq.astype(np.float32) * scale) + b).argmax(1)
    print(f"after int8 compression: {(qpred == yte).mean():.1%}")
    out = {"buckets": BUCKETS, "intents": INTENTS, "scale": scale.tolist(), "bias": b.tolist(),
           "weights_int8_b64": base64.b64encode(Wq.tobytes()).decode(), "ngrams": [2, 3, 4],
           "test_accuracy": round(float((qpred == yte).mean()), 4)}
    path = ROOT / "web" / "intent.json"
    path.write_text(json.dumps(out))
    print("wrote", path, f"{path.stat().st_size/1e3:.0f} KB")
    # A few sentences for the JavaScript parity test.
    probe = ["panadol raat 10 baje yaad dilana", "maine le li", "aaj kaunsi dawai leni hai", "snooze", "salam",
             "can i take brufen with tea", "Augmentin ka reminder hata do", "رات دس بجے بروفین یاد دلانا", "when is my next dose"]
    (ROOT / "web" / "intent_probe.json").write_text(json.dumps(
        [{"text": s, "intent": INTENTS[int(((featurize(s, tabs) @ (Wq.astype(np.float32) * scale)) + b).argmax())]} for s in probe],
        ensure_ascii=False))


if __name__ == "__main__":
    main()
