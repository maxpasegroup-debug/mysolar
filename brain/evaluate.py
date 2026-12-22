"""Separate, labeled regression queries. These never enter the fitting step."""
from collections import Counter
from pathlib import Path
from .dialogue import Turn, choose_topic
from .model import VERSION, EXAMPLES, SolarModel


def evaluate(model, suite="qa-checks.tsv"):
    trained = {text.casefold() for _, text in EXAMPLES}
    counts, errors = Counter(), []
    seen = set()
    for line in Path(__file__).with_name("data").joinpath(suite).read_text(encoding="utf8").splitlines():
        expected, question = line.split("\t")
        if question.casefold() in trained | seen:
            raise ValueError("Evaluation item duplicated: " + question)
        seen.add(question.casefold())
        actual = choose_topic(model, Turn(model=VERSION, mode="company", prompt=question))
        if actual != expected:
            errors.append((expected, actual, question))
        counts["total"] += 1
        counts["correct"] += actual == expected
        counts["false_accept"] += expected == "outside" and actual != "outside"
        counts["accepted"] += actual != "outside"
        counts["relevant_correct"] += actual == expected != "outside"
    return counts, errors


if __name__ == "__main__":
    model = SolarModel.load()
    passed = True
    for suite in ("qa-checks.tsv", "fresh-checks.tsv", "solar-long.tsv"):
        scores, errors = evaluate(model, suite)
        print(suite)
        for expected, actual, question in errors:
            print(f"{expected} -> {actual}   {question}")
        print(f"Correct topics including abstentions: {scores['correct']}/{scores['total']}")
        print(f"Correct among answered: {scores['relevant_correct']}/{scores['accepted']}")
        print(f"Out-of-scope questions answered: {scores['false_accept']}")
        if scores["false_accept"] or scores["correct"] < 0.9 * scores["total"]:
            passed = False
    raise SystemExit(0 if passed else 1)
