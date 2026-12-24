"""Select a reviewed public solar article. Inference cannot generate claims or URLs."""
from collections import Counter
from hashlib import sha256
import json
import math
from pathlib import Path
import re
from typing import Literal
from zipfile import BadZipFile

import numpy as np
from pydantic import Field

from .adapter import FORMAT, WIDTH, last_states, topic_prompt
from .dialogue import Strict
from .model import VERSION

DATA = Path(__file__).with_name("data")
LIBRARY = DATA / "solar-library.json"
OUTSIDE = DATA / "solar-library-outside.txt"
ARTIFACT = Path(__file__).with_name("solar-knowledge.npz")
DIGEST = sha256(LIBRARY.read_bytes()).hexdigest()
REVISION = FORMAT + "/library-ridge-2/" + DIGEST + sha256(OUTSIDE.read_bytes()).hexdigest()
ARTICLES = json.loads(LIBRARY.read_bytes())["articles"]
LABELS = ("-", *(row["id"] for row in ARTICLES))
HISTORICAL = {row["id"] for row in ARTICLES if row["section"] == "History"}


class SolarQuestion(Strict):
    model: Literal[VERSION]
    mode: Literal["solar_knowledge"]
    question: str = Field(min_length=2, max_length=220)


def examples():
    for row in ARTICLES:
        unique = {topic_prompt(q): q for q in (row["title"], *row["questions"])}
        for text in unique.values():
            yield row["id"], text
    for text in OUTSIDE.read_text(encoding="utf8").splitlines():
        yield "-", text


def normalize(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-7)


# Inverse document frequency gives shared words such as "solar" little
# influence while preserving distinctions like kW vs kWh and DC vs AC.
FILLER = frozenset("""a an and are about as at be by can could did do does for from give
have how i in into is it its me my of on or please should tell that the their this
to was were what when where which who why will with would you your explain mean means
meaning define work works difference between versus vs compared compare""".split())

# Time-sensitive and operational requests need a different source of truth.
VOLATILE = re.compile(
    r"\b(?:latest|recent|news|live|today|now|currently|rebates?|subsid(?:y|ies)|tariffs?|"
    r"prices?|rates?|available|eligible|apply|deadlines?|tomorrow|stocks?|cheapest|"
    r"current (?:market|rules?|prices?|schemes?|capacity|status|offer|policy|global|incentives?))\b", re.I)


def terms(text):
    def singular(word):
        if word.endswith("ies") and len(word) > 4:
            return word[:-3] + "y"
        if word.endswith("s") and not word.endswith(("ss", "us")) and len(word) > 4:
            return word[:-1]
        return word
    return {singular(w) for w in re.findall(r"[^\W_]+", text.casefold())
            if w not in FILLER and len(w) > 1}


def applies(text, row):
    """Do not project one country, project or historical year onto another."""
    if any(year not in row["body"] for year in re.findall(r"\b(?:1[6-9]|20)\d\d\b", text)):
        return False
    if row["id"] in HISTORICAL:
        if not re.search(r"\b(?:solar|sun\w*|photovoltaic\w*|pv|becquerel|fritts|bell labs|"
                         r"vanguard|selenium|silicon|chapin|light|fusion)\b|സോളാ|സൗര|सौर|सोलर", text, re.I):
            return False
        if re.search(r"\bin\s+(?:the\s+)?(?!solar\b|photovoltaic\w*\b|pv\b|"
                     r"orbit\b|sunlight\b|electricity\b|space\b|history\b|world\b|which\b|what\b|"
                     r"\d|silicon\b|light\b|a\b|the\b)\w+", text, re.I):
            return False
        if re.search(r"\b(?:parents?|children|family|relatives?|sisters?|brothers?|sons?|wife|"
                     r"spouse|daughters?|astronomy|planet\w*|wind|thermal|heater|eclipse|cook\w*|"
                     r"plant|farm|solar system|india\w*|kerala)\b", text, re.I):
            return False
    return True


class SolarKnowledge:
    def __init__(self, center, weights):
        for values, shape in ((center, (WIDTH,)), (weights, (WIDTH, len(LABELS)))):
            if values.shape != shape or values.dtype != np.float32 or not np.isfinite(values).all():
                raise ValueError("Invalid knowledge weights")
        self.center, self.weights = center, weights
        self.documents = [[] for _ in LABELS]
        for label, text in examples():
            self.documents[LABELS.index(label)].append(terms(text))
        self.vocabulary = [set.union(*rows) for rows in self.documents]
        count = Counter(t for words in self.vocabulary for t in words)
        self.idf = {w: math.log((len(LABELS) + 1) / n) for w, n in count.items()}

    @classmethod
    def load(cls, path=ARTIFACT):
        if path.stat().st_size > 4 * 1024 * 1024:
            raise ValueError("Knowledge file too large")
        with np.load(path, allow_pickle=False) as archive:
            if str(archive["revision"]) != REVISION or tuple(archive["labels"]) != LABELS:
                raise ValueError("Solar knowledge requires retraining")
            return cls(archive["center"], archive["weights"])

    @classmethod
    def optional(cls):
        try:
            return cls.load()
        except (OSError, ValueError, KeyError, BadZipFile, EOFError):
            return None

    def scores(self, states):
        return normalize(states - self.center) @ self.weights

    def rank(self, text, scores):
        words = terms(text)
        def mass(tokens):
            return sum(self.idf.get(t, 3.) for t in sorted(tokens))
        size = mass(words)
        overlap = np.zeros(len(LABELS))
        lex = np.zeros_like(overlap)
        if size:
            for i, docs in enumerate(self.documents):
                shared = words & self.vocabulary[i]
                if shared:
                    overlap[i] = mass(shared) / size
                    lex[i] = max(2 * mass(d & words) / (size + mass(d)) for d in docs)
        combined = scores + .26 * lex + .12 * overlap
        first, second = np.argsort(combined)[-2:][::-1]
        gap = combined[first] - combined[second]
        # Specific terms can resolve a close semantic match. Conversely a
        # strong model margin can recover a paraphrase with little overlap.
        accepted = (first > 0 and not VOLATILE.search(text)
                    and ((scores[first] >= .14 and gap >= .055 and lex[first] >= .27)
                         or (scores[first] >= .32 and gap >= .12 and overlap[first] >= .11)
                         or (scores[first] >= .08 and gap >= .035 and lex[first] >= .65)))
        if accepted and not applies(text, ARTICLES[first-1]):
            accepted = False
        return LABELS[first] if accepted else "-", LABELS[first], scores[first], gap, overlap[first], lex[first]

    def select(self, llm, text):
        h = last_states(llm, [topic_prompt(text)])[0]
        label = self.rank(text, self.scores(h))[0]
        return {"article": label, "digest": DIGEST}


def lookup(writer, request):
    if writer.knowledge is None:
        return {"unavailable": True}
    return writer.knowledge.select(writer.llm, request.question)
