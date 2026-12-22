"""Train a small policy over typed solar operations, without any user data."""
from fractions import Fraction
from math import ceil
import numpy as np

from .solar_math import (ARTIFACT, REVISION, RULES, SHAPES, Problem, advance, features,
                         logits, search, softmax)
from .train_adapter import atomic_save

# Worked programs consist of operation IDs, with intermediate values produced
# by the rules. The separate expected() function computes the answer key.
EXERCISES = (
    ("kw", "panels watts", (0, 1)),
    ("kw", "kwh sun days loss", (4, 5, 6, 8)),
    ("panels", "watts kw", (2, 3)),
    ("panels", "watts kwh sun days loss", (4, 5, 6, 8, 2, 3)),
    ("kwh", "kw sun days loss", (5, 4, 9, 10)),
    ("kwh", "panels watts sun days loss", (0, 1, 5, 4, 9, 10)),
    ("yield", "kw kwh", (13,)),
    ("yield", "panels watts kwh", (0, 1, 13)),
    ("perWatt", "price kw", (2, 14)),
    ("perWatt", "price panels watts", (0, 14)),
    ("difference", "price other", (15,)),
)


def expected(problem):
    x = problem.values()
    if problem.goal == "difference":
        return abs(x["price"] - x["other"])
    power = x.get("kw")
    if "panels" in x:
        power = x["panels"] * x["watts"] / 1000
    if "sun" in x:
        scale = x["sun"] * (100 - x["loss"]) * x["days"]
        if problem.goal == "kwh":
            return power * scale / 100
        power = 100 * x["kwh"] / scale
    if problem.goal == "panels":
        return Fraction(ceil(1000 * power / x["watts"]))
    if problem.goal == "yield":
        return x["kwh"] / power
    if problem.goal == "perWatt":
        return x["price"] / (1000 * power)
    return power


def exercises(seed, repeats):
    rng = np.random.default_rng(seed)
    for _ in range(repeats):
        for goal, names, path in EXERCISES:
            fields = dict(panels=rng.integers(1, 200), watts=rng.integers(100, 751),
                          kw=rng.integers(1, 9999) / 100, kwh=rng.integers(1, 50000) / 10,
                          sun=rng.integers(1, 85) / 10, days=rng.integers(1, 367),
                          loss=rng.integers(0, 400) / 10, price=rng.integers(1000, 999999),
                          other=rng.integers(1000, 999999))
            task = Problem(goal=goal, inputs={k: str(fields[k]) for k in names.split()})
            yield task, path, expected(task)


def supervised_rows(data):
    x, y = [], []
    for task, route, answer in data:
        state = task.values()
        for action in route:
            x.append(features(state, task.goal))
            y.append(action)
            state = advance(state, action)
        if state.get(task.goal) != answer:
            raise ValueError("Incorrect example")
    return np.stack(x), np.eye(len(RULES))[y]


def backward(weights, x, dz):
    a, b, c, _ = weights
    h = np.tanh(x @ a + b)
    dh = (dz @ c.T) * (1 - h*h)
    return x.T @ dh, dh.sum(0), h.T @ dz, dz.sum(0)


class AdamW:
    def __init__(self, weights):
        self.step = 0
        self.weights = weights
        self.m = [np.zeros_like(w) for w in weights]
        self.v = [np.zeros_like(w) for w in weights]

    def update(self, gradients, rate):
        self.step += 1
        for i, (w, g) in enumerate(zip(self.weights, gradients, strict=True)):
            self.m[i] = .9 * self.m[i] + .1 * g
            self.v[i] = .999 * self.v[i] + .001 * g*g
            if w.ndim == 2:
                w *= 1 - rate * .01
            w -= rate * (self.m[i] / (1 - .9**self.step)) / (np.sqrt(self.v[i] / (1 - .999**self.step)) + 1e-8)


def play(task, answer, weights, rng=None):
    state, trace = task.values(), []
    for _ in range(7):
        x = features(state, task.goal)
        p = softmax(logits(x, weights))
        action = int(p.argmax()) if rng is None else int(rng.choice(len(p), p=p))
        trace.append((x, action))
        state = advance(state, action)
        if state is None:
            break
        if task.goal in state:
            return float(state[task.goal] == answer), trace
    return 0., trace


def reinforce(weights, reference, optimizer, data, rng):
    # On-policy group-relative policy gradient. The trainer withholds the
    # answer until the rollout ends. No gradients flow through the verifier.
    rows, actions, advantages = [], [], []
    group = 12
    for task, _, answer in data:
        trials = [play(task, answer, weights, rng) for _ in range(group)]
        rewards = np.array([r for r, _ in trials])
        baseline = rewards.mean()
        for reward, trajectory in trials:
            for x, a in trajectory:
                rows.append(x)
                actions.append(a)
                advantages.append(reward - baseline)
    x = np.stack(rows)
    p = softmax(logits(x, weights))
    log_ratio = np.log(p) - np.log(softmax(logits(x, reference)))
    kl = (p * log_ratio).sum(axis=1, keepdims=True)
    gradient = (p - np.eye(len(RULES))[actions]) * np.array(advantages)[:, None]
    gradient += .03 * p * (log_ratio - kl)
    optimizer.update(backward(weights, x, gradient / (group * len(data))), .008)


def fit(seed=94, iterations=48):
    rng = np.random.default_rng(seed)
    weights = [rng.normal(0, .12, s) if len(s) == 2 else np.zeros(s) for s in SHAPES]
    x, y = supervised_rows(exercises(seed, 6))
    optimizer = AdamW(weights)
    for _ in range(30):
        p = softmax(logits(x, weights))
        optimizer.update(backward(weights, x, (p - y) / len(x)), .025)
    reference = [w.copy() for w in weights]
    optimizer = AdamW(weights)
    for i in range(iterations):
        reinforce(weights, reference, optimizer, list(exercises(seed+1+i, 1)), rng)
    return reference, weights


def benchmark(weights, data):
    rng = np.random.default_rng(172)
    greedy = sampled = verified = expanded = 0
    for task, _, expected_value in data:
        if weights is not None:
            greedy += int(play(task, expected_value, weights)[0])
            sampled += int(play(task, expected_value, weights, rng)[0])
        result, steps, _ = search(task, weights)
        verified += result == expected_value
        expanded += steps
    if verified != len(data):
        raise ValueError("Evaluation failed. Keeping previous weights.")
    if weights is not None:
        print(f"Single greedy {greedy}/{len(data)}, sampled {sampled}/{len(data)}")
    print(f"Verified {verified}/{len(data)}, mean expanded states {expanded / len(data):.2f}")


if __name__ == "__main__":
    test = list(exercises(53781, 100))
    supervised, tuned = fit()
    for name, model in [("Uniform search", None), ("Supervised", supervised), ("Verified reward", tuned)]:
        print(name)
        benchmark(model, test)
    atomic_save(ARTIFACT, revision=REVISION, **{f"w{i}": w for i, w in enumerate(tuned)})
    print("Wrote", ARTIFACT.name, "parameters", sum(w.size for w in tuned))
