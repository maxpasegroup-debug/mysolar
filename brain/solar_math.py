"""Closed, unit-typed solar arithmetic. No text, tool names or expressions are executable."""
from fractions import Fraction
from functools import lru_cache
from hashlib import sha256
from heapq import heappop, heappush
from math import ceil, log
from pathlib import Path
from typing import Annotated, Literal

import numpy as np
from pydantic import Field, StringConstraints, model_validator

from .dialogue import Strict
from .model import VERSION

NUM = Annotated[str, StringConstraints(pattern=r"^(?:0|[1-9][0-9]{0,8})(?:\.[0-9]{1,3})?$")]
INPUTS = ("panels", "watts", "kw", "kwh", "sun", "days", "loss", "price", "other")
GOALS = ("kw", "panels", "kwh", "yield", "perWatt", "difference")
PERIOD = {"sun", "days", "loss"}
ARRAY = {"panels", "watts"}
# Every supplied value must participate in the calculation.
SIGNATURES = {
    "kw": (ARRAY, PERIOD | {"kwh"}),
    "panels": ({"kw", "watts"}, PERIOD | {"kwh", "watts"}),
    "kwh": (PERIOD | {"kw"}, PERIOD | ARRAY),
    "yield": ({"kwh", "kw"}, {"kwh"} | ARRAY),
    "perWatt": ({"price", "kw"}, {"price"} | ARRAY),
    "difference": ({"price", "other"},),
}


class Problem(Strict):
    goal: str
    inputs: dict[str, NUM] = Field(min_length=2, max_length=5)

    @model_validator(mode="after")
    def valid(self):
        if set(self.inputs) not in SIGNATURES.get(self.goal, ()):
            raise ValueError("Unsupported units or missing data")
        for name, raw in self.inputs.items():
            n = Fraction(raw)
            if name == "loss":
                if n >= 100:
                    raise ValueError("Invalid loss")
            elif n <= 0:
                raise ValueError("Expected a positive quantity")
            if name in ("panels", "days") and n.denominator != 1:
                raise ValueError("Expected a whole number")
            if (name == "sun" and n > 24) or (name == "days" and n > 366):
                raise ValueError("Invalid period")
        return self

    def values(self):
        return {key: Fraction(value) for key, value in self.inputs.items()}


class Calculation(Strict):
    model: Literal[VERSION]
    mode: Literal["solar_math"]
    problems: list[Problem] = Field(min_length=1, max_length=2)


# Each transition introduces exactly one typed value. Only these operations
# are reachable. Alternative paths compute energy in a different order.
RULES = (
    ("totalW", ("panels", "watts"), lambda n, w: n * w),
    ("kw", ("totalW",), lambda w: w / 1000),
    ("totalW", ("kw",), lambda p: p * 1000),
    ("panels", ("totalW", "watts"), lambda w, size: Fraction(ceil(w / size))),
    ("retained", ("loss",), lambda loss: 1 - loss / 100),
    ("hours", ("sun", "days"), lambda sun, days: sun * days),
    ("effective", ("hours", "retained"), lambda h, r: h * r),
    ("kwh", ("kw", "effective"), lambda p, h: p * h),
    ("kw", ("kwh", "effective"), lambda e, h: e / h),
    ("gross", ("kw", "hours"), lambda p, h: p * h),
    ("kwh", ("gross", "retained"), lambda e, r: e * r),
    ("gross", ("kwh", "retained"), lambda e, r: e / r),
    ("kw", ("gross", "hours"), lambda e, h: e / h),
    ("yield", ("kwh", "kw"), lambda e, p: e / p),
    ("perWatt", ("price", "totalW"), lambda cost, w: cost / w),
    ("difference", ("price", "other"), lambda a, b: abs(a - b)),
)
FIELDS = tuple(dict.fromkeys((*INPUTS, *(r[0] for r in RULES))))
WIDTH = len(FIELDS) + len(GOALS)
HIDDEN = 48
SHAPES = ((WIDTH, HIDDEN), (HIDDEN,), (HIDDEN, len(RULES)), (len(RULES),))
ARTIFACT = Path(__file__).with_name("solar-policy.npz")
REVISION = sha256(Path(__file__).read_bytes()).hexdigest()


def features(state, goal):
    return np.array([k in state for k in FIELDS] + [k == goal for k in GOALS], dtype=np.float64)


def logits(x, weights):
    a, b, c, d = weights
    return np.tanh(x @ a + b) @ c + d


def softmax(z):
    mass = np.exp(z - z.max(axis=-1, keepdims=True))
    return mass / mass.sum(axis=-1, keepdims=True)


def advance(state, action):
    out, deps, fn = RULES[action]
    if out in state or any(d not in state for d in deps):
        return None
    return {**state, out: fn(*(state[d] for d in deps))}


@lru_cache(maxsize=1)
def policy():
    # A clean install or stale policy can still search the small rule graph.
    try:
        with np.load(ARTIFACT, allow_pickle=False) as f:
            if str(f["revision"]) != REVISION:
                return None
            params = tuple(f[f"w{i}"] for i in range(len(SHAPES)))
            if all(w.shape == s and w.dtype == np.float64 and np.isfinite(w).all()
                   and np.max(np.abs(w)) < 100 for w, s in zip(params, SHAPES, strict=True)):
                return params
    except (OSError, ValueError, KeyError):
        pass
    return None


def search(problem, weights, limit=96):
    """Best-first search over legal programs. No sampling on live requests."""
    queue = [(0., (), problem.values())]
    seen, solutions = set(), []
    budget = 2
    while queue and len(seen) < limit and len(solutions) < budget:
        cost, path, state = heappop(queue)
        if problem.goal in state:
            solutions.append((state[problem.goal], path))
            continue
        key = tuple(sorted(state.items()))
        if key in seen:
            continue
        seen.add(key)
        legal = [(i, nxt) for i in range(len(RULES)) if (nxt := advance(state, i)) is not None]
        if not legal:
            continue
        # Condition action priors on the evidence that all dependencies exist.
        # A hard zero likelihood removes illegal actions even at high confidence.
        scores = logits(features(state, problem.goal), weights) if weights is not None else np.zeros(len(RULES))
        posterior = softmax(np.array([scores[i] for i, _ in legal]))
        entropy = -float(posterior @ np.log(np.maximum(posterior, 1e-300)))
        if entropy > 0.6:
            budget = 4
        for probability, (action, nxt) in zip(posterior, legal, strict=True):
            heappush(queue, (cost - log(max(probability, 1e-300)) + 0.02, path + (action,), nxt))
    if not solutions or any(v != solutions[0][0] for v, _ in solutions):
        raise ValueError("No consistent solution")
    return solutions[0][0], len(seen), len(solutions)


def calculate(request):
    ratios = []
    for problem in request.problems:
        n, _, _ = search(problem, policy())
        ratios.append([str(n.numerator), str(n.denominator)])
    return {"ratios": ratios}
