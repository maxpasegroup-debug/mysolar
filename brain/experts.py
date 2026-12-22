"""A diagonal recurrent encoder and six sparse solar readouts. NumPy only."""
from collections import Counter, defaultdict

import numpy as np

from .vocabulary import concept

# Each readout has the same output width. The router never scans this list
# while answering a question. New experts affect training and storage.
GROUPS = (
    ("solar", "panels", "efficiency", "heat", "bifacial"),
    ("inverter", "systems", "storage", "microinverter", "clipping"),
    ("sizing", "site", "tilt", "generation", "units"),
    ("yield_rate", "self_use", "metering", "monitoring", "degradation"),
    ("warranty", "comparison", "finance_help", "quote_request", "price"),
    ("installation", "maintenance", "supplier_issue", "order_help", "catalogue"),
)
GROUP_ID = {label: key for key, group in enumerate(GROUPS) for label in group}
MAX_ACTIVE = 2
ATTENTION_LIMIT = 200


def cues(word):
    yield word
    if group := concept(word):
        yield "#" + group


def train_router(documents, labels):
    # Compile the two most informative experts per symbol into an inverted
    # index. Negative examples lower the weight of generic cues.
    votes = defaultdict(Counter)
    for tokens, label in zip(documents, labels, strict=True):
        for cue in {c for word in tokens for c in cues(word)}:
            votes[cue][GROUP_ID.get(label, -1)] += 1
    vocab = {key: i for i, key in enumerate(sorted(votes))}
    routes = np.full((len(vocab), MAX_ACTIVE), -1, dtype=np.int32)
    strengths = np.zeros_like(routes, dtype=np.float32)
    for cue, k in vocab.items():
        counts = votes[cue]
        total = sum(counts.values())
        best = sorted(((n, g) for g, n in counts.items() if g >= 0), reverse=True)
        for slot, (n, group) in enumerate(best[:MAX_ACTIVE]):
            routes[k, slot] = group
            strengths[k, slot] = n / (total + 1.5) * (1.3 if cue.startswith("#") else 1)
    return vocab, routes, strengths


class SolarExperts:
    def __init__(self, vocab, routes, strengths, heads):
        self.vocab = vocab
        self.routes = routes
        self.strengths = strengths
        self.heads = heads

    def encode(self, words):
        # Diagonal transitions with short and long memory. Only the current
        # state and the two strongest expert candidates are retained.
        state = np.zeros((2, len(self.vocab)), dtype=np.float32)
        active = {}
        for word in words:
            state[0] *= 0.72
            state[1] *= 0.98
            for cue in cues(word):
                idx = self.vocab.get(cue)
                if idx is None:
                    continue
                state[:, idx] += 1.5 if cue.startswith("#") else 1.
                for group, value in zip(self.routes[idx], self.strengths[idx]):
                    if group < 0:
                        continue
                    active[group] = max(active.get(group, 0.), value)
                    if len(active) > MAX_ACTIVE:
                        del active[min(active, key=active.get)]
        norms = np.maximum(np.linalg.norm(state, axis=1, keepdims=True), 1e-7)
        return (state / norms).ravel(), tuple(active)

    @classmethod
    def train(cls, examples, tokenize):
        docs = [tokenize(q) for _, q in examples]
        labels = [name for name, _ in examples]
        encoder = cls(*train_router(docs, labels), None)
        feats, routes = zip(*(encoder.encode(doc) for doc in docs))
        x = np.stack(feats)
        heads = []
        for key, group in enumerate(GROUPS):
            # Train on positives plus routed negatives, including unrelated
            # requests. A negative example targets zero for every local label.
            rows = [i for i, label in enumerate(labels) if label in group or key in routes[i]]
            subset = x[rows]
            targets = np.array([[labels[i] == label for label in group] for i in rows], dtype=np.float32)
            gram = subset @ subset.T
            gram.flat[::len(rows)+1] += 0.45
            heads.append(subset.T @ np.linalg.solve(gram, targets))
        encoder.heads = np.stack(heads)
        return encoder

    def predict(self, words):
        state, active = self.encode(words)
        if not active:
            return "outside", 0., 0.
        candidates = [(float(score), name) for i in active
                      for score, name in zip(state @ self.heads[i], GROUPS[i], strict=True)]
        candidates.sort(reverse=True)
        top, name = candidates[0]
        return name, top, top - candidates[1][0]

    def arrays(self):
        return dict(expert_vocab=list(self.vocab), expert_routes=self.routes,
                    expert_strengths=self.strengths, expert_heads=self.heads)

    @classmethod
    def from_arrays(cls, archive):
        vocab = {word: i for i, word in enumerate(archive["expert_vocab"].tolist())}
        experts = cls(vocab, archive["expert_routes"], archive["expert_strengths"], archive["expert_heads"])
        if (experts.routes.shape != (len(vocab), MAX_ACTIVE) or experts.strengths.shape != experts.routes.shape
                or experts.routes.min() < -1 or experts.routes.max() >= len(GROUPS)
                or experts.heads.shape != (len(GROUPS), 2*len(vocab), len(GROUPS[0]))
                or not np.isfinite(experts.heads).all() or not np.isfinite(experts.strengths).all()):
            raise ValueError("Invalid solar expert artifact")
        return experts
