"""Measure classifier generalization on grouped folds, without writing weights."""
from collections import Counter
from random import Random
from time import perf_counter

import numpy as np

from .dialogue import Turn, choose_topic
from .model import VERSION, EXAMPLES, SolarModel, tokens


def benchmark():
    # Near-identical questions with the same normalized words stay together.
    groups = {}
    for topic, question in EXAMPLES:
        groups.setdefault(tuple(tokens(question)), []).append((topic, question))
    shuffled = list(groups.values())
    Random(496).shuffle(shuffled)
    folds = [[pair for group in shuffled[i::5] for pair in group] for i in range(5)]
    totals = Counter()
    times = []
    for omit, test in enumerate(folds):
        training = [pair for i, fold in enumerate(folds) if i != omit for pair in fold]
        model = SolarModel.train(training)
        for expected, question in test:
            start = perf_counter()
            predicted = choose_topic(model, Turn(model=VERSION, prompt=question, mode="company"))
            times.append(1000 * (perf_counter() - start))
            totals["total"] += 1
            totals["correct"] += predicted == expected
            totals["offered"] += predicted != "outside"
            totals["correct_topic"] += predicted == expected != "outside"
            totals["supported"] += expected != "outside"
            totals["false_accept"] += expected == "outside" and predicted != "outside"
    print(f"Grouped five-fold topic routing check on {totals['total']} examples")
    for name, key in [("Precision on answered questions", "offered"), ("Recall on supported questions", "supported")]:
        rate = totals["correct_topic"] / max(1, totals[key])
        print(f"{name}: {totals['correct_topic']}/{totals[key]} ({rate:.1%})")
    accepted = totals["offered"] - totals["false_accept"]
    print(f"Supported questions answered: {accepted}/{totals['supported']} ({accepted / totals['supported']:.1%})")
    print(f"Off-topic false accepts: {totals['false_accept']}/{totals['total'] - totals['supported']}")
    print(f"Routing only, p95: {np.percentile(times, 95):.2f} ms")


if __name__ == "__main__":
    benchmark()
