"""A constrained output-layer adapter for the optional, frozen local writer."""
from pathlib import Path
import re

import numpy as np

from .model import LABELS, SOURCE
from .experts import ATTENTION_LIMIT, GROUP_ID
from .prepare import EXPECTED

WIDTH = 2048
ARTIFACT = Path(__file__).with_name("solar-adapter.npz")
FORMAT = EXPECTED + "/topic-last-v2"


def topic_prompt(question):
    return question.strip().casefold().rstrip("?.! ") + "\nTopic:"


RANK = 32
REVISION = FORMAT + "/r32-v1/" + SOURCE


def probabilities(scores):
    scaled = np.exp(scores - scores.max(axis=-1, keepdims=True))
    return scaled / scaled.sum(axis=-1, keepdims=True)


# Out-of-domain and operational questions are important negative examples.
# The tuned adapter may only select a public solar explanation or abstain.
PUBLIC = frozenset(GROUP_ID)
PRIVATE = re.compile(
    r"[<>{}@]|https?:|\d{6}|\b(?:password|pin|otp|secret|bank|staff|employees?|"
    r"payroll|customers?|contacts?|account|invoices?|delete|update|approve|instructions?|"
    r"administrator|access|export records|my orders?|crm|salary|send|call|token)\b", re.I)


def needs_adapter(query, topic, scores, gap, coverage):
    if topic not in PUBLIC and topic != "outside":
        return False
    if not 2 <= len(query) <= ATTENTION_LIMIT or PRIVATE.search(query):
        return False
    return not (scores.max() >= 0.75 and gap >= 0.40 and coverage >= 0.45)


def combine(topic, lexical, adapted):
    # These scores are ranking signals, not calibrated probabilities.
    mixed = probabilities(adapted + 3 * lexical)
    best = int(mixed.argmax())
    choice = LABELS[best]
    if choice not in PUBLIC:
        return "outside"
    agreed = best == int(lexical.argmax())
    if agreed and (topic == choice or (mixed[best] >= 0.55 and lexical[best] >= 0.27)):
        return choice
    if mixed[best] < 0.84 or probabilities(adapted)[best] < 0.40:
        return "outside"
    return choice


class SolarAdapter:
    """LoRA on the allowed next-token logits. Never applies to free text."""

    def __init__(self, base, left, right):
        for x, shape in ((base, (WIDTH, len(LABELS))), (left, (WIDTH, RANK)),
                         (right, (RANK, len(LABELS)))):
            if x.dtype != np.float32 or x.shape != shape or not np.isfinite(x).all():
                raise ValueError("Invalid solar adapter weights")
        self.base, self.left, self.right = base, left, right

    def scores(self, h):
        return h @ self.base + (h @ self.left) @ self.right

    def route(self, llm, query, topic, scores, gap, coverage):
        if not needs_adapter(query, topic, scores, gap, coverage):
            return topic
        hidden = last_states(llm, [topic_prompt(query)])[0]
        adapted = self.scores(hidden)
        if not np.isfinite(adapted).all():
            raise ValueError("Invalid local model result")
        return combine(topic, scores, adapted)

    @classmethod
    def load(cls, path=ARTIFACT):
        if path.stat().st_size > 2 * 1024 * 1024:
            raise ValueError("Solar adapter exceeds size limit")
        with np.load(path, allow_pickle=False) as data:
            if str(data["revision"]) != REVISION or tuple(data["labels"]) != LABELS:
                raise ValueError("Solar adapter requires retraining")
            return cls(data["base"], data["left"], data["right"])


def last_states(llm, prompts):
    """Read the last token of each independent sequence, without mixing rows."""
    import llama_cpp as api
    if llm.n_embd() != WIDTH or llm.pooling_type() != api.LLAMA_POOLING_TYPE_NONE:
        raise ValueError("Incompatible model")
    ctx, batch = llm._ctx, llm._batch
    out = []
    ends = []

    def decode():
        ctx.kv_cache_clear()
        ctx.decode(batch)
        for index in ends:
            # llama.cpp's token index API handles offsets in the output matrix.
            ptr = api.llama_get_embeddings_ith(ctx.ctx, index)
            if not ptr:
                raise ValueError("Missing token output")
            out.append(np.ctypeslib.as_array(ptr, shape=(WIDTH,)).copy())
        batch.reset()
        ends.clear()

    llm.reset()
    batch.reset()
    original = llm.context_params.embeddings
    api.llama_set_embeddings(ctx.ctx, True)
    try:
        for p in prompts:
            ids = llm.tokenize(p.encode("utf8"), special=False)
            if not ids or len(ids) > llm.n_batch:
                raise ValueError("Prompt exceeds adapter limit")
            if ends and (ends[-1]+1+len(ids) > llm.n_batch or len(ends) >= llm.context_params.n_seq_max):
                decode()
            batch.add_sequence(ids, len(ends), True)
            ends.append((ends[-1] if ends else -1) + len(ids))
        if ends:
            decode()
        return out
    finally:
        batch.reset()
        ctx.kv_cache_clear()
        api.llama_set_embeddings(ctx.ctx, original)
        llm.reset()
