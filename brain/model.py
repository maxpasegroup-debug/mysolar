"""A small supervised text classifier trained only on the MY SOLAR examples."""
import hashlib
import json
import os
import re
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path

import numpy as np

from .experts import ATTENTION_LIMIT, GROUP_ID, SolarExperts
from .skills import SKILLS
from .vocabulary import concept

VERSION = "ummukulsu-solar-v1"
ARTIFACT = Path(__file__).resolve().parent / "model.npz"
LABELS = tuple(SKILLS)
EXAMPLES = [(topic, text) for topic, skill in SKILLS.items() for text in skill.examples.split("|")]
for line in Path(__file__).with_name("data").joinpath("support.tsv").read_text(encoding="utf8").splitlines():
    label, samples = line.split("\t")
    if label not in SKILLS or not all(samples.split("|")):
        raise ValueError("Unknown topic or empty training example")
    EXAMPLES.extend((label, sample) for sample in samples.split("|"))
EXAMPLES = list(dict.fromkeys(EXAMPLES))
fingerprint = hashlib.sha256(json.dumps([VERSION, EXAMPLES], ensure_ascii=False).encode())
for filename in ("model.py", "vocabulary.py", "experts.py"):
    fingerprint.update(Path(__file__).with_name(filename).read_bytes())
SOURCE = fingerprint.hexdigest()
STOP = set("what is a an the to me how do does in of are our my i can you it for with and or please tell about show ummu ummukulsu ummukulusu ഒരു ആണ് എത്ര എന്താണ്".split())


def tokens(text):
    text = re.sub(r"\bhow (?:are|r) u\b", "how are you", text, flags=re.I)
    text = re.sub(r"\bmy solar\b", "mysolar", text, flags=re.I)
    words = re.findall(r"[a-z0-9]+|[\u0d00-\u0d7f]+", unicodedata.normalize("NFC", text).casefold())
    return [word for word in words if word not in STOP] or words


def features(text):
    words = tokens(text)
    result = {}
    for word in words:
        result["w:" + word] = 2.8
        if group := concept(word):
            result["concept:" + group] = 3.5 if group in {"solar", "company", "install", "panels", "orders", "clients", "quotes", "maintenance"} else 7.0
        padded = "^" + word + "$"
        for n in (3, 4):
            for i in range(len(padded) - n + 1):
                result["c:" + padded[i:i + n]] = 1.0
    for first, second in zip(words, words[1:]):
        result["b:" + first + " " + second] = 2.0
    return result


def vectorize(row, vocab, idf):
    vector = np.zeros(len(vocab), dtype=np.float32)
    for key, scale in row.items():
        if key in vocab:
            vector[vocab[key]] = scale
    vector *= idf
    return vector / max(float(np.linalg.norm(vector)), 1e-8)


class SolarModel:
    def __init__(self, vocab, idf, weights, experts):
        self.experts = experts
        self.vocab, self.idf, self.weights = vocab, idf, weights

    @classmethod
    def train(cls, examples=EXAMPLES):
        rows = [features(text) for _, text in examples]
        counts = Counter(key for row in rows for key in row)
        vocab = {key: i for i, key in enumerate(sorted(counts))}
        idf = np.array([1 + np.log((1 + len(rows)) / (1 + counts[key])) for key in vocab], dtype=np.float32)
        x = np.stack([vectorize(row, vocab, idf) for row in rows])
        y = np.eye(len(LABELS), dtype=np.float32)[[LABELS.index(label) for label, _ in examples]]
        gram = x @ x.T + 0.20 * np.eye(len(rows), dtype=np.float32)
        return cls(vocab, idf, x.T @ np.linalg.solve(gram, y), SolarExperts.train(examples, tokens))

    def classify(self, text):
        long = len(text) > ATTENTION_LIMIT
        if long:
            name, best, gap = self.experts.predict(tokens(text))
            if name in GROUP_ID and best >= 0.48 and gap >= 0.19:
                scores = np.zeros(len(LABELS), dtype=np.float32)
                scores[LABELS.index(name)] = best
                return name, scores, gap, 0.
            # Preserve the linear classifier for non-solar workspace intents.
        row = features(text)
        x = vectorize(row, self.vocab, self.idf)
        scores = x @ self.weights
        index = int(scores.argmax())
        best = float(scores[index])
        gap = best - float(np.partition(scores, -2)[-2])
        known = sum(key in self.vocab for key in row)
        coverage = known / max(1, len(row))
        topic = "outside" if best < 0.40 or gap < 0.18 or coverage < 0.38 else LABELS[index]
        if long:
            return (topic if topic not in GROUP_ID else "outside"), scores, gap, coverage
        if coverage >= 0.38 and (topic == "outside" or (topic in GROUP_ID and gap < 0.4)):
            name, value, separation = self.experts.predict(tokens(text))
            if name in GROUP_ID and value >= 0.48 and separation >= 0.19:
                # Keep reranking available when the lexical result was weak.
                boost = min(0.32 * value, max(0., 0.74 - float(scores[LABELS.index(name)])))
                scores[LABELS.index(name)] += boost
                if scores.argmax() == LABELS.index(name):
                    topic = name
                gap = float(scores.max() - np.partition(scores, -2)[-2])
        return topic, scores, gap, coverage

    def predict(self, text):
        return self.classify(text)[0]

    def save(self, target=ARTIFACT):
        with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as handle:
            np.savez_compressed(handle, source=SOURCE, vocab=list(self.vocab), idf=self.idf, weights=self.weights, **self.experts.arrays())
        os.replace(handle.name, target)

    @classmethod
    def load(cls, target=ARTIFACT):
        if not target.exists():
            return cls.train()
        with np.load(target, allow_pickle=False) as data:
            if str(data["source"]) != SOURCE:
                raise ValueError("Training set changed. Run python3 -m brain.model before starting.")
            return cls({word: i for i, word in enumerate(data["vocab"].tolist())}, data["idf"], data["weights"],
                       SolarExperts.from_arrays(data))


if __name__ == "__main__":
    model = SolarModel.train()
    model.save()
    print(f"{VERSION}: {len(EXAMPLES)} examples, {len(LABELS)} classes, {len(model.vocab)} features")
