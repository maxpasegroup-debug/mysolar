"""Paired evaluation on authored examples. Test texts never enter optimizer updates."""
from collections import Counter
from pathlib import Path
from random import Random

import numpy as np

from .adapter import PUBLIC, needs_adapter, combine
from .dialogue import Turn, choose_topic, context
from .model import EXAMPLES, LABELS, VERSION, SolarModel, tokens


def record(count, expected, actual):
    count["all"] += 1
    count["correct"] += expected == actual
    count["answered"] += actual != "outside"
    count["right"] += expected == actual != "outside"
    count["negative"] += expected == "outside"
    count["false"] += expected == "outside" and actual != "outside"
    if expected in PUBLIC:
        count["solar"] += 1
        count["solar_answers"] += actual != "outside"
        count["solar_right"] += expected == actual


def report(name, c):
    rate = c["right"] / max(1, c["answered"])
    solar_rate = c["solar_right"] / max(1, c["solar_answers"])
    print(f"{name}: correct decisions {c['correct']}/{c['all']}, "
          f"answered precision {c['right']}/{c['answered']} ({rate:.1%}), "
          f"off-topic accepts {c['false']}/{c['negative']}, "
          f"solar precision {c['solar_right']}/{c['solar_answers']} ({solar_rate:.1%}) "
          f"out of {c['solar']} solar questions", flush=True)


def paired(model, scores, samples, counts):
    for logits, (expected, text) in zip(scores, samples, strict=True):
        turn = Turn(model=VERSION, mode="company", prompt=text)

        def rerank(q, topic, lexical, gap, coverage):
            if not needs_adapter(q, topic, lexical, gap, coverage):
                return topic
            return combine(topic, lexical, logits)

        record(counts[0], expected, choose_topic(model, turn))
        record(counts[1], expected, choose_topic(model, turn, rerank))


def compare(h, labels, base, fit):
    groups = {}
    for i, (_, q) in enumerate(EXAMPLES):
        groups.setdefault(tuple(tokens(q)), []).append(i)
    groups = list(groups.values())
    Random(496).shuffle(groups)
    counts = [Counter(), Counter()]
    for fold in range(5):
        test = [i for group in groups[fold::5] for i in group]
        train = np.delete(np.arange(len(h)), test)
        model = SolarModel.train([EXAMPLES[i] for i in train])
        tuned = fit(h[train], labels[train], base)
        paired(model, tuned.scores(h[test]), [EXAMPLES[i] for i in test], counts)
        print("Completed fold", fold + 1, flush=True)
    report("Grouped fast", counts[0])
    report("Grouped adapted", counts[1])


def regression(model, adapter, encode, threads):
    seen = {q.casefold() for _, q in EXAMPLES}
    samples = []
    for filename in ("qa-checks.tsv", "fresh-checks.tsv", "solar-checks.tsv", "solar-validation.tsv"):
        data = []
        for row in Path(__file__).with_name("data").joinpath(filename).read_text(encoding="utf8").splitlines():
            expected, q = row.split("\t")
            if q.casefold() in seen or expected not in LABELS:
                raise ValueError("Invalid or overlapping evaluation example")
            data.append((expected, q))
            seen.add(q.casefold())
        samples.append((filename, data))
    questions = [context(Turn(model=VERSION, mode="company", prompt=q))[0] for _, group in samples for _, q in group]
    all_scores = adapter.scores(encode(questions, threads))
    for name, group in samples:
        counts = [Counter(), Counter()]
        paired(model, all_scores[:len(group)], group, counts)
        all_scores = all_scores[len(group):]
        report(name+" fast", counts[0])
        report(name+" adapted", counts[1])
