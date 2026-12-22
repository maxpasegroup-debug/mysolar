"""Arithmetic graph, training and malformed input checks, offline."""
from fractions import Fraction
from unittest import TestCase
import numpy as np
from pydantic import ValidationError

from .model import VERSION
from .solar_math import Calculation, Problem, RULES, calculate, features, logits, search, softmax
from .train_policy import backward, exercises, fit, play, supervised_rows


class SolarMathTests(TestCase):
    def test_exact_energy_and_rounding(self):
        for goal, inputs, ratio in [
            ("kwh", dict(panels="10", watts="550", sun="4.5", days="30", loss="12.5"), ["10395", "16"]),
            ("panels", dict(kw="5.5", watts="550"), ["10", "1"]),
            ("panels", dict(kw="5.501", watts="550"), ["11", "1"]),
            ("difference", dict(price="425000.25", other="425000.25"), ["0", "1"]),
            ("perWatt", dict(price="209999.99", kw="5"), ["20999999", "500000"]),
        ]:
            request = Calculation(mode="solar_math", model=VERSION, problems=[Problem(goal=goal, inputs=inputs)])
            self.assertEqual(calculate(request), {"ratios": [ratio]})

    def test_constraints_are_enforced_before_search(self):
        for inputs in (dict(kw="0", watts="500"), dict(kw="2.2", watts="5+2"),
                       dict(kw="3", watts="50", notes="text"), dict(kw="3", watts="-500"),
                       dict(kw="2.1", watts=500), dict(kw="1e20", watts="500"),
                       dict(kwh="18", sun="5", days="1", loss="100", watts="550"),
                       dict(kwh="18", sun="25", days="1", loss="10", watts="550"),
                       dict(kwh="18", sun="5", days="1.5", loss="10", watts="550")):
            with self.assertRaises(ValidationError):
                Problem(goal="panels", inputs=inputs)
        with self.assertRaises(ValidationError):
            Problem(goal="execute", inputs={"kw": "3", "watts": "500"})
        with self.assertRaises(ValidationError):
            Calculation(mode="solar_math", model=VERSION, problems=[], facts=[{}])

    def test_checked_search_with_and_without_policy(self):
        _, trained = fit(iterations=2)
        for task, _, solution in exercises(8620, 10):
            for policy in (None, trained):
                result, expanded, solutions = search(task, policy)
                self.assertEqual(result, solution)
                self.assertLessEqual(expanded, 96)
                self.assertGreaterEqual(solutions, 1)
        task = Problem(goal="kwh", inputs=dict(kw="5", sun="4", days="2", loss="20"))
        self.assertGreaterEqual(search(task, None)[2], 2)
        with self.assertRaises(ValueError):
            search(task, None, limit=1)

    def test_gradients_and_verifiable_reward(self):
        supervised, trained = fit(iterations=3)
        self.assertTrue(any(not np.array_equal(w, s) for w, s in zip(trained, supervised)))
        x, y = supervised_rows(exercises(51, 1))
        grad = backward(trained, x, (softmax(logits(x, trained))-y) / len(x))
        for parameter, derivative in zip(trained, grad):
            idx = np.unravel_index(np.abs(derivative).argmax(), derivative.shape)
            original = parameter[idx]
            losses = []
            for step in (1e-5, -1e-5):
                parameter[idx] = original + step
                losses.append(-np.sum(y*np.log(softmax(logits(x, trained)))) / len(x))
            parameter[idx] = original
            self.assertAlmostEqual(derivative[idx], (losses[0]-losses[1])/2e-5, places=7)
        task, _, answer = next(exercises(56, 1))
        self.assertEqual(play(task, answer, trained)[0], 1)
        self.assertEqual(play(task, answer+Fraction(1, 1000), trained)[0], 0)
