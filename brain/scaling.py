"""Offline measurements for the bounded solar inference paths."""
import argparse
from contextlib import closing
import sys
from time import perf_counter_ns

import numpy as np

from .experts import GROUPS, MAX_ACTIVE
from .model import SolarModel, tokens


def measure(run, repeats):
    run()  # warm up
    milliseconds = []
    for _ in range(repeats):
        start = perf_counter_ns()
        run()
        milliseconds.append((perf_counter_ns() - start) / 1e6)
    return np.percentile(milliseconds, (50, 95))


def recurrent(experts):
    # Use the same mix of competing routes at each length. Include lengths
    # beyond the API limit only for the standalone encoder measurement.
    words = tokens("solar generation panel heat clipping inverter roof tilt")
    print(f"Solar readouts {len(GROUPS)}, active limit {MAX_ACTIVE}")
    print("words  state_floats  active  p50_ms  p95_ms")
    for length in (32, 64, 128, 256, 512):
        sample = (words * (length // len(words) + 1))[:length]
        state, active = experts.encode(sample)
        median, p95 = measure(lambda: experts.predict(sample), 50)
        print(f"{length:5} {state.size:13} {len(active):7} {median:7.3f} {p95:7.3f}")


def attention():
    from .adapter import last_states
    from .language import SolarWriter
    from .prepare import CACHE
    if (CACHE / "python").is_dir():
        sys.path.insert(0, str(CACHE / "python"))
    # Measure full forward passes, including tokenization, projections and
    # feed-forward layers. The pair column counts theoretical causal links.
    with closing(SolarWriter().llm) as llm:
        print("tokens  causal_pairs  forward_median_ms (3 passes)")
        for n in (16, 32, 64, 128):
            prompt = " solar" * n
            count = len(llm.tokenize(prompt.encode(), special=False))
            if count > llm.n_batch:
                continue
            median, _ = measure(lambda: last_states(llm, [prompt]), 3)
            print(f"{count:6} {count * (count + 1) // 2:13} {median:17.1f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--attention", action="store_true", help="Also run the local Qwen forward benchmark")
    args = parser.parse_args()
    recurrent(SolarModel.load().experts)
    if args.attention:
        attention()
