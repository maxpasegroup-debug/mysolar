"""Fit a supervised readout on frozen Qwen features from public questions only."""
import argparse
from collections import Counter

import numpy as np

from .adapter import topic_prompt
from .knowledge import (ARTIFACT, DATA, LABELS, REVISION, SolarKnowledge, examples, normalize)
from .train_adapter import atomic_save, encode


def fit(states, labels):
    center = states.mean(axis=0)
    x = normalize(states - center)
    targets = np.eye(len(LABELS), dtype=np.float32)[[LABELS.index(k) for k in labels]]
    # Diverse unrelated questions share one label. Reduce the influence
    # of that overrepresented class without losing its negative examples.
    frequencies = targets.sum(axis=0)
    scale = np.minimum(1, (np.median(frequencies) / frequencies) ** .25)
    weights = (targets @ scale)[:, None]
    x, targets = x * weights, targets * weights
    # Dual ridge regression. The solve scales with example count, not model width.
    gram = x @ x.T
    gram.flat[::len(x)+1] += .18
    weights = x.T @ np.linalg.solve(gram, targets)
    return SolarKnowledge(center, weights)


def checks():
    rows = [line.split("\t") for line in
            (DATA / "solar-library-validation.tsv").read_text(encoding="utf8").splitlines()]
    rows.extend([["origins", "Who is the father of solar?"], ["origins", "Who is father of solar"]])
    prompts = {topic_prompt(q) for _, q in examples()}
    if any(k not in LABELS or topic_prompt(q) in prompts for k, q in rows):
        raise ValueError("Unknown topic or evaluation data overlaps training")
    return rows


def evaluate(model, rows, states, verbose=False):
    counts = Counter()
    for (expected, question), scores in zip(rows, model.scores(states), strict=True):
        guess, best, *stats = model.rank(question, scores)
        if expected == "origins" and guess != expected:
            raise SystemExit("Solar history check failed, retaining previous model")
        if expected == "-":
            outcome = "correctly deferred" if guess == "-" else "false match"
        else:
            outcome = "correct" if expected == guess else "deferred" if guess == "-" else "wrong"
        counts[outcome] += 1
        if verbose and expected != guess:
            print(expected, guess, best, " ".join(f"{v:.2f}" for v in stats), question)
    print("Evaluation:", dict(counts))
    return counts


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--evaluate-only", action="store_true")
    parser.add_argument("--threads", type=int, default=5)
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    train = [] if args.evaluate_only else list(examples())
    test = checks()
    if len(set(LABELS)) != len(LABELS):
        raise ValueError("Duplicate solar article ID")
    states = encode([q for _, q in train + test], args.threads)
    if train:
        model = fit(states[:len(train)], [k for k, _ in train])
        print(f"Fit {len(train)} examples for {len(LABELS)-1} articles and abstention")
    else:
        model = SolarKnowledge.load()
    counts = evaluate(model, test, states[len(train):], args.verbose)
    if counts["correct"] < .9 * (len(LABELS)-1) or counts["false match"] or counts["wrong"]:
        raise SystemExit("Quality check failed, retaining previous model")
    if train:
        atomic_save(ARTIFACT, revision=REVISION, labels=LABELS, center=model.center, weights=model.weights)
        SolarKnowledge.load()


if __name__ == "__main__":
    main()
