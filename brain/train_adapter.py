"""Offline supervised adaptation. Only public, authored examples enter this job."""
import hashlib
import os
import tempfile
from contextlib import closing

import numpy as np

from .adapter import FORMAT, WIDTH, topic_prompt, last_states
from .model import EXAMPLES
from .prepare import CACHE, WEIGHTS, verify


def atomic_save(target, **arrays):
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as handle:
        np.savez_compressed(handle, **arrays)
    os.replace(handle.name, target)


def extract(llm, questions):
    # A cache of activations allows us to fit many candidates with one pass
    # through the base model. Never persist inputs from the application here.
    path = CACHE / "training-states.npz"
    cached = {}
    if path.is_file():
        with np.load(path, allow_pickle=False) as archive:
            cached = dict(zip(archive["keys"].tolist(), archive["vectors"], strict=True))
    prompts = [topic_prompt(q) for q in questions]
    keys = [hashlib.sha256((FORMAT + p).encode()).hexdigest() for p in prompts]
    missing = [(k, p) for k, p in dict(zip(keys, prompts)).items() if k not in cached]
    print(f"Computing {len(missing)} uncached final hidden states", flush=True)
    for i in range(0, len(missing), 64):
        batch = missing[i:i+64]
        out = last_states(llm, [p for _, p in batch])
        if i == 0:
            # Detect library batching regressions before writing activations.
            for j in {0, len(batch)//2, len(batch)-1}:
                single = last_states(llm, [batch[j][1]])[0]
                cosine = out[j] @ single / (np.linalg.norm(single) * np.linalg.norm(out[j]))
                if not cosine > 0.995:
                    raise ValueError(f"Batch output does not match single prompt ({cosine})")
        for (key, _), rows in zip(batch, out, strict=True):
            cached[key] = rows
        if i % 256 == 0 or i + 64 >= len(missing):
            atomic_save(path, keys=list(cached), vectors=np.stack(list(cached.values())))
        print(f"{i+len(batch)} / {len(missing)}", flush=True)
    result = np.stack([cached[k] for k in keys])
    if result.shape != (len(keys), WIDTH) or not np.isfinite(result).all():
        raise ValueError("Unexpected base model activations")
    return result


def encode(questions, threads):
    import llama_cpp
    with WEIGHTS.open("rb") as source:
        verify(source)
    with closing(llama_cpp.Llama(model_path=str(WEIGHTS), n_ctx=512, n_batch=256, n_ubatch=256,
                                n_threads=threads, n_threads_batch=threads, embedding=True,
                                pooling_type=llama_cpp.LLAMA_POOLING_TYPE_NONE, verbose=False)) as model:
        return extract(model, questions)


def output_rows():
    """The pinned Qwen checkpoint ties token embeddings and the output projection."""
    import gguf
    import llama_cpp
    from .model import LABELS
    aliases = dict(greeting="hello", panels="panel", inverter="converter", storage="battery",
                   systems="system", site="roof", generation="energy", metering="meter",
                   comparison="compare", finance_help="loan", order_help="order",
                   supplier_issue="complaint", quote_request="quote", enquiries="enquiry",
                   priorities="priority", bifacial="rear", microinverter="string",
                   clipping="limit", tilt="angle", self_use="consumption",
                   backup="outage", yield_rate="yield")
    with closing(llama_cpp.Llama(model_path=str(WEIGHTS), vocab_only=True, verbose=False)) as vocab:
        ids = []
        for key in LABELS:
            word = aliases.get(key, key)
            tokens = vocab.tokenize((" " + word).encode(), add_bos=False)
            if len(tokens) != 1 or tokens[0] in ids:
                raise ValueError("Each skill needs a unique vocabulary token: " + word)
            ids.append(tokens[0])
    reader = gguf.GGUFReader(str(WEIGHTS))
    by_name = {t.name: t for t in reader.tensors}
    weight = by_name.get("output.weight", by_name["token_embd.weight"])
    return gguf.quants.dequantize(weight.data[ids], weight.tensor_type).T.copy()


def fit(h, targets, base, *, steps=220):
    """Optimize a low-rank update on frozen final hidden states by Adam."""
    from .adapter import RANK, SolarAdapter, probabilities
    generator = np.random.default_rng(827)
    left = generator.normal(0, 0.002, (WIDTH, RANK)).astype(np.float32)
    right = np.zeros((RANK, base.shape[1]), dtype=np.float32)
    initial = h @ base
    m = [np.zeros_like(v) for v in (left, right)]
    v = [np.zeros_like(v) for v in (left, right)]
    # Scale each topic by inverse square root frequency. Keep the diverse
    # negative class represented without letting it dominate common phrases.
    weights = 1 / np.sqrt(np.bincount(targets)[targets].astype(np.float32))
    weights /= weights.mean()
    for step in range(1, steps + 1):
        idx = generator.choice(len(h), min(192, len(h)), replace=False)
        x = h[idx]
        z = x @ left
        error = probabilities(initial[idx] + z @ right)
        error[np.arange(len(idx)), targets[idx]] -= 1
        error *= weights[idx, None] / len(idx)
        rate = 0.004 * (0.1 + 0.9 * (1 + np.cos(np.pi * step / steps)) / 2)
        for i, (w, grad) in enumerate(((left, x.T @ (error @ right.T)), (right, z.T @ error))):
            m[i] = 0.9 * m[i] + 0.1 * grad
            v[i] = 0.999 * v[i] + 0.001 * grad * grad
            w -= rate * (m[i] / (1 - 0.9**step)) / (np.sqrt(v[i] / (1 - 0.999**step)) + 1e-8)
    return SolarAdapter(base, left, right)


def main():
    import argparse
    import sys
    from .adapter import ARTIFACT, REVISION, SolarAdapter
    from .model import LABELS, SolarModel
    from .adapter_evaluation import compare, regression

    parser = argparse.ArgumentParser(description="Train or evaluate the local solar topic adapter.")
    cores = len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count() or 1
    parser.add_argument("--threads", type=int, default=max(1, min(6, cores)))
    parser.add_argument("--benchmark", action="store_true", help="Refit on each training fold and compare")
    parser.add_argument("--evaluate-only", action="store_true", help="Leave both artifacts unchanged")
    args = parser.parse_args()
    if not 1 <= args.threads <= cores:
        parser.error("Choose a positive number of available CPU threads")
    if (CACHE / "python").is_dir():
        sys.path.insert(0, str(CACHE / "python"))

    labels = np.array([LABELS.index(k) for k, q in EXAMPLES])
    if not args.evaluate_only or args.benchmark:
        h = encode([q for _, q in EXAMPLES], args.threads)
        base = output_rows()
        if args.benchmark:
            compare(h, labels, base, fit)
    if args.evaluate_only:
        adapter = SolarAdapter.load()
        model = SolarModel.load()
    else:
        adapter = fit(h, labels, base)
        model = SolarModel.train()
        if not np.isfinite(adapter.scores(h)).all():
            raise ValueError("Non-finite scores")
        print("Trainable parameters", adapter.left.size + adapter.right.size,
              "examples", len(h), "categories", len(LABELS))
        model.save()
        atomic_save(ARTIFACT, base=adapter.base, left=adapter.left, right=adapter.right,
                    labels=LABELS, revision=REVISION)
        adapter = SolarAdapter.load()
        print("Wrote both models. Restart the API to load them.", flush=True)
    regression(model, adapter, encode, args.threads)


if __name__ == "__main__":
    main()
