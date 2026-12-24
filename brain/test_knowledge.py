import json
from pathlib import Path
import tempfile
import unittest
from urllib.parse import urlparse

import numpy as np
from pydantic import ValidationError

from .knowledge import (
    DATA, LABELS, LIBRARY, VERSION, WIDTH, ARTICLES, SolarQuestion,
    SolarKnowledge, applies, examples, topic_prompt,
)
from .train_knowledge import checks, fit


class SolarLibraryTests(unittest.TestCase):
    def test_public_references(self):
        references = json.loads(LIBRARY.read_bytes())["references"]
        self.assertEqual(set(references), {key for row in ARTICLES for key in row["sources"]})
        for ref in references.values():
            url = urlparse(ref["url"])
            self.assertEqual(url.scheme, "https")
            self.assertTrue(url.hostname and not url.username)
            self.assertTrue(ref["publisher"] and ref["title"])
        self.assertEqual(len(LABELS), len(set(LABELS)))
        self.assertGreaterEqual(len(ARTICLES), 100)
        for row in ARTICLES:
            self.assertGreaterEqual(len(row["questions"]), 3)
            self.assertTrue(row["body"] and row["sources"])

    def test_training_separation(self):
        prompts = [topic_prompt(q) for _, q in examples()]
        self.assertEqual(len(prompts), len(set(prompts)))
        self.assertEqual(set(LABELS), {label for label, _ in checks()})
        seen = set(prompts)
        for suite in ("test", "audit"):
            for line in (DATA / f"solar-library-{suite}.tsv").read_text(encoding="utf8").splitlines():
                k, question = line.split("\t")
                self.assertIn(k, LABELS)
                self.assertNotIn(topic_prompt(question), seen)
                seen.add(topic_prompt(question))

    def test_worker_rejects_record_fields_and_unbounded_input(self):
        base = {"model": VERSION, "mode": "solar_knowledge", "question": "What is PV?"}
        SolarQuestion.model_validate(base)
        for extra in ({"facts": []}, {"question": "a"*221}, {"mode": "company"}, {"history": []}):
            with self.assertRaises(ValidationError):
                SolarQuestion.model_validate({**base, **extra})

    def test_rejects_invalid_weights_and_wrong_revision(self):
        with self.assertRaises(ValueError):
            SolarKnowledge(np.zeros(WIDTH), np.zeros((WIDTH, len(LABELS))))
        with self.assertRaises(ValueError):
            SolarKnowledge(np.ones(WIDTH, np.float32), np.full((WIDTH, len(LABELS)), np.nan, np.float32))
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "wrong.npz"
            np.savez(path, revision="outdated")
            with self.assertRaises(ValueError):
                SolarKnowledge.load(path)

    def test_ridge_fit(self):
        features = np.eye(len(LABELS), WIDTH, dtype=np.float32)
        model = fit(features, LABELS)
        self.assertTrue((model.scores(features).argmax(axis=1) == np.arange(len(LABELS))).all())

    def test_historical_scope(self):
        article = next(item for item in ARTICLES if item["id"] == "origins")
        self.assertTrue(applies("Who is the father of solar?", article))
        self.assertFalse(applies("Who is the father of solar in France?", article))
        self.assertFalse(applies("Who first built a solar cooker?", article))
        market = next(item for item in ARTICLES if item["id"] == "world")
        self.assertFalse(applies("Solar capacity for 2024", market))
